-- The exercise catalog now ships inside the app. The database only remembers which
-- variation each exercise is (catalog_key) and which setup it was done on.
-- Timed sets can carry a weight and a distance: carries, weighted planks, runs.
begin;

create or replace function public.app_schema_version()
returns integer language sql immutable set search_path = '' as $$ select 20261229 $$;

alter table public.exercises add column if not exists catalog_key text;
alter table public.exercises add column if not exists setup_label text;
alter table public.exercise_personal_bests add column if not exists best_distance real default 0 not null;
alter table public.exercises drop constraint if exists exercises_time_no_weight,
  drop constraint if exists exercises_catalog_key_check, drop constraint if exists exercises_setup_label_check,
  add constraint exercises_catalog_key_check check (catalog_key is null or (char_length(catalog_key) <= 200 and catalog_key ~ '^[a-z0-9-]+([|][a-z]+=[a-z0-9]+)*$')),
  add constraint exercises_setup_label_check check (setup_label is null or char_length(btrim(setup_label)) between 1 and 40);

-- Help from a machine or a band is a weight that makes the lift easier, so less is better.
-- The catalog lives in the app. A test keeps this list equal to it.
create or replace function public.is_assisted(p_key text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_key ~ '^((pull-up|chin-up|dip)[|](.*[|])?equipment=(machine|band)|(muscle-up|nordic-curl)[|](.*[|])?equipment=band)([|]|$)', false)
$$;
revoke all on function public.is_assisted(text) from public, anon, authenticated;

-- Whether one weight is harder than another. Nothing to compare with counts as harder.
create or replace function public.outdoes(p_new real, p_old real, p_assisted boolean)
returns boolean language sql immutable set search_path = '' as $$
  select p_old is null or case when p_assisted then p_new < p_old else p_new > p_old end
$$;
revoke all on function public.outdoes(real, real, boolean) from public, anon, authenticated;

-- The result gains columns, which `create or replace` cannot do.
drop function if exists public.logged_working_sets(uuid);
create or replace function public.logged_working_sets(p_user uuid)
returns table (exercise_id uuid, workout_date date, weight real, reps integer, seconds integer, distance real, catalog_key text)
language sql stable set search_path = '' as $$
  select (e->>'exercise_id')::uuid, w.workout_date,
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
    order by l.exercise_id, case when lift.assisted then -l.weight else l.weight end desc, l.reps desc nulls last, l.workout_date
  ) t
  join public.exercises e on e.id = t.exercise_id
  where e.user_id = p_user or exists (
    select 1 from public.templates tp join public.routine_bookmarks rb on rb.routine_id = tp.routine_id
    where rb.user_id = p_user and t.exercise_id = any(tp.exercise_ids));
end;
$$;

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
      if is_owned and not use_override then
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
      updated_exercises := updated_exercises || jsonb_build_array(
        jsonb_build_object('id', ex_id, 'current_weight', next_weight));
      snap := snap || jsonb_build_object(
        'target_reps', target_reps,
        'weight_before', ex->'current_weight',
        'weight_after', next_weight);
      if top_reps > target_reps then snap := snap || jsonb_build_object('target_reps_max', top_reps); end if;
      if increment_val <> 0 then snap := snap || jsonb_build_object('increment', increment_val); end if;
    else
      next_secs := target_secs;
      if success and is_owned then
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
    jsonb_strip_nulls(jsonb_build_object('notes', session_note))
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

