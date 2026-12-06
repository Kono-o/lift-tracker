-- Workout history integrity guard.
--
-- 1. A late in-progress autosave must never overwrite a finished workout.
--    Autosaves are fire-and-forget from the client; one sent just before
--    FINISH (or from a second device still showing the live session) can land
--    after complete_workout_session and previously flipped the finished row
--    back to "in progress", wiping duration, PR flags and the set snapshot.
-- 2. Workout dates must be plausible: not before 2000 and at most one day in
--    the future (client local day vs. server UTC day).
-- 3. Snapshot payloads are capped so a buggy/hostile client cannot bloat rows.
--
-- Implemented as a BEFORE trigger so every write path (RPCs and the direct
-- insert used for rest days) is covered without duplicating the large RPCs.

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

  return new;
end;
$$;

revoke all on function public.workout_history_guard() from public, anon, authenticated;

drop trigger if exists workout_history_guard on public.workout_history;
create trigger workout_history_guard
  before insert or update on public.workout_history
  for each row execute function public.workout_history_guard();
