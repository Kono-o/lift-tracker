-- Several sessions a day, planned start times, nights and phone use, and small saved states.
begin;

create or replace function public.app_schema_version()
returns integer language sql immutable set search_path = '' as $$ select 20261231 $$;

-- ---------------------------------------------------------------- what is planned, and when
-- The routine still says which workout a day has. A row here gives that workout a start time,
-- adds another session beside it (a run, a second workout), or changes one single day.
create table if not exists public.planned_sessions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Null follows the person, whatever routine is active.
  routine_id uuid references public.routines(id) on delete cascade,
  days smallint[] check (days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[] and cardinality(days) between 1 and 7),
  cycle_slots smallint[] check (cardinality(cycle_slots) between 1 and 28 and 0 <= all (cycle_slots) and 28 > all (cycle_slots)),
  on_date date,
  -- True: this is about the routine's own workout of that day, not one more session.
  main boolean default false not null,
  -- Changes this other plan on one date: another time, or off.
  replaces uuid references public.planned_sessions(id) on delete cascade,
  template_id uuid references public.templates(id) on delete cascade,
  activity text check (activity ~ '^[a-z_]{2,30}$'),
  name text check (char_length(btrim(name)) between 1 and 60),
  start_minute smallint check (start_minute between 0 and 1439),
  minutes smallint check (minutes between 1 and 1440),
  distance_m integer check (distance_m between 1 and 1000000),
  grace_minutes smallint check (grace_minutes between 0 and 240),
  -- Called off for these days.
  off boolean default false not null,
  note text check (char_length(note) <= 500),
  starts_on date, ends_on date,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  check (num_nonnulls(days, cycle_slots, on_date) = 1),
  check (main or template_id is not null or activity is not null or (replaces is not null and on_date is not null))
);
create index if not exists planned_sessions_user_id_idx on public.planned_sessions (user_id, on_date);
create index if not exists planned_sessions_routine_id_idx on public.planned_sessions (routine_id);
create index if not exists planned_sessions_replaces_idx on public.planned_sessions (replaces);
create index if not exists planned_sessions_template_id_idx on public.planned_sessions (template_id);

-- Unfinished work that is neither a workout nor a setting, such as a routine still being written.
create table if not exists public.user_state (
  user_id uuid default auth.uid() not null references auth.users(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9:-]{1,60}$'),
  value jsonb not null check (octet_length(value::text) <= 262144),
  updated_at timestamptz default now() not null,
  primary key (user_id, key)
);

