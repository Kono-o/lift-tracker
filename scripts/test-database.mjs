import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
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
  await db.exec('drop table public.profile_shares cascade;');
  await db.exec(migration);
  for (const file of ['20261218000000_session_integrity','20261218010000_program_import',
    '20261225000000_set_detail_and_records','20261226000000_api_access','20261227000000_api_editing']) {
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
}
