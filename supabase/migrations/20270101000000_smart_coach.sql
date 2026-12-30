-- More to learn from, and less to store and send. Sets remember when they were done, lifts remember pain,
-- check-ins hold any small daily number, and training history travels in a compact form.
begin;

create or replace function public.app_schema_version()
returns integer language sql immutable set search_path = '' as $$ select 20270101 $$;

-- ---------------------------------------------------------------- new things to log
-- Small daily numbers such as motivation, caffeine or drinks. The app decides which exist, so a new one needs no migration.
alter table public.check_ins add column if not exists marks jsonb default '{}'::jsonb not null;
alter table public.check_ins drop constraint if exists check_ins_marks_check,
  add constraint check_ins_marks_check check (jsonb_typeof(marks) = 'object' and octet_length(marks::text) <= 1000);
-- How much fun a session was, 1 to 5. What people enjoy they keep doing.
alter table public.workout_history add column if not exists enjoyment smallint;
alter table public.workout_history drop constraint if exists workout_history_enjoyment_check,
  add constraint workout_history_enjoyment_check check (enjoyment between 1 and 5);

create or replace function public.clean_marks(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) e(k, v)
    where k ~ '^[a-z_]{2,20}$' and public.sane(v, 0, 100000) is not null
$$;
-- Pain during a lift: how bad from 1 to 5, and in which joint.
create or replace function public.clean_pain(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'object' and public.sane(p->'level', 1, 5) is not null then
    jsonb_strip_nulls(jsonb_build_object('level', round(public.sane(p->'level', 1, 5)), 'joint', case when p->>'joint' ~ '^[a-z]{2,8}$' then p->>'joint' end)) end
$$;
revoke all on function public.clean_marks(jsonb), public.clean_pain(jsonb) from public, anon, authenticated;

create or replace function public.write_check_in(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  held public.check_ins;
  saved public.check_ins;
  marks jsonb;
begin
  if (a->>'day')::date > current_date + 1 or (a->>'day')::date < date '2000-01-01' then raise exception 'Invalid day' using errcode = 'PT422'; end if;
  select * into held from public.check_ins c where c.user_id = p_user and c.day = (a->>'day')::date for update;
  if not found then held.sore := '{}'; held.pain := '{}'; held.tags := '{}'; end if;
  -- One number at a time can be added. A null takes it away.
  marks := public.clean_marks(coalesce(held.marks, '{}'::jsonb) || case when jsonb_typeof(a->'marks') = 'object' then a->'marks' else '{}'::jsonb end);
  held := jsonb_populate_record(held, a - array['user_id', 'updated_at', 'marks']);
  insert into public.check_ins as c (user_id, day, sleep_hours, sleep_quality, energy, stress, soreness, sore, pain, note, tags, bed_minute, wake_minute, marks)
    values (p_user, held.day, held.sleep_hours, held.sleep_quality, held.energy, held.stress, held.soreness, coalesce(held.sore, '{}'), coalesce(held.pain, '{}'), nullif(btrim(held.note), ''),
      array(select distinct lower(btrim(t)) from unnest(coalesce(held.tags, '{}')) t where btrim(t) <> '' order by 1), held.bed_minute, held.wake_minute, marks)
    on conflict (user_id, day) do update set sleep_hours = excluded.sleep_hours, sleep_quality = excluded.sleep_quality, energy = excluded.energy,
      stress = excluded.stress, soreness = excluded.soreness, sore = excluded.sore, pain = excluded.pain, note = excluded.note,
      tags = excluded.tags, bed_minute = excluded.bed_minute, wake_minute = excluded.wake_minute, marks = excluded.marks, updated_at = now()
    returning * into saved;
  return to_jsonb(saved) - 'user_id';
exception when check_violation then raise exception 'A value is outside the allowed range' using errcode = 'PT422';
end;
$$;

create or replace function public.rate_workout(p_workout_date date, p_session integer, p_details jsonb)
returns public.workout_history language plpgsql security definer set search_path = '' as $$
declare
  log public.workout_history;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  update public.workout_history w set
      effort = case when p_details ? 'effort' then public.sane(p_details->'effort', 1, 10) else w.effort end,
      enjoyment = case when p_details ? 'enjoyment' then public.sane(p_details->'enjoyment', 1, 5) else w.enjoyment end,
      started_minute = case when p_details ? 'started_minute' then public.sane(p_details->'started_minute', 0, 1439) else w.started_minute end,
      planned_minute = case when p_details ? 'planned_minute' then public.sane(p_details->'planned_minute', 0, 1439) else w.planned_minute end
    where w.user_id = auth.uid() and w.workout_date = p_workout_date and w.session_no = p_session and w.workout_status <> 3 returning * into log;
  if not found then raise exception 'No workout on this day' using errcode = 'PT404'; end if;
  return log;
end;
$$;

-- ---------------------------------------------------------------- history in a compact form
-- Sets of one lift as text, one word each: "8x60@2+95!we" is 8 reps with 60 kg, 2 left, 95 seconds into the
-- workout, a record in weight and estimated max. w, d and f in front mark warm-ups, drop sets and failure, an s
-- after the number seconds, m metres, and - a set that was not done. Sets with anything else in them stay as they are.
create or replace function public.pack_sets(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(p) is distinct from 'array' then p
    when exists (select 1 from jsonb_array_elements(p) with ordinality x(s, n) where jsonb_typeof(s) <> 'object'
      or s - array['set_number', 'reps_completed', 'seconds_completed', 'weight', 'distance', 'type', 'rir', 'at', 'prs', 'is_pr'] <> '{}'::jsonb
      or s->>'set_number' is distinct from n::text or coalesce(s->>'type', 'working') not in ('working', 'warmup', 'drop', 'failure')
      or coalesce(s->>'is_pr', 'false') is distinct from (coalesce(s->'prs', '[]'::jsonb) not in ('[]'::jsonb, 'null'::jsonb))::text
      or (s->>'reps_completed' is not null and s->>'seconds_completed' is not null)
      or concat_ws('', s->>'reps_completed', s->>'seconds_completed', s->>'weight', s->>'distance', s->>'rir', s->>'at') !~ '^[0-9.]*$') then p
    else to_jsonb(coalesce((select string_agg(concat(
        case s->>'type' when 'warmup' then 'w' when 'drop' then 'd' when 'failure' then 'f' end,
        coalesce(s->>'reps_completed', (s->>'seconds_completed') || 's', '-'), 'x' || (s->>'weight'), '@' || (s->>'rir'), 'm' || (s->>'distance'), '+' || (s->>'at'),
        '!' || nullif((select string_agg(case v when 'weight' then 'w' when 'reps' then 'r' when 'e1rm' then 'e' when 'time' then 't' when 'distance' then 'd' end, '')
          from jsonb_array_elements_text(case when jsonb_typeof(s->'prs') = 'array' then s->'prs' else '[]'::jsonb end) v), '')), ' ' order by n)
      from jsonb_array_elements(p) with ordinality x(s, n)), ''))
  end
$$;

-- Newest first. With `since`, only what changed after it; `count` then tells whether something was deleted.
create or replace function public.compact_log(p_user uuid, a jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  with picked as materialized (
    select w.*, row_number() over (order by w.workout_date desc, w.session_no desc) pos from public.workout_history w where w.user_id = p_user
      and (a->>'from' is null or w.workout_date >= (a->>'from')::date)
      -- Two minutes of overlap: a change that was still being saved when the last answer was made is not lost.
      and (a->>'since' is null or w.updated_at > (a->>'since')::timestamptz - interval '2 minutes')
      and (a->>'before' is null or (w.workout_date, w.session_no) < (left(a->>'before', 10)::date, coalesce(nullif(substr(a->>'before', 12), '')::int, 1)))
    order by w.workout_date desc, w.session_no desc limit least(1000, greatest(1, coalesce((a->>'limit')::int, 500)))
  ), rows as (
    select p.pos, x.n, x.e, x.e - array['sets', 'weight_before', 'weight_after', 'note', 'prs', 'exercise_is_pr', 'hold', 'target_rir', 'next_seconds', 'pain'] head
    from picked p, jsonb_array_elements(case when jsonb_typeof(p.workout_snapshot->'exercises') = 'array' then p.workout_snapshot->'exercises' else '[]'::jsonb end) with ordinality x(e, n)
  ), heads as (select h.head, (row_number() over (order by h.head) - 1)::int i from (select distinct r.head from rows r) h
  ), done as (
    select r.pos, jsonb_agg(jsonb_build_array(h.i, public.pack_sets(r.e->'sets'), r.e->'weight_before', r.e->'weight_after')
        || case when more.x <> '{}'::jsonb then jsonb_build_array(more.x) else '[]'::jsonb end order by r.n) list
    from rows r join heads h on h.head = r.head cross join lateral (select jsonb_strip_nulls(r.e - array(select jsonb_object_keys(r.head)) - array['sets', 'weight_before', 'weight_after']) x) more group by r.pos
  ), names as (select n.*, (row_number() over () - 1)::int i from (select distinct p.template_id, p.template_name_snapshot from picked p) n)
  select jsonb_build_object('at', now(), 'count', (select count(*) from public.workout_history w where w.user_id = p_user),
    'names', coalesce((select jsonb_agg(jsonb_build_array(n.template_id, n.template_name_snapshot) order by n.i) from names n), '[]'::jsonb),
    'lifts', coalesce((select jsonb_agg(h.head order by h.i) from heads h), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(jsonb_build_array(p.workout_date, p.session_no, p.workout_status, p.is_skipped::int + 2 * p.is_perfect_day::int, n.i, p.duration_seconds,
        p.planned_minute, p.started_minute, p.plan_id, p.effort, p.enjoyment, p.performance_snapshot->'started_at', p.performance_snapshot->'total_sets', floor(extract(epoch from p.created_at))::bigint, d.list,
        nullif(p.workout_snapshot - array['submission', 'requests'] - case when jsonb_typeof(p.workout_snapshot->'exercises') = 'array' then 'exercises' else '' end, '{}'::jsonb)) order by p.pos)
      from picked p join names n on n.template_id is not distinct from p.template_id and n.template_name_snapshot is not distinct from p.template_name_snapshot left join done d on d.pos = p.pos), '[]'::jsonb))
$$;
create or replace function public.training_log(p_since timestamptz default null, p_before text default null, p_limit integer default 500)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  return public.compact_log(auth.uid(), jsonb_build_object('since', p_since, 'before', p_before, 'limit', p_limit));
end;
$$;
revoke all on function public.pack_sets(jsonb), public.compact_log(uuid, jsonb), public.training_log(timestamptz, text, integer) from public, anon, authenticated;
grant execute on function public.training_log(timestamptz, text, integer) to authenticated;

-- ---------------------------------------------------------------- small changes to large functions
-- Each line names a function, the text to find in it and what it becomes. A text that is not there stops the migration.
do $patch$
declare
  edit text[];
  body text;
begin
  foreach edit slice 1 in array array[
    -- A finished set keeps the second it was done at, and a lift what hurt.
    ['public.complete_workout_session(date, uuid, text, integer, jsonb, jsonb, jsonb, integer)',
     $t$jsonb_build_object('rir', set_rir); end if;$t$,
     $t$jsonb_build_object('rir', set_rir); end if;
      if (rep_val is not null or time_secs > 0) and public.sane(detail->'at', 0, 86400) is not null then set_el := set_el || jsonb_build_object('at', round(public.sane(detail->'at', 0, 86400))::int); end if;$t$],
    ['public.complete_workout_session(date, uuid, text, integer, jsonb, jsonb, jsonb, integer)',
     $t$    -- Which variation this was, so history follows the lift and not its name.$t$,
     $t$    if public.clean_pain(ex->'pain') is not null then snap := snap || jsonb_build_object('pain', public.clean_pain(ex->'pain')); end if;
    -- Which variation this was, so history follows the lift and not its name.$t$],
    -- Correcting a workout leaves the times of its sets alone.
    ['public.amend_workout_log(date, jsonb, text, integer)',
     $t$'type', nullif(kind, 'working'), 'rir', effort,$t$,
     $t$'type', nullif(kind, 'working'), 'rir', effort,
        'at', case when amount > 0 then round(coalesce(public.sane(s->'at', 0, 86400), case when jsonb_array_length(sets) = jsonb_array_length(coalesce(ex->'sets', '[]'::jsonb)) then public.sane(ex->'sets'->(n - 1)->'at', 0, 86400) end))::int end,$t$],
    ['public.amend_workout_log(date, jsonb, text, integer)',
     $t$    out_exercises := out_exercises || jsonb_build_array(ex);$t$,
     $t$    if change ? 'pain' then ex := (ex - 'pain') || jsonb_strip_nulls(jsonb_build_object('pain', public.clean_pain(change->'pain'))); end if;
    out_exercises := out_exercises || jsonb_build_array(ex);$t$],
    ['public.api_put_workout(uuid, jsonb)',
     $t$      effort = case when a ? 'effort' then excluded.effort else w.effort end;$t$,
     $t$      effort = case when a ? 'effort' then excluded.effort else w.effort end;
  if a ? 'enjoyment' then update public.workout_history w set enjoyment = public.sane(a->'enjoyment', 1, 5) where w.user_id = p_user and w.workout_date = day and w.session_no = slot; end if;$t$],
    -- News is only written down for people who can read it: those with an API key or a webhook.
    ['public.emit_api_event(uuid, text, jsonb, boolean, uuid)',
     $t$  delete from public.api_events where$t$,
     $t$  if not exists (select 1 from public.api_keys k where k.user_id = p_user) and not exists (select 1 from public.api_webhooks w where w.user_id = p_user) then return null; end if;
  delete from public.api_events where$t$],
    -- A phone that sends the same day again changes nothing. A day already tidied up keeps what was known.
    ['public.merge_activity(uuid, text, jsonb, jsonb)',
     $t$    if clean = '{}'::jsonb and row_was.day is null then continue; end if;$t$,
     $t$    if clean = '{}'::jsonb and row_was.day is null then continue; end if;
    if row_was.readings->p_source = clean then saved := saved + 1; continue; end if;
    if row_was.readings = '{}'::jsonb then
      update public.activity_days d set readings = jsonb_build_object('archive', jsonb_strip_nulls(to_jsonb(row_was) - array['user_id', 'day', 'readings', 'updated_at'])) where d.user_id = p_user and d.day = target;
    end if;$t$],
    ['public.api(text, jsonb, text)', $t$'activity','activity_sessions','activity_devices','check_ins','blocks','plans')$t$, $t$'activity','activity_sessions','activity_devices','check_ins','blocks','plans','training_log')$t$],
    ['public.api(text, jsonb, text)', $t$'delete_block', 'plans',$t$, $t$'delete_block', 'training_log', 'plans',$t$],
    ['public.api_training(uuid, text, jsonb, integer)', $t$  when 'save_athlete' then$t$, $t$  when 'training_log' then out := public.compact_log(p_user, a);
  when 'save_athlete' then$t$]
  ] loop
    body := pg_get_functiondef(edit[1]::regprocedure);
    if strpos(body, edit[3]) > 0 then continue; end if;
    if length(body) - length(replace(body, edit[2], '')) <> length(edit[2]) then raise exception 'Cannot change %: "%" is not in it once', edit[1], left(edit[2], 60); end if;
    execute replace(body, edit[2], edit[3]);
  end loop;
end;
$patch$;

-- ---------------------------------------------------------------- less on disk
-- Another index already starts with the same columns, or nothing asks for these. Every one of them had to be
-- written on each save, and an indexed column that changes forces all the others to be written too.
drop index if exists public.workout_history_user_date_idx, public.workout_history_status_idx, public.workout_history_perfect_day_idx, public.workout_history_user_updated_idx,
  public.routine_bookmarks_user_id_idx, public.routine_schedules_routine_id_idx, public.routines_user_id_idx, public.stat_logs_user_stat_date_idx, public.templates_superset_with_next_idx;
-- Room on each page, so an autosave rewrites the row in place.
alter table public.workout_history set (fillfactor = 85);
alter table public.activity_days set (fillfactor = 85);

-- Once a night. What each phone said about a day matters while the day can still change; after that the answer is enough.
create or replace function public.tidy_database()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  readings int; hours int; events int; cancelled int; plans int;
begin
  update public.activity_days d set readings = '{}'::jsonb where d.day < current_date - 120 and d.readings <> '{}'::jsonb; get diagnostics readings = row_count;
  update public.activity_days d set hours = null where d.day < current_date - 400 and d.hours is not null; get diagnostics hours = row_count;
  delete from public.api_events e where e.created_at < now() - interval '90 days'; get diagnostics events = row_count;
  delete from public.workout_cancellations c where c.workout_date < current_date - 60; get diagnostics cancelled = row_count;
  delete from public.planned_sessions p where p.on_date < current_date - 400; get diagnostics plans = row_count;
  return jsonb_build_object('readings', readings, 'hours', hours, 'events', events, 'cancelled', cancelled, 'plans', plans);
end;
$$;
revoke all on function public.tidy_database() from public, anon, authenticated;
do $$
begin
  perform cron.schedule('lift-tracker-tidy', '17 3 * * *',
    $job$select public.tidy_database(); delete from cron.job_run_details where command like '%tidy_database%' and end_time < now() - interval '7 days'$job$);
exception when others then raise notice 'pg_cron is unavailable: %', sqlerrm;
end;
$$;

notify pgrst, 'reload schema';

commit;
