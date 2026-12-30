-- Steps and other everyday activity, daily check-ins, training goals and periodized blocks.
-- The app decides what they mean. The database checks, merges and keeps them.
begin;

create or replace function public.app_schema_version()
returns integer language sql immutable set search_path = '' as $$ select 20261230 $$;

-- ---------------------------------------------------------------- who is training, and for what
-- Goal, level, focus, joints to protect, targets and notification choices. The app cleans it on read.
alter table public.profiles add column if not exists training jsonb default '{}'::jsonb not null;
alter table public.profiles drop constraint if exists profiles_training_check,
  add constraint profiles_training_check check (jsonb_typeof(training) = 'object' and octet_length(training::text) <= 8192);

create or replace function public.save_athlete(p_training jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if jsonb_typeof(p_training) is distinct from 'object' or octet_length(p_training::text) > 8192 then
    raise exception 'Invalid training profile' using errcode = 'PT422';
  end if;
  insert into public.profiles as p (user_id, training) values (uid, p_training)
    on conflict (user_id) do update set training = excluded.training, updated_at = now();
  return p_training;
end;
$$;
revoke all on function public.save_athlete(jsonb) from public, anon, authenticated;
grant execute on function public.save_athlete(jsonb) to authenticated;

-- ---------------------------------------------------------------- everyday activity
-- One row per local day. `readings` keeps what each source said; the columns are the answer.
-- Two phones carried together count the same steps, so sources are compared and never added.
create table if not exists public.activity_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  steps integer, distance_m integer, floors integer, active_minutes smallint, vigorous_minutes smallint,
  sleep_minutes smallint, resting_hr smallint, hrv_ms real,
  hours integer[],
  readings jsonb default '{}'::jsonb not null,
  updated_at timestamptz default now() not null,
  primary key (user_id, day)
);
-- Walks and runs found in the step data, and workouts other apps recorded.
create table if not exists public.activity_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (char_length(id) between 1 and 100),
  kind text not null check (kind ~ '^[a-z_]{2,30}$'),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  steps integer check (steps between 0 and 200000),
  distance_m integer check (distance_m between 0 and 1000000),
  source text not null check (char_length(source) between 1 and 60),
  primary key (user_id, id),
  check (ended_at > started_at and ended_at <= started_at + interval '2 days')
);
create index if not exists activity_sessions_user_start_idx on public.activity_sessions (user_id, started_at);
-- A phone's own credential. All it can do is add activity, so it is safe to keep in the background job.
create table if not exists public.activity_devices (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  token_hash bytea not null unique,
  created_at timestamptz default now() not null,
  last_seen_at timestamptz,
  window_started_at timestamptz default now() not null,
  window_calls integer default 0 not null
);
create index if not exists activity_devices_user_id_idx on public.activity_devices (user_id);

-- ---------------------------------------------------------------- how the day feels
create table if not exists public.check_ins (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  sleep_hours numeric(3,1) check (sleep_hours between 0 and 24),
  sleep_quality smallint check (sleep_quality between 1 and 5),
  energy smallint check (energy between 1 and 5),
  stress smallint check (stress between 1 and 5),
  soreness smallint check (soreness between 1 and 5),
  -- Muscle id to 1-5, and joint code to 1-5.
  sore jsonb default '{}'::jsonb not null check (jsonb_typeof(sore) = 'object' and octet_length(sore::text) <= 1000),
  pain jsonb default '{}'::jsonb not null check (jsonb_typeof(pain) = 'object' and octet_length(pain::text) <= 1000),
  note text check (char_length(note) <= 1000),
  updated_at timestamptz default now() not null,
  primary key (user_id, day)
);

-- ---------------------------------------------------------------- periodization
-- The routine stays as it is. A block says how each week bends it.
create table if not exists public.training_blocks (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  routine_id uuid references public.routines(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  goal text not null check (goal ~ '^[a-z]{2,20}$'),
  model text not null check (model ~ '^[a-z]{2,20}$'),
  starts_on date not null,
  weeks jsonb not null check (jsonb_typeof(weeks) = 'array' and jsonb_array_length(weeks) between 1 and 52 and octet_length(weeks::text) <= 65536),
  settings jsonb default '{}'::jsonb not null check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 16384),
  status text default 'active' not null check (status in ('active', 'done', 'stopped')),
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create index if not exists training_blocks_routine_id_idx on public.training_blocks (routine_id);
create index if not exists training_blocks_user_start_idx on public.training_blocks (user_id, starts_on);
create unique index if not exists training_blocks_one_active_idx on public.training_blocks (user_id) where (status = 'active');

alter table public.activity_days enable row level security;
alter table public.activity_sessions enable row level security;
alter table public.activity_devices enable row level security;
alter table public.check_ins enable row level security;
alter table public.training_blocks enable row level security;
revoke all on public.activity_days, public.activity_sessions, public.activity_devices, public.check_ins, public.training_blocks from public, anon, authenticated;
grant all on public.activity_days, public.activity_sessions, public.activity_devices, public.check_ins, public.training_blocks to service_role;
-- Writes go through the functions below, which check and merge.
grant select, delete on public.activity_days, public.activity_sessions, public.check_ins, public.training_blocks to authenticated;
grant select (id, user_id, name, created_at, last_seen_at), delete on public.activity_devices to authenticated;
do $$
declare t text;
begin
  foreach t in array array['activity_days', 'activity_sessions', 'activity_devices', 'check_ins', 'training_blocks'] loop
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_own', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
  end loop;
end;
$$;

/* A number inside a sane range, or nothing. A broken sensor must not poison a day. */
create or replace function public.sane(p_value jsonb, p_min numeric, p_max numeric)
returns numeric language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_value) = 'number' and p_value::text::numeric between p_min and p_max then p_value::text::numeric end
$$;
revoke all on function public.sane(jsonb, numeric, numeric) from public, anon, authenticated;

