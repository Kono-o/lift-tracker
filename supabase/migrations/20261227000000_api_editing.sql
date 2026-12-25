-- The API can now change everything it can read: routines, metrics, weigh-ins, the
-- profile and webhooks. Lists of weigh-ins and metric values arrive in one call.
begin;

create or replace function public.app_schema_version()
returns integer language sql immutable set search_path = '' as $$ select 20261227 $$;

-- ---------------------------------------------------------------- shared by one and many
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
      rest_minutes = ex.rest_minutes, rest_seconds = ex.rest_seconds, increment = ex.increment, current_weight = ex.current_weight, notes = ex.notes
    where e.id = ex.id returning to_jsonb(e) - 'user_id' into out;
  return out;
end;
$$;
revoke all on function public.api_save_exercise(uuid, jsonb) from public, anon, authenticated;

-- Naming a metric that does not exist yet creates it.
create or replace function public.api_log_metric(p_user uuid, p_metric text, p_unit text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  stat public.tracked_stats;
  item jsonb;
  saved jsonb;
  out jsonb := '[]'::jsonb;
begin
  if jsonb_array_length(p_rows) not between 1 and 500 then raise exception 'Send between 1 and 500 values' using errcode = 'PT422'; end if;
  perform pg_advisory_xact_lock(hashtext(p_user::text), -4);
  select * into stat from public.tracked_stats t where t.user_id = p_user
    and (t.id::text = p_metric or lower(btrim(t.name)) = lower(btrim(p_metric))) order by t.created_at limit 1;
  if not found then
    if (select count(*) from public.tracked_stats t where t.user_id = p_user) >= 20 then raise exception 'The limit is 20 metrics' using errcode = 'PT422'; end if;
    insert into public.tracked_stats (user_id, name, unit, display_order) values (p_user, btrim(p_metric), coalesce(p_unit, ''),
      (select coalesce(max(t.display_order), -1) + 1 from public.tracked_stats t where t.user_id = p_user)) returning * into stat;
  end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    insert into public.stat_logs as l (user_id, stat_id, log_date, value, stat_name_snapshot, stat_unit_snapshot)
      values (p_user, stat.id, (item->>'date')::date, (item->>'value')::real, stat.name, stat.unit)
      on conflict (user_id, stat_id, log_date) do update set value = excluded.value, stat_name_snapshot = excluded.stat_name_snapshot,
        stat_unit_snapshot = excluded.stat_unit_snapshot, updated_at = now()
      returning to_jsonb(l) - 'user_id' into saved;
    out := out || jsonb_build_array(saved);
  end loop;
  return out;
end;
$$;
revoke all on function public.api_log_metric(uuid, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- routines
-- Only what is listed is touched, so an edit cannot undo a load the app has just raised.
create or replace function public.api_edit_routine(p_user uuid, a jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  plan public.routines;
  item jsonb;
  ids uuid[];
  links uuid[];
  held uuid[];
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text), -1);
  select * into plan from public.routines r where r.id = (a->>'id')::uuid and (r.user_id = p_user
    or exists (select 1 from public.routine_bookmarks b where b.user_id = p_user and b.routine_id = r.id)) for update;
  if not found then raise exception 'Routine not found' using errcode = 'PT404'; end if;
  if plan.user_id <> p_user then raise exception 'You follow this routine but do not own it' using errcode = 'PT403', hint = 'not_owned'; end if;
  if nullif(btrim(a->>'name'), '') is not null then update public.routines r set name = btrim(a->>'name') where r.id = plan.id; end if;

  perform public.api_add_exercises(p_user, a->'new_exercises');
  for item in select value from jsonb_array_elements(coalesce(a->'exercises', '[]'::jsonb)) loop
    perform public.api_save_exercise(p_user, item);
  end loop;

  for item in select value from jsonb_array_elements(coalesce(a->'workouts', '[]'::jsonb)) loop
    ids := array(select jsonb_array_elements_text(item->'exercise_ids')::uuid);
    links := array(select jsonb_array_elements_text(item->'superset_with_next')::uuid);
    held := coalesce((select t.exercise_ids from public.templates t where t.id = (item->>'id')::uuid and t.routine_id = plan.id), '{}');
    if cardinality(ids) not between 1 and 50 or cardinality(ids) <> (select count(distinct x) from unnest(ids) x) or not links <@ ids
      or exists (select 1 from jsonb_object_keys(item->'exercise_overrides') k where not k::uuid = any(ids))
      or exists (select 1 from unnest(ids) x where x <> all(held) and not exists (select 1 from public.exercises e where e.id = x and e.user_id = p_user)) then
      raise exception 'A workout has exercises that do not fit' using errcode = 'PT422';
    end if;
    insert into public.templates as t (id, routine_id, name, color, icon, display_order, exercise_ids, exercise_overrides, superset_with_next)
      values ((item->>'id')::uuid, plan.id, btrim(item->>'name'), coalesce((item->>'color')::smallint, 242), coalesce((item->>'icon')::smallint, 1),
        (item->>'display_order')::int, ids, coalesce(item->'exercise_overrides', '{}'::jsonb), links)
      on conflict (id) do update set name = excluded.name, exercise_ids = excluded.exercise_ids, exercise_overrides = excluded.exercise_overrides,
        superset_with_next = excluded.superset_with_next where t.routine_id = plan.id;
    if not found then raise exception 'This workout belongs to another routine' using errcode = 'PT422'; end if;
  end loop;
  delete from public.templates t where t.routine_id = plan.id and t.id in (select jsonb_array_elements_text(coalesce(a->'remove', '[]'::jsonb))::uuid);
  if (select count(*) from public.templates t where t.routine_id = plan.id) not between 1 and 100 then
    raise exception 'A routine needs between 1 and 100 workouts' using errcode = 'PT422';
  end if;

  if a ? 'days' then
    if a->>'mode' = 'cycle' then
      perform public.save_routine_cycle(plan.id, jsonb_array_length(a->'days'), (a->>'anchor')::date, a->'days');
    else
      perform public.save_routine_schedule(plan.id, (select jsonb_agg(jsonb_build_object('day_of_week', n, 'template_id', a->'days'->n)) from generate_series(0, 6) n));
    end if;
  end if;
  if coalesce((a->>'activate')::boolean, false) then perform public.set_active_routine(plan.id); end if;
end;
$$;
revoke all on function public.api_edit_routine(uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- the newer actions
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
    if exists (select 1 from public.workout_history w where w.user_id = p_user and w.workout_date = (a->>'date')::date and w.workout_status <> 1) then
      raise exception 'Something is already logged on %', a->>'date' using errcode = 'PT409', hint = 'day_taken';
    end if;
    out := to_jsonb(public.skip_workout_log((a->>'date')::date, (a->>'template_id')::uuid, a->>'name')) - 'user_id';

  when 'move_workout' then
    target := (a->>'to')::date;
    -- Always the earlier day first, so two moves cannot wait for each other.
    perform pg_advisory_xact_lock(hashtext(p_user::text), least(target, (a->>'date')::date) - date '2000-01-01');
    perform pg_advisory_xact_lock(hashtext(p_user::text), greatest(target, (a->>'date')::date) - date '2000-01-01');
    select * into log from public.workout_history w where w.user_id = p_user and w.workout_date = (a->>'date')::date and w.workout_status = 0 for update;
    if not found then raise exception 'No finished workout on %', a->>'date' using errcode = 'PT404'; end if;
    if a ? 'expected' and log.updated_at is distinct from (a->>'expected')::timestamptz then
      raise exception 'The workout changed while this request was running' using errcode = 'PT409', hint = 'workout_changed';
    end if;
    if exists (select 1 from public.workout_history w where w.user_id = p_user and w.workout_date = target) then
      raise exception 'Something is already logged on %', target using errcode = 'PT409', hint = 'day_taken';
    end if;
    -- A follower of the change feed knows workouts by their day: one goes, another appears.
    perform set_config('app.event', 'off', true);
    update public.workout_history w set workout_date = target where w.user_id = p_user and w.workout_date = log.workout_date;
    perform public.amend_workout_log(target, '{}'::jsonb, null);
    perform public.emit_api_event(p_user, 'workout.deleted', jsonb_build_object('date', log.workout_date, 'name', coalesce(log.template_name_snapshot, 'Workout')), log.workout_date >= current_date - 7);
    perform set_config('app.event', 'workout.completed', true);
    update public.workout_history w set workout_snapshot = w.workout_snapshot - 'amended' where w.user_id = p_user and w.workout_date = target
      returning to_jsonb(w) - 'user_id' into out;
    perform set_config('app.event', '', true);

  else raise exception 'Unknown action' using errcode = 'PT404';
  end case;
  return out;
end;
$$;
revoke all on function public.api_edit(uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- complete change feed
-- Corrected and deleted weigh-ins and values were missing from it.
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
      when 'metric.logged' then btrim(format('%s: %s %s', p_event.data->>'metric', p_event.data->>'value', p_event.data->>'unit'))
      else 'Lift Tracker webhook test' end)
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
    data := jsonb_build_object('date', r->>'workout_date', 'name', coalesce(r->>'template_name_snapshot', 'Workout'));
    if kind in ('workout.completed', 'workout.updated') then
      data := data || jsonb_build_object('duration_seconds', r->'duration_seconds', 'sets', coalesce(r->'performance_snapshot'->'total_sets', '0'),
        'volume_kg', coalesce(r->'performance_snapshot'->'total_volume_kg', '0'), 'records', coalesce(r->'performance_snapshot'->'pr_count', '0'));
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
drop trigger if exists body_readings_api_event on public.body_readings;
create trigger body_readings_api_event after insert or update or delete on public.body_readings
  for each row execute function public.record_api_event();
drop trigger if exists stat_logs_api_event on public.stat_logs;
create trigger stat_logs_api_event after insert or update or delete on public.stat_logs
  for each row execute function public.record_api_event();

-- ---------------------------------------------------------------- the entry point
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
  writing boolean := p_action not in ('account','workouts','exercises','routines','bests','readings','metrics','metric_logs','events','webhooks');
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

  else out := public.api_edit(uid, p_action, a);
  end case;

  return jsonb_build_object('data', out, 'key', case when key.id is not null then jsonb_build_object('id', key.id, 'name', key.name,
    'can_write', key.can_write, 'time_zone', key.time_zone, 'expires_at', key.expires_at, 'remaining', 300 - key.window_calls) end);
end;
$$;

notify pgrst, 'reload schema';

commit;
