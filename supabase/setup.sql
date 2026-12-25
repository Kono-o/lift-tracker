-- =============================================================================
-- Lift Tracker — Database Setup (Full Initialization)
-- =============================================================================
-- Run in Supabase Dashboard → SQL Editor → New query → paste entire file → Run
--   or: ./scripts/setup-db.fish --yes          (full reset)
--   or: ./scripts/setup-db.fish --users-only   (wipe users + data, keep schema)
--
-- SAFE TO RE-RUN: drops app objects first, then recreates everything.
--
-- WARNING: Permanently deletes all rows in app tables AND all auth.users.
--
-- Generated from the live schema on 2026-10-24. Schema notes:
--   - routines own templates (templates.routine_id, templates.exercise_ids)
--   - routines run in 'weekly' mode (routine_schedules + materialized schedule)
--     or 'cycle' mode, an arbitrary 1-28 day loop anchored on cycle_anchor_date
--     stored as cycle_slots (JSON array of template ids / null rest days)
--   - templates may override exercise targets per day via exercise_overrides and
--     mark supersets with superset_with_next (each id chains to the next)
--   - exercises is a shared, per-user library referenced by UUID arrays
--   - wger_* tables are a public read-only exercise catalog imported from wger.de
--   - workout_history: composite PK (user_id, workout_date) — one row/day
--   - exercise_personal_bests: per-user PR lookup (exercise_id, user_id)
--   - profiles: own-only anthropometrics (sex, date of birth, height, activity level)
--     used to derive body composition. Never moved onto usernames, which every
--     signed-in user can read
--   - body_readings: one row per weigh-in (date AND time, so two in a day coexist —
--     stat_logs is keyed by day and cannot hold them). Stores raw measurements plus
--     the profile snapshot taken at capture time; metrics are derived client-side.
--     impedance_ohms / impedance_source / captured_version record what the scale
--     actually measured and which protocol revision wrote it; impedance_raw is the
--     superseded pre-staged-capture column and is no longer written or read
--   - all SECURITY DEFINER RPCs require auth.uid(); delete_all_accounts is
--     restricted to service_role/postgres
-- =============================================================================

begin;


-- -----------------------------------------------------------------------------
-- 1. Drop triggers and all app objects (safe dependency order)
-- -----------------------------------------------------------------------------

drop table if exists public.workout_cancellations cascade;
drop table if exists public.profile_shares cascade;
drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists on_auth_user_username on auth.users;


drop function if exists public.app_schema_version() cascade;
drop function if exists public.estimated_1rm(real,integer) cascade;
drop function if exists public.logged_working_sets(uuid) cascade;
drop function if exists public.rebuild_personal_bests(uuid,uuid[]) cascade;
drop function if exists public.refresh_own_records() cascade;
drop function if exists public.amend_workout_log(date,jsonb,text) cascade;
drop function if exists public.assign_schedule_days(jsonb) cascade;
drop function if exists public.bookmark_routine(uuid) cascade;
drop function if exists public.complete_workout_session(date,uuid,text,integer,jsonb,jsonb,jsonb) cascade;
drop function if exists public.copy_routine(uuid) cascade;
drop function if exists public.create_template(uuid,text) cascade;
drop function if exists public.delete_all_accounts() cascade;
drop function if exists public.delete_own_account() cascade;
drop function if exists public.delete_own_routine(uuid) cascade;
drop function if exists public.delete_workout_log(date) cascade;
drop function if exists public.ensure_username_row(uuid,text) cascade;
drop function if exists public.exercise_personal_bests_validate() cascade;
drop function if exists public.exercises_cleanup_template_refs() cascade;
drop function if exists public.templates_cleanup_cycle_slots() cascade;
drop function if exists public.routine_schedules_mark_weekly() cascade;
drop function if exists public.get_avatar_seed() cascade;
drop function if exists public.materialize_active_routine_week(uuid, uuid, date) cascade;
drop function if exists public.reset_routine_to_weekly(uuid) cascade;
drop function if exists public.routine_slot_template(uuid, date) cascade;
drop function if exists public.save_routine_cycle(uuid, integer, date, jsonb) cascade;
drop function if exists public.save_user_preferences(jsonb) cascade;
drop function if exists public.get_own_data_usage() cascade;
drop function if exists public.handle_auth_user_username() cascade;
drop function if exists public.handle_new_user_schedule() cascade;
drop function if exists public.is_username_available(text) cascade;
drop function if exists public.register_username(text) cascade;
drop function if exists public.rename_username(text) cascade;
drop function if exists public.resync_active_bookmarked_routine() cascade;
drop function if exists public.routine_bookmarks_validate() cascade;
drop function if exists public.save_avatar_seed(text) cascade;
drop function if exists public.save_routine_schedule(uuid,jsonb) cascade;
drop function if exists public.save_stat_log(uuid,date,real) cascade;
drop function if exists public.save_template_exercises(uuid,jsonb) cascade;
drop function if exists public.save_tracked_stats(jsonb) cascade;
drop function if exists public.save_workout_progress(date,uuid,text,jsonb) cascade;
drop function if exists public.set_active_routine(uuid) cascade;
drop function if exists public.skip_workout_log(date,uuid,text) cascade;
drop function if exists public.unbookmark_routine(uuid) cascade;
drop function if exists public.update_template_display_orders(jsonb) cascade;
drop function if exists public.create_template(text) cascade;
drop function if exists public.assign_days_to_week_schedule(uuid, jsonb) cascade;
drop function if exists public.create_week_schedule(text) cascade;
drop function if exists public.delete_week_schedule(uuid) cascade;
drop function if exists public.get_all_public_week_schedules() cascade;
drop function if exists public.get_my_week_schedules() cascade;
drop function if exists public.get_public_week_schedules_for_username(text) cascade;
drop function if exists public.get_week_schedule_details(uuid) cascade;
drop function if exists public.get_week_schedule_for_adopt(uuid) cascade;
drop function if exists public.rename_week_schedule(uuid, text) cascade;
drop function if exists public.set_active_week_schedules(uuid, uuid) cascade;
drop function if exists public.tag_week_schedule(uuid, text) cascade;
drop function if exists public.untag_week_schedule(uuid) cascade;

drop table if exists public.exercise_personal_bests cascade;
drop table if exists public.exercises cascade;
drop table if exists public.wger_exercise_muscles cascade;
drop table if exists public.wger_exercise_equipment cascade;
drop table if exists public.wger_exercises cascade;
drop table if exists public.wger_muscles cascade;
drop table if exists public.wger_equipment cascade;
drop table if exists public.wger_categories cascade;
drop table if exists public.routine_bookmarks cascade;
drop table if exists public.routine_schedules cascade;
drop table if exists public.routines cascade;
drop table if exists public.schedule cascade;
drop table if exists public.stat_logs cascade;
drop table if exists public.templates cascade;
drop table if exists public.tracked_stats cascade;
drop table if exists public.usernames cascade;
drop table if exists public.workout_history cascade;
drop table if exists public.template_exercises cascade;
drop table if exists public.week_schedule_days cascade;
drop table if exists public.week_schedules cascade;
drop table if exists public.user_active_schedules cascade;
drop table if exists public.user_schedule_tags cascade;
drop table if exists public.bodyweight_logs cascade;
drop table if exists public.body_readings cascade;
drop table if exists public.profiles cascade;


-- Full reset: remove accounts after the app tables are gone.
delete from auth.users;


-- -----------------------------------------------------------------------------
-- 2. Core tables
-- -----------------------------------------------------------------------------

