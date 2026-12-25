-- Personal API keys, a change feed and webhooks.
-- Everything behind /api/v2 goes through public.api(), so a key can never do more
-- than the actions listed there and the server needs no service role key.
begin;

create or replace function public.app_schema_version()
returns integer language sql immutable set search_path = '' as $$ select 20261226 $$;

-- ---------------------------------------------------------------- change tracking
alter table public.workout_history add column if not exists updated_at timestamptz default now() not null;
create index if not exists workout_history_user_updated_idx on public.workout_history (user_id, updated_at);

create or replace function public.workout_history_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.workout_date < date '2000-01-01' or new.workout_date > current_date + 1 then
    raise exception 'Invalid workout date' using errcode = '22008';
  end if;

  if pg_column_size(new.performance_snapshot) > 262144
     or pg_column_size(new.workout_snapshot) > 262144 then
    raise exception 'Workout payload too large' using errcode = '54000';
  end if;

  -- Completed (0) → in progress (3): keep the finished row untouched.
  -- Returning OLD makes the UPDATE a no-op and RETURNING yields the stored row.
  if tg_op = 'UPDATE' and old.workout_status = 0 and new.workout_status = 3 then
    return old;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

-- Deleting a user removes their routines first. Touching the leftover workouts then
-- broke the whole deletion, from the dashboard and from the web fallback route.
create or replace function public.exercises_cleanup_template_refs()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  update public.templates
  set
    exercise_ids = array_remove(exercise_ids, old.id),
    superset_with_next = array_remove(superset_with_next, old.id),
    exercise_overrides = coalesce(
      (select jsonb_object_agg(key, value)
       from jsonb_each(exercise_overrides)
       where key <> old.id::text),
      '{}'::jsonb
    )
  where (old.id = any(exercise_ids)
     or old.id = any(superset_with_next)
     or exercise_overrides ? old.id::text)
    and exists (select 1 from public.routines r where r.id = templates.routine_id);
  return old;
end;
$function$;

-- ---------------------------------------------------------------- tables
create table if not exists public.api_keys (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  hint text not null,
  key_hash bytea not null unique,
  can_write boolean default false not null,
  time_zone text default 'UTC' not null check (char_length(time_zone) between 1 and 64),
  created_at timestamptz default now() not null,
  last_used_at timestamptz,
  expires_at timestamptz,
  window_started_at timestamptz default now() not null,
  window_calls integer default 0 not null
);
create index if not exists api_keys_user_id_idx on public.api_keys (user_id);

create table if not exists public.api_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  data jsonb not null,
  created_at timestamptz default now() not null
);
create index if not exists api_events_user_id_id_idx on public.api_events (user_id, id);

create table if not exists public.api_webhooks (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  url text not null,
  events text[] default '{}'::text[] not null,
  secret text not null,
  active boolean default true not null,
  failures smallint default 0 not null,
  last_status integer,
  last_error text,
  last_delivered_at timestamptz,
  created_at timestamptz default now() not null
);
create index if not exists api_webhooks_user_id_idx on public.api_webhooks (user_id);

create table if not exists public.api_deliveries (
  id bigint generated always as identity primary key,
  webhook_id uuid not null references public.api_webhooks(id) on delete cascade,
  event_id bigint not null references public.api_events(id) on delete cascade,
  attempts smallint default 0 not null,
  request_id bigint,
  next_at timestamptz default now() not null,
  created_at timestamptz default now() not null
);
create index if not exists api_deliveries_next_at_idx on public.api_deliveries (next_at);
create index if not exists api_deliveries_webhook_id_idx on public.api_deliveries (webhook_id);
create index if not exists api_deliveries_event_id_idx on public.api_deliveries (event_id);

