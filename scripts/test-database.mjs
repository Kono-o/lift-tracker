import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { unpackLogs } from '../src/lib/training/packed.ts';
const db = new PGlite();
const sql = async query => (await db.query(query)).rows[0];
try {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key default gen_random_uuid(), email text, encrypted_password text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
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
  // The older version of this function returned fewer columns, so it cannot be replaced in place.
  await db.exec('drop table public.profile_shares cascade; drop function public.logged_working_sets(uuid);');
  await db.exec(migration);
  for (const file of ['20261218000000_session_integrity','20261218010000_program_import',
    '20261225000000_set_detail_and_records','20261226000000_api_access','20261227000000_api_editing','20261229000000_exercise_catalog','20261230000000_training_intelligence','20261231000000_sessions_and_discipline','20270101000000_smart_coach','20270102000000_offline_delivery','20270103000000_measurements_archive','20270104000000_stable_paging','20270105000000_workout_retries']) {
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
  const token = 'b'.repeat(64);
  const delivery = (kind, payload, secret = token) => db.query(
    'select deliver_offline($1,$2,$3,$4) ok', [id, secret, kind, JSON.stringify(payload)]);
  await db.exec(`begin; set local role authenticated; select delivery_key('${token}');
    set local request.jwt.claim.sub = ''; set local role anon;`);
  const reading = {p_id:crypto.randomUUID(),p_data:{weight_kg:71,measured_at:new Date().toISOString(),source:'scale',
    profile_snapshot:{height_cm:178,sex:'male',date_of_birth:'1990-11-22'},
    captured_version:2,impedance_ohms:455,impedance_source:'be-wholebody',capture:{raw:4550,frames:12,ended:'timeout'}}};
  const offlineWorkout = {p_template_id:tpl,p_template_name:'A',p_workout_date:new Date().toISOString().slice(0,10),p_session:2,
    p_duration_seconds:120,p_reps:{[ex+'-0']:8},p_times:{},p_exercises:[{id:ex,name:'Press',exercise_type:'reps',
    target_sets:1,target_reps:8,current_weight:30,increment:2.5,use_override:true,session_started_at:1234,session_revision:1}]};
  for (let n=0;n<2;n++) {
    assert.equal((await delivery('reading',reading)).rows[0].ok,true);
    assert.equal((await delivery('finish',offlineWorkout)).rows[0].ok,true);
  }
  await db.exec('reset role');
  assert.equal((await sql('select count(*)::int n from body_readings')).n,1);
  assert.equal((await sql('select count(*)::int n from workout_history')).n,1);
  assert.equal((await sql('select auth.uid() uid')).uid,null);
  await db.exec(`savepoint archive; set local request.jwt.claim.sub='${id}';
    update usernames set active_routine_id='${routine}' where user_id='${id}';
    insert into routine_schedules(routine_id,day_of_week,template_id) values ('${routine}',1,'${tpl}');
    insert into profiles(user_id,height_cm) values ('${id}',180);
    insert into tracked_stats(user_id,name,unit,display_order) values ('${id}','Waist','cm',0);
    insert into stat_logs(user_id,stat_id,log_date,value,stat_name_snapshot)
      select user_id,id,current_date,80,name from tracked_stats where user_id='${id}';`);
  const {id:dest} = await sql(`insert into auth.users(email,encrypted_password,raw_user_meta_data)
    values ('lt_restored@example.com','hash','{"username":"restored"}') returning id`);
  await db.exec('set local role authenticated');
  const archive = async () => (await sql('select account_archive() a')).a;
  const backup = await archive();
  assert.equal(backup.sections.body_readings[0].capture.raw,4550);
  assert.ok(!JSON.stringify(backup).includes(token));
  assert.ok(!JSON.stringify(backup).includes(id));
  const restore = (file) => db.query('select restore_archive($1)',[JSON.stringify(file)]);
  await db.exec(`set local request.jwt.claim.sub='${dest}'; savepoint empty_dest`);
  for (const [change, message] of [
    [file => file.account.active_routine_id = tpl, /Invalid active routine/],
    [file => file.sections.profiles[0].user_id = id, /Invalid archive row/],
    [file => file.sections.extra = [], /Invalid archive metadata/],
    [file => file.version = '3', /Invalid archive metadata/]
  ]) {
    const invalid = structuredClone(backup);
    change(invalid);
    await assert.rejects(restore(invalid), message);
    await db.exec('rollback to empty_dest');
  }
  const broken = structuredClone(backup);
  broken.sections.templates[0].routine_id=crypto.randomUUID();
  await assert.rejects(restore(broken),/Unresolved reference/);
  await db.exec('rollback to empty_dest');
  await restore(backup);
  const restored = await archive();
  assert.equal(restored.account.username,'restored');
  assert.equal(restored.sections.profiles[0].height_cm,180);
  assert.equal(restored.sections.body_readings[0].capture.frames,12);
  assert.equal(restored.sections.body_readings[0].profile_snapshot.height_cm,178);
  assert.equal(restored.sections.body_readings[0].profile_snapshot.date_of_birth,'1990-11-22');
  assert.equal(restored.sections.workout_history[0].session_no,2);
  assert.equal(restored.sections.stat_logs[0].stat_id,restored.sections.tracked_stats[0].id);
  assert.equal(restored.sections.workout_history[0].template_id,restored.sections.templates[0].id);
  assert.equal(restored.sections.templates[0].exercise_ids[0],restored.sections.exercises.find(x=>x.name==='Press').id);
  assert.equal(restored.sections.templates[0].exercise_overrides[restored.sections.templates[0].exercise_ids[0]].current_weight,32.5);
  assert.equal(restored.account.active_routine_id,restored.sections.routines[0].id);
  assert.notEqual(restored.account.active_routine_id,routine);
  await assert.rejects(restore(backup),/empty account/);
  await db.exec('rollback to archive');
  await db.exec('delete from body_readings; delete from workout_history; savepoint deleted');
  await assert.rejects(delivery('reading',reading),/reading was deleted/);
  await db.exec('rollback to deleted');
  await assert.rejects(delivery('finish',offlineWorkout),/Session was cancelled/);
  await db.exec('rollback to deleted');
  await assert.rejects(delivery('reading',reading,'c'.repeat(64)),/Reconnect this device/);
  await db.exec(`rollback to deleted; set local request.jwt.claim.sub = '${id}';
    select delivery_key('${token}',true); set local request.jwt.claim.sub = ''; set local role anon;`);
  await assert.rejects(delivery('reading',reading),/Reconnect this device/);
  await db.exec('rollback');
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
  // A weighted carry records its load and distance, and remembers which variation it was.
  const saved = async rows => (await sql(`select save_template_exercises('${push}','${JSON.stringify(rows)}') r`)).r;
  const [walk] = await saved([{name:'Farmer carry',exercise_type:'time',target_sets:1,target_minutes:0,target_seconds:30,current_weight:32,catalog_key:'farmer-carry|equipment=kettlebell',setup_label:' Blue bells '}]);
  assert.deepEqual([walk.current_weight,walk.catalog_key,walk.setup_label],[32,'farmer-carry|equipment=kettlebell','Blue bells']);
  const [older] = await saved([{id:walk.id,name:'Farmer carry',exercise_type:'time',target_sets:1,target_minutes:0,target_seconds:30}]);
  assert.deepEqual([older.current_weight,older.catalog_key,older.setup_label],[32,'farmer-carry|equipment=kettlebell','Blue bells'],'an older app keeps what it does not know');
  assert.equal((await saved([{id:walk.id,name:'Farmer carry',exercise_type:'time',target_sets:1,target_seconds:30,catalog_key:'Bad key; drop'}]))[0].catalog_key,null);
  const carry = async (day,seconds,detail,extra={}) => (await sql(`select complete_workout_session(current_date-${day},'${push}','Push',60,'{}','{"${walk.id}-0":${seconds}}','${JSON.stringify([
    {id:walk.id,name:'Farmer carry',exercise_type:'time',target_sets:1,target_seconds:30,current_weight:32,increment:0,catalog_key:'farmer-carry',set_details:{0:detail},...extra}])}') r`)).r.workout;
  let lap = (await carry(12,30,{distance:40})).workout_snapshot.exercises[0];
  assert.deepEqual([lap.catalog_key,lap.weight_before,lap.sets[0].weight,lap.sets[0].distance],['farmer-carry',32,32,40]);
  lap = (await carry(11,25,{distance:50,weight:36})).workout_snapshot.exercises[0];
  assert.deepEqual(lap.sets[0].prs,['weight','distance']);
  row = await sql(`select * from amend_workout_log(current_date-11,'${JSON.stringify({[walk.id]:{sets:[{seconds_completed:25,weight:36,distance:30}]}})}')`);
  assert.deepEqual([row.workout_snapshot.exercises[0].sets[0].weight,row.workout_snapshot.exercises[0].sets[0].distance,row.workout_snapshot.exercises[0].sets[0].prs],[36,30,['weight']]);
  assert.equal((await sql(`select best_distance from exercise_personal_bests where exercise_id='${walk.id}'`)).best_distance,40);
  await assert.rejects(carry(10,25,{distance:9000000}),/Invalid distance/);
  await assert.rejects(carry(10,25,{},{catalog_key:'No good'}),/Invalid exercise/);
  await sql('select delete_workout_log(current_date-11)');
  await sql('select delete_workout_log(current_date-12)');
  // Help from a machine counts backwards: less of it is the record and the next step.
  const [chin] = await saved([{name:'Assisted chin-up',exercise_type:'reps',target_sets:2,target_reps:8,increment:5,catalog_key:'chin-up|equipment=machine'}]);
  assert.equal(chin.current_weight,null);
  const help = async (day,kg,reps,extra={}) => {
    const current = (await sql(`select current_weight w from exercises where id='${chin.id}'`)).w;
    const w = (await sql(`select complete_workout_session(current_date-${day},'${push}','Push',60,'${JSON.stringify(Object.fromEntries(reps.map((n,i)=>[chin.id+'-'+i,n])))}','{}','${JSON.stringify([
      {id:chin.id,name:'Assisted chin-up',exercise_type:'reps',target_sets:2,target_reps:8,current_weight:current,increment:5,set_details:Object.fromEntries(reps.map((_,i)=>[i,{weight:kg}])),...extra}])}') r`)).r.workout;
    return {prs:w.workout_snapshot.exercises[0].prs, key:w.workout_snapshot.exercises[0].catalog_key, perfect:w.is_perfect_day, volume:w.performance_snapshot.total_volume_kg,
      next:(await sql(`select current_weight w from exercises where id='${chin.id}'`)).w};
  };
  const least = () => sql(`select best_weight,best_reps,best_e1rm from exercise_personal_bests where exercise_id='${chin.id}'`);
  assert.deepEqual(await help(9,40,[8,7]),{prs:undefined,key:'chin-up|equipment=machine',perfect:false,volume:0,next:null},'a first session is a baseline, and unknown help stays unknown');
  assert.deepEqual(await help(8,40,[8,8]),{prs:undefined,key:'chin-up|equipment=machine',perfect:true,volume:0,next:35});
  assert.deepEqual((await help(7,50,[12,12])),{prs:undefined,key:'chin-up|equipment=machine',perfect:false,volume:0,next:35},'more help is no record and misses the target');
  assert.deepEqual((await help(6,35,[8,8])),{prs:['weight'],key:'chin-up|equipment=machine',perfect:true,volume:0,next:30},'less help is a record');
  assert.deepEqual((await help(5,35,[9,8])).prs,['reps']);
  assert.deepEqual(await least(),{best_weight:35,best_reps:9,best_e1rm:0});
  row = await sql(`select * from amend_workout_log(current_date-5,'${JSON.stringify({[chin.id]:{sets:[{reps_completed:5,weight:20},{reps_completed:8,weight:60}]}})}')`);
  assert.deepEqual(row.workout_snapshot.exercises[0].sets.map(s=>s.prs),[['weight'],undefined]);
  assert.equal(row.performance_snapshot.total_volume_kg,0);
  assert.deepEqual(await least(),{best_weight:20,best_reps:5,best_e1rm:0});
  // The variation decides. Turning it into a weighted chin-up starts its records again, and back restores them.
  await sql(`update exercises set catalog_key='chin-up' where id='${chin.id}'`);
  assert.equal(await least(),undefined);
  await sql(`update exercises set catalog_key='chin-up|equipment=machine' where id='${chin.id}'`);
  assert.deepEqual(await least(),{best_weight:20,best_reps:5,best_e1rm:0});
  for (const day of [5,6,7,8,9]) await sql(`select delete_workout_log(current_date-${day})`);
  await sql(`update templates set exercise_ids='{${bench}}' where id='${push}'`);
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
  await db.exec('reset role');
  await apiChecks(id, tpl, bench);
  console.log('Database checks passed');
} catch(e) {console.error(e.message, e.where, e.position, e.detail);process.exitCode=1}
finally {await db.close()}


/** Keys, the change feed, webhooks and every action behind /api/v2. */
async function apiChecks(id, tpl, bench) {
  const as = role => db.exec('reset role; set role '+role);
  // Stand-in for pg_net: remembers requests, answers when told to.
  await db.exec(`create schema net; create table net._http_response(id bigint primary key, status_code int, error_msg text, timed_out bool);
    create table net.sent(id bigserial primary key, url text, body jsonb, headers jsonb);
    create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 1000)
      returns bigint language sql as 'insert into net.sent(url,body,headers) values ($1,$2,$4) returning id'`);
  await as('authenticated');
  const make = async (write, extra='') => (await sql(`select create_api_key('Script',${write},'Europe/Berlin'${extra}) k`)).k;
  const read = await make(false), write = await make(true);
  assert.match(read.key,/^lt_[0-9a-f]{64}$/);
  assert.equal(read.key_hash,undefined);
  assert.equal(read.hint,read.key.slice(-4));
  await assert.rejects(sql('select key_hash from api_keys'),/permission denied/);
  await assert.rejects(sql('select * from api_events'),/permission denied/);
  await assert.rejects(sql(`insert into api_keys(user_id,name,hint,key_hash) values ('${id}','x','x','x')`),/permission denied/);
  assert.equal((await sql('select count(id)::int n from api_keys')).n,2);
  // From here on nobody is signed in. Only the key says who is asking.
  await db.exec(`set request.jwt.claim.sub = ''`);
  await as('anon');
  const call = async (action,args={},key=write.key) => (await db.query('select api($1,$2,$3) r',[action,JSON.stringify(args),key])).rows[0].r;
  const refused = async (code,...args) => assert.rejects(call(...args),e=>{assert.equal(e.code,code,e.message);return true;});
  await assert.rejects(sql(`select api_put_workout('${id}','{}')`),/permission denied/);
  await assert.rejects(sql(`select emit_api_event('${id}','x','{}',false)`),/permission denied/);
  await refused('PT401','account',{},null);
  await refused('PT401','account',{},'lt_nope');
  await refused('PT403','put_workout',{},read.key);
  await refused('PT403','delete_routine',{id:tpl},read.key);
  await refused('PT404','mystery');
  const me = await call('account',{},read.key);
  assert.equal(me.data.username,'lifter');
  assert.equal(me.key.time_zone,'Europe/Berlin');
  assert.equal((await call('exercises',{},read.key)).data.some(e=>e.id===bench),true);

  const hook = (await call('create_webhook',{url:'https://example.com/hook',events:['workout.completed']})).data;
  assert.match(hook.secret,/^whsec_/);
  for (const url of ['http://example.com','https://127.0.0.1/x','https://localhost/x','https://db.internal/x','https://user@example.com/x','https://example.com:8443/','https://[::1]/'])
    await refused('PT422','create_webhook',{url});
  const chat = (await call('create_webhook',{url:'https://discord.com/api/webhooks/1/abc'})).data;
  const press = crypto.randomUUID();
  const day = (await sql("select (current_date-4)::text d")).d;
  const put = (over={}) => call('put_workout',{date:day,mode:'create',name:'Push',duration_seconds:1800,notes:'Quick',request:'r1',
    new_exercises:[{id:press,name:'Dip',exercise_type:'reps',target_sets:2,target_reps:8,current_weight:10}],
    exercises:[{exercise_id:press,name:'Dip',exercise_type:'reps',target_sets:2,target_reps:8,weight_before:10,sets:[{reps_completed:8,weight:10},{reps_completed:9,weight:10,rir:1}]}],...over});
  const saved = (await put()).data;
  assert.equal(saved.replayed,false);
  assert.equal(saved.workout.performance_snapshot.total_volume_kg,170);
  assert.equal(saved.workout.workout_snapshot.amended,undefined);
  assert.equal((await put()).data.replayed,true,'the same request twice is one workout');
  await refused('PT409','put_workout',{date:day,mode:'create',request:'r2',exercises:[]});
  await assert.rejects(put({mode:'replace',request:'r3',new_exercises:[],exercises:[{exercise_id:crypto.randomUUID(),sets:[]}]}),/Exercise not found/);
  await assert.rejects(put({mode:'replace',request:'r3',new_exercises:[],expected:'2020-01-01'}),/changed while/);
  const best = async () => (await call('bests')).data.find(row=>row.exercise_id===press);
  assert.equal((await best()).best_reps,9);
  const again = (await put({mode:'replace',request:'r3',new_exercises:[],exercises:[{exercise_id:press,name:'Dip',exercise_type:'reps',target_sets:1,weight_before:10,sets:[{reps_completed:5,weight:12.5}]}]})).data;
  assert.equal(again.workout.performance_snapshot.total_sets,1);
  assert.deepEqual([(await best()).best_weight,(await best()).best_reps],[12.5,5],'records follow the correction');
  const feed = (await call('events',{after:0})).data.filter(e=>e.data.date===day);
  assert.deepEqual(feed.map(e=>e.type),['workout.completed','workout.updated']);
  assert.match(feed[0].message,/^Push done: 2 sets, 170 kg in 30 min/);

  await as('postgres');
  const sent = async url => (await db.query('select * from net.sent where url=$1 order by id',[url])).rows;
  let posts = await sent(hook.url);
  assert.equal(posts.length,1);
  assert.equal(posts[0].body.data.date,day);
  const h = posts[0].headers;
  const { createHmac } = await import('node:crypto');
  const text = (await sql(`select body::text t from net.sent where id=${posts[0].id}`)).t;
  assert.equal(h['webhook-signature'],'v1,'+createHmac('sha256',Buffer.from(hook.secret.slice(6),'base64'))
    .update(`${h['webhook-id']}.${h['webhook-timestamp']}.${text}`).digest('base64'),'signature follows the Standard Webhooks scheme');
  assert.deepEqual(Object.keys((await sent(chat.url))[0].body),['content']);
  // A failure is retried later, a success settles it.
  await db.exec(`insert into net._http_response values (${posts[0].id},500,null,false); select deliver_webhooks();`);
  assert.equal((await sent(hook.url)).length,1,'waits before trying again');
  assert.equal((await sql(`select last_status from api_webhooks where id='${hook.id}'`)).last_status,500);
  await db.exec(`update api_deliveries set next_at=now(); select deliver_webhooks();`);
  posts = await sent(hook.url);
  assert.equal(posts.length,2);
  await db.exec(`insert into net._http_response values (${posts[1].id},204,null,false); select deliver_webhooks();`);
  assert.equal((await sql(`select count(*)::int n from api_deliveries where webhook_id='${hook.id}'`)).n,0);
  assert.equal((await sql(`select last_status from api_webhooks where id='${hook.id}'`)).last_status,204);
  await as('anon');
  assert.equal((await call('test_webhook',{id:hook.id})).data.sent,true);
  await call('delete_webhook',{id:hook.id});
  assert.equal((await call('webhooks')).data.length,1);
  assert.equal((await call('webhooks')).data[0].secret,undefined,'the secret is shown once');

  assert.equal((await call('workouts',{statuses:[0],exercise:'dip'})).data.length,1);
  assert.equal((await call('workouts',{statuses:[0],updated_since:'2999-01-01'})).data.length,0);
  const pages = (await call('workouts',{limit:1,ascending:true})).data;
  assert.equal((await call('workouts',{limit:1,ascending:true,after:pages[0].workout_date})).data[0].workout_date>pages[0].workout_date,true);
  assert.equal((await call('save_exercise',{id:press,current_weight:20,increment:1})).data.current_weight,20);
  await refused('PT422','save_exercise',{id:press,current_weight:900});
  await refused('PT404','save_exercise',{id:crypto.randomUUID(),current_weight:9});
  const lb = (await call('save_reading',{weight_kg:80.5})).data;
  assert.equal((await call('readings')).data[0].id,lb.id);
  await call('delete_reading',{id:lb.id});
  await call('log_metric',{metric:'WATER',unit:'L',date:day,value:2});
  await call('log_metric',{metric:'water',date:day,value:3});
  const [water] = (await call('metrics')).data;
  assert.deepEqual([water.name,water.unit,water.latest.value],['WATER','L',3]);
  assert.equal((await call('metric_logs',{metric_id:water.id})).data.length,1);
  const plan = crypto.randomUUID(), wid = crypto.randomUUID(), sid = crypto.randomUUID();
  await call('create_routine',{id:plan,name:'Bot plan',mode:'weekly',activate:true,anchor:day,exercises:[{id:sid,name:'Squat',exercise_type:'reps',target_sets:3,target_reps:5,rest_minutes:2,rest_seconds:0,increment:2.5}],
    templates:[{id:wid,name:'Legs',color:1,icon:1,display_order:0,exercise_ids:[sid],exercise_overrides:{},superset_with_next:[]}],days:[null,wid,null,null,wid,null,null]});
  const active = (await call('routines',{active:true})).data;
  assert.deepEqual([active.routines.length,active.routines[0].name,active.templates.length,active.exercises.length,active.schedule.filter(d=>d.template_id===wid).length],[1,'Bot plan',1,1,2]);
  await call('delete_routine',{id:plan});
  await call('delete_workout',{date:day});
  assert.equal(await best(),undefined);
  await refused('PT404','delete_workout',{date:day});
  await call('delete_exercise',{id:press});

  // Another account sees none of it, with or without the ids.
  await as('postgres');
  const other = (await sql(`insert into auth.users(email,encrypted_password,raw_user_meta_data) values ('lt_other@example.com','hash','{"username":"other"}') returning id`)).id;
  await db.exec(`set request.jwt.claim.sub='${other}'`);
  await as('authenticated');
  assert.equal((await sql('select count(id)::int n from api_keys')).n,0);
  const theirs = (await make(true)).key;
  await db.exec(`set request.jwt.claim.sub=''`);
  await as('anon');
  for (const [action,args] of [['save_exercise',{id:bench,current_weight:1}],['delete_exercise',{id:bench}],['delete_webhook',{id:chat.id}],['test_webhook',{id:chat.id}]]) await refused('PT404',action,args,theirs);
  assert.deepEqual((await call('workouts',{},theirs)).data,[]);
  assert.deepEqual((await call('events',{after:0},theirs)).data,[]);
  assert.deepEqual((await call('routines',{},theirs)).data.routines,[]);
  await assert.rejects(call('put_workout',{date:day,mode:'create',request:'x',name:'Theft',duration_seconds:60,exercises:[{exercise_id:bench,sets:[]}]},theirs));

  // Activity: sources are compared, never added, and a typed value wins.
  await as('postgres');
  await db.exec(`set request.jwt.claim.sub='${id}'`);
  await as('authenticated');
  const today = (await sql('select current_date::text d')).d;
  const save = (source,days,sessions=[]) => db.query('select save_activity($1,$2,$3) n',[source,JSON.stringify(days),JSON.stringify(sessions)]);
  const dayRow = () => sql(`select * from activity_days where day='${today}'`);
  await db.query('select save_athlete($1)',[JSON.stringify({step_goal:8000})]);
  const phone = (await sql(`select add_activity_device('Phone') d`)).d;
  assert.match(phone.token,/^ld_[0-9a-f]{64}$/);
  await save(phone.id,[{day:today,steps:5000,active_minutes:20,hours:Array(24).fill(0).map((_,i)=>i===9?5000:0)}]);
  await save('tablet',[{day:today,steps:3000,floors:4}]);
  assert.deepEqual([(await dayRow()).steps,(await dayRow()).floors,(await dayRow()).hours[9]],[5000,4,5000]);
  await save(phone.id,[{day:today,steps:-5,distance_m:9e9,resting_hr:3}]);
  assert.equal((await dayRow()).steps,3000);
  await save('manual',[{day:today,steps:100}]);
  await save('manual',[{day:today,sleep_minutes:450}]);
  assert.deepEqual([(await dayRow()).steps,(await dayRow()).sleep_minutes],[100,450]);
  await assert.rejects(save('manual',[{day:'2999-01-01',steps:1}]),/Invalid day/);
  await assert.rejects(save('manual; drop',[]),/Invalid activity/);
  await assert.rejects(db.query(`insert into activity_days(user_id,day,steps) values ('${id}',current_date-9,1)`),/permission denied/);
  await assert.rejects(db.query('select token_hash from activity_devices'),/permission denied/);
  await save('manual',[],[{id:'w1',kind:'walk',started_at:today+'T00:00:00Z',ended_at:today+'T00:30:00Z',steps:3100,source:'phone'}]);
  await save('manual',[],[{id:'w1',kind:'walk',started_at:today+'T00:00:00Z',ended_at:today+'T00:40:00Z',steps:4100,source:'phone'}]);
  assert.deepEqual(await sql('select count(*)::int n, max(steps) steps from activity_sessions'),{n:1,steps:4100});

  // The phone uploads with no session, can do nothing else, and announces the goal once.
  await as('postgres');
  await db.exec(`delete from activity_days; set request.jwt.claim.sub=''`);
  await as('anon');
  const push = (token,days) => db.query('select push_activity($1,$2) r',[token,JSON.stringify(days)]);
  await push(phone.token,[{day:today,steps:8100}]);
  await push(phone.token,[{day:today,steps:8200}]);
  await assert.rejects(push('ld_wrong',[{day:today,steps:1}]),/no longer connected/);
  await assert.rejects(call('account',{},phone.token),/does not exist/);
  await assert.rejects(db.query('select * from activity_days'),/permission denied/);
  await as('postgres');
  assert.equal((await sql(`select steps from activity_days where user_id='${id}'`)).steps,8200);
  assert.equal((await sql(`select count(*)::int n from api_events where type='activity.goal_reached'`)).n,1);

  // Check-ins keep what a later one leaves out. Following a block ends the one before it.
  await db.exec(`set request.jwt.claim.sub='${id}'`);
  await as('authenticated');
  const check = (entry) => db.query('select save_check_in($1) r',[JSON.stringify(entry)]).then(r=>r.rows[0].r);
  await check({day:today,energy:4,sleep_hours:7.5,sore:{4:3}});
  assert.deepEqual((({energy,stress,sleep_hours,sore})=>({energy,stress,sleep_hours,sore}))(await check({day:today,stress:2})),{energy:4,stress:2,sleep_hours:7.5,sore:{4:3}});
  await assert.rejects(check({day:today,energy:9}),/allowed range/);
  const block = (entry) => db.query('select save_training_block($1) r',[JSON.stringify({name:'Block',goal:'strength',model:'linear',starts_on:today,weeks:[{n:1}],...entry})]).then(r=>r.rows[0].r);
  const first = await block({}), second = await block({name:'Next'});
  assert.equal((await sql(`select status from training_blocks where id='${first.id}'`)).status,'stopped');
  assert.equal((await block({id:second.id,name:'Renamed'})).id,second.id);
  await assert.rejects(block({weeks:[]}),/not valid/);
  await assert.rejects(block({routine_id:'00000000-0000-0000-0000-000000000000'}),/Routine not found/);
  await as('postgres');
  await db.exec(`set request.jwt.claim.sub='${other}'`);
  await as('authenticated');
  assert.equal((await sql('select (select count(*) from activity_days)::int+(select count(*) from check_ins)::int+(select count(*) from training_blocks)::int+(select count(id) from activity_devices)::int n')).n,0);
  await assert.rejects(block({id:second.id}),/Block not found/);

  // A block's targets for the day are used, logged and left out of the saved exercise.
  await as('postgres');
  await db.exec(`set request.jwt.claim.sub='${id}'`);
  const heldLift = (await sql(`insert into exercises(user_id,name,exercise_type,current_weight,target_sets,target_reps,increment) values ('${id}','Held squat','reps',100,3,5,2.5) returning id`)).id;
  const heldRoutine = (await sql(`insert into routines(user_id,name) values ('${id}','Held') returning id`)).id;
  const heldDay = (await sql(`insert into templates(routine_id,name,exercise_ids) values ('${heldRoutine}','Held','{${heldLift}}') returning id`)).id;
  const heldLog = (await db.query(`select complete_workout_session(current_date-40,$1,'Held',600,$2,'{}',$3) r`,[heldDay,JSON.stringify({[heldLift+'-0']:5,[heldLift+'-1']:5}),
    JSON.stringify([{id:heldLift,name:'Held squat',exercise_type:'reps',target_sets:2,target_reps:5,current_weight:80,increment:2.5,hold:true,target_rir:4,block:{id:second.id,week:4,phase:'deload'}}])])).rows[0].r;
  assert.equal((await sql(`select current_weight from exercises where id='${heldLift}'`)).current_weight,100);
  assert.deepEqual(heldLog.updated_exercises,[]);
  assert.equal(heldLog.workout.workout_snapshot.block.phase,'deload');
  assert.deepEqual((({target_rir,hold,weight_after})=>({target_rir,hold,weight_after}))(heldLog.workout.workout_snapshot.exercises[0]),{target_rir:4,hold:true,weight_after:80});

  // Several sessions a day: each has its own draft, record, undo and planned time.
  const D = (await sql('select (current_date-50)::text d')).d;
  const lift = (await sql(`insert into exercises(user_id,name,exercise_type,current_weight,target_sets,target_reps,increment) values ('${id}','Row twice','reps',50,1,5,2.5) returning id`)).id;
  const twice = (await sql(`insert into templates(routine_id,name,exercise_ids) values ('${heldRoutine}','Twice','{${lift}}') returning id`)).id;
  await as('authenticated');
  const plan1 = (entry) => db.query('select save_plan($1) r',[JSON.stringify(entry)]).then(r=>r.rows[0].r);
  const run = await plan1({days:[1,3],activity:'run',start_minute:420,minutes:30});
  assert.equal((await plan1({id:run.id,on_date:D})).days,null,'a single date replaces the weekdays');
  await assert.rejects(plan1({days:[9],activity:'run'}),/not valid/);
  await assert.rejects(plan1({days:[1]}),/not valid/);
  await assert.rejects(plan1({days:[1],template_id:crypto.randomUUID()}),/Workout not found/);
  await plan1({on_date:D,main:true,template_id:twice}); await plan1({on_date:D,main:true,template_id:heldDay});
  assert.equal((await sql(`select count(*)::int n from planned_sessions where main and on_date='${D}'`)).n,1,'one answer a day');
  const train = (no,kg,start) => db.query(`select complete_workout_session($1,$2,'Twice',600,$3,'{}',$4,$5) r`,[D,twice,JSON.stringify({[lift+'-0']:5}),
    JSON.stringify([{id:lift,name:'Row twice',exercise_type:'reps',target_sets:1,target_reps:5,current_weight:kg,increment:2.5,session_started_at:start,start:{planned:1080,at:1095,plan_id:run.id}}]),no]).then(r=>r.rows[0].r.workout);
  const am = await train(1,50,1000);
  await db.query(`select save_workout_progress($1,$2,'Twice','{"started_at":3000,"revision":1,"start":{"planned":1200,"at":1190}}',2)`,[D,twice]);
  await db.query('select cancel_workout_draft($1,3000,2)',[D]);
  await assert.rejects(train(2,52.5,2900),/cancelled/);
  const pm = await train(2,52.5,4000);
  assert.deepEqual([am.session_no,pm.session_no,pm.planned_minute,pm.started_minute,pm.plan_id,pm.performance_snapshot.pr_count,pm.performance_snapshot.started_at],[1,2,1080,1095,run.id,1,4000]);
  await assert.rejects(train(2,60,5000),/different log/);
  const weight = async () => (await sql(`select current_weight w from exercises where id='${lift}'`)).w;
  assert.equal(await weight(),55);
  await db.query('select delete_workout_log($1)',[D]);
  assert.equal(await weight(),55,'the evening was trained on the new load');
  await db.query('select delete_workout_log($1,2)',[D]);
  assert.equal(await weight(),52.5);
  await db.query(`select skip_workout_log($1,$2,'Twice',2)`,[D,twice]);
  assert.equal((await db.query('select (rate_workout($1,2,$2)).effort e',[D,'{"effort":7}'])).rows[0].e,7);

  // Nights: typed beats measured beats guessed, and phone use is kept beside them.
  await save('phone-a',[{day:today,sleep_minutes:500,night:{from:-60,to:440,kind:'guess',sure:0.8},phone:{screen:200,pickups:60,late:20}}]);
  await save('watch',[{day:today,sleep_minutes:409}]);
  assert.deepEqual([(await dayRow()).sleep_minutes,(await dayRow()).night],[409,null]);
  await save('ring',[{day:today,sleep_minutes:430,night:{from:-30,to:420,awake:20,kind:'measured'}}]);
  assert.deepEqual([(await dayRow()).sleep_minutes,(await dayRow()).night.from,(await dayRow()).phone.pickups],[430,-30,60]);
  await save('manual',[{day:today,sleep_minutes:400,night:{from:0,to:400,kind:'typed'}}]);
  assert.deepEqual([(await dayRow()).sleep_minutes,(await dayRow()).night.kind],[400,'typed']);
  await save('manual',[{day:today,sleep_minutes:370}]);
  assert.deepEqual([(await dayRow()).sleep_minutes,(await dayRow()).night],[370,null]);
  assert.deepEqual((await check({day:today,tags:['Travel','travel ','alcohol'],bed_minute:-20})).tags,['alcohol','travel']);
  await sql(`insert into user_state(key,value) values ('program-draft','{"a":1}') on conflict (user_id,key) do update set value=excluded.value returning key`);
  await as('postgres');
  await db.exec(`set request.jwt.claim.sub='${other}'`);
  await as('authenticated');
  assert.equal((await sql('select (select count(*) from planned_sessions)::int+(select count(*) from user_state)::int n')).n,0);
  await assert.rejects(plan1({id:run.id,minutes:5}),/not found/);

  // Set times, pain, fun and small daily numbers are kept, and survive a correction.
  await as('postgres');
  await db.exec(`set request.jwt.claim.sub='${id}'`);
  await as('authenticated');
  const E = (await sql('select (current_date-60)::text d')).d;
  const timedSets = (await db.query(`select complete_workout_session($1,$2,'Twice',600,$3,'{}',$4) r`,[E,twice,JSON.stringify({[lift+'-0']:5,[lift+'-1']:4}),
    JSON.stringify([{id:lift,name:'Row twice',exercise_type:'reps',target_sets:2,target_reps:5,current_weight:40,increment:0,set_count:3,session_started_at:9000,pain:{level:3,joint:'sho'},set_details:{0:{at:95.4,rir:2},1:{at:260,weight:42.5},2:{at:400}}}])])).rows[0].r.workout;
  const lifted = (log) => log.workout_snapshot.exercises[0];
  assert.deepEqual([lifted(timedSets).sets.map(s=>s.at??null),lifted(timedSets).pain],[[95,260,null],{level:3,joint:'sho'}],'an empty set has no time');
  const fixed = (await db.query('select to_jsonb(w) r from amend_workout_log($1,$2,null) w',[E,JSON.stringify({[lift]:{sets:[{reps_completed:6},{reps_completed:4,weight:42.5}],pain:null}})])).rows[0].r;
  assert.deepEqual([lifted(fixed).sets.length,lifted(fixed).pain??null],[2,null]);
  const kept = (await db.query('select to_jsonb(w) r from amend_workout_log($1,$2,null) w',[E,JSON.stringify({[lift]:{sets:[{reps_completed:6,at:95},{reps_completed:5,weight:42.5}]}})])).rows[0].r;
  assert.equal(lifted(kept).sets[0].at,95);
  assert.equal(lifted((await db.query('select to_jsonb(w) r from amend_workout_log($1,$2,null) w',[E,JSON.stringify({[lift]:{sets:[{reps_completed:7},{reps_completed:5,weight:42.5}]}})])).rows[0].r).sets[0].at,95,'a correction leaves the time alone');
  assert.equal((await db.query('select (rate_workout($1,1,$2)).enjoyment e',[E,'{"enjoyment":4}'])).rows[0].e,4);
  assert.deepEqual((await check({day:today,marks:{motivation:4,caffeine_mg:180,'Bad Key':3,far:-1}})).marks,{motivation:4,caffeine_mg:180});
  assert.deepEqual((await check({day:today,marks:{motivation:null,drinks:2}})).marks,{caffeine_mg:180,drinks:2});
  assert.deepEqual((await check({day:today,energy:3})).marks,{caffeine_mg:180,drinks:2},'left alone');

  // The compact history says the same as the rows, and later answers carry only what changed.
  await as('postgres');
  await db.exec(`delete from workout_history where user_id='${id}' and workout_status=3`);
  await as('authenticated');
  const tidyLog = (row) => { const { requests, submission, ...snapshot } = row.workout_snapshot ?? {}; const sets = (e) => Array.isArray(e.sets) ? { sets: e.sets.map(({is_pr,prs,...s})=>Object.fromEntries(Object.entries({...s,...(prs?.length?{prs,is_pr:true}:{})}).filter(([,v])=>v!=null).sort())) } : {};
    const bare = (o) => Object.fromEntries(Object.entries(o).filter(([,v])=>v!=null).sort()); return JSON.parse(JSON.stringify([row.workout_date,row.session_no,row.workout_status,row.is_skipped,row.is_perfect_day,row.template_id,row.template_name_snapshot,row.duration_seconds,row.planned_minute,row.started_minute,row.plan_id,row.effort==null?null:Number(row.effort),row.enjoyment,
      bare({...snapshot,...(snapshot.exercises?{exercises:snapshot.exercises.map(e=>bare({...e,...sets(e)}))}:{})})])); };
  const plain = (await db.query('select to_jsonb(w)-$1::text r from workout_history w order by workout_date desc, session_no desc',['performance_snapshot'])).rows.map(r=>r.r);
  const packed = async (...args) => (await db.query('select training_log($1,$2,$3) r',[args[0]??null,args[1]??null,args[2]??500])).rows[0].r;
  const everything = await packed();
  assert.equal(everything.count,plain.length);
  assert.ok(plain.length>=5);
  assert.deepEqual(unpackLogs(everything).map(tidyLog),plain.map(tidyLog));
  assert.ok(everything.rows.some(r=>r[14]?.some(e=>typeof e[1]==='string'&&/\+95/.test(e[1]))),'sets travel as text');
  assert.ok(JSON.stringify(everything).length<JSON.stringify(plain).length/2);
  const later = await packed(null,plain[1].workout_date+(plain[1].session_no>1?'.'+plain[1].session_no:''),2);
  assert.deepEqual(unpackLogs(later).map(tidyLog),plain.slice(2,4).map(tidyLog));
  const future = new Date(Date.now()+3_600_000).toISOString();
  assert.deepEqual([(await packed(future)).rows.length,(await packed(future)).count],[0,plain.length]);
  await as('postgres');
  await db.exec(`set request.jwt.claim.sub='${other}'`);
  await as('authenticated');
  assert.notEqual((await packed()).count,plain.length);

  // Old days give up what each phone said but keep the answer, and a late upload does not lower it.
  await as('postgres');
  await db.exec(`set request.jwt.claim.sub='${id}'`);
  const old = (await sql('select (current_date-200)::text d')).d;
  await as('authenticated');
  await save('phone-a',[{day:old,steps:9000,sleep_minutes:430}]);
  const stamp = async () => (await sql(`select updated_at::text u from activity_days where day='${old}'`)).u;
  const before = await stamp();
  await save('phone-a',[{day:old,steps:9000,sleep_minutes:430}]);
  assert.equal(await stamp(),before,'the same day again writes nothing');
  await assert.rejects(db.query('select tidy_database()'),/permission denied/);
  await as('postgres');
  assert.ok((await sql('select tidy_database() t')).t.readings>=1);
  await as('authenticated');
  await save('phone-b',[{day:old,steps:300}]);
  assert.deepEqual((({steps,sleep_minutes})=>({steps,sleep_minutes}))(await sql(`select steps,sleep_minutes from activity_days where day='${old}'`)),{steps:9000,sleep_minutes:430});

  // News is written down only for people with a key or a webhook to read it.
  await as('postgres');
  const heard = async () => (await sql('select count(*)::int n from api_events')).n, silent = await heard();
  await db.exec(`select emit_api_event('${id}','workout.finished','{}'::jsonb,false,null)`);
  assert.equal(await heard(),silent+1);
  await db.exec(`begin; delete from api_webhooks; delete from api_keys; select emit_api_event('${id}','workout.finished','{}'::jsonb,false,null)`);
  assert.equal(await heard(),silent+1);
  await db.exec('rollback');

  // Limits, expiry, deletion.
  await as('postgres');
  await db.exec(`update api_keys set window_calls=300, window_started_at=now() where hint='${read.hint}'`);
  await as('anon');
  await refused('PT429','account',{},read.key);
  await as('postgres');
  await db.exec(`update api_keys set window_calls=0, expires_at=now()-interval '1 day' where hint='${read.hint}'`);
  await as('anon');
  await refused('PT401','account',{},read.key);
  await as('postgres');
  await db.exec(`set request.jwt.claim.sub='${id}'; insert into body_readings(user_id,measured_at,weight_kg) values ('${id}',now(),80)`);
  await db.exec(`delete from auth.users where id='${id}'`);
  assert.equal((await sql(`select count(*)::int n from api_events where user_id='${id}'`)).n,0);
  assert.equal((await sql(`select count(*)::int n from api_keys where user_id='${id}'`)).n,0);
  assert.equal((await sql(`select (select count(*) from activity_days where user_id='${id}')::int + (select count(*) from training_blocks where user_id='${id}')::int + (select count(*) from activity_devices where user_id='${id}')::int n`)).n,0);
}
