-- Short-lived write-only credentials. Workers never receive a Supabase refresh token.
begin;
create or replace function public.app_schema_version() returns integer language sql immutable set search_path = '' as $$ select 20270102 $$;
create table if not exists public.delivery_keys (
  token_hash bytea primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.delivery_keys enable row level security;
revoke all on public.delivery_keys from public, anon, authenticated;
create index if not exists delivery_keys_owner on public.delivery_keys(user_id,expires_at);

create or replace function public.delivery_key(p_token text, p_remove boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); h bytea := sha256(convert_to(p_token,'UTF8'));
begin
  if uid is null or p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'Invalid registration'; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text), -7);
  delete from public.delivery_keys where user_id=uid and (expires_at <= now() or (p_remove and token_hash=h));
  if p_remove then return true; end if;
  insert into public.delivery_keys values (h,uid,now()+interval '30 days')
    on conflict(token_hash) do update set expires_at=excluded.expires_at where delivery_keys.user_id=uid;
  if not found then raise exception 'Invalid registration'; end if;
  delete from public.delivery_keys where token_hash in (select token_hash from public.delivery_keys where user_id=uid order by expires_at desc offset 16);
  return true;
end $$;
revoke all on function public.delivery_key(text,boolean) from public,anon;
grant execute on function public.delivery_key(text,boolean) to authenticated;

-- A client-generated receipt survives a lost answer. Replaying cannot create a second weigh-in.
alter table public.body_readings add column if not exists offline_id uuid;
create unique index if not exists body_readings_offline on public.body_readings(user_id,offline_id) where offline_id is not null;
-- A delayed retry from another device must not undo a deliberate deletion.
-- Remember only the receipt, never the deleted measurement.
create table if not exists public.deleted_readings (
  user_id uuid not null references auth.users(id) on delete cascade,
  receipt uuid not null,
  primary key(user_id,receipt)
);
alter table public.deleted_readings enable row level security;
revoke all on public.deleted_readings from public,anon,authenticated;

create or replace function public.remember_offline_deletion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users where id=old.user_id) then return old; end if;
  if tg_table_name='body_readings' then
    insert into public.deleted_readings values (old.user_id,old.offline_id) on conflict do nothing;
  else
    insert into public.workout_cancellations as c(user_id,workout_date,session_no,started_at)
    values (old.user_id,old.workout_date,old.session_no,(old.performance_snapshot->>'started_at')::bigint)
    on conflict(user_id,workout_date,session_no) do update set started_at=greatest(c.started_at,excluded.started_at);
  end if;
  return old;
end $$;
revoke all on function public.remember_offline_deletion() from public,anon,authenticated;
create or replace trigger remember_deleted_reading after delete on public.body_readings
  for each row when (old.offline_id is not null) execute function public.remember_offline_deletion();
create or replace trigger remember_deleted_finish after delete on public.workout_history
  for each row when (old.workout_status=0 and old.workout_snapshot ? 'submission'
    and old.performance_snapshot->>'started_at' ~ '^[1-9][0-9]{0,15}$') execute function public.remember_offline_deletion();

create or replace function public.deliver_reading(p_id uuid,p_data jsonb,p_owner uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); saved jsonb;
begin
  if uid is null or uid is distinct from p_owner or p_id is null or p_data->>'measured_at' is null then raise exception 'Invalid reading'; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text),hashtext(p_id::text));
  select to_jsonb(b) into saved from public.body_readings b where user_id=uid and offline_id=p_id;
  if found then return saved; end if;
  if exists(select 1 from public.deleted_readings where user_id=uid and receipt=p_id) then
    raise exception 'This reading was deleted' using errcode='PT409';
  end if;
  saved := public.save_body_reading(null,(p_data->>'measured_at')::timestamptz,(p_data->>'weight_kg')::numeric,
    (p_data->>'heart_rate')::smallint,(p_data->>'impedance_ohms')::numeric,p_data->>'impedance_source',
    (p_data->>'captured_version')::smallint,coalesce(p_data->>'source','manual'),p_data->>'device_label');
  update public.body_readings set offline_id=p_id where user_id=uid and id=(saved->>'id')::uuid;
  return saved;
end $$;
revoke all on function public.deliver_reading(uuid,jsonb,uuid) from public,anon;
grant execute on function public.deliver_reading(uuid,jsonb,uuid) to authenticated;

create or replace function public.deliver_offline(p_owner uuid,p_token text,p_kind text,p_data jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare prior text := current_setting('request.jwt.claim.sub',true);
begin
  if p_owner is null or length(p_token) <> 64 or not exists (select 1 from public.delivery_keys
    where user_id=p_owner and token_hash=sha256(convert_to(p_token,'UTF8')) and expires_at>now()) then
    raise exception 'Reconnect this device' using errcode='PT401';
  end if;
  -- Only the two existing owner-checked operations below. No selectable RPC or data returned.
  perform set_config('request.jwt.claim.sub',p_owner::text,true);
  if auth.uid() is distinct from p_owner then raise exception 'Invalid owner' using errcode='PT401'; end if;
  if p_kind='finish' and (p_data->'p_exercises'->0->>'session_started_at')::bigint > 0 then
    perform public.complete_workout_session((p_data->>'p_workout_date')::date,(p_data->>'p_template_id')::uuid,
      p_data->>'p_template_name',(p_data->>'p_duration_seconds')::integer,p_data->'p_reps',p_data->'p_times',
      p_data->'p_exercises',(p_data->>'p_session')::integer);
  elsif p_kind='reading' then
    perform public.deliver_reading((p_data->>'p_id')::uuid,p_data->'p_data',p_owner);
  else raise exception 'Unsupported delivery' using errcode='PT422';
  end if;
  perform set_config('request.jwt.claim.sub',coalesce(prior,''),true);
  return true;
end $$;
revoke all on function public.deliver_offline(uuid,text,text,jsonb) from public;
grant execute on function public.deliver_offline(uuid,text,text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
commit;