alter table public.api_keys enable row level security;
alter table public.api_events enable row level security;
alter table public.api_webhooks enable row level security;
alter table public.api_deliveries enable row level security;
revoke all on public.api_keys, public.api_events, public.api_webhooks, public.api_deliveries from public, anon, authenticated;
grant all on public.api_keys, public.api_events, public.api_webhooks, public.api_deliveries to service_role;
-- The hash never leaves the database, not even to its owner.
grant select (id, user_id, name, hint, can_write, time_zone, created_at, last_used_at, expires_at) on public.api_keys to authenticated;
grant delete on public.api_keys to authenticated;
drop policy if exists "api_keys_select_own" on public.api_keys;
drop policy if exists "api_keys_delete_own" on public.api_keys;
create policy "api_keys_select_own" on public.api_keys for select to authenticated using (user_id = (select auth.uid()));
create policy "api_keys_delete_own" on public.api_keys for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- keys
-- The key is returned once. Two v4 UUIDs carry 244 random bits, so a plain hash is enough.
create or replace function public.create_api_key(p_name text, p_can_write boolean default false, p_time_zone text default 'UTC', p_days integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  plain text := 'lt_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  row public.api_keys;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text), -3);
  if (select count(*) from public.api_keys k where k.user_id = uid) >= 20 then
    raise exception 'Delete a key you no longer use first. The limit is 20.';
  end if;
  if p_days is not null and p_days not between 1 and 3650 then raise exception 'Invalid expiry'; end if;
  insert into public.api_keys (user_id, name, hint, key_hash, can_write, time_zone, expires_at)
    values (uid, btrim(p_name), right(plain, 4), sha256(convert_to(plain, 'UTF8')), coalesce(p_can_write, false),
      coalesce(nullif(btrim(p_time_zone), ''), 'UTC'), now() + make_interval(days => p_days))
    returning * into row;
  return (to_jsonb(row) - array['key_hash', 'user_id', 'window_calls', 'window_started_at']) || jsonb_build_object('key', plain);
end;
$$;
revoke all on function public.create_api_key(text, boolean, text, integer) from public, anon;
grant execute on function public.create_api_key(text, boolean, text, integer) to authenticated;

-- ---------------------------------------------------------------- webhooks
create or replace function public.hmac_sha256(p_key bytea, p_message bytea)
returns bytea language plpgsql immutable set search_path = '' as $$
declare
  k bytea := case when length(p_key) > 64 then sha256(p_key) else p_key end;
  inner_pad bytea;
  outer_pad bytea;
begin
  k := k || decode(repeat('00', 64 - length(k)), 'hex');
  inner_pad := k; outer_pad := k;
  for i in 0..63 loop
    inner_pad := set_byte(inner_pad, i, get_byte(k, i) # 54);
    outer_pad := set_byte(outer_pad, i, get_byte(k, i) # 92);
  end loop;
  return sha256(outer_pad || sha256(inner_pad || p_message));
end;
$$;
revoke all on function public.hmac_sha256(bytea, bytea) from public, anon, authenticated;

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
      when 'metric.logged' then btrim(format('%s: %s %s', p_event.data->>'metric', p_event.data->>'value', p_event.data->>'unit'))
      else 'Lift Tracker webhook test' end)
$$;
revoke all on function public.api_event_json(public.api_events) from public, anon, authenticated;

-- Settles finished requests, then sends whatever is due. Runs after each event and,
-- where pg_cron exists, every five minutes. net.* is only touched dynamically so
-- databases without pg_net can still install and use everything else.
create or replace function public.deliver_webhooks(p_user uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  d record;
  code integer;
  problem text;
  answered bigint;
  payload jsonb;
  stamp text;
  sent integer := 0;
begin
  if to_regclass('net._http_response') is null then return 0; end if;
  delete from public.api_deliveries where created_at < now() - interval '2 days';

  for d in select x.*, w.failures from public.api_deliveries x join public.api_webhooks w on w.id = x.webhook_id
    where x.request_id is not null and (p_user is null or w.user_id = p_user)
    order by x.id limit 200 for update of x skip locked
  loop
    answered := null;
    execute 'select id, status_code, coalesce(error_msg, case when timed_out then ''Timed out'' end) from net._http_response where id = $1'
      into answered, code, problem using d.request_id;
    -- Still in flight. A response that never appears counts as a failure.
    continue when answered is null and d.next_at > now() - interval '5 minutes';
    if code between 200 and 299 then
      update public.api_webhooks set failures = 0, last_status = code, last_error = null, last_delivered_at = now() where id = d.webhook_id;
      delete from public.api_deliveries where id = d.id;
    elsif code = 410 then
      update public.api_webhooks set active = false, last_status = code, last_error = 'The receiver asked to stop' where id = d.webhook_id;
      delete from public.api_deliveries where webhook_id = d.webhook_id;
    else
      update public.api_webhooks set last_status = code, last_error = left(coalesce(problem, 'HTTP ' || code, 'No response'), 200),
        failures = failures + case when d.attempts >= 6 then 1 else 0 end,
        active = active and failures + case when d.attempts >= 6 then 1 else 0 end < 10
        where id = d.webhook_id;
      if d.attempts >= 6 then
        delete from public.api_deliveries where id = d.id;
      else
        update public.api_deliveries set request_id = null, next_at = now() +
          (array['1 minute', '5 minutes', '30 minutes', '2 hours', '8 hours'])[d.attempts]::interval where id = d.id;
      end if;
    end if;
  end loop;

  for d in select x.id, x.event_id, w.url, w.secret, e from public.api_deliveries x
      join public.api_webhooks w on w.id = x.webhook_id join public.api_events e on e.id = x.event_id
    where x.request_id is null and x.next_at <= now() and w.active and (p_user is null or w.user_id = p_user)
    order by x.id limit 100 for update of x skip locked
  loop
    payload := public.api_event_json(d.e);
    -- Chat services accept only their own shape. Everyone else gets the full event.
    payload := case
      when d.url ~ '^https://(ptb\.|canary\.)?discord(app)?\.com/api/webhooks/' then jsonb_build_object('content', payload->>'message')
      when d.url ~ '^https://hooks\.slack\.com/' then jsonb_build_object('text', payload->>'message')
      else payload end;
    stamp := extract(epoch from now())::bigint::text;
    execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 8000)'
      into answered using d.url, payload, jsonb_build_object('Content-Type', 'application/json', 'User-Agent', 'LiftTracker-Webhooks/2',
        'webhook-id', 'msg_' || d.event_id, 'webhook-timestamp', stamp,
        'webhook-signature', 'v1,' || encode(public.hmac_sha256(decode(substr(d.secret, 7), 'base64'),
          convert_to('msg_' || d.event_id || '.' || stamp || '.' || payload::text, 'UTF8')), 'base64'));
    update public.api_deliveries set request_id = answered, attempts = attempts + 1, next_at = now() where id = d.id;
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;
revoke all on function public.deliver_webhooks(uuid) from public, anon, authenticated;

create or replace function public.emit_api_event(p_user uuid, p_type text, p_data jsonb, p_push boolean, p_webhook uuid default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  new_id bigint;
  queued integer;
begin
  delete from public.api_events where user_id = p_user and created_at < now() - interval '90 days';
  insert into public.api_events (user_id, type, data) values (p_user, p_type, p_data) returning id into new_id;
  if not p_push then return new_id; end if;
  insert into public.api_deliveries (webhook_id, event_id) select w.id, new_id from public.api_webhooks w
    where w.user_id = p_user and w.active and (w.id = p_webhook or (p_webhook is null and (w.events = '{}' or p_type = any(w.events))));
  get diagnostics queued = row_count;
  if queued > 0 then perform public.deliver_webhooks(p_user); end if;
  return new_id;
end;
$$;
revoke all on function public.emit_api_event(uuid, text, jsonb, boolean, uuid) from public, anon, authenticated;

-- An event must never stop a workout from being saved.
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
    kind := 'body.logged';
    data := jsonb_build_object('id', r->'id', 'measured_at', r->'measured_at', 'weight_kg', r->'weight_kg');
    push := (r->>'measured_at')::timestamptz >= now() - interval '7 days';
  else
    if o is null or o->'value' is distinct from n->'value' then kind := 'metric.logged'; end if;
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
revoke all on function public.record_api_event() from public, anon, authenticated;

drop trigger if exists workout_history_api_event on public.workout_history;
create trigger workout_history_api_event after insert or update or delete on public.workout_history
  for each row execute function public.record_api_event();
drop trigger if exists body_readings_api_event on public.body_readings;
create trigger body_readings_api_event after insert on public.body_readings
  for each row execute function public.record_api_event();
drop trigger if exists stat_logs_api_event on public.stat_logs;
create trigger stat_logs_api_event after insert or update on public.stat_logs
  for each row execute function public.record_api_event();

-- ---------------------------------------------------------------- writes used by the API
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
      rest_minutes, rest_seconds, increment, current_weight, catalog_muscle_ids, notes)
    select coalesce(e.id, gen_random_uuid()), p_user, btrim(e.name), e.exercise_type, e.target_sets, e.target_reps, e.target_reps_max, e.target_minutes, e.target_seconds,
      coalesce(e.rest_minutes, 0), coalesce(e.rest_seconds, 0), coalesce(e.increment, 0), e.current_weight, coalesce(e.catalog_muscle_ids, '{}'), e.notes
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
revoke all on function public.api_add_exercises(uuid, jsonb) from public, anon, authenticated;

create or replace function public.api_put_workout(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  day date := (a->>'date')::date;
  held public.workout_history;
  saved public.workout_history;
  stale uuid[];
  requests jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text), day - date '2000-01-01');
  select * into held from public.workout_history w where w.user_id = p_user and w.workout_date = day for update;
  if held.workout_status = 0 and coalesce(held.workout_snapshot->'requests', '[]'::jsonb) ? (a->>'request') then
    return jsonb_build_object('workout', to_jsonb(held) - 'user_id', 'replayed', true);
  end if;
  if held.workout_status = 3 then
    raise exception 'This workout is still in progress in the app' using errcode = 'PT409', hint = 'workout_in_progress';
  end if;
  if held.workout_status = 0 and a->>'mode' = 'create' then
    raise exception 'A workout is already logged on %', day using errcode = 'PT409', hint = 'workout_exists';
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
      duration_seconds, is_perfect_day, performance_snapshot, workout_snapshot)
    values (p_user, day, (select t.id from public.templates t join public.routines r on r.id = t.routine_id
        where t.id = (a->>'template_id')::uuid and (r.user_id = p_user or exists (
          select 1 from public.routine_bookmarks b where b.user_id = p_user and b.routine_id = r.id))),
      left(a->>'name', 80), 0, false, case when a->>'duration_seconds' is not null then greatest(1, least(86400, (a->>'duration_seconds')::int)) end, false,
      jsonb_strip_nulls(jsonb_build_object('started_at', a->'started_at')),
      jsonb_build_object('exercises', a->'exercises', 'source', 'api') || jsonb_strip_nulls(jsonb_build_object('notes', nullif(left(btrim(a->>'notes'), 2000), ''))))
    on conflict (user_id, workout_date) do update set template_id = excluded.template_id, template_name_snapshot = excluded.template_name_snapshot,
      workout_status = 0, is_skipped = false, duration_seconds = excluded.duration_seconds,
      performance_snapshot = excluded.performance_snapshot, workout_snapshot = excluded.workout_snapshot;
  perform public.amend_workout_log(day, '{}'::jsonb, null);
  if cardinality(stale) > 0 then perform public.rebuild_personal_bests(p_user, stale); end if;
  perform set_config('app.event', case when held.workout_status = 0 then 'workout.updated' else 'workout.completed' end, true);
  update public.workout_history w set workout_snapshot = (w.workout_snapshot - 'amended') || jsonb_build_object('requests', requests)
    where w.user_id = p_user and w.workout_date = day returning * into saved;
  perform set_config('app.event', '', true);
  return jsonb_build_object('workout', to_jsonb(saved) - 'user_id', 'replayed', false);