create or replace function public.copy_routine(p_source_routine_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  src record;
  owner_name text;
  clean_name text;
  next_order int;
  new_routine public.routines;
  ex record;
  new_ex_id uuid;
  ex_map jsonb := '{}'::jsonb;
  tpl record;
  new_tpl_id uuid;
  tpl_map jsonb := '{}'::jsonb;
  mapped_ids uuid[];
  mapped_overrides jsonb;
  mapped_supersets uuid[];
  mapped_slots jsonb;
  v_eid uuid;
  v_over jsonb;
  v_raw text;
  d smallint;
  old_tid uuid;
  new_tid uuid;
  created_count int := 0;
  slot_count int;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select id, user_id, name, schedule_mode, cycle_length, cycle_anchor_date, cycle_slots
  into src
  from public.routines
  where id = p_source_routine_id;

  if not found then
    raise exception 'Routine not found';
  end if;

  select username into owner_name from public.usernames where user_id = src.user_id;

  select coalesce(max(display_order), -1) + 1 into next_order
  from public.routines where user_id = uid;

  clean_name := upper(btrim(
    case
      when src.user_id = uid then src.name
      else src.name || ' - ' || coalesce(owner_name, 'unknown')
    end
  ));
  if clean_name = '' then clean_name := 'ROUTINE'; end if;
  clean_name := left(clean_name, 18);

  insert into public.routines (
    user_id, name, display_order, schedule_mode, cycle_length, cycle_anchor_date, cycle_slots
  ) values (
    uid, clean_name, next_order, 'weekly', 7, current_date, '[]'::jsonb
  )
  returning * into new_routine;

  for ex in
    select distinct e.*
    from public.templates t
    cross join lateral unnest(t.exercise_ids) as eid(exercise_id)
    join public.exercises e on e.id = eid.exercise_id
    where t.routine_id = src.id
  loop
    new_ex_id := gen_random_uuid();
    insert into public.exercises (
      id, user_id, name, exercise_type, target_sets, target_reps, target_reps_max,
      target_minutes, target_seconds, rest_minutes, rest_seconds,
      increment, current_weight, catalog_exercise_id, catalog_muscle_ids, notes, catalog_key
    ) values (
      new_ex_id, uid, ex.name, ex.exercise_type, ex.target_sets, ex.target_reps, ex.target_reps_max,
      ex.target_minutes, ex.target_seconds, ex.rest_minutes, ex.rest_seconds,
      ex.increment, null, ex.catalog_exercise_id, ex.catalog_muscle_ids, ex.notes, ex.catalog_key
    );
    ex_map := ex_map || jsonb_build_object(ex.id::text, new_ex_id::text);
  end loop;

  for tpl in
    select * from public.templates
    where routine_id = src.id
    order by display_order, created_at
  loop
    new_tpl_id := gen_random_uuid();
    mapped_ids := array[]::uuid[];
    foreach v_eid in array coalesce(tpl.exercise_ids, array[]::uuid[]) loop
      if ex_map ? v_eid::text then
        mapped_ids := array_append(mapped_ids, (ex_map->>v_eid::text)::uuid);
      end if;
    end loop;

    mapped_overrides := '{}'::jsonb;
    for v_raw, v_over in
      select key, value from jsonb_each(tpl.exercise_overrides)
    loop
      if ex_map ? v_raw then
        mapped_overrides := mapped_overrides || jsonb_build_object(
          ex_map->>v_raw,
          v_over
        );
      end if;
    end loop;

    mapped_supersets := array[]::uuid[];
    foreach v_eid in array coalesce(tpl.superset_with_next, array[]::uuid[]) loop
      if ex_map ? v_eid::text then
        mapped_supersets := array_append(mapped_supersets, (ex_map->>v_eid::text)::uuid);
      end if;
    end loop;

    insert into public.templates (
      id, routine_id, name, color, icon, display_order, exercise_ids,
      exercise_overrides, superset_with_next
    ) values (
      new_tpl_id, new_routine.id, tpl.name, tpl.color, tpl.icon,
      created_count, mapped_ids, mapped_overrides, mapped_supersets
    );
    tpl_map := tpl_map || jsonb_build_object(tpl.id::text, new_tpl_id::text);
    created_count := created_count + 1;
  end loop;

  if src.schedule_mode = 'cycle' then
    mapped_slots := '[]'::jsonb;
    slot_count := greatest(1, coalesce(src.cycle_length, 7));
    for d in 0..(slot_count - 1) loop
      v_raw := src.cycle_slots->>d;
      if v_raw is not null and v_raw <> 'null' and tpl_map ? v_raw then
        mapped_slots := mapped_slots || to_jsonb((tpl_map->>v_raw)::uuid);
      else
        mapped_slots := mapped_slots || 'null'::jsonb;
      end if;
    end loop;

    update public.routines set
      schedule_mode = 'cycle',
      cycle_length = slot_count,
      cycle_anchor_date = current_date,
      cycle_slots = mapped_slots
    where id = new_routine.id;
  else
    for d in 0..6 loop
      old_tid := null;
      select template_id into old_tid
      from public.routine_schedules
      where routine_id = src.id and day_of_week = d;

      new_tid := null;
      if old_tid is not null and tpl_map ? old_tid::text then
        new_tid := (tpl_map->>old_tid::text)::uuid;
      end if;

      insert into public.routine_schedules (routine_id, day_of_week, template_id)
      values (new_routine.id, d, new_tid);
    end loop;
  end if;

  return jsonb_build_object(
    'id', new_routine.id,
    'user_id', new_routine.user_id,
    'name', new_routine.name,
    'created_at', new_routine.created_at,
    'display_order', new_routine.display_order,
    'schedule_mode', src.schedule_mode,
    'cycle_length', src.cycle_length,
    'template_count', created_count,
    'source_name', src.name,
    'source_username', coalesce(owner_name, 'unknown')
  );
end;
$function$;

create or replace function public.amend_workout_log(p_workout_date date, p_exercises jsonb, p_notes text default null)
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
    where w.user_id = uid and w.workout_date = p_workout_date and w.workout_status = 0 for update;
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
      from public.logged_working_sets(uid) l where l.exercise_id = ex_id and l.workout_date < p_workout_date
        and (coalesce(l.reps, 0) > 0 or coalesce(l.seconds, 0) > 0)
        and public.is_assisted(coalesce(l.catalog_key, lift_key)) = assisted;
    select max(l.reps) into prior_reps from public.logged_working_sets(uid) l
      where l.exercise_id = ex_id and l.workout_date < p_workout_date and l.weight = prior_weight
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
  where w.user_id = uid and w.workout_date = p_workout_date
  returning * into log;
  perform public.rebuild_personal_bests(uid, ids);
  return log;
end;
$$;

create or replace function public.save_template_exercises(p_template_id uuid, p_exercises jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  ex jsonb;
  v_ex_id uuid;
  v_ex_type text;
  v_ex_name text;
  v_target_sets smallint;
  v_target_reps smallint;
  v_target_reps_max smallint;
  v_target_minutes smallint;
  v_target_seconds smallint;
  v_rest_minutes smallint;
  v_rest_seconds smallint;
  v_increment real;
  v_current_weight real;
  v_catalog_id int;
  v_muscle_ids int[];
  v_notes text;
  v_key text;
  v_setup text;
  saved_ids uuid[] := '{}';
  result jsonb := '[]'::jsonb;
  row public.exercises;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  if not exists (
    select 1 from public.templates t
    join public.routines r on r.id = t.routine_id
    where t.id = p_template_id and r.user_id = uid
  ) then
    raise exception 'Template not found';
  end if;

  if coalesce(jsonb_array_length(p_exercises), 0) = 0 then
    update public.templates
    set exercise_ids = '{}', exercise_overrides = '{}', superset_with_next = '{}'
    where id = p_template_id;
    return '[]'::jsonb;
  end if;

  for ex in select * from jsonb_array_elements(p_exercises)
  loop
    v_ex_type := coalesce(ex->>'exercise_type', 'reps');
    if v_ex_type not in ('reps', 'time') then
      raise exception 'Invalid exercise type';
    end if;

    v_ex_name := trim(coalesce(ex->>'name', 'Exercise'));
    if char_length(v_ex_name) = 0 then
      raise exception 'Exercise name required';
    end if;
    if char_length(v_ex_name) > 40 then
      v_ex_name := left(v_ex_name, 40);
    end if;

    v_target_sets := least(12, greatest(0, coalesce((ex->>'target_sets')::int, 0)));

    if v_ex_type = 'reps' then
      v_target_reps := least(999, greatest(1, coalesce((ex->>'target_reps')::int, 1)));
      v_target_reps_max := nullif(least(999, coalesce((ex->>'target_reps_max')::int, 0)), 0);
      if v_target_reps_max <= v_target_reps then v_target_reps_max := null; end if;
      v_target_minutes := null;
      v_target_seconds := null;
      v_increment := least(500::real, greatest(0::real, coalesce((ex->>'increment')::real, 0)));
      v_current_weight := case
        when ex->>'current_weight' is null or btrim(ex->>'current_weight') = '' then null
        else least(500::real, greatest(0::real, (ex->>'current_weight')::real))
      end;
    else
      v_target_reps := null;
      v_target_reps_max := null;
      v_target_minutes := least(99, greatest(0, coalesce((ex->>'target_minutes')::int, 0)));
      v_target_seconds := least(59, greatest(0, coalesce((ex->>'target_seconds')::int, 0)));
      v_increment := least(1000::real, greatest(0::real, coalesce((ex->>'increment')::real, 0)));
      v_current_weight := nullif(least(500::real, greatest(0::real, coalesce(nullif(btrim(ex->>'current_weight'), '')::real, 0))), 0);
    end if;
    v_key := nullif(ex->>'catalog_key', '');
    if char_length(v_key) > 200 or v_key !~ '^[a-z0-9-]+([|][a-z]+=[a-z0-9]+)*$' then v_key := null; end if;
    v_setup := nullif(left(btrim(coalesce(ex->>'setup_label', '')), 40), '');

    v_rest_minutes := least(99, greatest(0, coalesce((ex->>'rest_minutes')::int, 0)));
    v_rest_seconds := least(59, greatest(0, coalesce((ex->>'rest_seconds')::int, 0)));

    v_catalog_id := null;
    begin
      if ex->>'catalog_exercise_id' ~ '^\d+$' then
        v_catalog_id := (ex->>'catalog_exercise_id')::int;
      end if;
    exception when others then
      v_catalog_id := null;
    end;
    if v_catalog_id is not null and not exists (
      select 1 from public.wger_exercises where id = v_catalog_id
    ) then
      v_catalog_id := null;
    end if;

    v_muscle_ids := '{}'::int[];
    begin
      if jsonb_typeof(ex->'catalog_muscle_ids') = 'array' then
        select coalesce(array_agg(value::int), '{}'::int[])
        into v_muscle_ids
        from jsonb_array_elements_text(ex->'catalog_muscle_ids') as t(value)
        where value ~ '^\d+$';
      end if;
    exception when others then
      v_muscle_ids := '{}'::int[];
    end;

    v_notes := nullif(left(btrim(coalesce(ex->>'notes', '')), 2000), '');

    v_ex_id := null;
    begin
      if ex->>'id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
         and not (ex->>'id') like 'temp-%' then
        v_ex_id := (ex->>'id')::uuid;
      end if;
    exception when others then
      v_ex_id := null;
    end;

    if v_ex_id is not null and exists (
      select 1 from public.exercises e where e.id = v_ex_id and e.user_id = uid
    ) then
      update public.exercises set
        name = v_ex_name,
        exercise_type = v_ex_type,
        target_sets = v_target_sets,
        target_reps = v_target_reps,
        -- Older clients do not send the key. Keep the range unless the new target passed it.
        target_reps_max = case when ex ? 'target_reps_max' or v_ex_type = 'time' then v_target_reps_max
          when target_reps_max > v_target_reps then target_reps_max end,
        target_minutes = v_target_minutes,
        target_seconds = v_target_seconds,
        rest_minutes = v_rest_minutes,
        rest_seconds = v_rest_seconds,
        increment = v_increment,
        -- Older clients cannot send a load for a timed exercise. Theirs must not erase it.
        current_weight = case when v_ex_type = 'time' and not ex ? 'catalog_key' then case when exercise_type = 'time' then current_weight end else v_current_weight end,
        catalog_key = case when ex ? 'catalog_key' then v_key else catalog_key end,
        setup_label = case when ex ? 'setup_label' then v_setup else setup_label end,
        catalog_exercise_id = coalesce(v_catalog_id, catalog_exercise_id),
        catalog_muscle_ids = case when cardinality(v_muscle_ids) > 0 then v_muscle_ids else catalog_muscle_ids end,
        notes = v_notes
      where id = v_ex_id and user_id = uid
      returning * into row;
    else
      insert into public.exercises (
        user_id, name, exercise_type, target_sets, target_reps, target_reps_max,
        target_minutes, target_seconds, rest_minutes, rest_seconds, increment,
        current_weight, catalog_exercise_id, catalog_muscle_ids, notes, catalog_key, setup_label
      ) values (
        uid, v_ex_name, v_ex_type, v_target_sets, v_target_reps, v_target_reps_max,
        v_target_minutes, v_target_seconds, v_rest_minutes, v_rest_seconds, v_increment,
        v_current_weight, v_catalog_id, v_muscle_ids, v_notes, v_key, v_setup
      )
      returning * into row;
      v_ex_id := row.id;
    end if;

    saved_ids := array_append(saved_ids, v_ex_id);

    result := result || jsonb_build_array(
      to_jsonb(row) || jsonb_build_object('display_order', jsonb_array_length(result))
    );
  end loop;

  update public.templates
  set
    exercise_ids = saved_ids,
    superset_with_next = coalesce(
      (select array_agg(x) from unnest(superset_with_next) x where x = any(saved_ids)),
      '{}'::uuid[]
    ),
    exercise_overrides = coalesce(
      (select jsonb_object_agg(key, value)
       from jsonb_each(exercise_overrides)
       where key = any(array(select x::text from unnest(saved_ids) x))),
      '{}'::jsonb
    )
  where id = p_template_id;

  return result;
end;
$function$;

create or replace function public.import_workout_program(
  p_id uuid, p_name text, p_exercises jsonb, p_templates jsonb,
  p_mode text, p_anchor date, p_days jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  plan public.routines;
  item jsonb;
  ids uuid[];
  links uuid[];
  imported uuid[];
  day_count int;
begin
  if owner_id is null or p_id is null or nullif(btrim(p_name),'') is null
    or p_mode is null or p_mode not in ('weekly','cycle')
    or jsonb_typeof(p_exercises) is distinct from 'array'
    or jsonb_typeof(p_templates) is distinct from 'array'
    or jsonb_typeof(p_days) is distinct from 'array' then
    raise exception 'Invalid program';
  end if;
  day_count := jsonb_array_length(p_days);
  if day_count not between 1 and 28 or (p_mode = 'weekly' and day_count <> 7)
    or jsonb_array_length(p_exercises) > 1000 or jsonb_array_length(p_templates) not between 1 and 100
    or pg_column_size(p_templates) + pg_column_size(p_exercises) > 2097152 then
    raise exception 'Program exceeds supported limits';
  end if;
  perform pg_advisory_xact_lock(hashtext(owner_id::text), -1);
  select * into plan from public.routines where id = p_id and user_id = owner_id;
  if found then
    return to_jsonb(plan) || jsonb_build_object('template_count',
      (select count(*) from public.templates where routine_id = plan.id));
  end if;
  insert into public.routines (id,user_id,name,display_order)
    select p_id,owner_id,btrim(p_name),coalesce(max(display_order),-1)+1
      from public.routines where user_id = owner_id;
  with inserted as (
    insert into public.exercises (id,user_id,name,exercise_type,target_sets,target_reps,target_reps_max,
      target_minutes,target_seconds,rest_minutes,rest_seconds,increment,current_weight,
      catalog_exercise_id,catalog_muscle_ids,notes,catalog_key,setup_label)
    select e.id,owner_id,e.name,e.exercise_type,e.target_sets,e.target_reps,
      case when e.exercise_type='reps' and e.target_reps_max > e.target_reps then e.target_reps_max end,
      e.target_minutes,e.target_seconds,e.rest_minutes,e.rest_seconds,e.increment,e.current_weight,
      (select w.id from public.wger_exercises w where w.id = e.catalog_exercise_id),coalesce(e.catalog_muscle_ids,'{}'),e.notes,e.catalog_key,e.setup_label
    from jsonb_populate_recordset(null::public.exercises,p_exercises) e
    where e.target_sets between 1 and 12 and nullif(btrim(e.name),'') is not null
      and coalesce(e.current_weight,0) between 0 and 500 and e.rest_minutes between 0 and 99 and e.rest_seconds between 0 and 59
      and ((e.exercise_type='reps' and e.target_reps between 1 and 999
        and coalesce(e.current_weight,0) between 0 and 500 and e.increment between 0 and 500)
      or (e.exercise_type='time' and e.target_minutes between 0 and 99 and e.target_seconds between 0 and 59
        and e.target_minutes + e.target_seconds > 0 and e.increment between 0 and 1000))
    returning id
  ) select coalesce(array_agg(id),'{}') into imported from inserted;
  if cardinality(imported) <> jsonb_array_length(p_exercises) then raise exception 'Invalid exercise targets'; end if;
  for item in select value from jsonb_array_elements(p_templates) loop
    ids := array(select jsonb_array_elements_text(item->'exercise_ids')::uuid);
    links := array(select jsonb_array_elements_text(item->'superset_with_next')::uuid);
    if not ids <@ imported or not links <@ ids[1:cardinality(ids)-1]
      or cardinality(ids) <> (select count(distinct x) from unnest(ids) x)
      or exists (select 1 from jsonb_object_keys(item->'exercise_overrides') k where not k::uuid = any(ids)) then
      raise exception 'Invalid workout references';
    end if;
    insert into public.templates (id,routine_id,name,color,icon,display_order,exercise_ids,exercise_overrides,superset_with_next)
      values ((item->>'id')::uuid,p_id,item->>'name',(item->>'color')::smallint,(item->>'icon')::smallint,
        (item->>'display_order')::int,ids,coalesce(item->'exercise_overrides','{}'),links);
  end loop;
  if p_mode = 'cycle' then
    perform public.save_routine_cycle(p_id,day_count,p_anchor,p_days);
  else
    perform public.save_routine_schedule(p_id,(select jsonb_agg(jsonb_build_object(
      'day_of_week',n,'template_id',p_days->n)) from generate_series(0,6) n));
  end if;
  select * into plan from public.routines where id = p_id;
  return to_jsonb(plan) || jsonb_build_object('template_count',jsonb_array_length(p_templates));
end;
$$;

create or replace function public.api_add_exercises(p_user uuid, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  added jsonb;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then return '[]'::jsonb; end if;
  if (select count(*) from public.exercises e where e.user_id = p_user) + jsonb_array_length(p_rows) > 2000 then
    raise exception 'An account can hold 2000 exercises' using errcode = 'PT422';
  end if;
  with inserted as (
    insert into public.exercises (id, user_id, name, exercise_type, target_sets, target_reps, target_reps_max, target_minutes, target_seconds,
      rest_minutes, rest_seconds, increment, current_weight, catalog_muscle_ids, notes, catalog_key, setup_label)
    select coalesce(e.id, gen_random_uuid()), p_user, btrim(e.name), e.exercise_type, e.target_sets, e.target_reps, e.target_reps_max, e.target_minutes, e.target_seconds,
      coalesce(e.rest_minutes, 0), coalesce(e.rest_seconds, 0), coalesce(e.increment, 0), e.current_weight, coalesce(e.catalog_muscle_ids, '{}'), e.notes, e.catalog_key, e.setup_label
    from jsonb_populate_recordset(null::public.exercises, p_rows) e
    where nullif(btrim(e.name), '') is not null and e.target_sets between 1 and 12
      and coalesce(e.current_weight, 0) between 0 and 500 and coalesce(e.increment, 0) between 0 and 1000
      and coalesce(e.rest_minutes, 0) between 0 and 99 and coalesce(e.rest_seconds, 0) between 0 and 59
      and coalesce(e.target_reps, 1) between 1 and 999 and coalesce(e.target_minutes, 0) between 0 and 99 and coalesce(e.target_seconds, 0) between 0 and 59
    returning *
  ) select coalesce(jsonb_agg(to_jsonb(inserted) - 'user_id'), '[]'::jsonb) into added from inserted;
  if jsonb_array_length(added) <> jsonb_array_length(p_rows) then
    raise exception 'An exercise has values outside the allowed range' using errcode = 'PT422';
  end if;
  return added;
end;
$$;

create or replace function public.api_save_exercise(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ex public.exercises;
  out jsonb;
begin
  select * into ex from public.exercises e where e.id = (a->>'id')::uuid and e.user_id = p_user for update;
  if not found then raise exception 'Exercise not found' using errcode = 'PT404'; end if;
  ex := jsonb_populate_record(ex, a - array['id', 'user_id', 'created_at']);
  if coalesce(ex.current_weight, 0) not between 0 and 500 or ex.increment not between 0 and 1000 or ex.target_sets not between 1 and 12
    or coalesce(ex.target_reps, 1) not between 1 and 999 or nullif(btrim(ex.name), '') is null then
    raise exception 'A value is outside the allowed range' using errcode = 'PT422';
  end if;
  update public.exercises e set name = btrim(ex.name), exercise_type = ex.exercise_type, target_sets = ex.target_sets, target_reps = ex.target_reps,
      target_reps_max = case when ex.target_reps_max > ex.target_reps then ex.target_reps_max end, target_minutes = ex.target_minutes, target_seconds = ex.target_seconds,
      rest_minutes = ex.rest_minutes, rest_seconds = ex.rest_seconds, increment = ex.increment, current_weight = ex.current_weight, notes = ex.notes,
      catalog_key = ex.catalog_key, setup_label = ex.setup_label, catalog_muscle_ids = coalesce(ex.catalog_muscle_ids, '{}')
    where e.id = ex.id returning to_jsonb(e) - 'user_id' into out;
  return out;
end;
$$;

-- Records follow the lift. If an exercise starts or stops being an assisted one, they are worked out again.
create or replace function public.exercises_rerank_records()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
begin
  if public.is_assisted(new.catalog_key) is distinct from public.is_assisted(old.catalog_key) then
    for person in select new.user_id union select b.user_id from public.exercise_personal_bests b where b.exercise_id = new.id loop
      perform public.rebuild_personal_bests(person, array[new.id]);
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function public.exercises_rerank_records() from public, anon, authenticated;
drop trigger if exists exercises_rerank_records_trg on public.exercises;
create trigger exercises_rerank_records_trg after update of catalog_key on public.exercises
  for each row execute function public.exercises_rerank_records();

notify pgrst, 'reload schema';

commit;
