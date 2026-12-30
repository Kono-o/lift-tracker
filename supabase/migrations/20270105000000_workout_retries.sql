-- Moving and correcting a workout must commit together. Keep the permission
-- checks in the API dispatcher and both existing owner-scoped write functions.
begin;
do $patch$
declare edit text[]; body text;
begin
  foreach edit slice 1 in array array[
    ['public.api(text,jsonb,text)',
     $old$  when 'put_workout' then out := public.api_put_workout(uid, a);$old$,
     $new$  when 'move_and_edit_workout' then
    out := public.api_edit(uid, 'move_workout', a);
    out := public.api_put_workout(uid, (a - 'to') || jsonb_build_object(
      'date', out->'workout_date', 'session', out->'session_no', 'expected', out->'updated_at'));
  when 'put_workout' then out := public.api_put_workout(uid, a);$new$],
    ['public.api_put_workout(uuid,jsonb)',
     $old$  if slot is null then
    -- The same request again$old$,
     $new$  -- Resolve a retry before choosing a default session. A newer session
  -- may now be the last one of the day. Explicit keys are scoped to the day.
  if a->>'request' like '%:%' then
    select w.* into held from public.workout_history w
    where w.user_id = p_user and w.workout_date = day and w.workout_status = 0
      and exists (select 1 from jsonb_array_elements_text(w.workout_snapshot->'requests') r
        where split_part(r, ':', 1) = split_part(a->>'request', ':', 1))
    order by w.session_no limit 1 for update;
    if found then
      if not (held.workout_snapshot->'requests' ? (a->>'request')
          or held.workout_snapshot->'requests' ? split_part(a->>'request', ':', 1)) then
        raise exception 'Idempotency key already used for different workout data'
          using errcode = 'PT409', hint = 'idempotency_conflict';
      end if;
      return jsonb_build_object('workout', to_jsonb(held) - 'user_id', 'replayed', true);
    end if;
  end if;
  if slot is null then
    -- The same request again$new$],
    ['public.api_put_workout(uuid,jsonb)',
     $old$  requests := (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select x from jsonb_array_elements(coalesce(held.workout_snapshot->'requests', '[]'::jsonb))
    with ordinality t(x, n) order by n desc limit 9) y) || to_jsonb(a->>'request');$old$,
     $new$  -- Preserve insertion order when trimming, so the newest receipts survive.
  requests := (select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from (
    select x,n from jsonb_array_elements(coalesce(held.workout_snapshot->'requests', '[]'::jsonb))
    with ordinality t(x,n) order by n desc limit 31) y) || to_jsonb(a->>'request');$new$]
  ] loop
    body := pg_get_functiondef(edit[1]::regprocedure);
    if strpos(body, edit[3]) > 0 then continue; end if;
    if length(body) - length(replace(body, edit[2], '')) <> length(edit[2]) then
      raise exception 'Cannot safely update %', edit[1];
    end if;
    execute replace(body, edit[2], edit[3]);
  end loop;
end;
$patch$;
create or replace function public.app_schema_version() returns integer language sql immutable set search_path = '' as $$ select 20270105 $$;
notify pgrst,'reload schema';
commit;