create or replace function public.merge_activity(p_user uuid, p_source text, p_days jsonb, p_sessions jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  clean jsonb;
  target date;
  row_was public.activity_days;
  row_now public.activity_days;
  goal int;
  saved int := 0;
begin
  if p_source !~ '^[a-z0-9-]{1,40}$' or jsonb_typeof(coalesce(p_days, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_sessions, '[]'::jsonb)) <> 'array'
    or jsonb_array_length(coalesce(p_days, '[]'::jsonb)) > 400 or jsonb_array_length(coalesce(p_sessions, '[]'::jsonb)) > 500 then
    raise exception 'Invalid activity' using errcode = 'PT422';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_user::text), -2);
  select public.sane(p.training->'step_goal', 500, 100000)::int into goal from public.profiles p where p.user_id = p_user;

  for item in select value from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) loop
    if coalesce(item->>'day', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid day' using errcode = 'PT422'; end if;
    target := (item->>'day')::date;
    if target < date '2000-01-01' or target > current_date + 1 then raise exception 'Invalid day' using errcode = 'PT422'; end if;
    clean := jsonb_strip_nulls(jsonb_build_object(
      'steps', round(public.sane(item->'steps', 0, 200000)), 'distance_m', round(public.sane(item->'distance_m', 0, 1000000)), 'floors', round(public.sane(item->'floors', 0, 2000)),
      'active_minutes', round(public.sane(item->'active_minutes', 0, 1440)), 'vigorous_minutes', round(public.sane(item->'vigorous_minutes', 0, 1440)),
      'sleep_minutes', round(public.sane(item->'sleep_minutes', 0, 1440)), 'resting_hr', round(public.sane(item->'resting_hr', 25, 150)), 'hrv_ms', round(public.sane(item->'hrv_ms', 1, 400), 1),
      'hours', case when jsonb_typeof(item->'hours') = 'array' and jsonb_array_length(item->'hours') = 24
        and not exists (select 1 from jsonb_array_elements(item->'hours') h where public.sane(h, 0, 60000) is null)
        then (select jsonb_agg(round(public.sane(h, 0, 60000)) order by n) from jsonb_array_elements(item->'hours') with ordinality x(h, n)) end));
    select * into row_was from public.activity_days d where d.user_id = p_user and d.day = target;
    -- A source that has nothing more to say about a day is taken out of it.
    if clean = '{}'::jsonb and row_was.day is null then continue; end if;
    insert into public.activity_days as d (user_id, day, readings) values (p_user, target, case when clean = '{}'::jsonb then clean else jsonb_build_object(p_source, clean) end)
      on conflict (user_id, day) do update set
        readings = case when clean = '{}'::jsonb then d.readings - p_source
          -- What a person typed is kept field by field; a device sends its whole day each time.
          when p_source = 'manual' then d.readings || jsonb_build_object('manual', coalesce(d.readings->'manual', '{}'::jsonb) || clean)
          else d.readings || jsonb_build_object(p_source, clean) end, updated_at = now();
    update public.activity_days d set
        steps = r.steps, distance_m = r.distance_m, floors = r.floors, active_minutes = r.active_minutes, vigorous_minutes = r.vigorous_minutes,
        sleep_minutes = r.sleep_minutes, resting_hr = r.resting_hr, hrv_ms = r.hrv_ms, hours = r.hours
      from (select
          coalesce(max((v->>'steps')::int) filter (where k = 'manual'), max((v->>'steps')::int)) steps,
          coalesce(max((v->>'distance_m')::int) filter (where k = 'manual'), max((v->>'distance_m')::int)) distance_m,
          coalesce(max((v->>'floors')::int) filter (where k = 'manual'), max((v->>'floors')::int)) floors,
          coalesce(max((v->>'active_minutes')::int) filter (where k = 'manual'), max((v->>'active_minutes')::int)) active_minutes,
          coalesce(max((v->>'vigorous_minutes')::int) filter (where k = 'manual'), max((v->>'vigorous_minutes')::int)) vigorous_minutes,
          coalesce(max((v->>'sleep_minutes')::int) filter (where k = 'manual'), max((v->>'sleep_minutes')::int)) sleep_minutes,
          coalesce(max((v->>'resting_hr')::int) filter (where k = 'manual'), min((v->>'resting_hr')::int)) resting_hr,
          coalesce(max((v->>'hrv_ms')::real) filter (where k = 'manual'), max((v->>'hrv_ms')::real)) hrv_ms,
          (select array(select h::int from jsonb_array_elements_text(b.value->'hours') h) from public.activity_days y, jsonb_each(y.readings) b
            where y.user_id = p_user and y.day = target and b.value ? 'hours' order by (b.value->>'steps')::int desc nulls last limit 1) hours
        from public.activity_days z, jsonb_each(z.readings) e(k, v) where z.user_id = p_user and z.day = target) r
      where d.user_id = p_user and d.day = target returning * into row_now;
    if row_now.readings = '{}'::jsonb then
      delete from public.activity_days d where d.user_id = p_user and d.day = target;
    elsif goal is not null and row_now.steps >= goal and coalesce(row_was.steps, 0) < goal and target >= current_date - 1 then
      perform public.emit_api_event(p_user, 'activity.goal_reached', jsonb_build_object('date', target, 'steps', row_now.steps, 'goal', goal), true);
    end if;
    saved := saved + 1;
  end loop;

  insert into public.activity_sessions as s (user_id, id, kind, started_at, ended_at, steps, distance_m, source)
    select distinct on (x->>'id') p_user, x->>'id', x->>'kind', (x->>'started_at')::timestamptz, (x->>'ended_at')::timestamptz,
        round(public.sane(x->'steps', 0, 200000))::int, round(public.sane(x->'distance_m', 0, 1000000))::int, left(coalesce(nullif(btrim(x->>'source'), ''), p_source), 60)
      from jsonb_array_elements(coalesce(p_sessions, '[]'::jsonb)) x where (x->>'started_at')::timestamptz <= now() + interval '1 day' order by x->>'id'
    on conflict (user_id, id) do update set kind = excluded.kind, started_at = excluded.started_at, ended_at = excluded.ended_at,
      steps = excluded.steps, distance_m = excluded.distance_m, source = excluded.source;
  return saved;
end;
$$;
revoke all on function public.merge_activity(uuid, text, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.save_activity(p_source text, p_days jsonb, p_sessions jsonb default '[]'::jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  return public.merge_activity(auth.uid(), p_source, p_days, p_sessions);
end;
$$;
revoke all on function public.save_activity(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_activity(text, jsonb, jsonb) to authenticated;

create or replace function public.add_activity_device(p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  token text := 'ld_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  made uuid;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  -- A reinstalled app registers again. Keep the list to phones that are still in use.
  delete from public.activity_devices d where d.user_id = uid and d.id in (
    select x.id from public.activity_devices x where x.user_id = uid order by coalesce(x.last_seen_at, x.created_at) desc offset 9);
  insert into public.activity_devices (user_id, name, token_hash) values (uid, left(coalesce(nullif(btrim(p_name), ''), 'Phone'), 60), sha256(convert_to(token, 'UTF8')))
    returning id into made;
  return jsonb_build_object('id', made, 'token', token);
end;
$$;
revoke all on function public.add_activity_device(text) from public, anon, authenticated;
grant execute on function public.add_activity_device(text) to authenticated;

-- The background job has no session to refresh, so it signs in with its own token.
create or replace function public.push_activity(p_token text, p_days jsonb, p_sessions jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  device public.activity_devices;
begin
  update public.activity_devices d set last_seen_at = now(),
      window_calls = case when d.window_started_at < now() - interval '1 hour' then 1 else d.window_calls + 1 end,
      window_started_at = case when d.window_started_at < now() - interval '1 hour' then now() else d.window_started_at end
    where d.token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) returning * into device;
  if not found then raise exception 'This phone is no longer connected' using errcode = 'PT401'; end if;
  if device.window_calls > 60 then raise exception 'Too many requests' using errcode = 'PT429'; end if;
  return jsonb_build_object('saved', public.merge_activity(device.user_id, device.id::text, p_days, p_sessions));
end;
$$;
revoke all on function public.push_activity(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.push_activity(text, jsonb, jsonb) to anon, authenticated;

create or replace function public.write_check_in(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  held public.check_ins;
  saved public.check_ins;
begin
  if (a->>'day')::date > current_date + 1 or (a->>'day')::date < date '2000-01-01' then raise exception 'Invalid day' using errcode = 'PT422'; end if;
  select * into held from public.check_ins c where c.user_id = p_user and c.day = (a->>'day')::date for update;
  if not found then held.sore := '{}'; held.pain := '{}'; end if;
  held := jsonb_populate_record(held, a - array['user_id', 'updated_at']);
  insert into public.check_ins as c (user_id, day, sleep_hours, sleep_quality, energy, stress, soreness, sore, pain, note)
    values (p_user, held.day, held.sleep_hours, held.sleep_quality, held.energy, held.stress, held.soreness, coalesce(held.sore, '{}'), coalesce(held.pain, '{}'), nullif(btrim(held.note), ''))
    on conflict (user_id, day) do update set sleep_hours = excluded.sleep_hours, sleep_quality = excluded.sleep_quality, energy = excluded.energy,
      stress = excluded.stress, soreness = excluded.soreness, sore = excluded.sore, pain = excluded.pain, note = excluded.note, updated_at = now()
    returning * into saved;
  return to_jsonb(saved) - 'user_id';
exception when check_violation then raise exception 'A value is outside the allowed range' using errcode = 'PT422';
end;
$$;
revoke all on function public.write_check_in(uuid, jsonb) from public, anon, authenticated;

create or replace function public.save_check_in(p_entry jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  return public.write_check_in(auth.uid(), p_entry);
end;
$$;
revoke all on function public.save_check_in(jsonb) from public, anon, authenticated;
grant execute on function public.save_check_in(jsonb) to authenticated;

create or replace function public.write_training_block(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  held public.training_blocks;
begin
  if a->>'id' is not null then
    select * into held from public.training_blocks b where b.id = (a->>'id')::uuid and b.user_id = p_user for update;
    if not found then
      if exists (select 1 from public.training_blocks b where b.id = (a->>'id')::uuid) then raise exception 'Block not found' using errcode = 'PT404'; end if;
      held := null;
    end if;
  end if;
  if held.id is null then
    held.id := coalesce((a->>'id')::uuid, gen_random_uuid()); held.settings := '{}'; held.status := 'active'; held.created_at := now();
  end if;
  held := jsonb_populate_record(held, a - array['id', 'user_id', 'created_at', 'updated_at']);
  if held.routine_id is not null and not exists (select 1 from public.routines r where r.id = held.routine_id and (r.user_id = p_user
      or exists (select 1 from public.routine_bookmarks k where k.user_id = p_user and k.routine_id = r.id))) then
    raise exception 'Routine not found' using errcode = 'PT404';
  end if;
  -- Following a new block ends the one before it.
  if held.status = 'active' then
    update public.training_blocks b set status = 'stopped', updated_at = now() where b.user_id = p_user and b.status = 'active' and b.id <> held.id;
  end if;
  insert into public.training_blocks as b (id, user_id, routine_id, name, goal, model, starts_on, weeks, settings, status, created_at)
    values (held.id, p_user, held.routine_id, btrim(held.name), held.goal, held.model, held.starts_on, held.weeks, held.settings, held.status, held.created_at)
    on conflict (id) do update set routine_id = excluded.routine_id, name = excluded.name, goal = excluded.goal, model = excluded.model,
      starts_on = excluded.starts_on, weeks = excluded.weeks, settings = excluded.settings, status = excluded.status, updated_at = now()
    returning * into held;
  return to_jsonb(held) - 'user_id';
exception when check_violation or not_null_violation then raise exception 'The block is not valid' using errcode = 'PT422';
end;
$$;
revoke all on function public.write_training_block(uuid, jsonb) from public, anon, authenticated;

create or replace function public.save_training_block(p_block jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  return public.write_training_block(auth.uid(), p_block);
end;
$$;
revoke all on function public.save_training_block(jsonb) from public, anon, authenticated;
grant execute on function public.save_training_block(jsonb) to authenticated;

-- ---------------------------------------------------------------- the same, for the API
create or replace function public.api_training(p_user uuid, p_action text, a jsonb, p_rows integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  out jsonb;
  forward boolean := coalesce((a->>'ascending')::boolean, false);
  gone text;
begin
  case p_action
  when 'activity' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.day end, x.day desc), '[]'::jsonb) into out from (
      select d.day, to_jsonb(d) - 'user_id' r from public.activity_days d where d.user_id = p_user
        and (a->>'from' is null or d.day >= (a->>'from')::date) and (a->>'to' is null or d.day <= (a->>'to')::date)
        and (a->>'after' is null or case when forward then d.day > (a->>'after')::date else d.day < (a->>'after')::date end)
      order by case when forward then d.day end, d.day desc limit p_rows) x;
  when 'activity_sessions' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.started_at end, x.started_at desc), '[]'::jsonb) into out from (
      select s.started_at, to_jsonb(s) - 'user_id' r from public.activity_sessions s where s.user_id = p_user
        and (a->>'from' is null or s.started_at >= (a->>'from')::timestamptz) and (a->>'to' is null or s.started_at < (a->>'to')::timestamptz)
        and (a->>'after' is null or case when forward then s.started_at > (a->>'after')::timestamptz else s.started_at < (a->>'after')::timestamptz end)
      order by case when forward then s.started_at end, s.started_at desc limit p_rows) x;
  when 'activity_devices' then
    select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'created_at', d.created_at, 'last_seen_at', d.last_seen_at) order by d.created_at), '[]'::jsonb)
      into out from public.activity_devices d where d.user_id = p_user;
  when 'check_ins' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.day end, x.day desc), '[]'::jsonb) into out from (
      select c.day, to_jsonb(c) - 'user_id' r from public.check_ins c where c.user_id = p_user
        and (a->>'from' is null or c.day >= (a->>'from')::date) and (a->>'to' is null or c.day <= (a->>'to')::date)
        and (a->>'after' is null or case when forward then c.day > (a->>'after')::date else c.day < (a->>'after')::date end)
      order by case when forward then c.day end, c.day desc limit p_rows) x;
  when 'blocks' then
    select coalesce(jsonb_agg(to_jsonb(b) - 'user_id' order by b.status = 'active' desc, b.starts_on desc, b.created_at desc), '[]'::jsonb) into out
      from public.training_blocks b where b.user_id = p_user and (a->>'status' is null or b.status = a->>'status');
  when 'save_athlete' then out := public.save_athlete(a->'training');
  when 'save_activity' then out := jsonb_build_object('saved', public.merge_activity(p_user, coalesce(a->>'source', 'manual'), a->'days', a->'sessions'));
  when 'delete_activity' then
    delete from public.activity_days d where d.user_id = p_user and d.day = (a->>'day')::date returning d.day::text into gone;
    if gone is null then raise exception 'No activity on %', a->>'day' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'delete_activity_session' then
    delete from public.activity_sessions s where s.user_id = p_user and s.id = a->>'id' returning s.id into gone;
    if gone is null then raise exception 'Activity not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'delete_activity_device' then
    delete from public.activity_devices d where d.user_id = p_user and d.id = (a->>'id')::uuid returning d.id::text into gone;
    if gone is null then raise exception 'Phone not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'save_check_in' then out := public.write_check_in(p_user, a);
  when 'delete_check_in' then
    delete from public.check_ins c where c.user_id = p_user and c.day = (a->>'day')::date returning c.day::text into gone;
    if gone is null then raise exception 'No check-in on %', a->>'day' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'save_block' then out := public.write_training_block(p_user, a);
  when 'delete_block' then
    delete from public.training_blocks b where b.user_id = p_user and b.id = (a->>'id')::uuid returning b.id::text into gone;
    if gone is null then raise exception 'Block not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  else raise exception 'Unknown action' using errcode = 'PT404';
  end case;
  return out;
end;
$$;
revoke all on function public.api_training(uuid, text, jsonb, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------- existing functions
-- Finishing a workout can now hold the saved load while a block sets today's.
CREATE OR REPLACE FUNCTION public.complete_workout_session(p_workout_date date, p_template_id uuid, p_template_name text, p_duration_seconds integer, p_reps jsonb, p_times jsonb, p_exercises jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  fingerprint text;
  session_start bigint;
  seen_ids uuid[] := '{}';
  ex jsonb;
  ex_id uuid;
  ex_type text;
  target_sets int;
  target_reps int;
  top_reps int;
  target_secs int;
  current_weight real;
  increment_val real;
  best public.exercise_personal_bests;
  has_best boolean;
  s int;
  set_count int;
  key text;
  raw_rep text;
  rep_val int;
  raw_time text;
  time_secs int;
  detail jsonb;
  set_type text;
  set_weight real;
  set_rir int;
  set_e1rm real;
  hits int;
  tops int;
  easiest real;
  lift_key text;
  assisted boolean;
  plan_weight real;
  ex_top_weight real;
  ex_top_reps int;
  ex_e1rm real;
  ex_seconds int;
  ex_distance real;
  set_distance real;
  prs text[];
  set_prs text[];
  success boolean;
  ex_sets jsonb;
  set_el jsonb;
  snap jsonb;
  snap_exercises jsonb := '[]'::jsonb;
  total_volume numeric := 0;
  total_sets int := 0;
  logged_any boolean := false;
  pr_count int := 0;
  all_targets boolean := true;
  next_secs int;
  next_weight real;
  workout_row public.workout_history;
  updated_exercises jsonb := '[]'::jsonb;
  is_owned boolean;
  use_override boolean;
  hold boolean;
  session_note text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  -- Serialize even the first write, when there is no history row to lock yet.
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');

  if jsonb_typeof(p_exercises) is distinct from 'array'
    or jsonb_typeof(p_reps) is distinct from 'object'
    or jsonb_typeof(p_times) is distinct from 'object'
    or pg_column_size(p_exercises) + pg_column_size(p_reps) + pg_column_size(p_times) > 524288 then
    raise exception 'Invalid workout payload';
  end if;
  -- A retry after a lost acknowledgement can have a later elapsed time.
  fingerprint := encode(sha256(convert_to(jsonb_build_array(
    p_template_id, p_reps, p_times, p_exercises #- '{0,session_revision}')::text, 'UTF8')), 'hex');
  select * into workout_row from public.workout_history
    where user_id = uid and workout_date = p_workout_date for update;
  if found and workout_row.workout_status <> 3 then
    if workout_row.workout_status = 0 and workout_row.workout_snapshot->>'submission' = fingerprint then
      return jsonb_build_object('workout', to_jsonb(workout_row), 'updated_exercises', '[]'::jsonb, 'replayed', true);
    end if;
    raise exception 'This day already has a different log. Refresh before continuing.' using errcode = 'PT409';
  end if;
  session_start := (p_exercises->0->>'session_started_at')::bigint;
  session_note := nullif(left(btrim(coalesce(p_exercises->0->>'session_note', '')), 2000), '');
  if exists (select 1 from public.workout_cancellations c where c.user_id = uid
    and c.workout_date = p_workout_date and c.started_at >= coalesce(session_start, 0)) then
    raise exception 'Session was cancelled' using errcode = 'PT409';
  end if;
  if workout_row.workout_status = 3 and (workout_row.template_id is distinct from p_template_id
    or coalesce((workout_row.performance_snapshot->>'revision')::bigint,0) >
       coalesce((p_exercises->0->>'session_revision')::bigint,0)
    or (session_start is not null and workout_row.performance_snapshot ? 'started_at'
      and workout_row.performance_snapshot->>'started_at' is distinct from session_start::text)) then
    raise exception 'The active workout changed. Refresh before continuing.' using errcode = 'PT409';
  end if;
  if not exists (select 1 from public.templates t join public.routines r on r.id = t.routine_id
    where t.id = p_template_id and (r.user_id = uid or exists
    (select 1 from public.routine_bookmarks b where b.user_id = uid and b.routine_id = r.id))) then
    raise exception 'Template unavailable';
  end if;

  if p_duration_seconds is null or p_duration_seconds < 1 then
    raise exception 'Invalid duration';
  end if;

  for ex in select value from jsonb_array_elements(p_exercises)
  loop
    ex_id := (ex->>'id')::uuid;
    ex_type := ex->>'exercise_type';
    use_override := coalesce((ex->>'use_override')::boolean, false);
    -- A training block picked today's targets. They must not become the saved ones.
    hold := coalesce((ex->>'hold')::boolean, false);

    -- Validate before any write: accept the caller's own exercises, plus
    -- exercises referenced by the submitted template when that template's
    -- routine is owned or bookmarked by the caller.
    if ex_id is null or ex_id = any(seen_ids) or ex_type is null or ex_type not in ('reps','time')
      or coalesce((ex->>'target_sets')::int,0) not between 1 and 12
      or coalesce((ex->>'set_count')::int,0) not between 0 and 24
      or jsonb_typeof(coalesce(ex->'set_details','{}'::jsonb)) <> 'object'
      or coalesce((ex->>'current_weight')::numeric,0) not between 0 and 500
      or coalesce(ex->>'catalog_key','') !~ '^([a-z0-9-]+([|][a-z]+=[a-z0-9]+)*)?$' or char_length(coalesce(ex->>'catalog_key','')) > 200
      or coalesce((ex->>'increment')::numeric,0) not between 0 and (case when ex_type = 'time' then 1000 else 500 end)
      or (ex_type = 'reps' and (coalesce((ex->>'target_reps')::int,0) not between 1 and 999
        or coalesce((ex->>'target_reps_max')::int,1) not between 1 and 999))
      or (ex_type = 'time' and (coalesce((ex->>'target_minutes')::int,0) not between 0 and 99
        or coalesce((ex->>'target_seconds')::int,0) not between 0 and 59
        or coalesce((ex->>'target_minutes')::int,0) + coalesce((ex->>'target_seconds')::int,0) = 0)) then
      raise exception 'Invalid exercise or duplicate ID';
    end if;
    seen_ids := array_append(seen_ids, ex_id);
    select exists (
      select 1 from public.exercises e
      where e.id = ex_id and e.user_id = uid
    ) into is_owned;
    if not is_owned and not exists (
      select 1
      from public.templates t
      join public.routines r on r.id = t.routine_id
      where t.id = p_template_id
        and ex_id = any(t.exercise_ids)
        and (
          r.user_id = uid
          or exists (
            select 1 from public.routine_bookmarks b
            where b.user_id = uid and b.routine_id = r.id
          )
        )
    ) then
      raise exception 'Exercise not found';
    end if;

    -- An older app leaves the variation out, so the saved exercise fills it in.
    lift_key := coalesce(nullif(ex->>'catalog_key', ''), (select e.catalog_key from public.exercises e where e.id = ex_id));
    assisted := public.is_assisted(lift_key);
    select * into best from public.exercise_personal_bests b where b.exercise_id = ex_id and b.user_id = uid;
    -- A first session sets the baseline. Calling it a record would make every one a record.
    has_best := found and not (assisted and ex_type = 'reps' and best.best_reps = 0);
    if not has_best then
      best.best_weight := 0; best.best_reps := 0; best.best_e1rm := 0; best.best_seconds := 0; best.best_distance := 0;
    end if;

    target_sets := (ex->>'target_sets')::int;
    set_count := greatest(target_sets, coalesce((ex->>'set_count')::int, 0));
    target_reps := coalesce((ex->>'target_reps')::int, 0);
    top_reps := greatest(target_reps, coalesce((ex->>'target_reps_max')::int, target_reps));
    target_secs := coalesce((ex->>'target_minutes')::int, 0) * 60 + coalesce((ex->>'target_seconds')::int, 0);
    current_weight := coalesce((ex->>'current_weight')::real, 0);
    -- No help planned yet is not the same as zero help.
    plan_weight := case when assisted then (ex->>'current_weight')::real else current_weight end;
    increment_val := coalesce((ex->>'increment')::real, 0);
    ex_sets := '[]'::jsonb;
    hits := 0; tops := 0; easiest := null; prs := '{}';
    ex_top_weight := case when has_best or not assisted then best.best_weight end; ex_top_reps := best.best_reps;
    ex_e1rm := best.best_e1rm; ex_seconds := best.best_seconds; ex_distance := best.best_distance;

    for s in 0..(set_count - 1) loop
      key := ex_id::text || '-' || s::text;
      detail := coalesce(ex->'set_details'->(s::text), '{}'::jsonb);
      set_type := coalesce(detail->>'type', 'working');
      if set_type not in ('working','warmup','drop','failure') then raise exception 'Invalid set type'; end if;
      set_rir := (detail->>'rir')::int;
      if set_rir is not null and set_rir not between 0 and 10 then raise exception 'Invalid effort'; end if;
      set_weight := coalesce((detail->>'weight')::real, current_weight);
      if set_weight not between 0 and 500 then raise exception 'Invalid set weight'; end if;
      set_distance := nullif((detail->>'distance')::real, 0);
      if set_distance is not null and set_distance not between 0 and 1000000 then raise exception 'Invalid distance'; end if;
      set_el := jsonb_build_object('set_number', s + 1);
      set_prs := '{}';
      rep_val := null;
      time_secs := null;

      if ex_type = 'reps' then
        raw_rep := p_reps->>key;
        if raw_rep is not null and raw_rep ~ '^-?\d+$' then
          rep_val := raw_rep::int;
          if rep_val > 999 then raise exception 'Invalid reps'; end if;
          if rep_val <= 0 then rep_val := null; end if;
        end if;
        if rep_val is not null then
          logged_any := true;
          set_el := set_el || jsonb_build_object('reps_completed', rep_val, 'weight', set_weight);
        end if;
        if rep_val is not null and set_type <> 'warmup' then
          if not assisted then total_volume := total_volume + (rep_val * set_weight::numeric); end if;
          total_sets := total_sets + 1;
          if coalesce(not public.outdoes(plan_weight, set_weight, assisted), true) and rep_val >= target_reps then
            hits := hits + 1;
            if rep_val >= top_reps then
              tops := tops + 1;
              if public.outdoes(easiest, set_weight, assisted) or easiest is null then easiest := set_weight; end if;
            end if;
          end if;
          set_e1rm := case when assisted then 0 else public.estimated_1rm(set_weight, rep_val) end;
          if public.outdoes(set_weight, ex_top_weight, assisted) then
            set_prs := set_prs || 'weight'::text;
          elsif set_weight = ex_top_weight and rep_val > ex_top_reps then
            set_prs := set_prs || 'reps'::text;
          end if;
          if set_e1rm > ex_e1rm then set_prs := set_prs || 'e1rm'::text; end if;
          if public.outdoes(set_weight, ex_top_weight, assisted) or (set_weight = ex_top_weight and rep_val > ex_top_reps) then
            ex_top_weight := set_weight;
            ex_top_reps := rep_val;
          end if;
          ex_e1rm := greatest(ex_e1rm, set_e1rm);
        end if;
      else
        raw_time := p_times->>key;
        if raw_time is not null and raw_time ~ '^-?\d+$' then
          time_secs := raw_time::int;
          if time_secs < 0 then raise exception 'Invalid time'; end if;
        end if;
        if time_secs is not null then
          set_el := set_el || jsonb_build_object('seconds_completed', time_secs);
          if set_weight > 0 then set_el := set_el || jsonb_build_object('weight', set_weight); end if;
          if set_distance is not null then set_el := set_el || jsonb_build_object('distance', set_distance); end if;
        end if;
        if time_secs > 0 then
          logged_any := true;
          if set_type <> 'warmup' then
            total_sets := total_sets + 1;
            if time_secs >= target_secs then hits := hits + 1; end if;
            if time_secs > ex_seconds then
              set_prs := set_prs || 'time'::text;
              ex_seconds := time_secs;
            end if;
            if not assisted and set_weight > ex_top_weight then
              set_prs := set_prs || 'weight'::text;
              ex_top_weight := set_weight;
            end if;
            if set_distance > ex_distance then
              set_prs := set_prs || 'distance'::text;
              ex_distance := set_distance;
            end if;
          end if;
        end if;
      end if;

      if set_type <> 'working' then set_el := set_el || jsonb_build_object('type', set_type); end if;
      if set_rir is not null then set_el := set_el || jsonb_build_object('rir', set_rir); end if;
      if has_best and cardinality(set_prs) > 0 then
        set_el := set_el || jsonb_build_object('is_pr', true, 'prs', to_jsonb(set_prs));
        prs := array(select distinct x from unnest(prs || set_prs) x order by x);
      end if;
      ex_sets := ex_sets || jsonb_build_array(set_el);
    end loop;

    success := hits >= target_sets;
    all_targets := all_targets and success;
    if cardinality(prs) > 0 then pr_count := pr_count + 1; end if;
    ex_top_weight := coalesce(ex_top_weight, best.best_weight);
    if ex_top_weight <> best.best_weight or ex_top_reps > best.best_reps
      or ex_e1rm > best.best_e1rm or ex_seconds > best.best_seconds or ex_distance > best.best_distance then
      insert into public.exercise_personal_bests as b
        (exercise_id, user_id, best_weight, best_reps, best_e1rm, best_seconds, best_distance, achieved_on, updated_at)
      values (ex_id, uid, ex_top_weight, ex_top_reps, ex_e1rm, ex_seconds, ex_distance, p_workout_date, now())
      on conflict (exercise_id, user_id) do update set
        best_weight = excluded.best_weight, best_reps = excluded.best_reps,
        best_e1rm = excluded.best_e1rm, best_seconds = excluded.best_seconds, best_distance = excluded.best_distance,
        achieved_on = case when excluded.best_weight <> b.best_weight then excluded.achieved_on else b.achieved_on end,
        updated_at = now();
    end if;

    snap := jsonb_build_object(
      'exercise_id', ex_id,
      'name', ex->>'name',
      'exercise_type', ex_type,
      'target_sets', target_sets,
      'rest_minutes', coalesce((ex->>'rest_minutes')::int, 0),
      'rest_seconds', coalesce((ex->>'rest_seconds')::int, 0),
      'sets', ex_sets);
    if cardinality(prs) > 0 then
      snap := snap || jsonb_build_object('exercise_is_pr', true, 'prs', to_jsonb(prs));
    end if;
    if use_override then snap := snap || jsonb_build_object('override', true); end if;
    if hold then snap := snap || jsonb_build_object('hold', true); end if;
    if (ex->>'target_rir')::int between 0 and 10 then snap := snap || jsonb_build_object('target_rir', (ex->>'target_rir')::int); end if;
    -- Which variation this was, so history follows the lift and not its name.
    if lift_key is not null then snap := snap || jsonb_build_object('catalog_key', lift_key); end if;
    if nullif(btrim(coalesce(ex->>'setup_label', '')), '') is not null then
      snap := snap || jsonb_build_object('setup_label', left(btrim(ex->>'setup_label'), 40));
    end if;
    if nullif(btrim(coalesce(ex->>'exercise_note', '')), '') is not null then
      snap := snap || jsonb_build_object('note', left(btrim(ex->>'exercise_note'), 500));
    end if;

    if ex_type = 'reps' then
      -- With a rep range, load goes up only once every working set reaches the top of it.
      -- An assisted lift moves the other way: the help goes down.
      next_weight := plan_weight;
      if tops >= target_sets and assisted then
        next_weight := greatest(0, round((least(plan_weight, easiest) - increment_val)::numeric, 2));
      elsif tops >= target_sets then
        next_weight := least(500, round((greatest(current_weight, easiest) + increment_val)::numeric, 2));
      end if;
      -- Never advance a publisher's stored weight while following their routine.
      if hold then
        next_weight := plan_weight;
      elsif is_owned and not use_override then
        update public.exercises
        set current_weight = next_weight
        where id = ex_id
          and user_id = uid;
      elsif is_owned and use_override then
        update public.templates t set exercise_overrides =
          jsonb_set(t.exercise_overrides, array[ex_id::text, 'current_weight'], coalesce(to_jsonb(next_weight), 'null'::jsonb))
        where t.id = p_template_id and t.exercise_overrides ? ex_id::text
          and exists (select 1 from public.routines r where r.id = t.routine_id and r.user_id = uid);
      else
        next_weight := plan_weight;
      end if;
      if not hold then
        updated_exercises := updated_exercises || jsonb_build_array(
          jsonb_build_object('id', ex_id, 'current_weight', next_weight));
      end if;
      snap := snap || jsonb_build_object(
        'target_reps', target_reps,
        'weight_before', ex->'current_weight',
        'weight_after', next_weight);
      if top_reps > target_reps then snap := snap || jsonb_build_object('target_reps_max', top_reps); end if;
      if increment_val <> 0 then snap := snap || jsonb_build_object('increment', increment_val); end if;
    else
      next_secs := target_secs;
      if success and is_owned and not hold then
        next_secs := least(5999, target_secs + least(1000, greatest(0, round(increment_val::numeric)::int)));
        if use_override then
          update public.templates t set exercise_overrides = jsonb_set(t.exercise_overrides, array[ex_id::text],
            (t.exercise_overrides->ex_id::text) || jsonb_build_object('target_minutes', next_secs / 60, 'target_seconds', next_secs % 60))
          where t.id = p_template_id and t.exercise_overrides ? ex_id::text
            and exists (select 1 from public.routines r where r.id = t.routine_id and r.user_id = uid);
        else
          update public.exercises set target_minutes = next_secs / 60, target_seconds = next_secs % 60
          where id = ex_id and user_id = uid;
        end if;
      end if;
      snap := snap || jsonb_build_object(
        'target_minutes', coalesce((ex->>'target_minutes')::int, 0),
        'target_seconds', coalesce((ex->>'target_seconds')::int, 0),
        'next_seconds', next_secs);
      if current_weight > 0 then snap := snap || jsonb_build_object('weight_before', ex->'current_weight', 'weight_after', ex->'current_weight'); end if;
    end if;
    snap_exercises := snap_exercises || jsonb_build_array(snap);
  end loop;

  if not logged_any then raise exception 'Log at least one set'; end if;

  insert into public.workout_history (
    user_id,
    workout_date,
    template_id,
    template_name_snapshot,
    workout_status,
    is_skipped,
    duration_seconds,
    is_perfect_day,
    performance_snapshot,
    workout_snapshot
  ) values (
    uid,
    p_workout_date,
    p_template_id,
    p_template_name,
    0,
    false,
    p_duration_seconds,
    all_targets,
    jsonb_build_object(
      'total_volume_kg', round(total_volume)::int,
      'total_sets', total_sets,
      'pr_count', pr_count
    ),
    jsonb_strip_nulls(jsonb_build_object('notes', session_note, 'block', case when jsonb_typeof(p_exercises->0->'block') = 'object'
        and octet_length((p_exercises->0->'block')::text) <= 300 then p_exercises->0->'block' end))
      || jsonb_build_object('exercises', snap_exercises, 'submission', fingerprint)
  )
  on conflict (user_id, workout_date) do update set
    template_id = excluded.template_id,
    template_name_snapshot = excluded.template_name_snapshot,
    workout_status = 0,
    is_skipped = false,
    duration_seconds = excluded.duration_seconds,
    is_perfect_day = excluded.is_perfect_day,
    performance_snapshot = excluded.performance_snapshot,
    workout_snapshot = excluded.workout_snapshot
  returning * into workout_row;

  return jsonb_build_object(
    'workout', to_jsonb(workout_row),
    'updated_exercises', updated_exercises
  );
end;
$function$;

create or replace function public.api_event_json(p_event public.api_events)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p_event.id, 'type', p_event.type, 'created_at', p_event.created_at, 'data', p_event.data,
    'message', case p_event.type
      when 'workout.completed' then format('%s done: %s sets, %s kg%s%s', p_event.data->>'name', p_event.data->>'sets', p_event.data->>'volume_kg',
        ' in ' || greatest(1, round((p_event.data->>'duration_seconds')::numeric / 60)) || ' min',
        case when coalesce((p_event.data->>'records')::int, 0) > 0 then format(', records in %s', p_event.data->>'records')
          || case when (p_event.data->>'records')::int = 1 then ' exercise' else ' exercises' end else '' end)
      when 'workout.started' then format('%s started', p_event.data->>'name')
      when 'workout.updated' then format('%s on %s was edited', p_event.data->>'name', p_event.data->>'date')
      when 'workout.skipped' then format('%s was skipped on %s', p_event.data->>'name', p_event.data->>'date')
      when 'workout.deleted' then format('%s on %s was deleted', p_event.data->>'name', p_event.data->>'date')
      when 'body.logged' then format('Weighed in at %s kg', trim_scale((p_event.data->>'weight_kg')::numeric))
      when 'body.updated' then format('The weigh-in of %s was corrected to %s kg', left(p_event.data->>'measured_at', 10), trim_scale((p_event.data->>'weight_kg')::numeric))
      when 'body.deleted' then format('The weigh-in of %s was deleted', left(p_event.data->>'measured_at', 10))
      when 'metric.deleted' then format('%s on %s was deleted', p_event.data->>'metric', p_event.data->>'date')
      when 'activity.goal_reached' then format('Step goal reached: %s steps', p_event.data->>'steps')
      when 'metric.logged' then btrim(format('%s: %s %s', p_event.data->>'metric', p_event.data->>'value', p_event.data->>'unit'))
      else 'Lift Tracker webhook test' end)
$$;

create or replace function public.api(p_action text, p_args jsonb default '{}'::jsonb, p_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a jsonb := coalesce(p_args, '{}'::jsonb);
  uid uuid;
  key public.api_keys;
  out jsonb;
  reading jsonb;
  found_id uuid;
  max_rows int := least(5000, greatest(1, coalesce((p_args->>'limit')::int, 100)));
  forward boolean := coalesce((p_args->>'ascending')::boolean, false);
  writing boolean := p_action not in ('account','workouts','exercises','routines','bests','readings','metrics','metric_logs','events','webhooks',
    'activity','activity_sessions','activity_devices','check_ins','blocks');
begin
  if p_key is null then
    uid := auth.uid();
    if uid is null then raise exception 'Sign in or send an API key' using errcode = 'PT401', hint = 'missing_key'; end if;
  else
    update public.api_keys k set last_used_at = now(),
        window_calls = case when k.window_started_at < now() - interval '1 minute' then 1 else k.window_calls + 1 end,
        window_started_at = case when k.window_started_at < now() - interval '1 minute' then now() else k.window_started_at end
      where k.key_hash = sha256(convert_to(p_key, 'UTF8')) returning * into key;
    if not found then raise exception 'This API key does not exist or was deleted' using errcode = 'PT401', hint = 'invalid_key'; end if;
    if key.expires_at <= now() then raise exception 'This API key expired on %', key.expires_at::date using errcode = 'PT401', hint = 'expired_key'; end if;
    if key.window_calls > 300 then
      raise exception 'Too many requests with this key' using errcode = 'PT429', hint = 'rate_limited',
        detail = greatest(1, ceil(extract(epoch from key.window_started_at + interval '1 minute' - now())))::text;
    end if;
    if writing and not key.can_write then
      raise exception 'This API key can only read' using errcode = 'PT403', hint = 'read_only_key';
    end if;
    uid := key.user_id;
    -- The app's own functions take the caller from here.
    perform set_config('request.jwt.claim.sub', uid::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
  end if;

  case p_action
  when 'account' then
    select jsonb_build_object('username', u.username, 'created_at', u.created_at, 'active_routine_id', u.active_routine_id, 'preferences', u.preferences,
        'profile', (select to_jsonb(p) - array['user_id', 'created_at'] from public.profiles p where p.user_id = uid))
      into out from (select 1) one left join public.usernames u on u.user_id = uid;

  when 'workouts' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.workout_date end, x.workout_date desc), '[]'::jsonb) into out from (
      select w.workout_date, to_jsonb(w) - case when (a->>'slim')::boolean then array['user_id', 'workout_snapshot'] else array['user_id'] end r
      from public.workout_history w where w.user_id = uid
        and (a->'statuses' is null or w.workout_status in (select v::int from jsonb_array_elements_text(a->'statuses') v))
        and (a->>'from' is null or w.workout_date >= (a->>'from')::date)
        and (a->>'to' is null or w.workout_date <= (a->>'to')::date)
        and (a->>'updated_since' is null or w.updated_at > (a->>'updated_since')::timestamptz)
        and (a->>'after' is null or case when forward then w.workout_date > (a->>'after')::date else w.workout_date < (a->>'after')::date end)
        and (a->>'exercise' is null or exists (select 1 from jsonb_array_elements(
          case when jsonb_typeof(w.workout_snapshot->'exercises') = 'array' then w.workout_snapshot->'exercises' else '[]'::jsonb end) e
          where e->>'exercise_id' = a->>'exercise' or lower(btrim(e->>'name')) = lower(btrim(a->>'exercise'))))
      order by case when forward then w.workout_date end, w.workout_date desc limit max_rows) x;

  when 'exercises' then
    select coalesce(jsonb_agg(to_jsonb(e) - 'user_id' order by lower(e.name), e.created_at), '[]'::jsonb) into out from public.exercises e where e.user_id = uid;

  when 'routines' then
    with chosen as (
      select r.*, r.user_id = uid as owned, r.id is not distinct from u.active_routine_id as active
      from public.routines r left join public.usernames u on u.user_id = uid
      where (r.user_id = uid or exists (select 1 from public.routine_bookmarks b where b.user_id = uid and b.routine_id = r.id))
        and (a->>'id' is null or r.id::text = a->>'id')
        and (not coalesce((a->>'active')::boolean, false) or r.id is not distinct from u.active_routine_id)
    ), days as (select t.* from public.templates t where t.routine_id in (select c.id from chosen c))
    select jsonb_build_object(
      'routines', (select coalesce(jsonb_agg(to_jsonb(c) - 'user_id' order by c.active desc, c.display_order), '[]'::jsonb) from chosen c),
      'templates', (select coalesce(jsonb_agg(to_jsonb(t) order by t.display_order, t.created_at), '[]'::jsonb) from days t),
      'week', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.routine_schedules s where s.routine_id in (select c.id from chosen c)),
      'schedule', (select coalesce(jsonb_agg(to_jsonb(s) - 'user_id'), '[]'::jsonb) from public.schedule s where s.user_id = uid),
      'exercises', (select coalesce(jsonb_agg(to_jsonb(e) - 'user_id'), '[]'::jsonb) from public.exercises e
        where e.id in (select unnest(t.exercise_ids) from days t))) into out;

  when 'bests' then
    select coalesce(jsonb_agg((to_jsonb(b) - 'user_id') || jsonb_build_object('name', e.name, 'exercise_type', e.exercise_type) order by lower(e.name)), '[]'::jsonb) into out
      from public.exercise_personal_bests b join public.exercises e on e.id = b.exercise_id where b.user_id = uid;

  when 'readings' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.measured_at end, x.measured_at desc), '[]'::jsonb) into out from (
      select b.measured_at, to_jsonb(b) - array['user_id', 'impedance_raw'] r from public.body_readings b where b.user_id = uid
        and (a->>'from' is null or b.measured_at >= (a->>'from')::timestamptz) and (a->>'to' is null or b.measured_at < (a->>'to')::timestamptz)
        and (a->>'after' is null or case when forward then b.measured_at > (a->>'after')::timestamptz else b.measured_at < (a->>'after')::timestamptz end)
      order by case when forward then b.measured_at end, b.measured_at desc limit max_rows) x;

  when 'metrics' then
    select coalesce(jsonb_agg((to_jsonb(t) - 'user_id') || jsonb_build_object('latest', (select jsonb_build_object('date', l.log_date, 'value', l.value)
        from public.stat_logs l where l.user_id = uid and l.stat_id = t.id order by l.log_date desc limit 1)) order by t.display_order, t.created_at), '[]'::jsonb)
      into out from public.tracked_stats t where t.user_id = uid;

  when 'metric_logs' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.log_date end, x.log_date desc), '[]'::jsonb) into out from (
      select l.log_date, to_jsonb(l) - 'user_id' r from public.stat_logs l where l.user_id = uid
        and (a->>'metric_id' is null or l.stat_id = (a->>'metric_id')::uuid)
        and (a->>'from' is null or l.log_date >= (a->>'from')::date) and (a->>'to' is null or l.log_date <= (a->>'to')::date)
        and (a->>'after' is null or case when forward then l.log_date > (a->>'after')::date else l.log_date < (a->>'after')::date end)
      order by case when forward then l.log_date end, l.log_date desc limit max_rows) x;

  when 'events' then
    -- Without a cursor: the newest events. With one: everything after it, oldest first.
    select coalesce(jsonb_agg(public.api_event_json(x) order by x.id), '[]'::jsonb) into out from (
      select e.* from public.api_events e where e.user_id = uid and (a->>'after' is null or e.id > (a->>'after')::bigint)
        and (a->'types' is null or e.type in (select jsonb_array_elements_text(a->'types')))
      order by case when a->>'after' is null then -e.id else e.id end limit max_rows) x;

  when 'webhooks' then
    perform public.deliver_webhooks(uid);
    select coalesce(jsonb_agg(to_jsonb(w) - array['user_id', 'secret'] order by w.created_at), '[]'::jsonb) into out from public.api_webhooks w where w.user_id = uid;

  when 'put_workout' then out := public.api_put_workout(uid, a);

  when 'delete_workout' then
    if not exists (select 1 from public.workout_history w where w.user_id = uid and w.workout_date = (a->>'date')::date and w.workout_status <> 3) then
      raise exception 'No workout on %', a->>'date' using errcode = 'PT404';
    end if;
    perform public.delete_workout_log((a->>'date')::date);
    out := jsonb_build_object('deleted', true);

  when 'save_exercise' then
    if a->>'id' is null then
      out := public.api_add_exercises(uid, jsonb_build_array(a))->0;
    else
      out := public.api_save_exercise(uid, a);
    end if;

  when 'delete_exercise' then
    delete from public.exercises e where e.id = (a->>'id')::uuid and e.user_id = uid returning e.id into found_id;
    if found_id is null then raise exception 'Exercise not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);

  when 'save_reading' then
    reading := public.save_body_reading(null, (a->>'measured_at')::timestamptz, (a->>'weight_kg')::numeric, (a->>'heart_rate')::smallint,
      null, null, null, 'manual', a->>'source');
    out := reading - array['user_id', 'impedance_raw'];

  when 'delete_reading' then
    delete from public.body_readings b where b.id = (a->>'id')::uuid and b.user_id = uid returning b.id into found_id;
    if found_id is null then raise exception 'Reading not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);

  when 'log_metric' then
    out := public.api_log_metric(uid, a->>'metric', a->>'unit', jsonb_build_array(a))->0;

  when 'delete_metric_log' then
    delete from public.stat_logs l where l.user_id = uid and l.stat_id = (a->>'metric_id')::uuid and l.log_date = (a->>'date')::date returning l.stat_id into found_id;
    if found_id is null then raise exception 'Nothing logged on this day' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);

  when 'create_routine' then
    out := public.import_workout_program((a->>'id')::uuid, a->>'name', a->'exercises', a->'templates', a->>'mode', (a->>'anchor')::date, a->'days');
    if coalesce((a->>'activate')::boolean, false) then perform public.set_active_routine((a->>'id')::uuid); end if;

  when 'activate_routine' then
    perform public.set_active_routine((a->>'id')::uuid);
    out := jsonb_build_object('active', true);

  when 'delete_routine' then
    delete from public.routines r where r.id = (a->>'id')::uuid and r.user_id = uid returning r.id into found_id;
    if found_id is null then raise exception 'Routine not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);

  when 'create_webhook' then out := public.api_save_webhook(uid, a);

  when 'delete_webhook' then
    delete from public.api_webhooks w where w.id = (a->>'id')::uuid and w.user_id = uid returning w.id into found_id;
    if found_id is null then raise exception 'Webhook not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);

  when 'test_webhook' then
    update public.api_webhooks w set active = true, failures = 0 where w.id = (a->>'id')::uuid and w.user_id = uid returning w.id into found_id;
    if found_id is null then raise exception 'Webhook not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('event_id', public.emit_api_event(uid, 'ping', '{}'::jsonb, true, found_id),
      'sent', to_regclass('net._http_response') is not null);

  when 'activity', 'activity_sessions', 'activity_devices', 'check_ins', 'blocks', 'save_athlete', 'save_activity', 'delete_activity', 'delete_activity_session', 'delete_activity_device',
      'save_check_in', 'delete_check_in', 'save_block', 'delete_block' then
    out := public.api_training(uid, p_action, a, max_rows);

  else out := public.api_edit(uid, p_action, a);
  end case;

  return jsonb_build_object('data', out, 'key', case when key.id is not null then jsonb_build_object('id', key.id, 'name', key.name,
    'can_write', key.can_write, 'time_zone', key.time_zone, 'expires_at', key.expires_at, 'remaining', 300 - key.window_calls) end);
end;
$$;

notify pgrst, 'reload schema';

commit;