end;
$$;
revoke all on function public.api_put_workout(uuid, jsonb) from public, anon, authenticated;

create or replace function public.api_save_webhook(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  hook public.api_webhooks;
  host text := lower(substring(a->>'url' from '^https://([^/?#]+)'));
begin
  -- Requests leave from the database host, so only public DNS names on the default port.
  if host is null or char_length(a->>'url') > 2000 or a->>'url' ~ '\s'
    or host !~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$'
    or host ~ '\.(local|localhost|localdomain|internal|intranet|lan|home|corp|arpa|test|invalid)$' then
    raise exception 'Use a public https address without a port' using errcode = 'PT422', hint = 'invalid_url';
  end if;
  if (select count(*) from public.api_webhooks w where w.user_id = p_user) >= 10 then
    raise exception 'The limit is 10 webhooks' using errcode = 'PT422';
  end if;
  insert into public.api_webhooks (user_id, url, events, secret) values (p_user, a->>'url',
      array(select jsonb_array_elements_text(coalesce(a->'events', '[]'::jsonb))),
      'whsec_' || encode(decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex'), 'base64'))
    returning * into hook;
  return to_jsonb(hook) - 'user_id';
end;
$$;
revoke all on function public.api_save_webhook(uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- the one entry point
create or replace function public.api(p_action text, p_args jsonb default '{}'::jsonb, p_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a jsonb := coalesce(p_args, '{}'::jsonb);
  uid uuid;
  key public.api_keys;
  out jsonb;
  ex public.exercises;
  stat public.tracked_stats;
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
      select * into ex from public.exercises e where e.id = (a->>'id')::uuid and e.user_id = uid for update;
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
    -- Naming a metric that does not exist yet creates it.
    perform pg_advisory_xact_lock(hashtext(uid::text), -4);
    select * into stat from public.tracked_stats t where t.user_id = uid
      and (t.id::text = a->>'metric' or lower(btrim(t.name)) = lower(btrim(a->>'metric'))) order by t.created_at limit 1;
    if not found then
      if (select count(*) from public.tracked_stats t where t.user_id = uid) >= 20 then raise exception 'The limit is 20 metrics' using errcode = 'PT422'; end if;
      insert into public.tracked_stats (user_id, name, unit, display_order) values (uid, btrim(a->>'metric'), coalesce(a->>'unit', ''),
        (select coalesce(max(t.display_order), -1) + 1 from public.tracked_stats t where t.user_id = uid)) returning * into stat;
    end if;
    insert into public.stat_logs as l (user_id, stat_id, log_date, value, stat_name_snapshot, stat_unit_snapshot)
      values (uid, stat.id, (a->>'date')::date, (a->>'value')::real, stat.name, stat.unit)
      on conflict (user_id, stat_id, log_date) do update set value = excluded.value, stat_name_snapshot = excluded.stat_name_snapshot,
        stat_unit_snapshot = excluded.stat_unit_snapshot, updated_at = now()
      returning to_jsonb(l) - 'user_id' into out;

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

  else raise exception 'Unknown action' using errcode = 'PT404';
  end case;

  return jsonb_build_object('data', out, 'key', case when key.id is not null then jsonb_build_object('id', key.id, 'name', key.name,
    'can_write', key.can_write, 'time_zone', key.time_zone, 'expires_at', key.expires_at, 'remaining', 300 - key.window_calls) end);
end;
$$;
revoke all on function public.api(text, jsonb, text) from public;
grant execute on function public.api(text, jsonb, text) to anon, authenticated;

-- Optional parts of the platform. Without pg_net webhooks stay queued; without
-- pg_cron a failed delivery is retried with the next event instead of on a timer.
do $$
begin
  create extension if not exists pg_net with schema extensions;
exception when others then raise notice 'pg_net is unavailable: %', sqlerrm;
end;
$$;
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('lift-tracker-webhooks', '*/5 * * * *',
    $job$select public.deliver_webhooks(); delete from cron.job_run_details where command like '%deliver_webhooks%' and end_time < now() - interval '1 day'$job$);
exception when others then raise notice 'pg_cron is unavailable: %', sqlerrm;
end;
$$;

notify pgrst, 'reload schema';

commit;
