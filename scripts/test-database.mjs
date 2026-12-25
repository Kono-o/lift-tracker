import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db = new PGlite();
const sql = async query => (await db.query(query)).rows[0];
try {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key default gen_random_uuid(), email text, encrypted_password text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub',true)::uuid$$;
    grant usage on schema auth to authenticated;`);
  // SETUP lets a release be rehearsed against an older schema dump.
  const setup = await readFile(process.env.SETUP ?? 'supabase/setup.sql','utf8');
  const migration = await readFile('supabase/migrations/20261214000000_training_and_profiles.sql','utf8');
  await db.exec(setup);
  const schema = async () => (await db.query(`
    select 'function '||p.oid::regprocedure as name, pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'') as body
      from pg_proc p where pronamespace='public'::regnamespace
    union all select 'policy '||tablename||'.'||policyname, cmd||roles::text||coalesce(qual,'')||'/'||coalesce(with_check,'')
      from pg_policies where schemaname='public'
    union all select 'index '||indexname, indexdef from pg_indexes where schemaname='public'
    union all select 'constraint '||conrelid::regclass||'.'||conname, pg_get_constraintdef(oid)
      from pg_constraint where connamespace='public'::regnamespace
    union all select 'column '||table_name||'.'||column_name, data_type||is_nullable||coalesce(column_default,'')
      from information_schema.columns where table_schema='public'`)).rows;
  const fresh = new Map((await schema()).map(row=>[row.name,row.body]));
  // Exercise the incremental migration too, with an existing app schema.
  await db.exec('drop table public.profile_shares cascade;');
  await db.exec(migration);
  for (const file of ['20261218000000_session_integrity','20261218010000_program_import',
    '20261225000000_set_detail_and_records']) {
    await db.exec(await readFile('supabase/migrations/'+file+'.sql','utf8'));
  }
  // A new install and an upgraded one must end up identical.
  if (!process.env.SETUP) {
    const upgraded = new Map((await schema()).map(row=>[row.name,row.body]));
    const drift = [...new Set([...fresh.keys(),...upgraded.keys()])].filter(name=>fresh.get(name)!==upgraded.get(name));
    assert.deepEqual(drift,[],'setup.sql and the migrations differ');
  }
  await assert.rejects(sql("insert into auth.users(email) values ('foo@example.org')"), /Username and password/);
  const {id} = await sql(`insert into auth.users(email,encrypted_password,raw_user_meta_data)
    values ('lt_lifter@example.com','hash','{"username":"lifter"}') returning id`);
  await db.exec(`set request.jwt.claim.sub = '${id}'`);
  const {id: routine} = await sql(`insert into routines(user_id,name) values ('${id}','Weekly') returning id`);
  const {id: ex} = await sql(`insert into exercises(user_id,name,exercise_type,current_weight,target_reps) values ('${id}','Press','reps',20,8) returning id`);
  const {id: timer} = await sql(`insert into exercises(user_id,name,exercise_type,target_seconds,target_minutes) values ('${id}','Hold','time',50,0) returning id`);
  const {id: tpl} = await sql(`insert into templates(routine_id,name,exercise_ids,exercise_overrides) values ('${routine}','A','{${ex},${timer}}','{"${ex}":{"current_weight":30}}') returning id`);
  const finish = async (seconds,day) => (await sql(`select complete_workout_session(current_date-${day},'${tpl}','A',120,'{"${ex}-0":8}',
    '${JSON.stringify(seconds)}','${JSON.stringify([
      {id:ex,name:'Press',exercise_type:'reps',target_sets:1,target_reps:8,current_weight:30,increment:2.5,use_override:true},
      {id:timer,name:'Hold',exercise_type:'time',target_sets:2,target_seconds:50,increment:15}
    ])}') result`)).result.workout;
  const partial = await finish({[timer+'-0']:55},1);
  assert.equal(partial.performance_snapshot.total_sets,2);
  assert.equal(partial.is_perfect_day,false);
  assert.equal((await sql(`select target_seconds from exercises where id='${timer}'`)).target_seconds,50);
  assert.equal((await finish({[timer+'-0']:50,[timer+'-1']:51},0)).is_perfect_day,true);
  assert.equal((await sql(`select target_minutes*60+target_seconds duration from exercises where id='${timer}'`)).duration,65);
  assert.equal((await sql('select exercise_overrides from templates')).exercise_overrides[ex].current_weight,32.5);
  assert.equal((await sql(`select current_weight from exercises where id='${ex}'`)).current_weight,20);
  await sql(`select save_workout_progress(current_date,'${tpl}','A','{}')`);
  assert.equal((await sql('select workout_status from workout_history where workout_date=current_date')).workout_status,0);
  const replay = await finish({[timer+'-0']:50,[timer+'-1']:51},0);
  assert.equal(replay.performance_snapshot.pr_count, 0);
  await assert.rejects(finish({},0), /different log/);
  await assert.rejects(sql(`select skip_workout_log(current_date,'${tpl}','A')`), /Cannot skip/);
  const draft = (start, revision) => sql(`select save_workout_progress(current_date-2,'${tpl}','A',
    '{"started_at":${start},"revision":${revision}}')`);
  await draft(100,2);
  await draft(100,2);
  await assert.rejects(sql(`select save_workout_progress(current_date-2,'${tpl}','A',
    '{"started_at":100,"revision":2,"reps":{"changed":8}}')`),/newer workout/);
  await assert.rejects(finish({},2), /active workout changed/);
  await assert.rejects(draft(100,1), /newer workout/);
  await sql('select cancel_workout_draft(current_date-2,100)');
  await assert.rejects(draft(100,3), /cancelled/);
  await draft(200,1);
  await sql('select cancel_workout_draft(current_date-2,100)');
  assert.equal((await sql("select performance_snapshot from workout_history where workout_date=current_date-2")).performance_snapshot.started_at,200);
  await sql('select cancel_workout_draft(current_date,200)');
  assert.equal((await sql("select workout_status from workout_history where workout_date=current_date")).workout_status,0);
  await assert.rejects(sql(`select complete_workout_session(current_date-3,'${tpl}','A',60,'{}','{}','[]')`),/at least one set/);

  // ---- set detail, rep ranges, records, undo and corrections
  const {id: bench} = await sql(`insert into exercises(user_id,name,exercise_type,target_sets,current_weight,increment,target_reps,target_reps_max)
    values ('${id}','Bench','reps',2,60,2.5,8,10) returning id`);
  const {id: push} = await sql(`insert into templates(routine_id,name,exercise_ids) values ('${routine}','Push','{${bench}}') returning id`);
  const lift1 = async () => (await sql(`select current_weight, target_reps_max from exercises where id='${bench}'`));
  const record = () => sql(`select best_weight,best_reps,best_e1rm from exercise_personal_bests where exercise_id='${bench}'`);
  const log = async (day,reps,extra={}) => (await sql(`select complete_workout_session(current_date-${day},'${push}','Push',60,
    '${JSON.stringify(Object.fromEntries(reps.map((n,i)=>[bench+'-'+i,n])))}','{}','${JSON.stringify([{id:bench,name:'Bench',
      exercise_type:'reps',target_sets:2,target_reps:8,target_reps_max:10,current_weight:(await lift1()).current_weight,increment:2.5,...extra}])}') r`)).r.workout;
  // Warm-ups never count. Inside the range is on target but keeps the load.
  let row = await log(20,[12,8,9],{set_count:3,set_details:{0:{type:'warmup',weight:20}},exercise_note:'Pause',session_note:'Slept badly'});
  assert.equal(row.performance_snapshot.total_sets,2);
  assert.equal(row.performance_snapshot.total_volume_kg,60*17);
  assert.equal(row.performance_snapshot.pr_count,0,'the first session is a baseline');
  assert.equal(row.is_perfect_day,true);
  assert.equal(row.workout_snapshot.notes,'Slept badly');
  assert.equal(row.workout_snapshot.exercises[0].note,'Pause');
  assert.equal(row.workout_snapshot.exercises[0].sets[0].type,'warmup');
  assert.equal((await lift1()).current_weight,60);
  assert.deepEqual(await record(),{best_weight:60,best_reps:9,best_e1rm:78});
  // Top of the range on every set moves the load. More reps at the same load is a record.
  row = await log(19,[10,10],{set_details:{0:{rir:2}}});
  assert.equal(row.performance_snapshot.pr_count,1);
  assert.deepEqual(row.workout_snapshot.exercises[0].sets[0].prs,['reps','e1rm']);
  assert.equal(row.workout_snapshot.exercises[0].sets[1].is_pr,undefined,'a tie is not a record');
  assert.equal((await lift1()).current_weight,62.5);
  // A lighter drop set cannot satisfy the target.
  row = await log(18,[8,20],{set_details:{1:{type:'drop',weight:40}}});
  assert.equal(row.is_perfect_day,false);
  assert.equal((await lift1()).current_weight,62.5);
  // Deleting the day that advanced the load leaves it alone while later days depend on it.
  await sql('select delete_workout_log(current_date-19)');
  assert.equal((await lift1()).current_weight,62.5);
  row = await log(17,[10,10]);
  assert.equal((await lift1()).current_weight,65);
  await sql('select delete_workout_log(current_date-17)');
  assert.equal((await lift1()).current_weight,62.5,'deleting undoes the progression');
  assert.equal((await record()).best_weight,62.5);
  assert.equal((await record()).best_reps,8);
  // Correcting a typo recomputes totals and records.
  row = await sql(`select * from amend_workout_log(current_date-18,'${JSON.stringify({[bench]:{note:'Fixed',sets:[
    {reps_completed:8,weight:62.5},{reps_completed:8,weight:62.5,rir:1}]}})}','')`);
  assert.equal(row.is_perfect_day,true);
  assert.equal(row.performance_snapshot.total_volume_kg,1000);
  assert.equal(row.workout_snapshot.exercises[0].note,'Fixed');
  assert.equal(row.workout_snapshot.amended,true);
  await assert.rejects(sql(`select amend_workout_log(current_date-18,'${JSON.stringify({[bench]:{sets:[]}})}')`),/at least one set/);
  await assert.rejects(sql(`select amend_workout_log(current_date-25,'{}')`),/No finished workout/);
  await assert.rejects(log(16,[8,8],{set_details:{0:{weight:900}}}),/Invalid set weight/);
  await assert.rejects(log(16,[8,8],{set_details:{0:{type:'mystery'}}}),/Invalid set type/);
  await sql(`select delete_workout_log(current_date-18)`);
  await sql(`select delete_workout_log(current_date-20)`);
  assert.equal(await record(),undefined,'no history, no record');
  // Old clients save exercises without knowing about ranges.
  const keep = async fields => (await sql(`select save_template_exercises('${push}','${JSON.stringify([
    {id:bench,name:'Bench',exercise_type:'reps',target_sets:2,target_reps:8,current_weight:60,increment:2.5,...fields}])}')`)) && (await lift1()).target_reps_max;
  assert.equal(await keep({}),10);
  assert.equal(await keep({target_reps:12}),null);
  assert.equal(await keep({target_reps_max:12}),12);
  assert.equal(await keep({target_reps_max:8}),null);

  await db.exec('set role authenticated');
  await sql('select refresh_own_records()');
  await assert.rejects(sql(`select rebuild_personal_bests('${id}')`),/permission denied/);
  await assert.rejects(sql(`select * from logged_working_sets('${id}')`),/permission denied/);
  const program = crypto.randomUUID();
  let lift = crypto.randomUUID(), workout = crypto.randomUUID();
  const create = async (assigned,mode='cycle',pid=program) => (await db.query(
    'select import_workout_program($1,$2,$3,$4,$5,current_date,$6) as plan',
    [pid,'Example',JSON.stringify([{id:lift,name:'Squat',exercise_type:'reps',target_sets:3,target_reps:8,
      rest_minutes:1,rest_seconds:0,current_weight:30,increment:2.5}]),
      JSON.stringify([{id:workout,name:'Legs',display_order:0,icon:1,color:12,exercise_ids:[lift],
        exercise_overrides:{},superset_with_next:[]}]),mode,JSON.stringify(assigned)])).rows[0].plan;
  await assert.rejects(create([tpl,null]),/does not belong/);
  assert.equal((await sql(`select count(*)::int n from exercises where id='${lift}'`)).n,0);
  const imported=await create([workout,null,null]);
  assert.deepEqual(imported.cycle_slots,[workout,null,null]);
  assert.deepEqual(await create([workout,null,null]),imported);
  assert.equal((await sql(`select count(*)::int n from exercises where id='${lift}'`)).n,1);
  workout=crypto.randomUUID();
  lift=crypto.randomUUID();
  const weekly=await create([null,workout,null,workout,null,null,null],'weekly',crypto.randomUUID());
  assert.equal(weekly.template_count,1);
  assert.equal((await sql(`select count(*)::int n from routine_schedules where template_id='${workout}'`)).n,2);
  await db.exec('reset role');
  const profile = async () => (await sql("select shared_training_profile('lifter') profile")).profile;
  assert.equal(await profile(),null);
  await db.exec('set role authenticated; insert into profile_shares default values; set role anon;');
  assert.deepEqual(await profile(),{username:'lifter',minutes:4,sessions:2,sets:5});
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222'`);
  assert.equal((await sql('select count(*)::int n from workout_history')).n,0);
  assert.equal((await sql('select count(*)::int n from profile_shares')).n,0);
  await assert.rejects(sql(`insert into profile_shares(user_id) values ('${id}')`), /row-level security/);
  await db.exec(`set request.jwt.claim.sub = '${id}'; delete from profile_shares;`);
  assert.equal(await profile(),null);
  console.log('Database checks passed');
} catch(e) {console.error(e.message, e.where, e.position, e.detail);process.exitCode=1}
finally {await db.close()}
