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
  const setup = await readFile('supabase/setup.sql','utf8');
  const migration = await readFile('supabase/migrations/20261214000000_training_and_profiles.sql','utf8');
  await db.exec(setup);
  // Exercise the incremental migration too, with an existing app schema.
  await db.exec('drop table public.profile_shares cascade;');
  await db.exec(migration);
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
