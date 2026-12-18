begin;

-- New UUIDs are supplied by the client so schedules, overrides and chains can
-- reference rows in this transaction. Never trust caller-supplied owner IDs.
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
    insert into public.exercises (id,user_id,name,exercise_type,target_sets,target_reps,
      target_minutes,target_seconds,rest_minutes,rest_seconds,increment,current_weight,
      catalog_exercise_id,catalog_muscle_ids,notes)
    select e.id,owner_id,e.name,e.exercise_type,e.target_sets,e.target_reps,
      e.target_minutes,e.target_seconds,e.rest_minutes,e.rest_seconds,e.increment,e.current_weight,
      e.catalog_exercise_id,coalesce(e.catalog_muscle_ids,'{}'),e.notes
    from jsonb_populate_recordset(null::public.exercises,p_exercises) e
    where e.target_sets between 1 and 12 and nullif(btrim(e.name),'') is not null
      and e.rest_minutes between 0 and 99 and e.rest_seconds between 0 and 59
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
revoke all on function public.import_workout_program(uuid,text,jsonb,jsonb,text,date,jsonb) from public, anon;
grant execute on function public.import_workout_program(uuid,text,jsonb,jsonb,text,date,jsonb) to authenticated;
notify pgrst, 'reload schema';

commit;
