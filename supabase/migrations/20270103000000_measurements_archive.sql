begin;
create or replace function public.app_schema_version() returns integer language sql immutable set search_path = '' as $$ select 20270103 $$;

-- Per-capture evidence is compact. Never persist the BLE stream or device address.
alter table public.body_readings add column if not exists capture jsonb
  check (capture is null or (jsonb_typeof(capture)='object' and octet_length(capture::text)<=256));
drop index if exists public.body_readings_user_measured_idx;
create index if not exists body_readings_page on public.body_readings(user_id,measured_at desc,id desc);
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
  update public.body_readings b set offline_id=p_id,
    profile_snapshot=case when jsonb_typeof(p_data->'profile_snapshot')='object'
      and octet_length((p_data->'profile_snapshot')::text)<=256 then
        jsonb_build_object('sex',p_data#>>'{profile_snapshot,sex}','height_cm',(p_data#>>'{profile_snapshot,height_cm}')::numeric,
          'date_of_birth',(p_data#>>'{profile_snapshot,date_of_birth}')::date,'activity',p_data#>>'{profile_snapshot,activity}')
      else b.profile_snapshot end,
    capture=case
    when b.source='scale' and b.captured_version>=2 and p_data#>>'{capture,ended}' in ('both','disconnect','timeout','idle')
      and (p_data#>>'{capture,frames}')::int between 3 and 1000000 then
      jsonb_build_object('ended',p_data#>>'{capture,ended}','frames',(p_data#>>'{capture,frames}')::int,
        'raw',case when b.impedance_ohms is not null and (p_data#>>'{capture,raw}')::numeric between 0 and 65535
          then (p_data#>>'{capture,raw}')::numeric end) end
  where b.user_id=uid and b.id=(saved->>'id')::uuid returning to_jsonb(b) into saved;
  return saved;
end $$;
revoke all on function public.deliver_reading(uuid,jsonb,uuid) from public,anon;
grant execute on function public.deliver_reading(uuid,jsonb,uuid) to authenticated;

-- Only these owner-scoped tables can cross the archive boundary. No logins,
-- device IDs, API keys, permissions, public shares, subscriptions or job queues.
create or replace function public.archive_tables() returns text[] language sql immutable set search_path='' as $$
  select array['profiles','exercises','routines','templates','routine_schedules','schedule','tracked_stats',
    'stat_logs','body_readings','planned_sessions','training_blocks','workout_history','activity_days',
    'activity_sessions','check_ins']::text[]
$$;
revoke all on function public.archive_tables() from public,anon,authenticated;

create or replace function public.account_archive() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); t text; rows jsonb; sections jsonb:='{}'; account jsonb;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select jsonb_build_object('username',username,'avatar_seed',avatar_seed,'preferences',preferences,
    'active_routine_id',(select id from public.routines where id=u.active_routine_id and user_id=uid))
    into strict account from public.usernames u where user_id=uid;
  foreach t in array public.archive_tables() loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)-''user_id''-''offline_id''-''impedance_raw''),''[]'')
      from public.%I x where %s',t,case when t in ('templates','routine_schedules') then
      'x.routine_id in (select id from public.routines where user_id=$1)' else 'x.user_id=$1' end)
      using uid into rows;
    sections:=sections||jsonb_build_object(t,rows);
  end loop;
  -- A followed routine is someone else's data. Keep the workout snapshots but
  -- detach pointers to templates that are not owned by this account.
  foreach t in array array['schedule','workout_history','planned_sessions'] loop
    select coalesce(jsonb_agg(case when r->>'template_id' is not null and not exists (
      select 1 from public.templates x join public.routines u on u.id=x.routine_id where x.id=(r->>'template_id')::uuid and u.user_id=uid)
      then r||'{"template_id":null}'::jsonb else r end),'[]') into rows from jsonb_array_elements(sections->t) r;
    sections:=jsonb_set(sections,array[t],rows);
  end loop;
  return jsonb_build_object('app','lift-tracker','version',3,'exported_at',now(),'units','kg','account',account,'sections',sections);
end $$;
revoke all on function public.account_archive() from public,anon;
grant execute on function public.account_archive() to authenticated;

-- Remap UUID references in nested workout snapshots, set keys and exercise overrides too.
create or replace function public.archive_map(v jsonb, ids jsonb, depth int default 0)
returns jsonb language plpgsql immutable set search_path='' as $$
declare s text; mapped text;
begin
  if depth>24 then raise exception 'Archive nested too deeply'; end if;
  case jsonb_typeof(v)
    when 'array' then return coalesce((select jsonb_agg(public.archive_map(value,ids,depth+1) order by n)
      from jsonb_array_elements(v) with ordinality a(value,n)),'[]');
    when 'object' then return coalesce((select jsonb_object_agg(coalesce(ids->>left(key,36)||substr(key,37),key),
      public.archive_map(value,ids,depth+1)) from jsonb_each(v)),'{}');
    when 'string' then
      s:=v#>>'{}'; mapped:=ids->>s;
      if mapped is not null then return to_jsonb(mapped); end if;
    else null;
  end case;
  return v;
end $$;
revoke all on function public.archive_map(jsonb,jsonb,int) from public,anon,authenticated;

create or replace function public.restore_archive(p_archive jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); t text; sections jsonb:=p_archive->'sections'; account jsonb:=p_archive->'account';
  ids jsonb; rows jsonb; busy boolean; active uuid;
begin
  if uid is null or p_archive->>'app' is distinct from 'lift-tracker' or p_archive->>'version' is distinct from '3'
    or p_archive->>'units' is distinct from 'kg' or jsonb_typeof(account) is distinct from 'object'
    or jsonb_typeof(sections) is distinct from 'object' or octet_length(p_archive::text)>20971520
    or jsonb_typeof(account->'preferences') is distinct from 'object' then raise exception 'Invalid account archive'; end if;
  if (select count(*) from jsonb_object_keys(sections)) <> cardinality(public.archive_tables())
    or p_archive->'version' is distinct from '3'::jsonb
    or jsonb_typeof(account->'username') is distinct from 'string' or btrim(account->>'username')=''
    or jsonb_typeof(p_archive->'exported_at') is distinct from 'string'
    or not isfinite((p_archive->>'exported_at')::timestamptz) then raise exception 'Invalid archive metadata'; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text),-8);
  perform 1 from public.usernames where user_id=uid for update;
  if not found then raise exception 'Missing account'; end if;
  foreach t in array public.archive_tables() loop
    if jsonb_typeof(sections->t) is distinct from 'array' then raise exception 'Missing section %',t; end if;
    if exists(select 1 from jsonb_array_elements(sections->t) r
      where jsonb_typeof(r)<>'object' or r ? 'user_id') then raise exception 'Invalid archive row in %',t; end if;
    if t in ('templates','routine_schedules') then continue; end if;
    execute format('select exists(select 1 from public.%I where user_id=$1 %s)',t,
      case when t='schedule' then 'and template_id is not null' else '' end) using uid into busy;
    if busy then raise exception 'Restore requires an empty account. Existing % will not be replaced.',t; end if;
  end loop;
  if exists(select 1 from public.routine_bookmarks where user_id=uid) then raise exception 'Restore requires an empty account'; end if;

  select coalesce(jsonb_object_agg(id,gen_random_uuid()::text),'{}') into ids from (
    select distinct (v->>'id')::uuid::text id from jsonb_each(sections) s, lateral jsonb_array_elements(s.value) v
    where s.key in ('exercises','routines','templates','tracked_stats','body_readings','planned_sessions','training_blocks')
  ) r;
  -- A foreign key must be backed by a row in this file. Never attach to another user's objects.
  foreach t in array public.archive_tables() loop
    if exists(select 1 from jsonb_array_elements(sections->t) r,
        unnest(array['routine_id','template_id','plan_id','replaces']) k
        where r->>k is not null and not (ids ? (r->>k))) then
      raise exception 'Unresolved reference in %',t;
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(sections->'templates') r,
     lateral jsonb_array_elements_text(r->'exercise_ids') e where not (ids ? e)) then
    raise exception 'Unresolved exercise in template';
  end if;
  if account->>'active_routine_id' is not null and not exists(
    select 1 from jsonb_array_elements(sections->'routines') r where r->>'id'=account->>'active_routine_id'
  ) then raise exception 'Invalid active routine'; end if;
  active:=(ids->>(account->>'active_routine_id'))::uuid;
  delete from public.schedule where user_id=uid and template_id is null;
  foreach t in array public.archive_tables() loop
    rows:=sections->t;
    if jsonb_array_length(rows)=0 then continue; end if;
    if t not in ('activity_days','check_ins','activity_sessions','body_readings','stat_logs') then
      rows:=public.archive_map(rows,ids);
    elsif t='stat_logs' then
      select jsonb_agg(r||jsonb_build_object('stat_id',coalesce(ids->>(r->>'stat_id'),r->>'stat_id'))) into rows from jsonb_array_elements(rows) r;
    elsif t='body_readings' then
      select jsonb_agg((r-'offline_id'-'impedance_raw')||jsonb_build_object('id',ids->>(r->>'id'))) into rows from jsonb_array_elements(rows) r;
    end if;
    if t in ('templates','routine_schedules') then
      if exists(select 1 from jsonb_array_elements(rows) x where not exists
        (select 1 from public.routines where id=(x->>'routine_id')::uuid and user_id=uid)) then raise exception 'Invalid routine'; end if;
    else
      select jsonb_agg(r||jsonb_build_object('user_id',uid)) into rows from jsonb_array_elements(rows) r;
    end if;
    execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I,$1)',t,t) using rows;
  end loop;
  update public.usernames set active_routine_id=active, preferences=account->'preferences', avatar_seed=account->>'avatar_seed' where user_id=uid;
  perform public.refresh_own_records();
  return true;
end $$;
revoke all on function public.restore_archive(jsonb) from public,anon;
grant execute on function public.restore_archive(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
