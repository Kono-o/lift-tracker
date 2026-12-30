-- Timestamps alone do not identify a scale reading or an imported activity.
-- Install both list branches without replacing unrelated changes to the dispatchers.
begin;
do $patch$
declare edit text[]; body text; pos int; stop int;
begin
  foreach edit slice 1 in array array[
    ['public.api(text,jsonb,text)', 'readings', 'metrics', $branch$
    select coalesce(jsonb_agg(x.r order by case when forward then x.measured_at end,
      case when forward then x.id end, x.measured_at desc, x.id desc), '[]'::jsonb) into out from (
      select b.measured_at, b.id, to_jsonb(b) - array['user_id','impedance_raw','offline_id'] r
      from public.body_readings b where b.user_id = uid
        and (a->>'from' is null or b.measured_at >= (a->>'from')::timestamptz)
        and (a->>'to' is null or b.measured_at < (a->>'to')::timestamptz)
        and (a->>'after' is null or case when forward
          then (b.measured_at,b.id) > ((a->>'after')::timestamptz,(a->>'after_id')::uuid)
          else (b.measured_at,b.id) < ((a->>'after')::timestamptz,(a->>'after_id')::uuid) end)
      order by case when forward then b.measured_at end, case when forward then b.id end,
        b.measured_at desc, b.id desc limit max_rows) x;
$branch$],
    ['public.api_training(uuid,text,jsonb,integer)', 'activity_sessions', 'activity_devices', $branch$
    select coalesce(jsonb_agg(x.r order by case when forward then x.started_at end,
      case when forward then x.id end, x.started_at desc, x.id desc), '[]'::jsonb) into out from (
      select s.started_at, s.id, to_jsonb(s) - 'user_id' r from public.activity_sessions s where s.user_id = p_user
        and (a->>'from' is null or s.started_at >= (a->>'from')::timestamptz)
        and (a->>'to' is null or s.started_at < (a->>'to')::timestamptz)
        and (a->>'after' is null or case when forward
          then (s.started_at,s.id) > ((a->>'after')::timestamptz,a->>'after_id')
          else (s.started_at,s.id) < ((a->>'after')::timestamptz,a->>'after_id') end)
      order by case when forward then s.started_at end, case when forward then s.id end,
        s.started_at desc, s.id desc limit p_rows) x;
$branch$]
  ] loop
    body := pg_get_functiondef(edit[1]::regprocedure);
    pos := strpos(body,format('  when %L then',edit[2]));
    stop := strpos(body,format('  when %L then',edit[3]));
    if pos = 0 or stop <= pos then raise exception 'Cannot locate list branch %',edit[2]; end if;
    execute left(body,pos-1)||format('  when %L then',edit[2])||edit[4]||substr(body,stop);
  end loop;
end;
$patch$;
create or replace function public.app_schema_version() returns integer language sql immutable set search_path = '' as $$ select 20270104 $$;
notify pgrst,'reload schema';
commit;