create table public.body_readings (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  measured_at timestamp with time zone not null,
  weight_kg numeric(6,3) not null,
  heart_rate smallint,
  impedance_raw numeric(8,2),
  impedance_ohms numeric(6,2),
  impedance_source text,
  captured_version smallint,
  source text default 'manual' not null,
  device_label text,
  profile_snapshot jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.exercise_personal_bests (
  exercise_id uuid not null,
  user_id uuid not null,
  best_weight real default 0 not null,
  best_reps smallint default 0 not null,
  best_e1rm real default 0 not null,
  best_seconds integer default 0 not null,
  achieved_on date,
  updated_at timestamp with time zone default now() not null
);

create table public.exercises (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  name text default 'Exercise'::text not null,
  exercise_type text default 'reps'::text not null,
  target_sets smallint default 0 not null,
  target_reps smallint,
  target_minutes smallint,
  target_seconds smallint,
  increment real default 0 not null,
  current_weight real,
  created_at timestamp with time zone default now() not null,
  rest_minutes smallint default 0,
  rest_seconds smallint default 0,
  catalog_exercise_id integer,
  catalog_muscle_ids integer[] default '{}'::integer[] not null,
  notes text,
  target_reps_max smallint
);

create table public.profiles (
  user_id uuid not null,
  sex text,
  date_of_birth date,
  height_cm numeric(5,2),
  activity text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.routine_bookmarks (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  routine_id uuid not null,
  created_at timestamp with time zone default now() not null,
  display_order integer default 0 not null
);

create table public.routine_schedules (
  routine_id uuid not null,
  day_of_week smallint not null,
  template_id uuid
);

create table public.routines (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  name text not null,
  created_at timestamp with time zone default now() not null,
  display_order integer default 0 not null,
  schedule_mode text default 'weekly'::text not null,
  cycle_length smallint default 7 not null,
  cycle_anchor_date date default current_date not null,
  cycle_slots jsonb default '[]'::jsonb not null
);

create table public.schedule (
  user_id uuid not null,
  day_of_week smallint not null,
  template_id uuid,
  updated_at timestamp with time zone default now() not null
);

create table public.stat_logs (
  user_id uuid not null,
  stat_id uuid not null,
  log_date date not null,
  value real not null,
  stat_name_snapshot text not null,
  stat_unit_snapshot text default ''::text not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.templates (
  id uuid default gen_random_uuid() not null,
  name text not null,
  color smallint default 242 not null,
  display_order integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  icon smallint default 1 not null,
  routine_id uuid not null,
  exercise_ids uuid[] default '{}'::uuid[],
  exercise_overrides jsonb default '{}'::jsonb not null,
  superset_with_next uuid[] default '{}'::uuid[] not null
);

create table public.tracked_stats (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  name text not null,
  unit text default ''::text not null,
  display_order integer default 0 not null,
  start_value real default 0 not null,
  has_target boolean default false not null,
  target_value real,
  created_at timestamp with time zone default now() not null,
  icon smallint default 0 not null,
  target_prefers_lower boolean default true not null,
  color smallint default 242 not null
);

create table public.usernames (
  username text not null,
  user_id uuid not null,
  avatar_seed text,
  created_at timestamp with time zone default now() not null,
  active_routine_id uuid,
  preferences jsonb default '{}'::jsonb not null
);

create table public.workout_history (
  user_id uuid not null,
  workout_date date not null,
  template_id uuid,
  template_name_snapshot text,
  workout_status smallint default 0 not null,
  is_skipped boolean default false not null,
  duration_seconds integer,
  is_perfect_day boolean default false not null,
  performance_snapshot jsonb default '{}'::jsonb not null,
  workout_snapshot jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null
);

-- Public read-only exercise catalog imported from wger.de.
create table public.wger_categories (
  id integer primary key,
  name text not null
);

create table public.wger_equipment (
  id integer primary key,
  name text not null
);

create table public.wger_muscles (
  id integer primary key,
  name text not null,
  name_en text,
  is_front boolean default true not null,
  image_url_main text,
  image_url_secondary text
);

create table public.wger_exercises (
  id integer primary key,
  uuid uuid unique,
  name text not null,
  description text default ''::text not null,
  category_id integer references public.wger_categories(id) on delete set null,
  license text,
  license_author text,
  license_url text,
  wger_updated_at timestamp with time zone,
  created_at timestamp with time zone default now() not null
);

create table public.wger_exercise_equipment (
  exercise_id integer not null references public.wger_exercises(id) on delete cascade,
  equipment_id integer not null references public.wger_equipment(id) on delete cascade,
  primary key (exercise_id, equipment_id)
);

create table public.wger_exercise_muscles (
  exercise_id integer not null references public.wger_exercises(id) on delete cascade,
  muscle_id integer not null references public.wger_muscles(id) on delete cascade,
  is_primary boolean default true not null,
  primary key (exercise_id, muscle_id)
);

-- -----------------------------------------------------------------------------
-- 3. Constraints
-- -----------------------------------------------------------------------------
alter table public.body_readings add constraint body_readings_pkey PRIMARY KEY (id);
alter table public.exercise_personal_bests add constraint exercise_personal_bests_pkey PRIMARY KEY (exercise_id, user_id);
alter table public.exercises add constraint exercises_pkey PRIMARY KEY (id);
alter table public.profiles add constraint profiles_pkey PRIMARY KEY (user_id);
alter table public.routine_bookmarks add constraint routine_bookmarks_pkey PRIMARY KEY (id);
alter table public.routine_schedules add constraint routine_schedules_pkey PRIMARY KEY (routine_id, day_of_week);
alter table public.routines add constraint routines_pkey PRIMARY KEY (id);
alter table public.schedule add constraint schedule_pkey PRIMARY KEY (user_id, day_of_week);
alter table public.stat_logs add constraint stat_logs_pkey PRIMARY KEY (user_id, stat_id, log_date);
alter table public.templates add constraint templates_pkey PRIMARY KEY (id);
alter table public.tracked_stats add constraint tracked_stats_pkey PRIMARY KEY (id);
alter table public.usernames add constraint usernames_pkey PRIMARY KEY (username);
alter table public.workout_history add constraint workout_history_pkey PRIMARY KEY (user_id, workout_date);
alter table public.routine_bookmarks add constraint routine_bookmarks_user_id_routine_id_key UNIQUE (user_id, routine_id);
alter table public.usernames add constraint usernames_user_id_key UNIQUE (user_id);
alter table public.body_readings add constraint body_readings_captured_version_check CHECK (captured_version is null or (captured_version >= 1 AND captured_version <= 100));
alter table public.body_readings add constraint body_readings_hr_range CHECK (heart_rate is null or (heart_rate >= 20 AND heart_rate <= 260));
alter table public.body_readings add constraint body_readings_impedance_range CHECK (impedance_raw is null or (impedance_raw >= 0::numeric AND impedance_raw <= 100000::numeric));
alter table public.body_readings add constraint body_readings_impedance_source_length CHECK (impedance_source is null or char_length(impedance_source) <= 32);
alter table public.body_readings add constraint body_readings_label_length CHECK (device_label is null or char_length(device_label) <= 40);
alter table public.body_readings add constraint body_readings_ohms_range CHECK (impedance_ohms is null or (impedance_ohms > 0::numeric AND impedance_ohms <= 5000::numeric));
alter table public.body_readings add constraint body_readings_snapshot_check CHECK (jsonb_typeof(profile_snapshot) = 'object'::text);
alter table public.body_readings add constraint body_readings_source_check CHECK (source = any (array['scale'::text, 'manual'::text]));
alter table public.body_readings add constraint body_readings_weight_range CHECK (weight_kg > 0::numeric AND weight_kg <= 500::numeric);
alter table public.exercise_personal_bests add constraint exercise_personal_bests_weight_nonneg CHECK (best_weight >= 0::double precision);
alter table public.exercises add constraint exercises_reps_fields CHECK (exercise_type <> 'reps'::text OR target_reps IS NOT NULL AND target_minutes IS NULL AND target_seconds IS NULL);
alter table public.exercises add constraint exercises_target_reps_max_range CHECK (target_reps_max is null or target_reps_max between 1 and 999);
alter table public.exercises add constraint exercises_target_sets_range CHECK (target_sets >= 0 AND target_sets <= 12);
alter table public.exercises add constraint exercises_time_fields CHECK (exercise_type <> 'time'::text OR target_reps IS NULL AND target_minutes IS NOT NULL AND target_seconds IS NOT NULL);
alter table public.exercises add constraint exercises_time_no_weight CHECK (exercise_type <> 'time'::text OR current_weight IS NULL);
alter table public.exercises add constraint exercises_type_check CHECK (exercise_type = ANY (ARRAY['reps'::text, 'time'::text]));
alter table public.profiles add constraint profiles_activity_check CHECK (activity is null or activity = any (array['sedentary'::text, 'light'::text, 'moderate'::text, 'high'::text, 'athlete'::text]));
alter table public.profiles add constraint profiles_dob_floor CHECK (date_of_birth is null or date_of_birth >= '1900-01-01'::date);
alter table public.profiles add constraint profiles_height_range CHECK (height_cm is null or (height_cm >= 30::numeric AND height_cm <= 280::numeric));
alter table public.profiles add constraint profiles_sex_check CHECK (sex is null or sex = any (array['male'::text, 'female'::text, 'other'::text]));
alter table public.routine_schedules add constraint routine_schedules_day_of_week_check CHECK (day_of_week >= 0 AND day_of_week <= 6);
alter table public.routines add constraint routines_name_not_empty CHECK (char_length(TRIM(BOTH FROM name)) > 0);
alter table public.routines add constraint routines_schedule_mode_check CHECK (schedule_mode = ANY (ARRAY['weekly'::text, 'cycle'::text]));
alter table public.routines add constraint routines_cycle_length_check CHECK (cycle_length >= 1 AND cycle_length <= 28);
alter table public.routines add constraint routines_cycle_slots_check CHECK (jsonb_typeof(cycle_slots) = 'array');
alter table public.schedule add constraint schedule_day_of_week_check CHECK (day_of_week >= 0 AND day_of_week <= 6);
alter table public.stat_logs add constraint stat_logs_name_not_empty CHECK (char_length(TRIM(BOTH FROM stat_name_snapshot)) > 0);
alter table public.stat_logs add constraint stat_logs_value_positive CHECK (value > 0::double precision);
alter table public.templates add constraint templates_color_range CHECK (color >= 0 AND color <= 255);
alter table public.templates add constraint templates_display_order_nonneg CHECK (display_order >= 0);
alter table public.templates add constraint templates_icon_range CHECK (icon >= 0 AND icon <= 31);
alter table public.templates add constraint templates_name_not_empty CHECK (char_length(TRIM(BOTH FROM name)) > 0);
alter table public.templates add constraint templates_exercise_overrides_check CHECK (jsonb_typeof(exercise_overrides) = 'object');
alter table public.tracked_stats add constraint tracked_stats_color_range CHECK (color >= 0 AND color <= 255);
alter table public.tracked_stats add constraint tracked_stats_display_order_nonneg CHECK (display_order >= 0);
alter table public.tracked_stats add constraint tracked_stats_icon_range CHECK (icon >= 0 AND icon <= 31);
alter table public.tracked_stats add constraint tracked_stats_name_not_empty CHECK (char_length(TRIM(BOTH FROM name)) > 0);
alter table public.tracked_stats add constraint tracked_stats_start_value_nonneg CHECK (start_value >= 0::double precision);
alter table public.tracked_stats add constraint tracked_stats_target_valid CHECK (has_target = false AND target_value IS NULL OR has_target = true AND target_value IS NOT NULL AND target_value > 0::double precision);
alter table public.usernames add constraint usernames_format CHECK (username ~ '^[a-z0-9_-]{3,24}$'::text);
alter table public.usernames add constraint usernames_preferences_check CHECK (jsonb_typeof(preferences) = 'object');
alter table public.workout_history add constraint workout_history_duration_seconds_check CHECK (duration_seconds IS NULL OR duration_seconds >= 1);
alter table public.workout_history add constraint workout_history_skip_consistency CHECK (workout_status = 1 AND is_skipped = true OR workout_status <> 1 AND is_skipped = false);
alter table public.workout_history add constraint workout_history_status_check CHECK (workout_status >= 0 AND workout_status <= 3);
alter table public.body_readings add constraint body_readings_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exercise_personal_bests add constraint exercise_personal_bests_exercise_id_fkey FOREIGN KEY (exercise_id) REFERENCES exercises(id) ON DELETE CASCADE;
alter table public.exercise_personal_bests add constraint exercise_personal_bests_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exercises add constraint exercises_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exercises add constraint exercises_catalog_exercise_id_fkey FOREIGN KEY (catalog_exercise_id) REFERENCES public.wger_exercises(id) ON DELETE SET NULL;
alter table public.profiles add constraint profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.routine_bookmarks add constraint routine_bookmarks_routine_id_fkey FOREIGN KEY (routine_id) REFERENCES routines(id) ON DELETE CASCADE;
alter table public.routine_bookmarks add constraint routine_bookmarks_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.routine_schedules add constraint routine_schedules_routine_id_fkey FOREIGN KEY (routine_id) REFERENCES routines(id) ON DELETE CASCADE;
alter table public.routine_schedules add constraint routine_schedules_template_id_fkey FOREIGN KEY (template_id) REFERENCES templates(id) ON DELETE SET NULL;
alter table public.routines add constraint routines_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.schedule add constraint schedule_template_id_fkey FOREIGN KEY (template_id) REFERENCES templates(id) ON DELETE SET NULL;
alter table public.schedule add constraint schedule_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.stat_logs add constraint stat_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.templates add constraint templates_routine_id_fkey FOREIGN KEY (routine_id) REFERENCES routines(id) ON DELETE CASCADE;
alter table public.tracked_stats add constraint tracked_stats_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.usernames add constraint usernames_active_routine_id_fkey FOREIGN KEY (active_routine_id) REFERENCES routines(id) ON DELETE SET NULL;
alter table public.usernames add constraint usernames_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.workout_history add constraint workout_history_template_id_fkey FOREIGN KEY (template_id) REFERENCES templates(id) ON DELETE SET NULL;
alter table public.workout_history add constraint workout_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- -----------------------------------------------------------------------------
-- 4. Indexes (those not owned by constraints)
-- -----------------------------------------------------------------------------

CREATE INDEX body_readings_user_measured_idx ON public.body_readings USING btree (user_id, measured_at DESC);
CREATE INDEX exercise_personal_bests_user_id_idx ON public.exercise_personal_bests USING btree (user_id);
CREATE INDEX exercises_catalog_exercise_id_idx ON public.exercises USING btree (catalog_exercise_id) WHERE catalog_exercise_id is not null;
CREATE INDEX usernames_active_routine_id_idx ON public.usernames USING btree (active_routine_id) WHERE active_routine_id is not null;
CREATE INDEX workout_history_template_id_idx ON public.workout_history USING btree (template_id) WHERE template_id is not null;
CREATE INDEX exercises_user_id_idx ON public.exercises USING btree (user_id);
CREATE INDEX routine_bookmarks_display_order_idx ON public.routine_bookmarks USING btree (user_id, display_order);
CREATE INDEX routine_bookmarks_routine_id_idx ON public.routine_bookmarks USING btree (routine_id);
CREATE INDEX routine_bookmarks_user_id_idx ON public.routine_bookmarks USING btree (user_id);
CREATE INDEX routine_schedules_routine_id_idx ON public.routine_schedules USING btree (routine_id);
CREATE INDEX routine_schedules_template_id_idx ON public.routine_schedules USING btree (template_id) WHERE (template_id IS NOT NULL);
CREATE INDEX routines_display_order_idx ON public.routines USING btree (user_id, display_order);
CREATE INDEX routines_user_id_idx ON public.routines USING btree (user_id);
CREATE INDEX schedule_template_id_idx ON public.schedule USING btree (template_id) WHERE (template_id IS NOT NULL);
CREATE INDEX stat_logs_user_stat_date_idx ON public.stat_logs USING btree (user_id, stat_id, log_date DESC);
CREATE INDEX templates_routine_id_idx ON public.templates USING btree (routine_id);
CREATE INDEX templates_superset_with_next_idx ON public.templates USING gin (superset_with_next);
CREATE INDEX tracked_stats_user_order_idx ON public.tracked_stats USING btree (user_id, display_order);
CREATE INDEX wger_exercises_category_idx ON public.wger_exercises USING btree (category_id);
CREATE INDEX wger_exercises_name_lower_idx ON public.wger_exercises USING btree (lower(name));
CREATE INDEX wger_exercise_equipment_equipment_idx ON public.wger_exercise_equipment USING btree (equipment_id);
CREATE INDEX wger_exercise_muscles_muscle_idx ON public.wger_exercise_muscles USING btree (muscle_id);
CREATE INDEX workout_history_perfect_day_idx ON public.workout_history USING btree (user_id, is_perfect_day) WHERE (is_perfect_day = true);
CREATE INDEX workout_history_status_idx ON public.workout_history USING btree (user_id, workout_status);
CREATE INDEX workout_history_user_date_idx ON public.workout_history USING btree (user_id, workout_date DESC);

-- -----------------------------------------------------------------------------
-- 5. RPCs, triggers helpers, auth hook functions
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.assign_schedule_days(p_assignments jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  item jsonb;
  v_day_of_week smallint;
  v_template_id uuid;
  v_active_routine uuid;
  row public.schedule;
  rows jsonb := '[]'::jsonb;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  if coalesce(jsonb_array_length(p_assignments), 0) = 0 then
    return '[]'::jsonb;
  end if;

  -- Validate every assignment before making any change.
  for item in select * from jsonb_array_elements(p_assignments)
  loop
    v_day_of_week := (item->>'day_of_week')::smallint;
    if v_day_of_week < 0 or v_day_of_week > 6 then
      raise exception 'Invalid day_of_week';
    end if;

    if item->>'template_id' is not null and btrim(item->>'template_id') <> '' then
      v_template_id := (item->>'template_id')::uuid;
      if not exists (
        select 1
        from public.templates t
        join public.routines r on r.id = t.routine_id
        where t.id = v_template_id and r.user_id = uid
      ) then
        raise exception 'Template not found';
      end if;
    end if;
  end loop;

  select active_routine_id into v_active_routine
  from public.usernames
  where user_id = uid;

  if v_active_routine is not null and not exists (
    select 1 from public.routines where id = v_active_routine and user_id = uid
  ) then
    v_active_routine := null;
  end if;

  for item in select * from jsonb_array_elements(p_assignments)
  loop
    v_day_of_week := (item->>'day_of_week')::smallint;
    v_template_id := null;
    if item->>'template_id' is not null and btrim(item->>'template_id') <> '' then
      v_template_id := (item->>'template_id')::uuid;
    end if;

    insert into public.schedule (user_id, day_of_week, template_id, updated_at)
    values (uid, v_day_of_week, v_template_id, now())
    on conflict (user_id, day_of_week) do update set
      template_id = excluded.template_id,
      updated_at = now()
    returning * into row;

    -- The routine builder relies on day edits being persisted immediately.
    if v_active_routine is not null then
      insert into public.routine_schedules (routine_id, day_of_week, template_id)
      values (v_active_routine, v_day_of_week, v_template_id)
      on conflict (routine_id, day_of_week) do update set
        template_id = excluded.template_id;
    end if;

    rows := rows || jsonb_build_array(to_jsonb(row));
  end loop;

  return rows;
end;
$function$;

CREATE OR REPLACE FUNCTION public.bookmark_routine(p_routine_id uuid)
 RETURNS routine_bookmarks
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  next_order int;
  row public.routine_bookmarks;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  -- Validate access / not own / exists via trigger + explicit check
  if not exists (select 1 from public.routines r where r.id = p_routine_id) then
    raise exception 'Routine not found';
  end if;

  if exists (
    select 1 from public.routines r where r.id = p_routine_id and r.user_id = uid
  ) then
    raise exception 'Cannot bookmark your own routine';
  end if;

  select coalesce(max(display_order), -1) + 1 into next_order
  from public.routine_bookmarks
  where user_id = uid;

  insert into public.routine_bookmarks (user_id, routine_id, display_order)
  values (uid, p_routine_id, next_order)
  on conflict (user_id, routine_id) do update
    set display_order = public.routine_bookmarks.display_order
  returning * into row;

  return row;
end;
$function$;

-- One cancellation watermark per training day. Only owner-checked RPCs access it.
create table if not exists public.workout_cancellations (
  user_id uuid not null references auth.users(id) on delete cascade,
  workout_date date not null,
  started_at bigint not null,
  primary key (user_id, workout_date)
);
alter table public.workout_cancellations enable row level security;
revoke all on public.workout_cancellations from public, anon, authenticated;

create or replace function public.cancel_workout_draft(p_workout_date date, p_started_at bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or p_started_at is null or p_started_at <= 0 or p_workout_date is null
    or p_workout_date not between date '2000-01-01' and current_date + 1 then
    raise exception 'Invalid draft';
  end if;
  -- Serialize even the first write, when there is no history row to lock yet.
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');
  insert into public.workout_cancellations as c values (uid, p_workout_date, p_started_at)
    on conflict (user_id, workout_date) do update
    set started_at = greatest(c.started_at, excluded.started_at);
  delete from public.workout_history w where w.user_id = uid and w.workout_date = p_workout_date
    and w.workout_status = 3 and w.performance_snapshot->>'started_at' = p_started_at::text;
  return found;
end;
$$;
revoke all on function public.cancel_workout_draft(date, bigint) from public, anon;
grant execute on function public.cancel_workout_draft(date, bigint) to authenticated, service_role;

-- Lets a newer client know which optional features this database understands.
create or replace function public.app_schema_version()
returns integer language sql immutable set search_path = '' as $$ select 20261225 $$;
revoke all on function public.app_schema_version() from public;
grant execute on function public.app_schema_version() to anon, authenticated, service_role;

-- Epley. Past 12 reps the estimate says more about endurance than strength.
create or replace function public.estimated_1rm(p_weight real, p_reps integer)
returns real language sql immutable set search_path = '' as $$
  select case when p_weight is null or p_weight <= 0 or p_reps is null or p_reps not between 1 and 12 then 0::real
    when p_reps = 1 then p_weight
    else round((p_weight * (1 + p_reps / 30.0))::numeric, 2)::real end
$$;
revoke all on function public.estimated_1rm(real, integer) from public, anon, authenticated;

-- Every completed working set of one user. History predates several snapshot
-- formats, so each cast is guarded by its own pattern.
create or replace function public.logged_working_sets(p_user uuid)
returns table (exercise_id uuid, workout_date date, weight real, reps integer, seconds integer)
language sql stable set search_path = '' as $$
  select (e->>'exercise_id')::uuid, w.workout_date,
    case when s->>'weight' ~ '^[0-9]{1,4}(\.[0-9]+)?$' then (s->>'weight')::real else 0 end,
    case when s->>'reps_completed' ~ '^[0-9]{1,3}$' then (s->>'reps_completed')::int end,
    case when s->>'seconds_completed' ~ '^[0-9]{1,6}$' then (s->>'seconds_completed')::int end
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

-- Recompute records from history. Null ids means every exercise.
create or replace function public.rebuild_personal_bests(p_user uuid, p_ids uuid[] default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.exercise_personal_bests b
    where b.user_id = p_user and (p_ids is null or b.exercise_id = any(p_ids));
  insert into public.exercise_personal_bests as b
    (exercise_id, user_id, best_weight, best_reps, best_e1rm, best_seconds, achieved_on, updated_at)
  select t.exercise_id, p_user, t.weight, t.reps, t.e1rm, t.seconds, t.achieved_on, now()
  from (
    select distinct on (l.exercise_id) l.exercise_id, l.weight, coalesce(l.reps, 0)::smallint reps,
      max(public.estimated_1rm(l.weight, l.reps)) over (partition by l.exercise_id) e1rm,
      coalesce(max(l.seconds) over (partition by l.exercise_id), 0) seconds,
      l.workout_date achieved_on
    from public.logged_working_sets(p_user) l
    where (coalesce(l.reps, 0) > 0 or coalesce(l.seconds, 0) > 0)
      and (p_ids is null or l.exercise_id = any(p_ids))
    order by l.exercise_id, l.weight desc, l.reps desc nulls last, l.workout_date
  ) t
  join public.exercises e on e.id = t.exercise_id
  where e.user_id = p_user or exists (
    select 1 from public.templates tp join public.routine_bookmarks rb on rb.routine_id = tp.routine_id
    where rb.user_id = p_user and t.exercise_id = any(tp.exercise_ids));
end;
$$;
revoke all on function public.rebuild_personal_bests(uuid, uuid[]) from public, anon, authenticated;

-- Called after a history import.
create or replace function public.refresh_own_records()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text), -2);
  perform public.rebuild_personal_bests(auth.uid());
end;
$$;
revoke all on function public.refresh_own_records() from public, anon;
grant execute on function public.refresh_own_records() to authenticated, service_role;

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
  lowest real;
  ex_top_weight real;
  ex_top_reps int;
  ex_e1rm real;
  ex_seconds int;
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
      or coalesce((ex->>'increment')::numeric,0) not between 0 and (case when ex_type = 'time' then 1000 else 500 end)
      or (ex_type = 'reps' and (coalesce((ex->>'current_weight')::numeric,0) not between 0 and 500
        or coalesce((ex->>'target_reps')::int,0) not between 1 and 999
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

    select * into best from public.exercise_personal_bests b where b.exercise_id = ex_id and b.user_id = uid;
    -- A first session sets the baseline. Calling it a record would make every one a record.
    has_best := found;
    if not has_best then
      best.best_weight := 0; best.best_reps := 0; best.best_e1rm := 0; best.best_seconds := 0;
    end if;

    target_sets := (ex->>'target_sets')::int;
    set_count := greatest(target_sets, coalesce((ex->>'set_count')::int, 0));
    target_reps := coalesce((ex->>'target_reps')::int, 0);
    top_reps := greatest(target_reps, coalesce((ex->>'target_reps_max')::int, target_reps));
    target_secs := coalesce((ex->>'target_minutes')::int, 0) * 60 + coalesce((ex->>'target_seconds')::int, 0);
    current_weight := case when ex_type = 'reps' then coalesce((ex->>'current_weight')::real, 0) else 0 end;
    increment_val := coalesce((ex->>'increment')::real, 0);
    ex_sets := '[]'::jsonb;
    hits := 0; tops := 0; lowest := null; prs := '{}';
    ex_top_weight := best.best_weight; ex_top_reps := best.best_reps;
    ex_e1rm := best.best_e1rm; ex_seconds := best.best_seconds;

    for s in 0..(set_count - 1) loop
      key := ex_id::text || '-' || s::text;
      detail := coalesce(ex->'set_details'->(s::text), '{}'::jsonb);
      set_type := coalesce(detail->>'type', 'working');
      if set_type not in ('working','warmup','drop','failure') then raise exception 'Invalid set type'; end if;
      set_rir := (detail->>'rir')::int;
      if set_rir is not null and set_rir not between 0 and 10 then raise exception 'Invalid effort'; end if;
      set_weight := coalesce((detail->>'weight')::real, current_weight);
      if set_weight not between 0 and 500 then raise exception 'Invalid set weight'; end if;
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
          total_volume := total_volume + (rep_val * set_weight::numeric);
          total_sets := total_sets + 1;
          if set_weight >= current_weight and rep_val >= target_reps then
            hits := hits + 1;
            if rep_val >= top_reps then
              tops := tops + 1;
              lowest := least(coalesce(lowest, set_weight), set_weight);
            end if;
          end if;
          set_e1rm := public.estimated_1rm(set_weight, rep_val);
          if set_weight > ex_top_weight then
            set_prs := set_prs || 'weight'::text;
          elsif set_weight = ex_top_weight and rep_val > ex_top_reps then
            set_prs := set_prs || 'reps'::text;
          end if;
          if set_e1rm > ex_e1rm then set_prs := set_prs || 'e1rm'::text; end if;
          if set_weight > ex_top_weight or (set_weight = ex_top_weight and rep_val > ex_top_reps) then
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
    if ex_top_weight > best.best_weight or ex_top_reps > best.best_reps
      or ex_e1rm > best.best_e1rm or ex_seconds > best.best_seconds then
      insert into public.exercise_personal_bests as b
        (exercise_id, user_id, best_weight, best_reps, best_e1rm, best_seconds, achieved_on, updated_at)
      values (ex_id, uid, ex_top_weight, ex_top_reps, ex_e1rm, ex_seconds, p_workout_date, now())
      on conflict (exercise_id, user_id) do update set
        best_weight = excluded.best_weight, best_reps = excluded.best_reps,
        best_e1rm = excluded.best_e1rm, best_seconds = excluded.best_seconds,
        achieved_on = case when excluded.best_weight > b.best_weight then excluded.achieved_on else b.achieved_on end,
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
    if nullif(btrim(coalesce(ex->>'exercise_note', '')), '') is not null then
      snap := snap || jsonb_build_object('note', left(btrim(ex->>'exercise_note'), 500));
    end if;

    if ex_type = 'reps' then
      -- With a rep range, load goes up only once every working set reaches the top of it.
      next_weight := current_weight;
      if tops >= target_sets then
        next_weight := least(500, round((greatest(current_weight, lowest) + increment_val)::numeric, 2));
      end if;
      -- Never advance a publisher's stored weight while following their routine.
      if is_owned and not use_override then
        update public.exercises
        set current_weight = next_weight
        where id = ex_id
          and user_id = uid;
      elsif is_owned and use_override then
        update public.templates t set exercise_overrides =
          jsonb_set(t.exercise_overrides, array[ex_id::text, 'current_weight'], to_jsonb(next_weight))
        where t.id = p_template_id and t.exercise_overrides ? ex_id::text
          and exists (select 1 from public.routines r where r.id = t.routine_id and r.user_id = uid);
      else
        next_weight := current_weight;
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
      increment, current_weight, catalog_exercise_id, catalog_muscle_ids, notes
    ) values (
      new_ex_id, uid, ex.name, ex.exercise_type, ex.target_sets, ex.target_reps, ex.target_reps_max,
      ex.target_minutes, ex.target_seconds, ex.rest_minutes, ex.rest_seconds,
      ex.increment, null, ex.catalog_exercise_id, ex.catalog_muscle_ids, ex.notes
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

CREATE OR REPLACE FUNCTION public.create_template(p_routine_id uuid, p_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  safe_name text;
  next_order integer;
  row public.templates;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  if not exists (
    select 1 from public.routines r
    where r.id = p_routine_id and r.user_id = uid
  ) then
    raise exception 'Routine not found';
  end if;

  safe_name := upper(trim(coalesce(p_name, '')));
  if char_length(safe_name) = 0 then
    safe_name := 'NEW TEMPLATE';
  end if;
  if char_length(safe_name) > 18 then
    safe_name := left(safe_name, 18);
  end if;

  select coalesce(max(t.display_order), -1) + 1
  into next_order
  from public.templates t
  where t.routine_id = p_routine_id;

  insert into public.templates (routine_id, name, color, icon, display_order, exercise_ids)
  values (p_routine_id, safe_name, 242, 1, next_order, '{}')
  returning * into row;

  return to_jsonb(row);
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_all_accounts()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
begin
  delete from public.exercise_personal_bests;
  delete from public.exercises;
  delete from public.workout_history;
  delete from public.stat_logs;
  delete from public.tracked_stats;
  delete from public.body_readings;
  delete from public.profiles;
  delete from public.routine_bookmarks;
  delete from public.routines; -- cascades templates + routine_schedules
  delete from public.schedule;
  delete from public.usernames;
  delete from auth.users;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_own_account()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  delete from public.exercise_personal_bests where user_id = uid;
  delete from public.exercises where user_id = uid;
  delete from public.workout_history where user_id = uid;
  delete from public.stat_logs where user_id = uid;
  delete from public.tracked_stats where user_id = uid;
  delete from public.body_readings where user_id = uid;
  delete from public.profiles where user_id = uid;
  delete from public.routine_bookmarks where user_id = uid;
  delete from public.routines where user_id = uid;
  delete from public.schedule where user_id = uid;
  delete from public.usernames where user_id = uid;

  delete from auth.users where id = uid;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_own_routine(p_routine_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  owner uuid;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select user_id into owner from public.routines where id = p_routine_id;
  if owner is null then
    raise exception 'Routine not found';
  end if;
  if owner <> uid then
    raise exception 'Only the owner can delete this routine';
  end if;

  -- Clear active pointer for this user first (bookmarks cascade with routine delete)
  update public.usernames
    set active_routine_id = null
    where user_id = uid and active_routine_id = p_routine_id;

  delete from public.routines where id = p_routine_id and user_id = uid;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_workout_log(p_workout_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  gone public.workout_history;
  ex jsonb;
  ex_id uuid;
  ids uuid[] := '{}';
  before_secs int;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  -- Serialize even the first write, when there is no history row to lock yet.
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');

  delete from public.workout_history
  where user_id = uid
    and workout_date = p_workout_date
  returning * into gone;
  if not found or gone.workout_status <> 0
    or jsonb_typeof(gone.workout_snapshot->'exercises') is distinct from 'array' then
    return;
  end if;

  for ex in select value from jsonb_array_elements(gone.workout_snapshot->'exercises') loop
    continue when ex->>'exercise_id' !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
      or ex->>'exercise_id' is null;
    ex_id := (ex->>'exercise_id')::uuid;
    ids := array_append(ids, ex_id);
    -- A later session was trained on the new load. Leave it alone.
    continue when exists (select 1 from public.workout_history w
      where w.user_id = uid and w.workout_status = 0 and w.workout_date > p_workout_date
        and w.workout_snapshot->'exercises' @> jsonb_build_array(jsonb_build_object('exercise_id', ex_id)));
    if ex->>'exercise_type' = 'reps' and jsonb_typeof(ex->'weight_before') = 'number'
      and jsonb_typeof(ex->'weight_after') = 'number' then
      if coalesce((ex->>'override')::boolean, false) then
        update public.templates t set exercise_overrides =
          jsonb_set(t.exercise_overrides, array[ex_id::text, 'current_weight'], ex->'weight_before')
        where t.id = gone.template_id
          and (t.exercise_overrides->ex_id::text->>'current_weight')::real = (ex->>'weight_after')::real
          and exists (select 1 from public.routines r where r.id = t.routine_id and r.user_id = uid);
      else
        update public.exercises e set current_weight = (ex->>'weight_before')::real
        where e.id = ex_id and e.user_id = uid and e.exercise_type = 'reps'
          and e.current_weight = (ex->>'weight_after')::real;
      end if;
    elsif ex->>'exercise_type' = 'time' and jsonb_typeof(ex->'next_seconds') = 'number'
      and not coalesce((ex->>'override')::boolean, false) then
      before_secs := coalesce((ex->>'target_minutes')::int, 0) * 60 + coalesce((ex->>'target_seconds')::int, 0);
      update public.exercises e set target_minutes = before_secs / 60, target_seconds = before_secs % 60
      where e.id = ex_id and e.user_id = uid and e.exercise_type = 'time' and before_secs > 0
        and e.target_minutes * 60 + e.target_seconds = (ex->>'next_seconds')::int;
    end if;
  end loop;
  perform public.rebuild_personal_bests(uid, ids);
end;
$function$;

-- Correct a finished log: reps, load, time, set type, effort and notes. Targets,
-- exercises and progression stay as they were; totals and records are recomputed.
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
  prior_weight real; prior_reps int; prior_e1rm real; prior_seconds int; has_prior boolean;
  prs text[]; set_prs text[];
  goal int;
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
    select max(l.weight), max(public.estimated_1rm(l.weight, l.reps)), max(l.seconds), count(*) > 0
      into prior_weight, prior_e1rm, prior_seconds, has_prior
      from public.logged_working_sets(uid) l where l.exercise_id = ex_id and l.workout_date < p_workout_date
        and (coalesce(l.reps, 0) > 0 or coalesce(l.seconds, 0) > 0);
    select max(l.reps) into prior_reps from public.logged_working_sets(uid) l
      where l.exercise_id = ex_id and l.workout_date < p_workout_date and l.weight = prior_weight;
    prior_weight := coalesce(prior_weight, 0); prior_reps := coalesce(prior_reps, 0);
    prior_e1rm := coalesce(prior_e1rm, 0); prior_seconds := coalesce(prior_seconds, 0);

    item := '[]'::jsonb; n := 0; hits := 0; prs := '{}';
    for s in select value from jsonb_array_elements(sets) loop
      n := n + 1;
      set_prs := '{}';
      kind := coalesce(s->>'type', 'working');
      effort := (s->>'rir')::int;
      kg := coalesce((s->>'weight')::real, (ex->>'weight_before')::real, 0);
      amount := case when is_reps then (s->>'reps_completed')::int else (s->>'seconds_completed')::int end;
      if kind not in ('working','warmup','drop','failure') or kg not between 0 and 500
        or coalesce(effort, 0) not between 0 and 10
        or coalesce(amount, 0) not between 0 and (case when is_reps then 999 else 86400 end) then
        raise exception 'Invalid set';
      end if;
      if coalesce(amount, 0) > 0 and kind <> 'warmup' then
        counted := counted + 1;
        if is_reps then
          volume := volume + amount * kg::numeric;
          if amount >= goal and kg >= coalesce((ex->>'weight_before')::real, 0) then hits := hits + 1; end if;
          if kg > prior_weight then set_prs := set_prs || 'weight'::text;
          elsif kg = prior_weight and amount > prior_reps then set_prs := set_prs || 'reps'::text; end if;
          if public.estimated_1rm(kg, amount) > prior_e1rm then set_prs := set_prs || 'e1rm'::text; end if;
          if kg > prior_weight or (kg = prior_weight and amount > prior_reps) then
            prior_weight := kg; prior_reps := amount;
          end if;
          prior_e1rm := greatest(prior_e1rm, public.estimated_1rm(kg, amount));
        else
          if amount >= goal then hits := hits + 1; end if;
          if amount > prior_seconds then set_prs := set_prs || 'time'::text; prior_seconds := amount; end if;
        end if;
      end if;
      if not has_prior then set_prs := '{}'; end if;
      prs := array(select distinct x from unnest(prs || set_prs) x order by x);
      item := item || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'set_number', n,
        'reps_completed', case when is_reps and amount > 0 then amount end,
        'weight', case when is_reps and amount > 0 then kg end,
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
revoke all on function public.amend_workout_log(date, jsonb, text) from public, anon;
grant execute on function public.amend_workout_log(date, jsonb, text) to authenticated, service_role;


-- Guards workout_history: plausible dates, payload caps, finished rows are never
-- downgraded to in-progress by a late autosave.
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

CREATE OR REPLACE FUNCTION public.exercise_personal_bests_validate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (
    select 1 from public.exercises e
    where e.id = new.exercise_id and e.user_id = new.user_id
  ) and not exists (
    select 1
    from public.templates t
    join public.routine_bookmarks b on b.routine_id = t.routine_id
    where b.user_id = new.user_id
      and new.exercise_id = any(t.exercise_ids)
  ) then
    raise exception 'Exercise not found';
  end if;
  return new;
end;
$function$;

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
  where old.id = any(exercise_ids)
     or old.id = any(superset_with_next)
     or exercise_overrides ? old.id::text;
  return old;
end;
$function$;

CREATE OR REPLACE FUNCTION public.templates_cleanup_cycle_slots()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update public.routines r
  set cycle_slots = coalesce(
    (select jsonb_agg(
       case when slot.value = to_jsonb(old.id) then 'null'::jsonb else slot.value end
       order by slot.ord
     )
     from jsonb_array_elements(r.cycle_slots) with ordinality as slot(value, ord)),
    '[]'::jsonb
  )
  where r.cycle_slots @> jsonb_build_array(to_jsonb(old.id));
  return old;
end;
$function$;

CREATE OR REPLACE FUNCTION public.routine_schedules_mark_weekly()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update public.routines
  set schedule_mode = 'weekly', cycle_length = 7, cycle_slots = '[]'::jsonb
  where id = new.routine_id
    and schedule_mode <> 'weekly';
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_avatar_seed()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  seed text;
begin
  if uid is null then
    return null;
  end if;
  select avatar_seed into seed
  from public.usernames
  where user_id = uid
  limit 1;
  return seed;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_own_data_usage()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'templates',
      coalesce((select count(*)::int from public.templates t join public.routines r on r.id = t.routine_id where r.user_id = auth.uid()), 0),
    'exercises',
      coalesce((select count(*)::int from public.exercises where user_id = auth.uid()), 0),
    'schedule',
      coalesce((select count(*)::int from public.schedule where user_id = auth.uid()), 0),
    'workout_history',
      coalesce((select count(*)::int from public.workout_history where user_id = auth.uid()), 0),
    'tracked_stats',
      coalesce((select count(*)::int from public.tracked_stats where user_id = auth.uid()), 0),
    'stat_logs',
      coalesce((select count(*)::int from public.stat_logs where user_id = auth.uid()), 0),
    'body_readings',
      coalesce((select count(*)::int from public.body_readings where user_id = auth.uid()), 0),
    'routines',
      coalesce((select count(*)::int from public.routines where user_id = auth.uid()), 0),
    'estimated_bytes',
      (
        coalesce(
          (select sum(octet_length(row_to_json(t)::text))::bigint from public.templates t join public.routines r on r.id = t.routine_id where r.user_id = auth.uid()),
          0
        )
        + coalesce(
          (select sum(octet_length(row_to_json(e)::text))::bigint from public.exercises e where e.user_id = auth.uid()),
          0
        )
        + coalesce(
          (select sum(octet_length(row_to_json(s)::text))::bigint from public.schedule s where s.user_id = auth.uid()),
          0
        )
        + coalesce(
          (select sum(octet_length(row_to_json(w)::text))::bigint from public.workout_history w where w.user_id = auth.uid()),
          0
        )
        + coalesce(
          (select sum(octet_length(row_to_json(ts)::text))::bigint from public.tracked_stats ts where ts.user_id = auth.uid()),
          0
        )
        + coalesce(
          (select sum(octet_length(row_to_json(sl)::text))::bigint from public.stat_logs sl where sl.user_id = auth.uid()),
          0
        )
        + coalesce(
          (select sum(octet_length(row_to_json(p)::text))::bigint from public.exercise_personal_bests p where p.user_id = auth.uid()),
          0
        )
        + coalesce(
          (select sum(octet_length(row_to_json(br)::text))::bigint from public.body_readings br where br.user_id = auth.uid()),
          0
        )
      )
  )
  where auth.uid() is not null;
$function$;

CREATE OR REPLACE FUNCTION public.ensure_username_row(p_user_id uuid, p_base text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  existing text;
  base text;
  candidate text;
begin
  if p_user_id is null then
    return null;
  end if;

  select username into existing
  from public.usernames
  where user_id = p_user_id
  limit 1;

  if existing is not null then
    return existing;
  end if;

  base := regexp_replace(lower(coalesce(p_base, '')), '[^a-z0-9_-]+', '', 'g');
  if length(base) < 3 then
    base := 'user';
  end if;
  base := left(base, 17);

  loop
    candidate := base || '_' || substr(md5(gen_random_uuid()::text), 1, 6);
    exit when not exists (
      select 1 from public.usernames where username = candidate
    );
  end loop;

  insert into public.usernames (username, user_id)
  values (candidate, p_user_id)
  on conflict (user_id) do nothing;

  select username into existing
  from public.usernames
  where user_id = p_user_id
  limit 1;

  return existing;
end;
$function$;

CREATE OR REPLACE FUNCTION public.handle_auth_user_username()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  u text;
begin
  u := lower(trim(coalesce(new.raw_user_meta_data->>'username', '')));
  if u ~ '^[a-z0-9_-]{3,24}$' and new.email = 'lt_' || u || '@example.com' and nullif(new.encrypted_password, '') is not null then
    begin
      insert into public.usernames (username, user_id) values (u, new.id);
    exception
      when unique_violation then
        raise exception 'Username already taken' using errcode = '23505';
    end;
  else
    raise exception 'Username and password required';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user_schedule()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
    insert into public.schedule (user_id, day_of_week)
    values
        (new.id, 0),
        (new.id, 1),
        (new.id, 2),
        (new.id, 3),
        (new.id, 4),
        (new.id, 5),
        (new.id, 6)
    on conflict (user_id, day_of_week) do nothing;
    return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.is_username_available(p_username text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  u text := lower(trim(p_username));
begin
  if u is null or u = '' or u !~ '^[a-z0-9_-]{3,24}$' then
    return false;
  end if;
  return not exists (select 1 from public.usernames where username = u);
end;
$function$;

CREATE OR REPLACE FUNCTION public.register_username(p_username text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  u text := lower(trim(p_username));
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  if u is null or u = '' or u !~ '^[a-z0-9_-]{3,24}$' then
    raise exception 'Invalid username';
  end if;
  begin
    insert into public.usernames (username, user_id) values (u, uid);
  exception
    when unique_violation then
      if exists (
        select 1 from public.usernames where username = u and user_id = uid
      ) then
        return;
      end if;
      raise exception 'Username already taken' using errcode = '23505';
  end;
end;
$function$;

CREATE OR REPLACE FUNCTION public.rename_username(p_new_username text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  uid uuid := auth.uid();
  u text := lower(trim(p_new_username));
  old_u text;
  old_email text;
  new_email text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  if u is null or u = '' or u !~ '^[a-z0-9_-]{3,24}$' then
    raise exception 'Invalid username';
  end if;

  select username into old_u
  from public.usernames
  where user_id = uid
  order by username
  limit 1;

  if old_u is null then
    raise exception 'Only username accounts can be renamed here.';
  end if;

  -- Guard the auth.users email rewrite: external (OAuth/email) accounts have a
  -- real inbox and must never have it replaced by a synthetic username address.
  select email into old_email from auth.users where id = uid;
  if old_email is null or (
       old_email <> 'lt_' || old_u || '@example.com'
       and old_email <> old_u || '@users.lifttracker.app'
       and old_email <> old_u || '@user.lifttracker.app'
     ) then
    raise exception 'Only username accounts can be renamed here.';
  end if;

  if old_u = u then
    return;
  end if;

  if exists (
    select 1 from public.usernames where username = u and user_id <> uid
  ) then
    raise exception 'Username already taken' using errcode = '23505';
  end if;

  new_email := 'lt_' || u || '@example.com';

  -- In-place rename preserves avatar_seed, created_at and active_routine_id.
  update public.usernames
  set username = u
  where user_id = uid;

  update auth.users set
    email = new_email,
    raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('username', u)
  where id = uid;
end;
$function$;

CREATE OR REPLACE FUNCTION public.resync_active_bookmarked_routine()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  active_id uuid;
  owner uuid;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select active_routine_id into active_id
  from public.usernames
  where user_id = uid;

  if active_id is null then
    return false;
  end if;

  select user_id into owner from public.routines where id = active_id;
  if owner is null then
    update public.usernames set active_routine_id = null where user_id = uid;
    return false;
  end if;

  -- Only resync when active is someone else's and still bookmarked
  if owner = uid then
    return false;
  end if;

  if not exists (
    select 1 from public.routine_bookmarks b
    where b.user_id = uid and b.routine_id = active_id
  ) then
    update public.usernames set active_routine_id = null where user_id = uid;
    return false;
  end if;

  perform public.set_active_routine(active_id);
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.routine_bookmarks_validate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  owner_id uuid;
begin
  if new.user_id is null or new.routine_id is null then
    raise exception 'Invalid bookmark';
  end if;

  select r.user_id into owner_id
  from public.routines r
  where r.id = new.routine_id;

  if owner_id is null then
    raise exception 'Routine not found';
  end if;

  if owner_id = new.user_id then
    raise exception 'Cannot bookmark your own routine';
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_avatar_seed(p_seed text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  perform public.ensure_username_row(uid);
  update public.usernames
  set avatar_seed = p_seed
  where user_id = uid;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_body_reading(p_id uuid, p_measured_at timestamp with time zone, p_weight_kg numeric, p_heart_rate smallint, p_impedance_ohms numeric, p_impedance_source text, p_captured_version smallint, p_source text, p_device_label text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  row public.body_readings;
  v_at timestamp with time zone;
  v_label text;
  v_ohms numeric;
  v_hypothesis text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  if p_weight_kg is null or p_weight_kg <= 0 or p_weight_kg > 500 then
    raise exception 'Weight must be between 0 and 500 kg';
  end if;
  if p_source is not null and p_source <> all (array['scale','manual']) then
    raise exception 'Invalid source';
  end if;
  if p_heart_rate is not null and (p_heart_rate < 20 or p_heart_rate > 260) then
    raise exception 'Heart rate must be between 20 and 260 bpm';
  end if;
  if p_impedance_ohms is not null and (p_impedance_ohms <= 0 or p_impedance_ohms > 5000) then
    raise exception 'Impedance out of range';
  end if;

  -- A resistance and the byte map that produced it travel together or not at all.
  v_ohms := p_impedance_ohms;
  if v_ohms is null then
    v_hypothesis := null;
  else
    v_hypothesis := nullif(btrim(coalesce(p_impedance_source, '')), '');
    if char_length(v_hypothesis) > 32 then
      v_hypothesis := left(v_hypothesis, 32);
    end if;
  end if;

  v_at := coalesce(p_measured_at, now());
  -- A phone with a wrong clock should not make a reading unreachable forever.
  if v_at > now() + interval '1 day' then
    v_at := now();
  end if;
  v_label := nullif(btrim(coalesce(p_device_label, '')), '');
  if char_length(v_label) > 40 then
    v_label := left(v_label, 40);
  end if;

  if p_id is null then
    insert into public.body_readings
      (user_id, measured_at, weight_kg, heart_rate, impedance_ohms, impedance_source, captured_version, source, device_label, profile_snapshot, created_at, updated_at)
    values (
      uid,
      v_at,
      p_weight_kg,
      p_heart_rate,
      v_ohms,
      v_hypothesis,
      p_captured_version,
      coalesce(p_source, 'manual'),
      v_label,
      coalesce(
        (select jsonb_build_object(
                   'sex', pr.sex,
                   'date_of_birth', pr.date_of_birth,
                   'height_cm', pr.height_cm,
                   'activity', pr.activity)
           from public.profiles pr
          where pr.user_id = uid),
        '{}'::jsonb),
      now(),
      now())
    returning * into row;
  else
    -- profile_snapshot deliberately not refreshed: a correction to an old
    -- weigh-in must not be re-derived against today's age.
    -- captured_version is coalesced: correcting a field is not evidence that the
    -- row stopped being trustworthy.
    update public.body_readings
       set measured_at = v_at,
           weight_kg = p_weight_kg,
           heart_rate = p_heart_rate,
           impedance_ohms = v_ohms,
           impedance_source = v_hypothesis,
           captured_version = coalesce(p_captured_version, captured_version),
           source = coalesce(p_source, source),
           device_label = v_label,
           updated_at = now()
     where id = p_id and user_id = uid
     returning * into row;
    if not found then
      raise exception 'Reading not found';
    end if;
  end if;

  return to_jsonb(row);
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_profile(p_sex text, p_date_of_birth date, p_height_cm numeric, p_activity text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  row public.profiles;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_sex is not null and p_sex <> all (array['male','female','other']) then
    raise exception 'Invalid sex';
  end if;
  if p_activity is not null and p_activity <> all (array['sedentary','light','moderate','high','athlete']) then
    raise exception 'Invalid activity level';
  end if;
  -- Clock-dependent bounds live here, not in a CHECK constraint: a volatile CHECK
  -- expression can invalidate rows that were legal when written.
  if p_date_of_birth is not null and p_date_of_birth > current_date then
    raise exception 'Date of birth cannot be in the future';
  end if;
  if p_height_cm is not null and (p_height_cm < 30 or p_height_cm > 280) then
    raise exception 'Height must be between 30 and 280 cm';
  end if;

  insert into public.profiles (user_id, sex, date_of_birth, height_cm, activity, created_at, updated_at)
  values (uid, p_sex, p_date_of_birth, p_height_cm, p_activity, now(), now())
  on conflict (user_id) do update
    set sex = excluded.sex,
        date_of_birth = excluded.date_of_birth,
        height_cm = excluded.height_cm,
        activity = excluded.activity,
        updated_at = now()
  returning * into row;

  return to_jsonb(row);
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_routine_schedule(p_routine_id uuid, p_schedule jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  item jsonb;
  v_day smallint;
  v_template uuid;
  v_tid uuid;
  d smallint;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_routine_id is null then
    raise exception 'Routine required';
  end if;

  if not exists (
    select 1 from public.routines where id = p_routine_id and user_id = uid
  ) then
    raise exception 'Bookmarked routines are read-only. Copy the routine to edit it.';
  end if;

  if p_schedule is null
     or jsonb_typeof(p_schedule) <> 'array'
     or jsonb_array_length(p_schedule) <> 7 then
    raise exception 'Schedule must contain all seven days';
  end if;

  if (
    select count(distinct (value->>'day_of_week')::int)
    from jsonb_array_elements(p_schedule)
  ) <> 7 then
    raise exception 'Schedule must contain each day exactly once';
  end if;

  -- Validate before deleting anything so a bad payload leaves the plan intact.
  for item in select * from jsonb_array_elements(p_schedule)
  loop
    v_day := (item->>'day_of_week')::smallint;
    if v_day < 0 or v_day > 6 then
      raise exception 'Invalid day_of_week';
    end if;

    if item->>'template_id' is not null and btrim(item->>'template_id') <> '' then
      v_template := (item->>'template_id')::uuid;
      if not exists (
        select 1
        from public.templates t
        where t.id = v_template and t.routine_id = p_routine_id
      ) then
        raise exception 'Template does not belong to this routine';
      end if;
    end if;
  end loop;

  delete from public.routine_schedules where routine_id = p_routine_id;

  for item in select * from jsonb_array_elements(p_schedule)
  loop
    v_day := (item->>'day_of_week')::smallint;
    v_template := null;
    if item->>'template_id' is not null and btrim(item->>'template_id') <> '' then
      v_template := (item->>'template_id')::uuid;
    end if;
    insert into public.routine_schedules (routine_id, day_of_week, template_id)
    values (p_routine_id, v_day, v_template);
  end loop;

  -- Keep the materialized personal schedule in sync when this plan is active.
  if exists (
    select 1
    from public.usernames
    where user_id = uid and active_routine_id = p_routine_id
  ) then
    for d in 0..6 loop
      v_tid := null;
      select template_id into v_tid
      from public.routine_schedules
      where routine_id = p_routine_id and day_of_week = d;

      insert into public.schedule (user_id, day_of_week, template_id, updated_at)
      values (uid, d, v_tid, now())
      on conflict (user_id, day_of_week) do update set
        template_id = excluded.template_id,
        updated_at = now();
    end loop;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_stat_log(p_stat_id uuid, p_log_date date, p_value real)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  v_name text;
  v_unit text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_value is null or p_value <= 0 then
    raise exception 'Value must be greater than 0';
  end if;

  select upper(trim(name)), upper(trim(coalesce(unit, '')))
    into v_name, v_unit
  from public.tracked_stats
  where id = p_stat_id and user_id = uid;

  if not found then
    select stat_name_snapshot, stat_unit_snapshot
      into v_name, v_unit
    from public.stat_logs
    where user_id = uid and stat_id = p_stat_id and log_date = p_log_date;

    if not found then
      raise exception 'Stat not found';
    end if;
  else
    if char_length(v_name) > 24 then
      v_name := left(v_name, 24);
    end if;
    if char_length(v_unit) > 6 then
      v_unit := left(v_unit, 6);
    end if;
  end if;

  insert into public.stat_logs (
    user_id,
    stat_id,
    log_date,
    value,
    stat_name_snapshot,
    stat_unit_snapshot,
    updated_at
  )
  values (uid, p_stat_id, p_log_date, p_value, v_name, v_unit, now())
  on conflict (user_id, stat_id, log_date) do update set
    value = excluded.value,
    stat_name_snapshot = excluded.stat_name_snapshot,
    stat_unit_snapshot = excluded.stat_unit_snapshot,
    updated_at = excluded.updated_at;
end;
$function$;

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

    v_ex_name := upper(trim(coalesce(ex->>'name', 'EXERCISE')));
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
      v_current_weight := null;
    end if;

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
        current_weight = v_current_weight,
        catalog_exercise_id = coalesce(v_catalog_id, catalog_exercise_id),
        catalog_muscle_ids = case when cardinality(v_muscle_ids) > 0 then v_muscle_ids else catalog_muscle_ids end,
        notes = v_notes
      where id = v_ex_id and user_id = uid
      returning * into row;
    else
      insert into public.exercises (
        user_id, name, exercise_type, target_sets, target_reps, target_reps_max,
        target_minutes, target_seconds, rest_minutes, rest_seconds, increment,
        current_weight, catalog_exercise_id, catalog_muscle_ids, notes
      ) values (
        uid, v_ex_name, v_ex_type, v_target_sets, v_target_reps, v_target_reps_max,
        v_target_minutes, v_target_seconds, v_rest_minutes, v_rest_seconds, v_increment,
        v_current_weight, v_catalog_id, v_muscle_ids, v_notes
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

CREATE OR REPLACE FUNCTION public.save_tracked_stats(p_stats jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  st jsonb;
  v_stat_id uuid;
  v_name text;
  v_unit text;
  v_start_value real;
  v_has_target boolean;
  v_target_value real;
  v_target_prefers_lower boolean;
  v_icon smallint;
  v_color smallint;
  saved_ids uuid[] := '{}';
  ord integer := 0;
  result jsonb := '[]'::jsonb;
  row public.tracked_stats;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  if coalesce(jsonb_array_length(p_stats), 0) = 0 then
    delete from public.tracked_stats where user_id = uid;
    return '[]'::jsonb;
  end if;

  if jsonb_array_length(p_stats) > 20 then
    raise exception 'Too many stats (max 20)';
  end if;

  for st in select * from jsonb_array_elements(p_stats)
  loop
    v_name := upper(trim(coalesce(st->>'name', 'STAT')));
    if char_length(v_name) = 0 then
      raise exception 'Stat name required';
    end if;
    if char_length(v_name) > 24 then
      v_name := left(v_name, 24);
    end if;

    v_unit := upper(trim(coalesce(st->>'unit', '')));
    if char_length(v_unit) > 6 then
      v_unit := left(v_unit, 6);
    end if;

    v_start_value := greatest(0, coalesce((st->>'start_value')::real, 0));
    v_has_target := coalesce((st->>'has_target')::boolean, false);
    if v_has_target then
      v_target_value := (st->>'target_value')::real;
      if v_target_value is null or v_target_value <= 0 then
        raise exception 'Target value must be greater than 0 when target is enabled';
      end if;
    else
      v_target_value := null;
    end if;

    v_target_prefers_lower := coalesce((st->>'target_prefers_lower')::boolean, true);
    v_icon := greatest(0, least(31, coalesce((st->>'icon')::smallint, 0::smallint)));
    v_color := greatest(0, least(255, coalesce((st->>'color')::smallint, 242::smallint)));

    v_stat_id := null;
    begin
      if st->>'id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
         and not (st->>'id') like 'temp-%' then
        v_stat_id := (st->>'id')::uuid;
      end if;
    exception when others then
      v_stat_id := null;
    end;

    if v_stat_id is not null and exists (
      select 1 from public.tracked_stats s
      where s.id = v_stat_id and s.user_id = uid
    ) then
      update public.tracked_stats set
        name = v_name,
        unit = v_unit,
        display_order = ord,
        start_value = v_start_value,
        has_target = v_has_target,
        target_value = v_target_value,
        target_prefers_lower = v_target_prefers_lower,
        icon = v_icon,
        color = v_color
      where id = v_stat_id and user_id = uid
      returning * into row;
    else
      insert into public.tracked_stats (
        user_id, name, unit, display_order, start_value, has_target,
        target_value, target_prefers_lower, icon, color
      )
      values (
        uid, v_name, v_unit, ord, v_start_value, v_has_target,
        v_target_value, v_target_prefers_lower, v_icon, v_color
      )
      returning * into row;
      v_stat_id := row.id;
    end if;

    saved_ids := array_append(saved_ids, v_stat_id);
    result := result || jsonb_build_array(
      to_jsonb(row) || jsonb_build_object('display_order', ord)
    );
    ord := ord + 1;
  end loop;

  delete from public.tracked_stats
  where user_id = uid
    and not (id = any(saved_ids));

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_workout_progress(p_workout_date date, p_template_id uuid, p_template_name text, p_performance_snapshot jsonb)
 RETURNS workout_history
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  row public.workout_history;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  -- Serialize even the first write, when there is no history row to lock yet.
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');

  select * into row from public.workout_history where user_id = uid and workout_date = p_workout_date for update;
  if found and row.workout_status <> 3 then return row; end if;
  if exists (select 1 from public.workout_cancellations c
    where c.user_id = uid and c.workout_date = p_workout_date
      and c.started_at >= coalesce((p_performance_snapshot->>'started_at')::bigint,0)) then
    raise exception 'Session was cancelled' using errcode = 'PT409';
  end if;
  if row.workout_status = 3 and (
    row.template_id is distinct from p_template_id
    or (row.performance_snapshot ? 'started_at' and
      row.performance_snapshot->>'started_at' is distinct from p_performance_snapshot->>'started_at')
    or coalesce((row.performance_snapshot->>'revision')::bigint,0) >
      coalesce((p_performance_snapshot->>'revision')::bigint,0)
    or (row.performance_snapshot->>'revision' = p_performance_snapshot->>'revision'
      and (row.performance_snapshot - 'duration_seconds') is distinct from (p_performance_snapshot - 'duration_seconds'))) then
    raise exception 'A different or newer workout draft exists' using errcode = 'PT409';
  end if;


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
    3,
    false,
    null,
    false,
    coalesce(p_performance_snapshot, '{}'::jsonb),
    '{"in_progress": true}'::jsonb
  )
  on conflict (user_id, workout_date) do update set
    template_id = excluded.template_id,
    template_name_snapshot = excluded.template_name_snapshot,
    workout_status = 3,
    is_skipped = false,
    duration_seconds = null,
    is_perfect_day = false,
    performance_snapshot = excluded.performance_snapshot,
    workout_snapshot = '{"in_progress": true}'::jsonb
  returning * into row;

  return row;
end;
$function$;

create or replace function public.set_active_routine(p_routine_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  r record;
  has_access boolean := false;
  d smallint;
  tid uuid;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  perform public.ensure_username_row(uid);

  if p_routine_id is null then
    update public.usernames set active_routine_id = null where user_id = uid;
    return;
  end if;

  select id, user_id, schedule_mode into r from public.routines where id = p_routine_id;
  if not found then
    raise exception 'Routine not found';
  end if;

  if r.user_id = uid then
    has_access := true;
  elsif exists (
    select 1 from public.routine_bookmarks b
    where b.user_id = uid and b.routine_id = p_routine_id
  ) then
    has_access := true;
  end if;

  if not has_access then
    raise exception 'Routine not accessible';
  end if;

  update public.usernames set active_routine_id = p_routine_id where user_id = uid;

  if r.user_id = uid and r.schedule_mode <> 'cycle' then
    for d in 0..6 loop
      insert into public.routine_schedules (routine_id, day_of_week, template_id)
      values (p_routine_id, d, null)
      on conflict (routine_id, day_of_week) do nothing;
    end loop;
  end if;

  perform public.materialize_active_routine_week(uid, p_routine_id, current_date);
end;
$function$;

CREATE OR REPLACE FUNCTION public.skip_workout_log(p_workout_date date, p_template_id uuid, p_template_name text)
 RETURNS workout_history
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  row public.workout_history;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  -- Serialize even the first write, when there is no history row to lock yet.
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');
  select * into row from public.workout_history where user_id = uid and workout_date = p_workout_date for update;
  if found then
    if row.workout_status = 1 then return row; end if;
    raise exception 'Cannot skip an existing workout' using errcode = 'PT409';
  end if;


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
    1,
    true,
    null,
    false,
    '{}'::jsonb,
    '{"skipped": true}'::jsonb
  )
  on conflict (user_id, workout_date) do update set
    template_id = excluded.template_id,
    template_name_snapshot = excluded.template_name_snapshot,
    workout_status = 1,
    is_skipped = true,
    duration_seconds = null,
    is_perfect_day = false,
    performance_snapshot = '{}'::jsonb,
    workout_snapshot = '{"skipped": true}'::jsonb
  returning * into row;

  return row;
end;
$function$;

CREATE OR REPLACE FUNCTION public.unbookmark_routine(p_routine_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  delete from public.routine_bookmarks
  where user_id = uid and routine_id = p_routine_id;

  -- Remove this routine's templates from the materialized personal schedule so
  -- a removed bookmark cannot keep driving the calendar. Templates are owned by
  -- the routine, so this never touches another routine's days.
  delete from public.schedule
  where user_id = uid
    and template_id in (
      select t.id from public.templates t where t.routine_id = p_routine_id
    );

  -- If that was the active routine, clear it (user must re-assign)
  update public.usernames
    set active_routine_id = null
    where user_id = uid and active_routine_id = p_routine_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_template_display_orders(p_orders jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  item jsonb;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  for item in select * from jsonb_array_elements(p_orders)
  loop
    update public.templates t
    set display_order = (item->>'display_order')::int
    where t.id = (item->>'id')::uuid
      and exists (
        select 1 from public.routines r
        where r.id = t.routine_id and r.user_id = uid
      );
  end loop;
end;
$function$;

create or replace function public.routine_slot_template(p_routine_id uuid, p_date date)
returns uuid
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  r record;
  idx int;
  slots jsonb;
  raw text;
  v_tid uuid;
begin
  if p_routine_id is null or p_date is null then
    return null;
  end if;

  select schedule_mode, cycle_length, cycle_anchor_date, cycle_slots
  into r
  from public.routines
  where id = p_routine_id;

  if not found then
    return null;
  end if;

  if r.schedule_mode = 'cycle' then
    idx := mod((p_date - r.cycle_anchor_date), greatest(1, r.cycle_length));
    if idx < 0 then
      idx := idx + greatest(1, r.cycle_length);
    end if;
    slots := coalesce(r.cycle_slots, '[]'::jsonb);
    if idx < jsonb_array_length(slots) then
      raw := slots->>idx;
      if raw is not null and btrim(raw) <> '' then
        v_tid := raw::uuid;
      end if;
    end if;
    return v_tid;
  end if;

  select template_id into v_tid
  from public.routine_schedules
  where routine_id = p_routine_id
    and day_of_week = extract(dow from p_date)::int;

  return v_tid;
exception
  when others then
    return null;
end;
$function$;

create or replace function public.materialize_active_routine_week(p_uid uuid, p_routine_id uuid, p_anchor_date date default current_date)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  d int;
  v_date date;
  v_tid uuid;
begin
  if p_uid is null or p_routine_id is null then
    return;
  end if;

  -- The app week starts on Sunday (day_of_week 0).
  v_date := p_anchor_date - extract(dow from p_anchor_date)::int;

  for d in 0..6 loop
    v_tid := public.routine_slot_template(p_routine_id, v_date + d);
    insert into public.schedule (user_id, day_of_week, template_id, updated_at)
    values (p_uid, d, v_tid, now())
    on conflict (user_id, day_of_week) do update set
      template_id = excluded.template_id,
      updated_at = now();
  end loop;
end;
$function$;

create or replace function public.save_routine_cycle(
  p_routine_id uuid,
  p_length integer,
  p_anchor_date date,
  p_slots jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  v_len int;
  v_slots jsonb;
  v_item text;
  i int;
  v_mode text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  if p_routine_id is null then
    raise exception 'Routine required';
  end if;
  if not exists (
    select 1 from public.routines where id = p_routine_id and user_id = uid
  ) then
    raise exception 'Bookmarked routines are read-only. Copy the routine to edit it.';
  end if;

  v_len := least(28, greatest(1, coalesce(p_length, 7)));
  v_slots := case when jsonb_typeof(p_slots) = 'array' then p_slots else '[]'::jsonb end;

  -- Normalize to exactly v_len entries (null = rest).
  select coalesce(jsonb_agg(
    case
      when g.idx < jsonb_array_length(v_slots) and nullif(btrim(v_slots->>g.idx), '') is not null
        then to_jsonb((v_slots->>g.idx)::uuid)
      else 'null'::jsonb
    end
    order by g.idx
  ), '[]'::jsonb)
  into v_slots
  from generate_series(0, v_len - 1) as g(idx);

  for i in 0..(v_len - 1) loop
    v_item := v_slots->>i;
    if v_item is not null and v_item <> 'null' then
      if not exists (
        select 1 from public.templates t
        where t.id = (v_item)::uuid and t.routine_id = p_routine_id
      ) then
        raise exception 'Template does not belong to this routine';
      end if;
    end if;
  end loop;

  select schedule_mode into v_mode from public.routines where id = p_routine_id;

  update public.routines set
    schedule_mode = 'cycle',
    cycle_length = v_len,
    cycle_anchor_date = coalesce(p_anchor_date, current_date),
    cycle_slots = v_slots
  where id = p_routine_id and user_id = uid;

  if exists (
    select 1 from public.usernames
    where user_id = uid and active_routine_id = p_routine_id
  ) then
    perform public.materialize_active_routine_week(uid, p_routine_id, current_date);
  end if;

  return jsonb_build_object(
    'schedule_mode', 'cycle',
    'cycle_length', v_len,
    'cycle_anchor_date', coalesce(p_anchor_date, current_date),
    'cycle_slots', v_slots
  );
end;
$function$;

create or replace function public.reset_routine_to_weekly(p_routine_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  if not exists (
    select 1 from public.routines where id = p_routine_id and user_id = uid
  ) then
    raise exception 'Bookmarked routines are read-only. Copy the routine to edit it.';
  end if;

  update public.routines
  set schedule_mode = 'weekly', cycle_length = 7, cycle_slots = '[]'::jsonb
  where id = p_routine_id and user_id = uid;

  if exists (
    select 1 from public.usernames
    where user_id = uid and active_routine_id = p_routine_id
  ) then
    perform public.materialize_active_routine_week(uid, p_routine_id, current_date);
  end if;
end;
$function$;

create or replace function public.save_user_preferences(p_preferences jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  if p_preferences is null or jsonb_typeof(p_preferences) <> 'object' then
    raise exception 'Invalid preferences';
  end if;
  if octet_length(p_preferences::text) > 16384 then
    raise exception 'Preferences too large';
  end if;

  perform public.ensure_username_row(uid);
  update public.usernames
  set preferences = p_preferences
  where user_id = uid;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 6. Triggers
-- -----------------------------------------------------------------------------

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_schedule();
CREATE TRIGGER on_auth_user_username AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_auth_user_username();
CREATE TRIGGER exercise_personal_bests_validate_trg BEFORE INSERT OR UPDATE OF exercise_id, user_id ON public.exercise_personal_bests FOR EACH ROW EXECUTE FUNCTION public.exercise_personal_bests_validate();
CREATE TRIGGER routine_bookmarks_validate_trg BEFORE INSERT OR UPDATE OF user_id, routine_id ON public.routine_bookmarks FOR EACH ROW EXECUTE FUNCTION public.routine_bookmarks_validate();
CREATE TRIGGER exercises_cleanup_template_refs_trg AFTER DELETE ON public.exercises FOR EACH ROW EXECUTE FUNCTION public.exercises_cleanup_template_refs();
CREATE TRIGGER templates_cleanup_cycle_slots_trg AFTER DELETE ON public.templates FOR EACH ROW EXECUTE FUNCTION public.templates_cleanup_cycle_slots();
CREATE TRIGGER routine_schedules_mark_weekly_trg BEFORE INSERT OR UPDATE ON public.routine_schedules FOR EACH ROW EXECUTE FUNCTION public.routine_schedules_mark_weekly();
CREATE TRIGGER workout_history_guard BEFORE INSERT OR UPDATE ON public.workout_history FOR EACH ROW EXECUTE FUNCTION public.workout_history_guard();

-- -----------------------------------------------------------------------------
-- 7. Row level security
-- -----------------------------------------------------------------------------

alter table public.body_readings enable row level security;
alter table public.exercise_personal_bests enable row level security;
alter table public.exercises enable row level security;
alter table public.profiles enable row level security;
alter table public.routine_bookmarks enable row level security;
alter table public.routine_schedules enable row level security;
alter table public.routines enable row level security;
alter table public.schedule enable row level security;
alter table public.stat_logs enable row level security;
alter table public.templates enable row level security;
alter table public.tracked_stats enable row level security;
alter table public.usernames enable row level security;
alter table public.workout_history enable row level security;
alter table public.wger_categories enable row level security;
alter table public.wger_equipment enable row level security;
alter table public.wger_muscles enable row level security;
alter table public.wger_exercises enable row level security;
alter table public.wger_exercise_equipment enable row level security;
alter table public.wger_exercise_muscles enable row level security;

create policy "wger_categories_read" on public.wger_categories as permissive for select to anon, authenticated using (true);
create policy "wger_equipment_read" on public.wger_equipment as permissive for select to anon, authenticated using (true);
create policy "wger_muscles_read" on public.wger_muscles as permissive for select to anon, authenticated using (true);
create policy "wger_exercises_read" on public.wger_exercises as permissive for select to anon, authenticated using (true);
create policy "wger_exercise_equipment_read" on public.wger_exercise_equipment as permissive for select to anon, authenticated using (true);
create policy "wger_exercise_muscles_read" on public.wger_exercise_muscles as permissive for select to anon, authenticated using (true);

create policy "body_readings_delete_own" on public.body_readings as permissive for delete to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "body_readings_select_own" on public.body_readings as permissive for select to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "exercise_personal_bests_delete_own" on public.exercise_personal_bests as permissive for delete to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "exercise_personal_bests_insert_own" on public.exercise_personal_bests as permissive for insert to authenticated with check (user_id = ( SELECT auth.uid() AS uid));
create policy "exercise_personal_bests_select_own" on public.exercise_personal_bests as permissive for select to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "exercise_personal_bests_update_own" on public.exercise_personal_bests as permissive for update to authenticated using (user_id = ( SELECT auth.uid() AS uid)) with check (user_id = ( SELECT auth.uid() AS uid));
create policy "exercises_delete_own" on public.exercises as permissive for delete to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "exercises_insert_own" on public.exercises as permissive for insert to authenticated with check (user_id = ( SELECT auth.uid() AS uid));
create policy "exercises_select_all" on public.exercises as permissive for select to authenticated using (true);
create policy "exercises_update_own" on public.exercises as permissive for update to authenticated using (user_id = ( SELECT auth.uid() AS uid)) with check (user_id = ( SELECT auth.uid() AS uid));
-- Own-only on purpose: there is no profiles_select_all. usernames is world-readable,
-- which is exactly why sex / date of birth / height are not stored there.
create policy "profiles_delete_own" on public.profiles as permissive for delete to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "profiles_select_own" on public.profiles as permissive for select to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "routine_bookmarks_own_all" on public.routine_bookmarks as permissive for all to authenticated using (user_id = ( SELECT auth.uid() AS uid)) with check (user_id = ( SELECT auth.uid() AS uid));
create policy "routine_schedules_select_all" on public.routine_schedules as permissive for select to authenticated using (true);
create policy "routines_select_all" on public.routines as permissive for select to authenticated using (true);
create policy "schedule_delete_own" on public.schedule as permissive for delete to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "schedule_select_own" on public.schedule as permissive for select to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "stat_logs_delete_own" on public.stat_logs as permissive for delete to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "stat_logs_insert_own" on public.stat_logs as permissive for insert to authenticated with check (user_id = ( SELECT auth.uid() AS uid));
create policy "stat_logs_select_own" on public.stat_logs as permissive for select to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "stat_logs_update_own" on public.stat_logs as permissive for update to authenticated using (user_id = ( SELECT auth.uid() AS uid)) with check (user_id = ( SELECT auth.uid() AS uid));
create policy "templates_select_all" on public.templates as permissive for select to authenticated using (true);
create policy "tracked_stats_delete_own" on public.tracked_stats as permissive for delete to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "tracked_stats_insert_own" on public.tracked_stats as permissive for insert to authenticated with check (user_id = ( SELECT auth.uid() AS uid));
create policy "tracked_stats_select_own" on public.tracked_stats as permissive for select to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "tracked_stats_update_own" on public.tracked_stats as permissive for update to authenticated using (user_id = ( SELECT auth.uid() AS uid)) with check (user_id = ( SELECT auth.uid() AS uid));
create policy "usernames_select_all" on public.usernames as permissive for select to authenticated using (true);
create policy "usernames_update_own" on public.usernames as permissive for update to authenticated using (user_id = ( SELECT auth.uid() AS uid)) with check (user_id = ( SELECT auth.uid() AS uid));
create policy "templates_insert_own" on public.templates for insert to authenticated
  with check (exists (select 1 from public.routines r
    where r.id = templates.routine_id and r.user_id = (select auth.uid())));
create policy "templates_update_own" on public.templates for update to authenticated
  using (exists (select 1 from public.routines r
    where r.id = templates.routine_id and r.user_id = (select auth.uid())))
  with check (exists (select 1 from public.routines r
    where r.id = templates.routine_id and r.user_id = (select auth.uid())));
create policy "templates_delete_own" on public.templates for delete to authenticated
  using (exists (select 1 from public.routines r
    where r.id = templates.routine_id and r.user_id = (select auth.uid())));
create policy "schedule_insert_own" on public.schedule for insert to authenticated
  with check (user_id = (select auth.uid()) and (template_id is null or exists (
    select 1 from public.templates t join public.routines r on r.id = t.routine_id
    where t.id = schedule.template_id and r.user_id = (select auth.uid()))));
create policy "schedule_update_own" on public.schedule for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (template_id is null or exists (
    select 1 from public.templates t join public.routines r on r.id = t.routine_id
    where t.id = schedule.template_id and r.user_id = (select auth.uid()))));
create policy "routines_insert_own" on public.routines for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "routines_update_own" on public.routines for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "routines_delete_own" on public.routines for delete to authenticated
  using (user_id = (select auth.uid()));
create policy "routine_schedules_insert_own" on public.routine_schedules for insert to authenticated
  with check (exists (select 1 from public.routines r
    where r.id = routine_schedules.routine_id and r.user_id = (select auth.uid())));
create policy "routine_schedules_update_own" on public.routine_schedules for update to authenticated
  using (exists (select 1 from public.routines r
    where r.id = routine_schedules.routine_id and r.user_id = (select auth.uid())))
  with check (exists (select 1 from public.routines r
    where r.id = routine_schedules.routine_id and r.user_id = (select auth.uid())));
create policy "routine_schedules_delete_own" on public.routine_schedules for delete to authenticated
  using (exists (select 1 from public.routines r
    where r.id = routine_schedules.routine_id and r.user_id = (select auth.uid())));
create policy "workout_history_delete_own" on public.workout_history as permissive for delete to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "workout_history_insert_own" on public.workout_history as permissive for insert to authenticated with check (user_id = ( SELECT auth.uid() AS uid));
create policy "workout_history_select_own" on public.workout_history as permissive for select to authenticated using (user_id = ( SELECT auth.uid() AS uid));
create policy "workout_history_update_own" on public.workout_history as permissive for update to authenticated using (user_id = ( SELECT auth.uid() AS uid)) with check (user_id = ( SELECT auth.uid() AS uid));

-- -----------------------------------------------------------------------------
-- 8. Grants
-- -----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated, service_role;

-- Writes go through SECURITY DEFINER RPCs so dynamic validation (DOB/timestamps)
-- cannot be bypassed with a direct PostgREST insert or update.
revoke all on table public.body_readings from anon, authenticated;
grant select, delete on table public.body_readings to authenticated;
grant all on table public.body_readings to service_role;
grant all on table public.exercise_personal_bests to anon, authenticated, service_role;
grant all on table public.exercises to anon, authenticated, service_role;
revoke all on table public.profiles from anon, authenticated;
grant select, delete on table public.profiles to authenticated;
grant all on table public.profiles to service_role;
grant all on table public.routine_bookmarks to anon, authenticated, service_role;
grant all on table public.routine_schedules to anon, authenticated, service_role;
grant all on table public.routines to anon, authenticated, service_role;
grant all on table public.schedule to anon, authenticated, service_role;
grant all on table public.stat_logs to anon, authenticated, service_role;
grant all on table public.templates to anon, authenticated, service_role;
grant all on table public.tracked_stats to anon, authenticated, service_role;
grant all on table public.usernames to anon, authenticated, service_role;
grant all on table public.workout_history to anon, authenticated, service_role;

revoke all on table public.wger_categories from anon, authenticated;
revoke all on table public.wger_equipment from anon, authenticated;
revoke all on table public.wger_muscles from anon, authenticated;
revoke all on table public.wger_exercises from anon, authenticated;
revoke all on table public.wger_exercise_equipment from anon, authenticated;
revoke all on table public.wger_exercise_muscles from anon, authenticated;
grant select on table public.wger_categories to anon, authenticated;
grant select on table public.wger_equipment to anon, authenticated;
grant select on table public.wger_muscles to anon, authenticated;
grant select on table public.wger_exercises to anon, authenticated;
grant select on table public.wger_exercise_equipment to anon, authenticated;
grant select on table public.wger_exercise_muscles to anon, authenticated;

revoke all on function public.assign_schedule_days(p_assignments jsonb) from public, anon, authenticated;
grant execute on function public.assign_schedule_days(p_assignments jsonb) to authenticated, service_role;
revoke all on function public.bookmark_routine(p_routine_id uuid) from public, anon, authenticated;
grant execute on function public.bookmark_routine(p_routine_id uuid) to authenticated, service_role;
revoke all on function public.complete_workout_session(p_workout_date date, p_template_id uuid, p_template_name text, p_duration_seconds integer, p_reps jsonb, p_times jsonb, p_exercises jsonb) from public, anon, authenticated;
grant execute on function public.complete_workout_session(p_workout_date date, p_template_id uuid, p_template_name text, p_duration_seconds integer, p_reps jsonb, p_times jsonb, p_exercises jsonb) to authenticated, service_role;
revoke all on function public.copy_routine(p_source_routine_id uuid) from public, anon, authenticated;
grant execute on function public.copy_routine(p_source_routine_id uuid) to authenticated, service_role;
revoke all on function public.create_template(p_routine_id uuid, p_name text) from public, anon, authenticated;
grant execute on function public.create_template(p_routine_id uuid, p_name text) to authenticated, service_role;
revoke all on function public.delete_all_accounts() from public, anon, authenticated;
grant execute on function public.delete_all_accounts() to service_role, postgres;
revoke all on function public.delete_own_account() from public, anon, authenticated;
grant execute on function public.delete_own_account() to authenticated, service_role;
revoke all on function public.delete_own_routine(p_routine_id uuid) from public, anon, authenticated;
grant execute on function public.delete_own_routine(p_routine_id uuid) to authenticated, service_role;
revoke all on function public.delete_workout_log(p_workout_date date) from public, anon, authenticated;
grant execute on function public.delete_workout_log(p_workout_date date) to authenticated, service_role;
revoke all on function public.ensure_username_row(p_user_id uuid, p_base text) from public, anon, authenticated;
grant execute on function public.ensure_username_row(p_user_id uuid, p_base text) to service_role;
revoke all on function public.exercise_personal_bests_validate() from public, anon, authenticated;
revoke all on function public.workout_history_guard() from public, anon, authenticated;
revoke all on function public.exercises_cleanup_template_refs() from public, anon, authenticated;
revoke all on function public.templates_cleanup_cycle_slots() from public, anon, authenticated;
revoke all on function public.routine_schedules_mark_weekly() from public, anon, authenticated;
revoke all on function public.get_avatar_seed() from public, anon, authenticated;
revoke all on function public.routine_slot_template(p_routine_id uuid, p_date date) from public, anon, authenticated;
grant execute on function public.routine_slot_template(p_routine_id uuid, p_date date) to authenticated, service_role;
revoke all on function public.materialize_active_routine_week(p_uid uuid, p_routine_id uuid, p_anchor_date date) from public, anon, authenticated;
grant execute on function public.materialize_active_routine_week(p_uid uuid, p_routine_id uuid, p_anchor_date date) to service_role;
revoke all on function public.save_routine_cycle(p_routine_id uuid, p_length integer, p_anchor_date date, p_slots jsonb) from public, anon, authenticated;
grant execute on function public.save_routine_cycle(p_routine_id uuid, p_length integer, p_anchor_date date, p_slots jsonb) to authenticated, service_role;
revoke all on function public.reset_routine_to_weekly(p_routine_id uuid) from public, anon, authenticated;
grant execute on function public.reset_routine_to_weekly(p_routine_id uuid) to authenticated, service_role;
revoke all on function public.save_user_preferences(p_preferences jsonb) from public, anon, authenticated;
grant execute on function public.save_user_preferences(p_preferences jsonb) to authenticated, service_role;
grant execute on function public.get_avatar_seed() to authenticated, service_role;
revoke all on function public.get_own_data_usage() from public, anon, authenticated;
grant execute on function public.get_own_data_usage() to authenticated, service_role;
revoke all on function public.handle_auth_user_username() from public, anon, authenticated;
revoke all on function public.handle_new_user_schedule() from public, anon, authenticated;
revoke all on function public.is_username_available(p_username text) from public, anon, authenticated;
grant execute on function public.is_username_available(p_username text) to anon, authenticated, service_role;
revoke all on function public.register_username(p_username text) from public, anon, authenticated;
grant execute on function public.register_username(p_username text) to authenticated, service_role;
revoke all on function public.rename_username(p_new_username text) from public, anon, authenticated;
grant execute on function public.rename_username(p_new_username text) to authenticated, service_role;
revoke all on function public.resync_active_bookmarked_routine() from public, anon, authenticated;
grant execute on function public.resync_active_bookmarked_routine() to authenticated, service_role;
revoke all on function public.routine_bookmarks_validate() from public, anon, authenticated;
revoke all on function public.save_avatar_seed(p_seed text) from public, anon, authenticated;
grant execute on function public.save_avatar_seed(p_seed text) to authenticated, service_role;
revoke all on function public.save_body_reading(p_id uuid, p_measured_at timestamp with time zone, p_weight_kg numeric, p_heart_rate smallint, p_impedance_ohms numeric, p_impedance_source text, p_captured_version smallint, p_source text, p_device_label text) from public, anon, authenticated;
grant execute on function public.save_body_reading(p_id uuid, p_measured_at timestamp with time zone, p_weight_kg numeric, p_heart_rate smallint, p_impedance_ohms numeric, p_impedance_source text, p_captured_version smallint, p_source text, p_device_label text) to authenticated, service_role;
revoke all on function public.save_profile(p_sex text, p_date_of_birth date, p_height_cm numeric, p_activity text) from public, anon, authenticated;
grant execute on function public.save_profile(p_sex text, p_date_of_birth date, p_height_cm numeric, p_activity text) to authenticated, service_role;
revoke all on function public.save_routine_schedule(p_routine_id uuid, p_schedule jsonb) from public, anon, authenticated;
grant execute on function public.save_routine_schedule(p_routine_id uuid, p_schedule jsonb) to authenticated, service_role;
revoke all on function public.save_stat_log(p_stat_id uuid, p_log_date date, p_value real) from public, anon, authenticated;
grant execute on function public.save_stat_log(p_stat_id uuid, p_log_date date, p_value real) to authenticated, service_role;
revoke all on function public.save_template_exercises(p_template_id uuid, p_exercises jsonb) from public, anon, authenticated;
grant execute on function public.save_template_exercises(p_template_id uuid, p_exercises jsonb) to authenticated, service_role;
revoke all on function public.save_tracked_stats(p_stats jsonb) from public, anon, authenticated;
grant execute on function public.save_tracked_stats(p_stats jsonb) to authenticated, service_role;
revoke all on function public.save_workout_progress(p_workout_date date, p_template_id uuid, p_template_name text, p_performance_snapshot jsonb) from public, anon, authenticated;
grant execute on function public.save_workout_progress(p_workout_date date, p_template_id uuid, p_template_name text, p_performance_snapshot jsonb) to authenticated, service_role;
revoke all on function public.set_active_routine(p_routine_id uuid) from public, anon, authenticated;
grant execute on function public.set_active_routine(p_routine_id uuid) to authenticated, service_role;
revoke all on function public.skip_workout_log(p_workout_date date, p_template_id uuid, p_template_name text) from public, anon, authenticated;
grant execute on function public.skip_workout_log(p_workout_date date, p_template_id uuid, p_template_name text) to authenticated, service_role;
revoke all on function public.unbookmark_routine(p_routine_id uuid) from public, anon, authenticated;
grant execute on function public.unbookmark_routine(p_routine_id uuid) to authenticated, service_role;
revoke all on function public.update_template_display_orders(p_orders jsonb) from public, anon, authenticated;
grant execute on function public.update_template_display_orders(p_orders jsonb) to authenticated, service_role;

-- A direct username edit would desynchronize the internal login address.
-- Account, avatar and schedule changes have dedicated validated RPCs.
revoke insert, update, delete, truncate, references, trigger on public.usernames from anon, authenticated;

-- Public pages expose only opted-in totals, never workout dates or measurements.
create table public.profile_shares (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade
);
alter table public.profile_shares enable row level security;
revoke all on public.profile_shares from public, anon, authenticated;
grant select, insert, delete on public.profile_shares to authenticated;
create policy manage_own_share on public.profile_shares to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.shared_training_profile(handle text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('username', u.username, 'sessions', count(w.workout_date),
    'minutes', coalesce(sum(w.duration_seconds), 0) / 60,
    'sets', coalesce(sum(case when (w.performance_snapshot->>'total_sets') ~ '^[0-9]{1,6}$'
      then (w.performance_snapshot->>'total_sets')::int else 0 end), 0))
  from public.profile_shares s join public.usernames u on u.user_id = s.user_id
  left join public.workout_history w on w.user_id = s.user_id and w.workout_status = 0
  where u.username = handle group by u.username;
$$;
revoke all on function public.shared_training_profile(text) from public;
grant execute on function public.shared_training_profile(text) to anon, authenticated;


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
    insert into public.exercises (id,user_id,name,exercise_type,target_sets,target_reps,target_reps_max,
      target_minutes,target_seconds,rest_minutes,rest_seconds,increment,current_weight,
      catalog_exercise_id,catalog_muscle_ids,notes)
    select e.id,owner_id,e.name,e.exercise_type,e.target_sets,e.target_reps,
      case when e.exercise_type='reps' and e.target_reps_max > e.target_reps then e.target_reps_max end,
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