alter table public.planned_sessions enable row level security;
alter table public.user_state enable row level security;
revoke all on public.planned_sessions, public.user_state from public, anon, authenticated;
grant all on public.planned_sessions, public.user_state to service_role;
grant select, delete on public.planned_sessions to authenticated;
grant select, insert, update, delete on public.user_state to authenticated;
drop policy if exists planned_sessions_select_own on public.planned_sessions;
drop policy if exists planned_sessions_delete_own on public.planned_sessions;
drop policy if exists user_state_own on public.user_state;
create policy planned_sessions_select_own on public.planned_sessions for select to authenticated using (user_id = (select auth.uid()));
create policy planned_sessions_delete_own on public.planned_sessions for delete to authenticated using (user_id = (select auth.uid()));
create policy user_state_own on public.user_state to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.write_plan(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  held public.planned_sessions;
begin
  if a->>'id' is not null then
    select * into held from public.planned_sessions p where p.id = (a->>'id')::uuid and p.user_id = p_user for update;
    if not found and exists (select 1 from public.planned_sessions p where p.id = (a->>'id')::uuid) then
      raise exception 'Planned session not found' using errcode = 'PT404';
    end if;
  end if;
  if held.id is null then
    if (select count(*) from public.planned_sessions p where p.user_id = p_user and (p.on_date is null or p.on_date >= current_date - 1)) >= 200 then
      raise exception 'The limit is 200 planned sessions' using errcode = 'PT422';
    end if;
    held.id := coalesce((a->>'id')::uuid, gen_random_uuid()); held.main := false; held.off := false; held.created_at := now();
  end if;
  -- One kind of day at a time: naming weekdays drops the single date, and so on.
  if a->>'days' is not null then held.cycle_slots := null; held.on_date := null;
  elsif a->>'cycle_slots' is not null then held.days := null; held.on_date := null;
  elsif a->>'on_date' is not null then held.days := null; held.cycle_slots := null; end if;
  held := jsonb_populate_record(held, a - array['id', 'user_id', 'created_at', 'updated_at']);
  if held.routine_id is not null and not exists (select 1 from public.routines r where r.id = held.routine_id and (r.user_id = p_user
      or exists (select 1 from public.routine_bookmarks k where k.user_id = p_user and k.routine_id = r.id))) then
    raise exception 'Routine not found' using errcode = 'PT404';
  end if;
  if held.template_id is not null and not exists (select 1 from public.templates t join public.routines r on r.id = t.routine_id where t.id = held.template_id
      and (r.user_id = p_user or exists (select 1 from public.routine_bookmarks k where k.user_id = p_user and k.routine_id = r.id))) then
    raise exception 'Workout not found' using errcode = 'PT404';
  end if;
  if held.replaces is not null and not exists (select 1 from public.planned_sessions p where p.id = held.replaces and p.user_id = p_user and p.id <> held.id and not p.main) then
    raise exception 'Planned session not found' using errcode = 'PT404';
  end if;
  -- One answer per day for the routine's own workout, and for each plan changed on a date. The newest replaces the last.
  if held.on_date is not null then
    delete from public.planned_sessions p where p.user_id = p_user and p.on_date = held.on_date and p.id <> held.id and ((held.main and p.main) or p.replaces = held.replaces);
  end if;
  insert into public.planned_sessions as p (id, user_id, routine_id, days, cycle_slots, on_date, main, replaces, template_id, activity, name, start_minute, minutes,
      distance_m, grace_minutes, off, note, starts_on, ends_on, created_at)
    values (held.id, p_user, held.routine_id, held.days, held.cycle_slots, held.on_date, coalesce(held.main, false), held.replaces, held.template_id, held.activity, nullif(btrim(held.name), ''),
      held.start_minute, held.minutes, held.distance_m, held.grace_minutes, coalesce(held.off, false), nullif(btrim(held.note), ''), held.starts_on, held.ends_on, held.created_at)
    on conflict (id) do update set routine_id = excluded.routine_id, days = excluded.days, cycle_slots = excluded.cycle_slots, on_date = excluded.on_date,
      main = excluded.main, replaces = excluded.replaces, template_id = excluded.template_id, activity = excluded.activity, name = excluded.name, start_minute = excluded.start_minute,
      minutes = excluded.minutes, distance_m = excluded.distance_m, grace_minutes = excluded.grace_minutes, off = excluded.off, note = excluded.note,
      starts_on = excluded.starts_on, ends_on = excluded.ends_on, updated_at = now()
    returning * into held;
  return to_jsonb(held) - 'user_id';
exception when check_violation then raise exception 'The planned session is not valid. Give it one kind of day and a workout or an activity' using errcode = 'PT422';
end;
$$;
revoke all on function public.write_plan(uuid, jsonb) from public, anon, authenticated;

create or replace function public.save_plan(p_plan jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  return public.write_plan(auth.uid(), p_plan);
end;
$$;
revoke all on function public.save_plan(jsonb) from public, anon, authenticated;
grant execute on function public.save_plan(jsonb) to authenticated;

-- ---------------------------------------------------------------- several sessions a day
alter table public.workout_history add column if not exists session_no smallint default 1 not null;
-- Minutes after local midnight. What was planned is kept, so a later change of plan does not rewrite the past.
alter table public.workout_history add column if not exists planned_minute smallint;
alter table public.workout_history add column if not exists started_minute smallint;
alter table public.workout_history add column if not exists plan_id uuid;
-- How hard the whole session was, 1 to 10.
alter table public.workout_history add column if not exists effort smallint;
alter table public.workout_history drop constraint if exists workout_history_pkey, add constraint workout_history_pkey primary key (user_id, workout_date, session_no);
alter table public.workout_history drop constraint if exists workout_history_session_check, add constraint workout_history_session_check check (session_no between 1 and 9
  and planned_minute between 0 and 1439 and started_minute between 0 and 1439 and effort between 1 and 10);
alter table public.workout_history drop constraint if exists workout_history_plan_id_fkey,
  add constraint workout_history_plan_id_fkey foreign key (plan_id) references public.planned_sessions(id) on delete set null;
create index if not exists workout_history_plan_id_idx on public.workout_history (plan_id) where plan_id is not null;
alter table public.workout_cancellations add column if not exists session_no smallint default 1 not null;
alter table public.workout_cancellations drop constraint if exists workout_cancellations_pkey, add constraint workout_cancellations_pkey primary key (user_id, workout_date, session_no);

create or replace function public.next_session(p_user uuid, p_day date)
returns integer language plpgsql stable set search_path = '' as $$
declare
  slot int;
begin
  select min(n) into slot from generate_series(1, 9) n
    where not exists (select 1 from public.workout_history w where w.user_id = p_user and w.workout_date = p_day and w.session_no = n);
  if slot is null then raise exception 'A day can hold 9 sessions' using errcode = 'PT422'; end if;
  return slot;
end;
$$;
revoke all on function public.next_session(uuid, date) from public, anon, authenticated;

-- Effort and times of a session, after the fact.
create or replace function public.rate_workout(p_workout_date date, p_session integer, p_details jsonb)
returns public.workout_history language plpgsql security definer set search_path = '' as $$
declare
  log public.workout_history;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  update public.workout_history w set
      effort = case when p_details ? 'effort' then public.sane(p_details->'effort', 1, 10) else w.effort end,
      started_minute = case when p_details ? 'started_minute' then public.sane(p_details->'started_minute', 0, 1439) else w.started_minute end,
      planned_minute = case when p_details ? 'planned_minute' then public.sane(p_details->'planned_minute', 0, 1439) else w.planned_minute end
    where w.user_id = auth.uid() and w.workout_date = p_workout_date and w.session_no = p_session and w.workout_status <> 3 returning * into log;
  if not found then raise exception 'No workout on this day' using errcode = 'PT404'; end if;
  return log;
end;
$$;
revoke all on function public.rate_workout(date, integer, jsonb) from public, anon, authenticated;
grant execute on function public.rate_workout(date, integer, jsonb) to authenticated;

-- ---------------------------------------------------------------- nights, phone use, tags and larger settings
alter table public.profiles drop constraint if exists profiles_training_check,
  add constraint profiles_training_check check (jsonb_typeof(training) = 'object' and octet_length(training::text) <= 32768);
-- Night: minutes from midnight of the day someone woke up, so 23:30 the evening before is -30.
alter table public.activity_days add column if not exists night jsonb;
alter table public.activity_days add column if not exists phone jsonb;
alter table public.check_ins add column if not exists tags text[] default '{}'::text[] not null;
alter table public.check_ins add column if not exists bed_minute smallint;
alter table public.check_ins add column if not exists wake_minute smallint;
alter table public.check_ins drop constraint if exists check_ins_night_check, add constraint check_ins_night_check
  check (cardinality(tags) <= 12 and array_to_string(tags, ',') ~ '^[a-z0-9 _,-]{0,250}$' and bed_minute between -720 and 1439 and wake_minute between 0 and 1439);

create or replace function public.clean_night(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'object' and public.sane(p->'from', -1080, 1439) is not null and public.sane(p->'to', -720, 2160) > public.sane(p->'from', -1080, 1439)
      and public.sane(p->'to', -720, 2160) - public.sane(p->'from', -1080, 1439) between 30 and 1200
    then jsonb_strip_nulls(jsonb_build_object('from', round(public.sane(p->'from', -1080, 1439)), 'to', round(public.sane(p->'to', -720, 2160)),
      'awake', round(public.sane(p->'awake', 0, 600)), 'wakings', round(public.sane(p->'wakings', 0, 60)), 'sure', round(public.sane(p->'sure', 0, 1), 2),
      'kind', case when p->>'kind' in ('typed', 'measured', 'guess') then p->>'kind' else 'measured' end)) end
$$;
revoke all on function public.clean_night(jsonb) from public, anon, authenticated;
create or replace function public.clean_phone(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select nullif(jsonb_strip_nulls(jsonb_build_object('screen', round(public.sane(p->'screen', 0, 1440)), 'pickups', round(public.sane(p->'pickups', 0, 5000)),
    'late', round(public.sane(p->'late', 0, 600)))), '{}'::jsonb)
$$;
revoke all on function public.clean_phone(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- the functions that knew one workout a day

drop function public.logged_working_sets(uuid);
create or replace function public.logged_working_sets(p_user uuid)
returns table (exercise_id uuid, workout_date date, session_no smallint, weight real, reps integer, seconds integer, distance real, catalog_key text)
language sql stable set search_path = '' as $$
  select (e->>'exercise_id')::uuid, w.workout_date, w.session_no,
    case when s->>'weight' ~ '^[0-9]{1,4}(\.[0-9]+)?$' then (s->>'weight')::real else 0 end,
    case when s->>'reps_completed' ~ '^[0-9]{1,3}$' then (s->>'reps_completed')::int end,
    case when s->>'seconds_completed' ~ '^[0-9]{1,6}$' then (s->>'seconds_completed')::int end,
    case when s->>'distance' ~ '^[0-9]{1,7}(\.[0-9]+)?$' then (s->>'distance')::real end,
    nullif(e->>'catalog_key', '')
  from public.workout_history w
  cross join lateral jsonb_array_elements(case when jsonb_typeof(w.workout_snapshot->'exercises') = 'array'
    then w.workout_snapshot->'exercises' else '[]'::jsonb end) e
  cross join lateral jsonb_array_elements(case when jsonb_typeof(e->'sets') = 'array'
    then e->'sets' else '[]'::jsonb end) s
  where w.user_id = p_user and w.workout_status = 0
    and coalesce(s->>'type', '') <> 'warmup'
    and e->>'exercise_id' ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
$$;
revoke all on function public.logged_working_sets(uuid) from public, anon, authenticated;

create or replace function public.rebuild_personal_bests(p_user uuid, p_ids uuid[] default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.exercise_personal_bests b
    where b.user_id = p_user and (p_ids is null or b.exercise_id = any(p_ids));
  insert into public.exercise_personal_bests as b
    (exercise_id, user_id, best_weight, best_reps, best_e1rm, best_seconds, best_distance, achieved_on, updated_at)
  select t.exercise_id, p_user, t.weight, t.reps, t.e1rm, t.seconds, t.distance, t.achieved_on, now()
  from (
    select distinct on (l.exercise_id) l.exercise_id, l.weight, coalesce(l.reps, 0)::smallint reps,
      case when lift.assisted then 0 else max(public.estimated_1rm(l.weight, l.reps)) over (partition by l.exercise_id) end e1rm,
      coalesce(max(l.seconds) over (partition by l.exercise_id), 0) seconds,
      coalesce(max(l.distance) over (partition by l.exercise_id), 0) distance,
      l.workout_date achieved_on
    from public.logged_working_sets(p_user) l
    join (select x.id, x.catalog_key, public.is_assisted(x.catalog_key) assisted from public.exercises x) lift on lift.id = l.exercise_id
    where (coalesce(l.reps, 0) > 0 or coalesce(l.seconds, 0) > 0)
      and (p_ids is null or l.exercise_id = any(p_ids))
      and public.is_assisted(coalesce(l.catalog_key, lift.catalog_key)) = lift.assisted
    order by l.exercise_id, case when lift.assisted then -l.weight else l.weight end desc, l.reps desc nulls last, l.workout_date, l.session_no
  ) t
  join public.exercises e on e.id = t.exercise_id
  where e.user_id = p_user or exists (
    select 1 from public.templates tp join public.routine_bookmarks rb on rb.routine_id = tp.routine_id
    where rb.user_id = p_user and t.exercise_id = any(tp.exercise_ids));
end;
$$;

drop function public.cancel_workout_draft(date, bigint);
create or replace function public.cancel_workout_draft(p_workout_date date, p_started_at bigint, p_session integer default 1)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or p_started_at is null or p_started_at <= 0 or p_workout_date is null
    or p_workout_date not between date '2000-01-01' and current_date + 1 or p_session not between 1 and 9 then
    raise exception 'Invalid draft';
  end if;
  -- Serialize even the first write, when there is no history row to lock yet.
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');
  insert into public.workout_cancellations as c (user_id, workout_date, session_no, started_at) values (uid, p_workout_date, p_session, p_started_at)
    on conflict (user_id, workout_date, session_no) do update
    set started_at = greatest(c.started_at, excluded.started_at);
  delete from public.workout_history w where w.user_id = uid and w.workout_date = p_workout_date and w.session_no = p_session
    and w.workout_status = 3 and w.performance_snapshot->>'started_at' = p_started_at::text;
  return found;
end;
$$;
revoke all on function public.cancel_workout_draft(date, bigint, integer) from public, anon, authenticated;
grant execute on function public.cancel_workout_draft(date, bigint, integer) to authenticated;

drop function public.complete_workout_session(date, uuid, text, integer, jsonb, jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.complete_workout_session(p_workout_date date, p_template_id uuid, p_template_name text, p_duration_seconds integer, p_reps jsonb, p_times jsonb, p_exercises jsonb, p_session integer default 1)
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
    where user_id = uid and workout_date = p_workout_date and session_no = p_session for update;
  if found and workout_row.workout_status <> 3 then
    if workout_row.workout_status = 0 and workout_row.workout_snapshot->>'submission' = fingerprint then
      return jsonb_build_object('workout', to_jsonb(workout_row), 'updated_exercises', '[]'::jsonb, 'replayed', true);
    end if;
    raise exception 'This session already has a different log. Refresh before continuing.' using errcode = 'PT409';
  end if;
  session_start := (p_exercises->0->>'session_started_at')::bigint;
  session_note := nullif(left(btrim(coalesce(p_exercises->0->>'session_note', '')), 2000), '');
  if exists (select 1 from public.workout_cancellations c where c.user_id = uid
    and c.workout_date = p_workout_date and c.session_no = p_session and c.started_at >= coalesce(session_start, 0)) then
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
    workout_snapshot,
    session_no,
    planned_minute,
    started_minute,
    plan_id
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
    ) || jsonb_strip_nulls(jsonb_build_object('started_at', session_start)),
    jsonb_strip_nulls(jsonb_build_object('notes', session_note, 'block', case when jsonb_typeof(p_exercises->0->'block') = 'object'
        and octet_length((p_exercises->0->'block')::text) <= 300 then p_exercises->0->'block' end))
      || jsonb_build_object('exercises', snap_exercises, 'submission', fingerprint),
    p_session,
    public.sane(p_exercises->0->'start'->'planned', 0, 1439), public.sane(p_exercises->0->'start'->'at', 0, 1439),
    (select p.id from public.planned_sessions p where p.id = (p_exercises->0->'start'->>'plan_id')::uuid and p.user_id = uid)
  )
  on conflict (user_id, workout_date, session_no) do update set
    template_id = excluded.template_id,
    template_name_snapshot = excluded.template_name_snapshot,
    workout_status = 0,
    is_skipped = false,
    duration_seconds = excluded.duration_seconds,
    is_perfect_day = excluded.is_perfect_day,
    performance_snapshot = excluded.performance_snapshot,
    workout_snapshot = excluded.workout_snapshot,
    planned_minute = coalesce(excluded.planned_minute, public.workout_history.planned_minute),
    started_minute = coalesce(excluded.started_minute, public.workout_history.started_minute),
    plan_id = coalesce(excluded.plan_id, public.workout_history.plan_id)
  returning * into workout_row;

  return jsonb_build_object(
    'workout', to_jsonb(workout_row),
    'updated_exercises', updated_exercises
  );
end;
$function$;
revoke all on function public.complete_workout_session(date, uuid, text, integer, jsonb, jsonb, jsonb, integer) from public, anon, authenticated;
grant execute on function public.complete_workout_session(date, uuid, text, integer, jsonb, jsonb, jsonb, integer) to authenticated;

drop function public.save_workout_progress(date, uuid, text, jsonb);
CREATE OR REPLACE FUNCTION public.save_workout_progress(p_workout_date date, p_template_id uuid, p_template_name text, p_performance_snapshot jsonb, p_session integer default 1)
 RETURNS workout_history
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  row public.workout_history;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  -- Serialize even the first write, when there is no history row to lock yet.
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');

  select * into row from public.workout_history where user_id = uid and workout_date = p_workout_date and session_no = p_session for update;
  if found and row.workout_status <> 3 then return row; end if;
  if exists (select 1 from public.workout_cancellations c
    where c.user_id = uid and c.workout_date = p_workout_date and c.session_no = p_session
      and c.started_at >= coalesce((p_performance_snapshot->>'started_at')::bigint,0)) then
    raise exception 'Session was cancelled' using errcode = 'PT409';
  end if;
  if row.workout_status = 3 and (
    row.template_id is distinct from p_template_id
    or (row.performance_snapshot ? 'started_at' and
      row.performance_snapshot->>'started_at' is distinct from p_performance_snapshot->>'started_at')
    or coalesce((row.performance_snapshot->>'revision')::bigint,0) >
      coalesce((p_performance_snapshot->>'revision')::bigint,0)
    or (row.performance_snapshot->>'revision' = p_performance_snapshot->>'revision'
      and (row.performance_snapshot - array['duration_seconds', 'start']) is distinct from (p_performance_snapshot - array['duration_seconds', 'start']))) then
    raise exception 'A different or newer workout draft exists' using errcode = 'PT409';
  end if;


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
    workout_snapshot,
    session_no,
    planned_minute,
    started_minute,
    plan_id
  ) values (
    uid,
    p_workout_date,
    p_template_id,
    p_template_name,
    3,
    false,
    null,
    false,
    coalesce(p_performance_snapshot, '{}'::jsonb),
    '{"in_progress": true}'::jsonb,
    p_session,
    public.sane(p_performance_snapshot->'start'->'planned', 0, 1439), public.sane(p_performance_snapshot->'start'->'at', 0, 1439),
    (select p.id from public.planned_sessions p where p.id = (p_performance_snapshot->'start'->>'plan_id')::uuid and p.user_id = uid)
  )
  on conflict (user_id, workout_date, session_no) do update set
    template_id = excluded.template_id,
    template_name_snapshot = excluded.template_name_snapshot,
    workout_status = 3,
    is_skipped = false,
    duration_seconds = null,
    is_perfect_day = false,
    performance_snapshot = excluded.performance_snapshot,
    workout_snapshot = '{"in_progress": true}'::jsonb,
    planned_minute = coalesce(excluded.planned_minute, public.workout_history.planned_minute),
    started_minute = coalesce(excluded.started_minute, public.workout_history.started_minute),
    plan_id = coalesce(excluded.plan_id, public.workout_history.plan_id)
  returning * into row;

  return row;
end;
$function$;
revoke all on function public.save_workout_progress(date, uuid, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.save_workout_progress(date, uuid, text, jsonb, integer) to authenticated;

drop function public.skip_workout_log(date, uuid, text);
CREATE OR REPLACE FUNCTION public.skip_workout_log(p_workout_date date, p_template_id uuid, p_template_name text, p_session integer default 1, p_start jsonb default '{}'::jsonb)
 RETURNS workout_history
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  row public.workout_history;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  -- Serialize even the first write, when there is no history row to lock yet.
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');
  select * into row from public.workout_history where user_id = uid and workout_date = p_workout_date and session_no = p_session for update;
  if found then
    if row.workout_status = 1 then return row; end if;
    raise exception 'Cannot skip an existing workout' using errcode = 'PT409';
  end if;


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
    workout_snapshot,
    session_no,
    planned_minute,
    plan_id
  ) values (
    uid,
    p_workout_date,
    p_template_id,
    p_template_name,
    1,
    true,
    null,
    false,
    '{}'::jsonb,
    '{"skipped": true}'::jsonb,
    p_session,
    public.sane(p_start->'planned', 0, 1439),
    (select p.id from public.planned_sessions p where p.id = (p_start->>'plan_id')::uuid and p.user_id = uid)
  )
  returning * into row;

  return row;
end;
$function$;
revoke all on function public.skip_workout_log(date, uuid, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.skip_workout_log(date, uuid, text, integer, jsonb) to authenticated;

drop function public.delete_workout_log(date);
CREATE OR REPLACE FUNCTION public.delete_workout_log(p_workout_date date, p_session integer default 1)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  gone public.workout_history;
  ex jsonb;
  ex_id uuid;
  ids uuid[] := '{}';
  before_secs int;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  -- Serialize even the first write, when there is no history row to lock yet.
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');

  delete from public.workout_history
  where user_id = uid
    and workout_date = p_workout_date and session_no = p_session
  returning * into gone;
  if not found or gone.workout_status <> 0
    or jsonb_typeof(gone.workout_snapshot->'exercises') is distinct from 'array' then
    return;
  end if;

  for ex in select value from jsonb_array_elements(gone.workout_snapshot->'exercises') loop
    continue when ex->>'exercise_id' !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
      or ex->>'exercise_id' is null;
    ex_id := (ex->>'exercise_id')::uuid;
    ids := array_append(ids, ex_id);
    -- A later session was trained on the new load. Leave it alone.
    continue when exists (select 1 from public.workout_history w
      where w.user_id = uid and w.workout_status = 0 and (w.workout_date, w.session_no) > (p_workout_date, p_session)
        and w.workout_snapshot->'exercises' @> jsonb_build_array(jsonb_build_object('exercise_id', ex_id)));
    if ex->>'exercise_type' = 'reps' and jsonb_typeof(ex->'weight_before') = 'number'
      and jsonb_typeof(ex->'weight_after') = 'number' then
      if coalesce((ex->>'override')::boolean, false) then
        update public.templates t set exercise_overrides =
          jsonb_set(t.exercise_overrides, array[ex_id::text, 'current_weight'], ex->'weight_before')
        where t.id = gone.template_id
          and (t.exercise_overrides->ex_id::text->>'current_weight')::real = (ex->>'weight_after')::real
          and exists (select 1 from public.routines r where r.id = t.routine_id and r.user_id = uid);
      else
        update public.exercises e set current_weight = (ex->>'weight_before')::real
        where e.id = ex_id and e.user_id = uid and e.exercise_type = 'reps'
          and e.current_weight = (ex->>'weight_after')::real;
      end if;
    elsif ex->>'exercise_type' = 'time' and jsonb_typeof(ex->'next_seconds') = 'number'
      and not coalesce((ex->>'override')::boolean, false) then
      before_secs := coalesce((ex->>'target_minutes')::int, 0) * 60 + coalesce((ex->>'target_seconds')::int, 0);
      update public.exercises e set target_minutes = before_secs / 60, target_seconds = before_secs % 60
      where e.id = ex_id and e.user_id = uid and e.exercise_type = 'time' and before_secs > 0
        and e.target_minutes * 60 + e.target_seconds = (ex->>'next_seconds')::int;
    end if;
  end loop;
  perform public.rebuild_personal_bests(uid, ids);
end;
$function$;
revoke all on function public.delete_workout_log(date, integer) from public, anon, authenticated;
grant execute on function public.delete_workout_log(date, integer) to authenticated;

drop function public.amend_workout_log(date, jsonb, text);
create or replace function public.amend_workout_log(p_workout_date date, p_exercises jsonb, p_notes text default null, p_session integer default 1)
returns public.workout_history language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  log public.workout_history;
  ex jsonb;
  change jsonb;
  s jsonb;
  ex_id uuid;
  sets jsonb;
  item jsonb;
  out_exercises jsonb := '[]'::jsonb;
  ids uuid[] := '{}';
  is_reps boolean;
  kind text;
  kg real;
  amount int;
  effort int;
  n int;
  hits int;
  volume numeric := 0;
  counted int := 0;
  records int := 0;
  perfect boolean := true;
  prior_weight real; prior_reps int; prior_e1rm real; prior_seconds int; prior_distance real; far real; has_prior boolean;
  prs text[]; set_prs text[];
  goal int;
  lift_key text; assisted boolean;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if jsonb_typeof(p_exercises) is distinct from 'object' or pg_column_size(p_exercises) > 262144 then
    raise exception 'Invalid workout payload';
  end if;
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');
  select * into log from public.workout_history w
    where w.user_id = uid and w.workout_date = p_workout_date and w.session_no = p_session and w.workout_status = 0 for update;
  if not found or jsonb_typeof(log.workout_snapshot->'exercises') is distinct from 'array' then
    raise exception 'No finished workout on this day' using errcode = 'PT404';
  end if;

  for ex in select value from jsonb_array_elements(log.workout_snapshot->'exercises') loop
    ex_id := (ex->>'exercise_id')::uuid;
    ids := array_append(ids, ex_id);
    is_reps := ex->>'exercise_type' is distinct from 'time';
    change := p_exercises->(ex_id::text);
    sets := case when jsonb_typeof(change->'sets') = 'array' then change->'sets' else coalesce(ex->'sets', '[]'::jsonb) end;
    if jsonb_array_length(sets) > 24 then raise exception 'Too many sets'; end if;
    goal := case when is_reps then coalesce((ex->>'target_reps')::int, 0)
      else coalesce((ex->>'target_minutes')::int, 0) * 60 + coalesce((ex->>'target_seconds')::int, 0) end;
    lift_key := coalesce(nullif(ex->>'catalog_key', ''), (select e.catalog_key from public.exercises e where e.id = ex_id));
    assisted := public.is_assisted(lift_key);
    select case when assisted then min(l.weight) else max(l.weight) end, max(public.estimated_1rm(l.weight, l.reps)), max(l.seconds), max(l.distance), count(*) > 0
      into prior_weight, prior_e1rm, prior_seconds, prior_distance, has_prior
      from public.logged_working_sets(uid) l where l.exercise_id = ex_id and (l.workout_date, l.session_no) < (p_workout_date, p_session)
        and (coalesce(l.reps, 0) > 0 or coalesce(l.seconds, 0) > 0)
        and public.is_assisted(coalesce(l.catalog_key, lift_key)) = assisted;
    select max(l.reps) into prior_reps from public.logged_working_sets(uid) l
      where l.exercise_id = ex_id and (l.workout_date, l.session_no) < (p_workout_date, p_session) and l.weight = prior_weight
        and public.is_assisted(coalesce(l.catalog_key, lift_key)) = assisted;
    if not assisted then prior_weight := coalesce(prior_weight, 0); end if; prior_reps := coalesce(prior_reps, 0);
    prior_e1rm := coalesce(prior_e1rm, 0); prior_seconds := coalesce(prior_seconds, 0); prior_distance := coalesce(prior_distance, 0);

    item := '[]'::jsonb; n := 0; hits := 0; prs := '{}';
    for s in select value from jsonb_array_elements(sets) loop
      n := n + 1;
      set_prs := '{}';
      kind := coalesce(s->>'type', 'working');
      effort := (s->>'rir')::int;
      kg := coalesce((s->>'weight')::real, (ex->>'weight_before')::real, 0);
      amount := case when is_reps then (s->>'reps_completed')::int else (s->>'seconds_completed')::int end;
      far := nullif((s->>'distance')::real, 0);
      if kind not in ('working','warmup','drop','failure') or kg not between 0 and 500 or coalesce(far, 0) not between 0 and 1000000
        or coalesce(effort, 0) not between 0 and 10
        or coalesce(amount, 0) not between 0 and (case when is_reps then 999 else 86400 end) then
        raise exception 'Invalid set';
      end if;
      if coalesce(amount, 0) > 0 and kind <> 'warmup' then
        counted := counted + 1;
        if is_reps then
          if not assisted then volume := volume + amount * kg::numeric; end if;
          if amount >= goal and coalesce(not public.outdoes((ex->>'weight_before')::real, kg, assisted), true) then hits := hits + 1; end if;
          if public.outdoes(kg, prior_weight, assisted) then set_prs := set_prs || 'weight'::text;
          elsif kg = prior_weight and amount > prior_reps then set_prs := set_prs || 'reps'::text; end if;
          if not assisted and public.estimated_1rm(kg, amount) > prior_e1rm then set_prs := set_prs || 'e1rm'::text; end if;
          if public.outdoes(kg, prior_weight, assisted) or (kg = prior_weight and amount > prior_reps) then
            prior_weight := kg; prior_reps := amount;
          end if;
          prior_e1rm := greatest(prior_e1rm, public.estimated_1rm(kg, amount));
        else
          if amount >= goal then hits := hits + 1; end if;
          if amount > prior_seconds then set_prs := set_prs || 'time'::text; prior_seconds := amount; end if;
          if not assisted and kg > prior_weight then set_prs := set_prs || 'weight'::text; prior_weight := kg; end if;
          if far > prior_distance then set_prs := set_prs || 'distance'::text; prior_distance := far; end if;
        end if;
      end if;
      if not has_prior then set_prs := '{}'; end if;
      prs := array(select distinct x from unnest(prs || set_prs) x order by x);
      item := item || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'set_number', n,
        'reps_completed', case when is_reps and amount > 0 then amount end,
        'weight', case when amount > 0 and (is_reps or kg > 0) then kg end,
        'distance', case when not is_reps and amount > 0 then far end,
        'seconds_completed', case when not is_reps then amount end,
        'type', nullif(kind, 'working'), 'rir', effort,
        'is_pr', case when cardinality(set_prs) > 0 then true end,
        'prs', case when cardinality(set_prs) > 0 then to_jsonb(set_prs) end)));
    end loop;
    perfect := perfect and hits >= greatest(1, coalesce((ex->>'target_sets')::int, 1));
    if cardinality(prs) > 0 then records := records + 1; end if;
    ex := (ex - 'exercise_is_pr' - 'prs') || jsonb_build_object('sets', item);
    if cardinality(prs) > 0 then ex := ex || jsonb_build_object('exercise_is_pr', true, 'prs', to_jsonb(prs)); end if;
    if change ? 'note' then
      ex := ex - 'note';
      if nullif(btrim(coalesce(change->>'note', '')), '') is not null then
        ex := ex || jsonb_build_object('note', left(btrim(change->>'note'), 500));
      end if;
    end if;
    out_exercises := out_exercises || jsonb_build_array(ex);
  end loop;
  if counted = 0 then raise exception 'Log at least one set'; end if;

  update public.workout_history w set
    is_perfect_day = perfect,
    performance_snapshot = w.performance_snapshot || jsonb_build_object(
      'total_volume_kg', round(volume)::int, 'total_sets', counted, 'pr_count', records),
    workout_snapshot = case when p_notes is null then w.workout_snapshot
        when btrim(p_notes) = '' then w.workout_snapshot - 'notes'
        else w.workout_snapshot || jsonb_build_object('notes', left(btrim(p_notes), 2000)) end
      || jsonb_build_object('exercises', out_exercises, 'amended', true)
  where w.user_id = uid and w.workout_date = p_workout_date and w.session_no = p_session
  returning * into log;
  perform public.rebuild_personal_bests(uid, ids);
  return log;
end;
$$;
revoke all on function public.amend_workout_log(date, jsonb, text, integer) from public, anon, authenticated;
grant execute on function public.amend_workout_log(date, jsonb, text, integer) to authenticated;

create or replace function public.api_put_workout(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  day date := (a->>'date')::date;
  slot int := (a->>'session')::int;
  held public.workout_history;
  saved public.workout_history;
  stale uuid[];
  requests jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text), day - date '2000-01-01');
  if slot is null then
    -- The same request again, then a session this one fills in, then the next free place in the day.
    select w.session_no into slot from public.workout_history w where w.user_id = p_user and w.workout_date = day
      and (coalesce(w.workout_snapshot->'requests', '[]'::jsonb) ? (a->>'request') or w.workout_status = 2
        or (w.workout_status = 1 and (w.template_id is null or w.template_id = (a->>'template_id')::uuid or w.template_name_snapshot = a->>'name'))
        or (w.workout_status = 0 and (a->>'name' is null or w.template_name_snapshot = left(a->>'name', 80)) and not coalesce((a->>'another')::boolean, false)))
      order by coalesce(w.workout_snapshot->'requests', '[]'::jsonb) ? (a->>'request') desc, w.workout_status = 0 desc, w.session_no limit 1;
    slot := coalesce(slot, public.next_session(p_user, day));
  end if;
  select * into held from public.workout_history w where w.user_id = p_user and w.workout_date = day and w.session_no = slot for update;
  if held.workout_status = 0 and coalesce(held.workout_snapshot->'requests', '[]'::jsonb) ? (a->>'request') then
    return jsonb_build_object('workout', to_jsonb(held) - 'user_id', 'replayed', true);
  end if;
  if held.workout_status = 3 then
    raise exception 'This workout is still in progress in the app' using errcode = 'PT409', hint = 'workout_in_progress';
  end if;
  if held.workout_status = 0 and a->>'mode' = 'create' then
    raise exception '% is already logged on %', coalesce(held.template_name_snapshot, 'A workout'), day using errcode = 'PT409', hint = 'workout_exists';
  end if;
  if a ? 'expected' and held.updated_at is distinct from (a->>'expected')::timestamptz then
    raise exception 'The workout changed while this request was running' using errcode = 'PT409', hint = 'workout_changed';
  end if;
  if exists (select 1 from jsonb_array_elements(a->'exercises') e where not exists (
      select 1 from public.exercises x where x.id = (e->>'exercise_id')::uuid)
    and not exists (select 1 from jsonb_array_elements(coalesce(a->'new_exercises', '[]'::jsonb)) x where x->>'id' = e->>'exercise_id')
    and not exists (select 1 from jsonb_array_elements(coalesce(held.workout_snapshot->'exercises', '[]'::jsonb)) x where x->>'exercise_id' = e->>'exercise_id')) then
    raise exception 'Exercise not found' using errcode = 'PT422';
  end if;
  perform public.api_add_exercises(p_user, a->'new_exercises');

  requests := (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select x from jsonb_array_elements(coalesce(held.workout_snapshot->'requests', '[]'::jsonb))
    with ordinality t(x, n) order by n desc limit 9) y) || to_jsonb(a->>'request');
  stale := array(select (e->>'exercise_id')::uuid from jsonb_array_elements(coalesce(held.workout_snapshot->'exercises', '[]'::jsonb)) e
    where e->>'exercise_id' ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$');

  -- Store it quietly, let the correction path check every set and work out totals
  -- and records, then announce the finished result once.
  perform set_config('app.event', 'off', true);
  insert into public.workout_history as w (user_id, workout_date, template_id, template_name_snapshot, workout_status, is_skipped,
      duration_seconds, is_perfect_day, performance_snapshot, workout_snapshot, session_no, planned_minute, started_minute, effort)
    values (p_user, day, (select t.id from public.templates t join public.routines r on r.id = t.routine_id
        where t.id = (a->>'template_id')::uuid and (r.user_id = p_user or exists (
          select 1 from public.routine_bookmarks b where b.user_id = p_user and b.routine_id = r.id))),
      left(a->>'name', 80), 0, false, case when a->>'duration_seconds' is not null then greatest(1, least(86400, (a->>'duration_seconds')::int)) end, false,
      jsonb_strip_nulls(jsonb_build_object('started_at', a->'started_at')),
      jsonb_build_object('exercises', a->'exercises', 'source', 'api') || jsonb_strip_nulls(jsonb_build_object('notes', nullif(left(btrim(a->>'notes'), 2000), ''))),
      slot, public.sane(a->'planned_minute', 0, 1439), public.sane(a->'started_minute', 0, 1439), public.sane(a->'effort', 1, 10))
    on conflict (user_id, workout_date, session_no) do update set template_id = excluded.template_id, template_name_snapshot = excluded.template_name_snapshot,
      workout_status = 0, is_skipped = false, duration_seconds = excluded.duration_seconds,
      performance_snapshot = excluded.performance_snapshot, workout_snapshot = excluded.workout_snapshot,
      planned_minute = case when a ? 'planned_minute' then excluded.planned_minute else w.planned_minute end,
      started_minute = case when a ? 'started_minute' then excluded.started_minute else w.started_minute end,
      effort = case when a ? 'effort' then excluded.effort else w.effort end;
  perform public.amend_workout_log(day, '{}'::jsonb, null, slot);
  if cardinality(stale) > 0 then perform public.rebuild_personal_bests(p_user, stale); end if;
  perform set_config('app.event', case when held.workout_status = 0 then 'workout.updated' else 'workout.completed' end, true);
  update public.workout_history w set workout_snapshot = (w.workout_snapshot - 'amended') || jsonb_build_object('requests', requests)
    where w.user_id = p_user and w.workout_date = day and w.session_no = slot returning * into saved;
  perform set_config('app.event', '', true);
  return jsonb_build_object('workout', to_jsonb(saved) - 'user_id', 'replayed', false);
end;
$$;

create or replace function public.api_edit(p_user uuid, p_action text, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  out jsonb := '[]'::jsonb;
  item jsonb;
  log public.workout_history;
  person public.profiles;
  reading public.body_readings;
  stat public.tracked_stats;
  change jsonb;
  target date;
  found_id uuid;
  slot int;
begin
  case p_action
  when 'edit_routine' then
    perform public.api_edit_routine(p_user, a);
    out := jsonb_build_object('saved', true);

  when 'edit_account' then
    if a ? 'preferences' then
      perform public.ensure_username_row(p_user);
      update public.usernames u set preferences = u.preferences || (a->'preferences') where u.user_id = p_user;
    end if;
    if a ? 'profile' then
      change := a->'profile';
      select * into person from public.profiles p where p.user_id = p_user for update;
      person := jsonb_populate_record(person, change - array['user_id', 'created_at', 'updated_at']);
      perform public.save_profile(person.sex, person.date_of_birth, person.height_cm, person.activity);
    end if;
    out := jsonb_build_object('saved', true);

  when 'save_readings' then
    if jsonb_array_length(a->'rows') not between 1 and 500 then raise exception 'Send between 1 and 500 weigh-ins' using errcode = 'PT422'; end if;
    perform pg_advisory_xact_lock(hashtext(p_user::text), -5);
    for item in select value from jsonb_array_elements(a->'rows') loop
      -- Two weigh-ins at the same instant are one weigh-in, so a list can be sent again.
      select * into reading from public.body_readings b where b.user_id = p_user and b.measured_at = (item->>'measured_at')::timestamptz order by b.created_at limit 1;
      if found then
        update public.body_readings b set weight_kg = (item->>'weight_kg')::numeric, heart_rate = coalesce((item->>'heart_rate')::smallint, b.heart_rate),
            device_label = coalesce(item->>'source', b.device_label), updated_at = now()
          where b.id = reading.id returning to_jsonb(b) into change;
      else
        change := public.save_body_reading(null, (item->>'measured_at')::timestamptz, (item->>'weight_kg')::numeric, (item->>'heart_rate')::smallint,
          null, null, null, 'manual', item->>'source');
      end if;
      out := out || jsonb_build_array(change - array['user_id', 'impedance_raw']);
    end loop;

  when 'edit_reading' then
    update public.body_readings b set weight_kg = coalesce((a->>'weight_kg')::numeric, b.weight_kg), measured_at = coalesce((a->>'measured_at')::timestamptz, b.measured_at),
        heart_rate = case when a ? 'heart_rate' then (a->>'heart_rate')::smallint else b.heart_rate end,
        device_label = case when a ? 'source' then a->>'source' else b.device_label end, updated_at = now()
      where b.id = (a->>'id')::uuid and b.user_id = p_user returning to_jsonb(b) - array['user_id', 'impedance_raw'] into out;
    if out is null then raise exception 'Weigh-in not found' using errcode = 'PT404'; end if;

  when 'log_metrics' then out := public.api_log_metric(p_user, a->>'metric', a->>'unit', a->'rows');

  when 'save_metric' then
    perform pg_advisory_xact_lock(hashtext(p_user::text), -4);
    if exists (select 1 from public.tracked_stats t where t.user_id = p_user and lower(btrim(t.name)) = lower(btrim(a->>'name'))
        and t.id is distinct from (a->>'id')::uuid) then
      raise exception 'You already have a metric called %', a->>'name' using errcode = 'PT409', hint = 'metric_exists';
    end if;
    if a->>'id' is null then
      if (select count(*) from public.tracked_stats t where t.user_id = p_user) >= 20 then raise exception 'The limit is 20 metrics' using errcode = 'PT422'; end if;
      insert into public.tracked_stats (user_id, name, display_order) values (p_user, btrim(a->>'name'),
        (select coalesce(max(t.display_order), -1) + 1 from public.tracked_stats t where t.user_id = p_user)) returning * into stat;
    else
      select * into stat from public.tracked_stats t where t.id = (a->>'id')::uuid and t.user_id = p_user for update;
      if not found then raise exception 'Metric not found' using errcode = 'PT404'; end if;
    end if;
    update public.tracked_stats t set name = coalesce(btrim(a->>'name'), t.name), unit = coalesce(a->>'unit', t.unit),
        has_target = case when a ? 'target' then a->>'target' is not null else t.has_target end,
        target_value = case when a ? 'target' then (a->>'target')::real else t.target_value end,
        target_prefers_lower = coalesce((a->>'lower_is_better')::boolean, t.target_prefers_lower)
      where t.id = stat.id returning to_jsonb(t) - 'user_id' into out;

  when 'delete_metric' then
    delete from public.tracked_stats t where t.id = (a->>'id')::uuid and t.user_id = p_user returning t.id into found_id;
    if found_id is null then raise exception 'Metric not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);

  when 'edit_webhook' then
    update public.api_webhooks w set events = case when a ? 'events' then array(select jsonb_array_elements_text(a->'events')) else w.events end,
        active = coalesce((a->>'active')::boolean, w.active), failures = case when (a->>'active')::boolean then 0 else w.failures end
      where w.id = (a->>'id')::uuid and w.user_id = p_user returning to_jsonb(w) - array['user_id', 'secret'] into out;
    if out is null then raise exception 'Webhook not found' using errcode = 'PT404'; end if;
    -- What piled up before a pause is old news.
    if not (out->>'active')::boolean then delete from public.api_deliveries d where d.webhook_id = (a->>'id')::uuid; end if;

  when 'skip_workout' then
    perform pg_advisory_xact_lock(hashtext(p_user::text), (a->>'date')::date - date '2000-01-01');
    slot := (a->>'session')::int;
    if slot is null then
      select w.session_no into slot from public.workout_history w where w.user_id = p_user and w.workout_date = (a->>'date')::date
        and (a->>'template_id' is null or w.template_id = (a->>'template_id')::uuid) order by w.workout_status = 1, w.session_no limit 1;
      slot := coalesce(slot, public.next_session(p_user, (a->>'date')::date));
    end if;
    if exists (select 1 from public.workout_history w where w.user_id = p_user and w.workout_date = (a->>'date')::date and w.session_no = slot and w.workout_status <> 1) then
      raise exception 'Something is already logged on %', a->>'date' using errcode = 'PT409', hint = 'day_taken';
    end if;
    out := to_jsonb(public.skip_workout_log((a->>'date')::date, (a->>'template_id')::uuid, a->>'name', slot, coalesce(a->'start', '{}'::jsonb))) - 'user_id';

  when 'move_workout' then
    target := (a->>'to')::date;
    -- Always the earlier day first, so two moves cannot wait for each other.
    perform pg_advisory_xact_lock(hashtext(p_user::text), least(target, (a->>'date')::date) - date '2000-01-01');
    perform pg_advisory_xact_lock(hashtext(p_user::text), greatest(target, (a->>'date')::date) - date '2000-01-01');
    select * into log from public.workout_history w where w.user_id = p_user and w.workout_date = (a->>'date')::date and w.session_no = coalesce((a->>'session')::int, 1) and w.workout_status = 0 for update;
    if not found then raise exception 'No finished workout on %', a->>'date' using errcode = 'PT404'; end if;
    if a ? 'expected' and log.updated_at is distinct from (a->>'expected')::timestamptz then
      raise exception 'The workout changed while this request was running' using errcode = 'PT409', hint = 'workout_changed';
    end if;
    slot := public.next_session(p_user, target);
    -- A follower of the change feed knows workouts by their day: one goes, another appears.
    perform set_config('app.event', 'off', true);
    update public.workout_history w set workout_date = target, session_no = slot where w.user_id = p_user and w.workout_date = log.workout_date and w.session_no = log.session_no;
    perform public.amend_workout_log(target, '{}'::jsonb, null, slot);
    perform public.emit_api_event(p_user, 'workout.deleted', jsonb_build_object('date', log.workout_date, 'session', log.session_no, 'name', coalesce(log.template_name_snapshot, 'Workout')), log.workout_date >= current_date - 7);
    perform set_config('app.event', 'workout.completed', true);
    update public.workout_history w set workout_snapshot = w.workout_snapshot - 'amended' where w.user_id = p_user and w.workout_date = target and w.session_no = slot
      returning to_jsonb(w) - 'user_id' into out;
    perform set_config('app.event', '', true);

  else raise exception 'Unknown action' using errcode = 'PT404';
  end case;
  return out;
end;
$$;

create or replace function public.record_api_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  mode text := coalesce(current_setting('app.event', true), '');
  was int; is_now int; kind text; data jsonb; push boolean;
begin
  -- Rows also disappear while an account is being deleted.
  if mode = 'off' or not exists (select 1 from auth.users u where u.id = (r->>'user_id')::uuid) then return null; end if;
  if tg_table_name = 'workout_history' then
    was := (o->>'workout_status')::int; is_now := (n->>'workout_status')::int;
    kind := case
      when is_now is null then case when was = 0 then 'workout.deleted' end
      when is_now = 0 and was is distinct from 0 then 'workout.completed'
      when is_now = 0 and n - 'updated_at' is distinct from o - 'updated_at' then 'workout.updated'
      when is_now = 3 and was is distinct from 3 then 'workout.started'
      when is_now = 1 and was is distinct from 1 then 'workout.skipped' end;
    if kind is not null and mode like 'workout.%' then kind := mode; end if;
    data := jsonb_build_object('date', r->>'workout_date', 'session', r->'session_no', 'name', coalesce(r->>'template_name_snapshot', 'Workout'));
    if kind in ('workout.completed', 'workout.updated') then
      data := data || jsonb_build_object('duration_seconds', r->'duration_seconds', 'sets', coalesce(r->'performance_snapshot'->'total_sets', '0'),
        'volume_kg', coalesce(r->'performance_snapshot'->'total_volume_kg', '0'), 'records', coalesce(r->'performance_snapshot'->'pr_count', '0'));
    end if;
    if kind in ('workout.started', 'workout.completed') and r->>'planned_minute' is not null and r->>'started_minute' is not null then
      data := data || jsonb_build_object('late_minutes', (r->>'started_minute')::int - (r->>'planned_minute')::int);
    end if;
    -- Importing or erasing years of history is not news.
    push := (r->>'workout_date')::date >= current_date - 7;
  elsif tg_table_name = 'body_readings' then
    kind := case when n is null then 'body.deleted' when o is null then 'body.logged'
      when (n->'weight_kg', n->'measured_at', n->'heart_rate') is distinct from (o->'weight_kg', o->'measured_at', o->'heart_rate') then 'body.updated' end;
    data := jsonb_build_object('id', r->'id', 'measured_at', r->'measured_at', 'weight_kg', r->'weight_kg');
    push := (r->>'measured_at')::timestamptz >= now() - interval '7 days';
  else
    if n is null then kind := 'metric.deleted';
    elsif o is null or o->'value' is distinct from n->'value' then kind := 'metric.logged'; end if;
    data := jsonb_build_object('metric_id', r->'stat_id', 'metric', r->'stat_name_snapshot', 'date', r->'log_date',
      'value', r->'value', 'unit', r->'stat_unit_snapshot');
    push := (r->>'log_date')::date >= current_date - 7;
  end if;
  if kind is not null then perform public.emit_api_event((r->>'user_id')::uuid, kind, data, push); end if;
  return null;
exception when others then
  raise warning 'api event skipped: %', sqlerrm;
  return null;
end;
$$;

create or replace function public.api_event_json(p_event public.api_events)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p_event.id, 'type', p_event.type, 'created_at', p_event.created_at, 'data', p_event.data,
    'message', case p_event.type
      when 'workout.completed' then format('%s done: %s sets, %s kg%s%s', p_event.data->>'name', p_event.data->>'sets', p_event.data->>'volume_kg',
        ' in ' || greatest(1, round((p_event.data->>'duration_seconds')::numeric / 60)) || ' min',
        case when coalesce((p_event.data->>'records')::int, 0) > 0 then format(', records in %s', p_event.data->>'records')
          || case when (p_event.data->>'records')::int = 1 then ' exercise' else ' exercises' end else '' end)
      when 'workout.started' then format('%s started%s', p_event.data->>'name',
        case when (p_event.data->>'late_minutes')::int > 5 then format(', %s min late', p_event.data->>'late_minutes') else '' end)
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
    'activity','activity_sessions','activity_devices','check_ins','blocks','plans');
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
    select coalesce(jsonb_agg(x.r order by case when forward then x.workout_date end, case when forward then x.session_no end, x.workout_date desc, x.session_no desc), '[]'::jsonb) into out from (
      select w.workout_date, w.session_no, to_jsonb(w) - case when (a->>'slim')::boolean then array['user_id', 'workout_snapshot'] else array['user_id'] end r
      from public.workout_history w where w.user_id = uid
        and (a->'statuses' is null or w.workout_status in (select v::int from jsonb_array_elements_text(a->'statuses') v))
        and (a->>'from' is null or w.workout_date >= (a->>'from')::date)
        and (a->>'to' is null or w.workout_date <= (a->>'to')::date)
        and (a->>'updated_since' is null or w.updated_at > (a->>'updated_since')::timestamptz)
        and (a->>'after' is null or case when forward
          then (w.workout_date, w.session_no) > (left(a->>'after', 10)::date, coalesce(nullif(substr(a->>'after', 12), '')::int, 1))
          else (w.workout_date, w.session_no) < (left(a->>'after', 10)::date, coalesce(nullif(substr(a->>'after', 12), '')::int, 1)) end)
        and (a->>'session' is null or w.session_no = (a->>'session')::int)
        and (a->>'exercise' is null or exists (select 1 from jsonb_array_elements(
          case when jsonb_typeof(w.workout_snapshot->'exercises') = 'array' then w.workout_snapshot->'exercises' else '[]'::jsonb end) e
          where e->>'exercise_id' = a->>'exercise' or lower(btrim(e->>'name')) = lower(btrim(a->>'exercise'))))
      order by case when forward then w.workout_date end, case when forward then w.session_no end, w.workout_date desc, w.session_no desc limit max_rows) x;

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
    if not exists (select 1 from public.workout_history w where w.user_id = uid and w.workout_date = (a->>'date')::date
        and w.session_no = coalesce((a->>'session')::int, 1) and w.workout_status <> 3) then
      raise exception 'No workout on %', a->>'date' using errcode = 'PT404';
    end if;
    perform public.delete_workout_log((a->>'date')::date, coalesce((a->>'session')::int, 1));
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
      'save_check_in', 'delete_check_in', 'save_block', 'delete_block', 'plans', 'save_plan', 'delete_plan', 'rate_workout' then
    out := public.api_training(uid, p_action, a, max_rows);

  else out := public.api_edit(uid, p_action, a);
  end case;

  return jsonb_build_object('data', out, 'key', case when key.id is not null then jsonb_build_object('id', key.id, 'name', key.name,
    'can_write', key.can_write, 'time_zone', key.time_zone, 'expires_at', key.expires_at, 'remaining', 300 - key.window_calls) end);
end;
$$;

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
  when 'plans' then
    select coalesce(jsonb_agg(to_jsonb(p) - 'user_id' order by p.on_date nulls first, p.start_minute nulls last, p.created_at), '[]'::jsonb) into out
      from public.planned_sessions p where p.user_id = p_user and (a->>'since' is null or p.on_date is null or p.on_date >= (a->>'since')::date);
  when 'save_plan' then out := public.write_plan(p_user, a);
  when 'delete_plan' then
    delete from public.planned_sessions p where p.user_id = p_user and p.id = (a->>'id')::uuid returning p.id::text into gone;
    if gone is null then raise exception 'Planned session not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'rate_workout' then out := to_jsonb(public.rate_workout((a->>'date')::date, coalesce((a->>'session')::int, 1), a - array['date', 'session'])) - 'user_id';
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
      'night', public.clean_night(item->'night'), 'phone', public.clean_phone(item->'phone'),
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
          when p_source = 'manual' then d.readings || jsonb_build_object('manual', (coalesce(d.readings->'manual', '{}'::jsonb) - case when clean ? 'sleep_minutes' then 'night' else '' end) || clean)
          else d.readings || jsonb_build_object(p_source, clean) end, updated_at = now();
    update public.activity_days d set
        steps = r.steps, distance_m = r.distance_m, floors = r.floors, active_minutes = r.active_minutes, vigorous_minutes = r.vigorous_minutes,
        sleep_minutes = (r.sleep->>'sleep_minutes')::int, resting_hr = r.resting_hr, hrv_ms = r.hrv_ms, hours = r.hours, night = r.sleep->'night', phone = r.phone
      from (select
          coalesce(max((v->>'steps')::int) filter (where k = 'manual'), max((v->>'steps')::int)) steps,
          coalesce(max((v->>'distance_m')::int) filter (where k = 'manual'), max((v->>'distance_m')::int)) distance_m,
          coalesce(max((v->>'floors')::int) filter (where k = 'manual'), max((v->>'floors')::int)) floors,
          coalesce(max((v->>'active_minutes')::int) filter (where k = 'manual'), max((v->>'active_minutes')::int)) active_minutes,
          coalesce(max((v->>'vigorous_minutes')::int) filter (where k = 'manual'), max((v->>'vigorous_minutes')::int)) vigorous_minutes,
          -- Keep times and duration from the same source, including duration-only corrections.
          (array_agg(v order by k = 'manual' desc, coalesce(v->'night'->>'kind' = 'guess', false),
            v ? 'night' desc, (v->'night'->>'sure')::numeric desc nulls last,
            (v->>'sleep_minutes')::int desc nulls last, k)
            filter (where v ? 'sleep_minutes' or v ? 'night'))[1] sleep,
          coalesce(max((v->>'resting_hr')::int) filter (where k = 'manual'), min((v->>'resting_hr')::int)) resting_hr,
          coalesce(max((v->>'hrv_ms')::real) filter (where k = 'manual'), max((v->>'hrv_ms')::real)) hrv_ms,
          (select array(select h::int from jsonb_array_elements_text(b.value->'hours') h) from public.activity_days y, jsonb_each(y.readings) b
            where y.user_id = p_user and y.day = target and b.value ? 'hours' order by (b.value->>'steps')::int desc nulls last limit 1) hours,
          (select b.value->'phone' from public.activity_days y, jsonb_each(y.readings) b where y.user_id = p_user and y.day = target and b.value ? 'phone'
            order by (b.value->'phone'->>'screen')::int desc nulls last limit 1) phone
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

create or replace function public.write_check_in(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  held public.check_ins;
  saved public.check_ins;
begin
  if (a->>'day')::date > current_date + 1 or (a->>'day')::date < date '2000-01-01' then raise exception 'Invalid day' using errcode = 'PT422'; end if;
  select * into held from public.check_ins c where c.user_id = p_user and c.day = (a->>'day')::date for update;
  if not found then held.sore := '{}'; held.pain := '{}'; held.tags := '{}'; end if;
  held := jsonb_populate_record(held, a - array['user_id', 'updated_at']);
  insert into public.check_ins as c (user_id, day, sleep_hours, sleep_quality, energy, stress, soreness, sore, pain, note, tags, bed_minute, wake_minute)
    values (p_user, held.day, held.sleep_hours, held.sleep_quality, held.energy, held.stress, held.soreness, coalesce(held.sore, '{}'), coalesce(held.pain, '{}'), nullif(btrim(held.note), ''),
      array(select distinct lower(btrim(t)) from unnest(coalesce(held.tags, '{}')) t where btrim(t) <> '' order by 1), held.bed_minute, held.wake_minute)
    on conflict (user_id, day) do update set sleep_hours = excluded.sleep_hours, sleep_quality = excluded.sleep_quality, energy = excluded.energy,
      stress = excluded.stress, soreness = excluded.soreness, sore = excluded.sore, pain = excluded.pain, note = excluded.note,
      tags = excluded.tags, bed_minute = excluded.bed_minute, wake_minute = excluded.wake_minute, updated_at = now()
    returning * into saved;
  return to_jsonb(saved) - 'user_id';
exception when check_violation then raise exception 'A value is outside the allowed range' using errcode = 'PT422';
end;
$$;

create or replace function public.save_athlete(p_training jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if jsonb_typeof(p_training) is distinct from 'object' or octet_length(p_training::text) > 32768 then
    raise exception 'Invalid training profile' using errcode = 'PT422';
  end if;
  insert into public.profiles as p (user_id, training) values (uid, p_training)
    on conflict (user_id) do update set training = excluded.training, updated_at = now();
  return p_training;
end;
$$;

notify pgrst, 'reload schema';

commit;
