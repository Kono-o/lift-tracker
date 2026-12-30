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
--   - workout_history: composite PK (user_id, workout_date, session_no) — one row per session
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
drop table if exists public.planned_sessions cascade;
drop table if exists public.user_state cascade;
drop table if exists public.training_blocks cascade;
drop table if exists public.check_ins cascade;
drop table if exists public.activity_devices cascade;
drop table if exists public.activity_sessions cascade;
drop table if exists public.activity_days cascade;
drop table if exists public.profile_shares cascade;
drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists on_auth_user_username on auth.users;


drop function if exists public.app_schema_version() cascade;
drop function if exists public.cancel_workout_draft(date,bigint) cascade;
drop function if exists public.cancel_workout_draft(date,bigint,integer) cascade;
drop function if exists public.estimated_1rm(real,integer) cascade;
drop function if exists public.logged_working_sets(uuid) cascade;
drop function if exists public.rebuild_personal_bests(uuid,uuid[]) cascade;
drop function if exists public.is_assisted(text) cascade;
drop function if exists public.outdoes(real,real,boolean) cascade;
drop function if exists public.exercises_rerank_records() cascade;
drop function if exists public.refresh_own_records() cascade;
drop function if exists public.amend_workout_log(date,jsonb,text) cascade;
drop function if exists public.amend_workout_log(date,jsonb,text,integer) cascade;
drop function if exists public.assign_schedule_days(jsonb) cascade;
drop function if exists public.bookmark_routine(uuid) cascade;
drop function if exists public.complete_workout_session(date,uuid,text,integer,jsonb,jsonb,jsonb) cascade;
drop function if exists public.complete_workout_session(date,uuid,text,integer,jsonb,jsonb,jsonb,integer) cascade;
drop function if exists public.copy_routine(uuid) cascade;
drop function if exists public.create_template(uuid,text) cascade;
drop function if exists public.delete_all_accounts() cascade;
drop function if exists public.delete_own_account() cascade;
drop function if exists public.delete_own_routine(uuid) cascade;
drop function if exists public.delete_workout_log(date) cascade;
drop function if exists public.delete_workout_log(date,integer) cascade;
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
drop function if exists public.save_workout_progress(date,uuid,text,jsonb,integer) cascade;
drop function if exists public.set_active_routine(uuid) cascade;
drop function if exists public.skip_workout_log(date,uuid,text) cascade;
drop function if exists public.skip_workout_log(date,uuid,text,integer,jsonb) cascade;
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
  updated_at timestamp with time zone default now() not null,
  best_distance real default 0 not null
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
  target_reps_max smallint,
  catalog_key text,
  setup_label text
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
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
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
alter table public.exercises add constraint exercises_catalog_key_check CHECK (catalog_key is null or (char_length(catalog_key) <= 200 and catalog_key ~ '^[a-z0-9-]+([|][a-z]+=[a-z0-9]+)*$'));
alter table public.exercises add constraint exercises_setup_label_check CHECK (setup_label is null or char_length(btrim(setup_label)) between 1 and 40);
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

-- Help from a machine or a band is a weight that makes the lift easier, so less is better.
-- The catalog lives in the app. A test keeps this list equal to it.
create or replace function public.is_assisted(p_key text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_key ~ '^((pull-up|chin-up|dip)[|](.*[|])?equipment=(machine|band)|(muscle-up|nordic-curl)[|](.*[|])?equipment=band)([|]|$)', false)
$$;
revoke all on function public.is_assisted(text) from public, anon, authenticated;

-- Whether one weight is harder than another. Nothing to compare with counts as harder.
create or replace function public.outdoes(p_new real, p_old real, p_assisted boolean)
returns boolean language sql immutable set search_path = '' as $$
  select p_old is null or case when p_assisted then p_new < p_old else p_new > p_old end
$$;
revoke all on function public.outdoes(real, real, boolean) from public, anon, authenticated;

-- Every completed working set of one user. History predates several snapshot
-- formats, so each cast is guarded by its own pattern.
create or replace function public.logged_working_sets(p_user uuid)
returns table (exercise_id uuid, workout_date date, weight real, reps integer, seconds integer, distance real, catalog_key text)
language sql stable set search_path = '' as $$
  select (e->>'exercise_id')::uuid, w.workout_date,
    case when s->>'weight' ~ '^[0-9]{1,4}(\.[0-9]+)?$' then (s->>'weight')::real else 0 end,
    case when s->>'reps_completed' ~ '^[0-9]{1,3}$' then (s->>'reps_completed')::int end,
    case when s->>'seconds_completed' ~ '^[0-9]{1,6}$' then (s->>'seconds_completed')::int end,
    case when s->>'distance' ~ '^[0-9]{1,7}(\.[0-9]+)?$' then (s->>'distance')::real end,
    nullif(e->>'catalog_key', '')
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
    (exercise_id, user_id, best_weight, best_reps, best_e1rm, best_seconds, best_distance, achieved_on, updated_at)
  select t.exercise_id, p_user, t.weight, t.reps, t.e1rm, t.seconds, t.distance, t.achieved_on, now()
  from (
    select distinct on (l.exercise_id) l.exercise_id, l.weight, coalesce(l.reps, 0)::smallint reps,
      case when lift.assisted then 0 else max(public.estimated_1rm(l.weight, l.reps)) over (partition by l.exercise_id) end e1rm,
      coalesce(max(l.seconds) over (partition by l.exercise_id), 0) seconds,
      coalesce(max(l.distance) over (partition by l.exercise_id), 0) distance,
      l.workout_date achieved_on
    from public.logged_working_sets(p_user) l
    join (select x.id, x.catalog_key, public.is_assisted(x.catalog_key) assisted from public.exercises x) lift on lift.id = l.exercise_id
    where (coalesce(l.reps, 0) > 0 or coalesce(l.seconds, 0) > 0)
      and (p_ids is null or l.exercise_id = any(p_ids))
      and public.is_assisted(coalesce(l.catalog_key, lift.catalog_key)) = lift.assisted
    order by l.exercise_id, case when lift.assisted then -l.weight else l.weight end desc, l.reps desc nulls last, l.workout_date
  ) t
  join public.exercises e on e.id = t.exercise_id
  where e.user_id = p_user or exists (
    select 1 from public.templates tp join public.routine_bookmarks rb on rb.routine_id = tp.routine_id
    where rb.user_id = p_user and t.exercise_id = any(tp.exercise_ids));
end;
$$;
revoke all on function public.rebuild_personal_bests(uuid, uuid[]) from public, anon, authenticated;

-- Records follow the lift. If an exercise starts or stops being an assisted one, they are worked out again.
create or replace function public.exercises_rerank_records()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
begin
  if public.is_assisted(new.catalog_key) is distinct from public.is_assisted(old.catalog_key) then
    for person in select new.user_id union select b.user_id from public.exercise_personal_bests b where b.exercise_id = new.id loop
      perform public.rebuild_personal_bests(person, array[new.id]);
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function public.exercises_rerank_records() from public, anon, authenticated;
drop trigger if exists exercises_rerank_records_trg on public.exercises;
create trigger exercises_rerank_records_trg after update of catalog_key on public.exercises
  for each row execute function public.exercises_rerank_records();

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
  easiest real;
  lift_key text;
  assisted boolean;
  plan_weight real;
  ex_top_weight real;
  ex_top_reps int;
  ex_e1rm real;
  ex_seconds int;
  ex_distance real;
  set_distance real;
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
  hold boolean;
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
    -- A training block picked today's targets. They must not become the saved ones.
    hold := coalesce((ex->>'hold')::boolean, false);

    -- Validate before any write: accept the caller's own exercises, plus
    -- exercises referenced by the submitted template when that template's
    -- routine is owned or bookmarked by the caller.
    if ex_id is null or ex_id = any(seen_ids) or ex_type is null or ex_type not in ('reps','time')
      or coalesce((ex->>'target_sets')::int,0) not between 1 and 12
      or coalesce((ex->>'set_count')::int,0) not between 0 and 24
      or jsonb_typeof(coalesce(ex->'set_details','{}'::jsonb)) <> 'object'
      or coalesce((ex->>'current_weight')::numeric,0) not between 0 and 500
      or coalesce(ex->>'catalog_key','') !~ '^([a-z0-9-]+([|][a-z]+=[a-z0-9]+)*)?$' or char_length(coalesce(ex->>'catalog_key','')) > 200
      or coalesce((ex->>'increment')::numeric,0) not between 0 and (case when ex_type = 'time' then 1000 else 500 end)
      or (ex_type = 'reps' and (coalesce((ex->>'target_reps')::int,0) not between 1 and 999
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

    -- An older app leaves the variation out, so the saved exercise fills it in.
    lift_key := coalesce(nullif(ex->>'catalog_key', ''), (select e.catalog_key from public.exercises e where e.id = ex_id));
    assisted := public.is_assisted(lift_key);
    select * into best from public.exercise_personal_bests b where b.exercise_id = ex_id and b.user_id = uid;
    -- A first session sets the baseline. Calling it a record would make every one a record.
    has_best := found and not (assisted and ex_type = 'reps' and best.best_reps = 0);
    if not has_best then
      best.best_weight := 0; best.best_reps := 0; best.best_e1rm := 0; best.best_seconds := 0; best.best_distance := 0;
    end if;

    target_sets := (ex->>'target_sets')::int;
    set_count := greatest(target_sets, coalesce((ex->>'set_count')::int, 0));
    target_reps := coalesce((ex->>'target_reps')::int, 0);
    top_reps := greatest(target_reps, coalesce((ex->>'target_reps_max')::int, target_reps));
    target_secs := coalesce((ex->>'target_minutes')::int, 0) * 60 + coalesce((ex->>'target_seconds')::int, 0);
    current_weight := coalesce((ex->>'current_weight')::real, 0);
    -- No help planned yet is not the same as zero help.
    plan_weight := case when assisted then (ex->>'current_weight')::real else current_weight end;
    increment_val := coalesce((ex->>'increment')::real, 0);
    ex_sets := '[]'::jsonb;
    hits := 0; tops := 0; easiest := null; prs := '{}';
    ex_top_weight := case when has_best or not assisted then best.best_weight end; ex_top_reps := best.best_reps;
    ex_e1rm := best.best_e1rm; ex_seconds := best.best_seconds; ex_distance := best.best_distance;

    for s in 0..(set_count - 1) loop
      key := ex_id::text || '-' || s::text;
      detail := coalesce(ex->'set_details'->(s::text), '{}'::jsonb);
      set_type := coalesce(detail->>'type', 'working');
      if set_type not in ('working','warmup','drop','failure') then raise exception 'Invalid set type'; end if;
      set_rir := (detail->>'rir')::int;
      if set_rir is not null and set_rir not between 0 and 10 then raise exception 'Invalid effort'; end if;
      set_weight := coalesce((detail->>'weight')::real, current_weight);
      if set_weight not between 0 and 500 then raise exception 'Invalid set weight'; end if;
      set_distance := nullif((detail->>'distance')::real, 0);
      if set_distance is not null and set_distance not between 0 and 1000000 then raise exception 'Invalid distance'; end if;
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
          if not assisted then total_volume := total_volume + (rep_val * set_weight::numeric); end if;
          total_sets := total_sets + 1;
          if coalesce(not public.outdoes(plan_weight, set_weight, assisted), true) and rep_val >= target_reps then
            hits := hits + 1;
            if rep_val >= top_reps then
              tops := tops + 1;
              if public.outdoes(easiest, set_weight, assisted) or easiest is null then easiest := set_weight; end if;
            end if;
          end if;
          set_e1rm := case when assisted then 0 else public.estimated_1rm(set_weight, rep_val) end;
          if public.outdoes(set_weight, ex_top_weight, assisted) then
            set_prs := set_prs || 'weight'::text;
          elsif set_weight = ex_top_weight and rep_val > ex_top_reps then
            set_prs := set_prs || 'reps'::text;
          end if;
          if set_e1rm > ex_e1rm then set_prs := set_prs || 'e1rm'::text; end if;
          if public.outdoes(set_weight, ex_top_weight, assisted) or (set_weight = ex_top_weight and rep_val > ex_top_reps) then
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
          if set_weight > 0 then set_el := set_el || jsonb_build_object('weight', set_weight); end if;
          if set_distance is not null then set_el := set_el || jsonb_build_object('distance', set_distance); end if;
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
            if not assisted and set_weight > ex_top_weight then
              set_prs := set_prs || 'weight'::text;
              ex_top_weight := set_weight;
            end if;
            if set_distance > ex_distance then
              set_prs := set_prs || 'distance'::text;
              ex_distance := set_distance;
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
    ex_top_weight := coalesce(ex_top_weight, best.best_weight);
    if ex_top_weight <> best.best_weight or ex_top_reps > best.best_reps
      or ex_e1rm > best.best_e1rm or ex_seconds > best.best_seconds or ex_distance > best.best_distance then
      insert into public.exercise_personal_bests as b
        (exercise_id, user_id, best_weight, best_reps, best_e1rm, best_seconds, best_distance, achieved_on, updated_at)
      values (ex_id, uid, ex_top_weight, ex_top_reps, ex_e1rm, ex_seconds, ex_distance, p_workout_date, now())
      on conflict (exercise_id, user_id) do update set
        best_weight = excluded.best_weight, best_reps = excluded.best_reps,
        best_e1rm = excluded.best_e1rm, best_seconds = excluded.best_seconds, best_distance = excluded.best_distance,
        achieved_on = case when excluded.best_weight <> b.best_weight then excluded.achieved_on else b.achieved_on end,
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
    if hold then snap := snap || jsonb_build_object('hold', true); end if;
    if (ex->>'target_rir')::int between 0 and 10 then snap := snap || jsonb_build_object('target_rir', (ex->>'target_rir')::int); end if;
    -- Which variation this was, so history follows the lift and not its name.
    if lift_key is not null then snap := snap || jsonb_build_object('catalog_key', lift_key); end if;
    if nullif(btrim(coalesce(ex->>'setup_label', '')), '') is not null then
      snap := snap || jsonb_build_object('setup_label', left(btrim(ex->>'setup_label'), 40));
    end if;
    if nullif(btrim(coalesce(ex->>'exercise_note', '')), '') is not null then
      snap := snap || jsonb_build_object('note', left(btrim(ex->>'exercise_note'), 500));
    end if;

    if ex_type = 'reps' then
      -- With a rep range, load goes up only once every working set reaches the top of it.
      -- An assisted lift moves the other way: the help goes down.
      next_weight := plan_weight;
      if tops >= target_sets and assisted then
        next_weight := greatest(0, round((least(plan_weight, easiest) - increment_val)::numeric, 2));
      elsif tops >= target_sets then
        next_weight := least(500, round((greatest(current_weight, easiest) + increment_val)::numeric, 2));
      end if;
      -- Never advance a publisher's stored weight while following their routine.
      if hold then
        next_weight := plan_weight;
      elsif is_owned and not use_override then
        update public.exercises
        set current_weight = next_weight
        where id = ex_id
          and user_id = uid;
      elsif is_owned and use_override then
        update public.templates t set exercise_overrides =
          jsonb_set(t.exercise_overrides, array[ex_id::text, 'current_weight'], coalesce(to_jsonb(next_weight), 'null'::jsonb))
        where t.id = p_template_id and t.exercise_overrides ? ex_id::text
          and exists (select 1 from public.routines r where r.id = t.routine_id and r.user_id = uid);
      else
        next_weight := plan_weight;
      end if;
      if not hold then
        updated_exercises := updated_exercises || jsonb_build_array(
          jsonb_build_object('id', ex_id, 'current_weight', next_weight));
      end if;
      snap := snap || jsonb_build_object(
        'target_reps', target_reps,
        'weight_before', ex->'current_weight',
        'weight_after', next_weight);
      if top_reps > target_reps then snap := snap || jsonb_build_object('target_reps_max', top_reps); end if;
      if increment_val <> 0 then snap := snap || jsonb_build_object('increment', increment_val); end if;
    else
      next_secs := target_secs;
      if success and is_owned and not hold then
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
      if current_weight > 0 then snap := snap || jsonb_build_object('weight_before', ex->'current_weight', 'weight_after', ex->'current_weight'); end if;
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
    jsonb_strip_nulls(jsonb_build_object('notes', session_note, 'block', case when jsonb_typeof(p_exercises->0->'block') = 'object'
        and octet_length((p_exercises->0->'block')::text) <= 300 then p_exercises->0->'block' end))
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
      increment, current_weight, catalog_exercise_id, catalog_muscle_ids, notes, catalog_key
    ) values (
      new_ex_id, uid, ex.name, ex.exercise_type, ex.target_sets, ex.target_reps, ex.target_reps_max,
      ex.target_minutes, ex.target_seconds, ex.rest_minutes, ex.rest_seconds,
      ex.increment, null, ex.catalog_exercise_id, ex.catalog_muscle_ids, ex.notes, ex.catalog_key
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
  prior_weight real; prior_reps int; prior_e1rm real; prior_seconds int; prior_distance real; far real; has_prior boolean;
  prs text[]; set_prs text[];
  goal int;
  lift_key text; assisted boolean;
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
    lift_key := coalesce(nullif(ex->>'catalog_key', ''), (select e.catalog_key from public.exercises e where e.id = ex_id));
    assisted := public.is_assisted(lift_key);
    select case when assisted then min(l.weight) else max(l.weight) end, max(public.estimated_1rm(l.weight, l.reps)), max(l.seconds), max(l.distance), count(*) > 0
      into prior_weight, prior_e1rm, prior_seconds, prior_distance, has_prior
      from public.logged_working_sets(uid) l where l.exercise_id = ex_id and l.workout_date < p_workout_date
        and (coalesce(l.reps, 0) > 0 or coalesce(l.seconds, 0) > 0)
        and public.is_assisted(coalesce(l.catalog_key, lift_key)) = assisted;
    select max(l.reps) into prior_reps from public.logged_working_sets(uid) l
      where l.exercise_id = ex_id and l.workout_date < p_workout_date and l.weight = prior_weight
        and public.is_assisted(coalesce(l.catalog_key, lift_key)) = assisted;
    if not assisted then prior_weight := coalesce(prior_weight, 0); end if; prior_reps := coalesce(prior_reps, 0);
    prior_e1rm := coalesce(prior_e1rm, 0); prior_seconds := coalesce(prior_seconds, 0); prior_distance := coalesce(prior_distance, 0);

    item := '[]'::jsonb; n := 0; hits := 0; prs := '{}';
    for s in select value from jsonb_array_elements(sets) loop
      n := n + 1;
      set_prs := '{}';
      kind := coalesce(s->>'type', 'working');
      effort := (s->>'rir')::int;
      kg := coalesce((s->>'weight')::real, (ex->>'weight_before')::real, 0);
      amount := case when is_reps then (s->>'reps_completed')::int else (s->>'seconds_completed')::int end;
      far := nullif((s->>'distance')::real, 0);
      if kind not in ('working','warmup','drop','failure') or kg not between 0 and 500 or coalesce(far, 0) not between 0 and 1000000
        or coalesce(effort, 0) not between 0 and 10
        or coalesce(amount, 0) not between 0 and (case when is_reps then 999 else 86400 end) then
        raise exception 'Invalid set';
      end if;
      if coalesce(amount, 0) > 0 and kind <> 'warmup' then
        counted := counted + 1;
        if is_reps then
          if not assisted then volume := volume + amount * kg::numeric; end if;
          if amount >= goal and coalesce(not public.outdoes((ex->>'weight_before')::real, kg, assisted), true) then hits := hits + 1; end if;
          if public.outdoes(kg, prior_weight, assisted) then set_prs := set_prs || 'weight'::text;
          elsif kg = prior_weight and amount > prior_reps then set_prs := set_prs || 'reps'::text; end if;
          if not assisted and public.estimated_1rm(kg, amount) > prior_e1rm then set_prs := set_prs || 'e1rm'::text; end if;
          if public.outdoes(kg, prior_weight, assisted) or (kg = prior_weight and amount > prior_reps) then
            prior_weight := kg; prior_reps := amount;
          end if;
          prior_e1rm := greatest(prior_e1rm, public.estimated_1rm(kg, amount));
        else
          if amount >= goal then hits := hits + 1; end if;
          if amount > prior_seconds then set_prs := set_prs || 'time'::text; prior_seconds := amount; end if;
          if not assisted and kg > prior_weight then set_prs := set_prs || 'weight'::text; prior_weight := kg; end if;
          if far > prior_distance then set_prs := set_prs || 'distance'::text; prior_distance := far; end if;
        end if;
      end if;
      if not has_prior then set_prs := '{}'; end if;
      prs := array(select distinct x from unnest(prs || set_prs) x order by x);
      item := item || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'set_number', n,
        'reps_completed', case when is_reps and amount > 0 then amount end,
        'weight', case when amount > 0 and (is_reps or kg > 0) then kg end,
        'distance', case when not is_reps and amount > 0 then far end,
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
  v_key text;
  v_setup text;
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

    v_ex_name := trim(coalesce(ex->>'name', 'Exercise'));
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
      v_current_weight := nullif(least(500::real, greatest(0::real, coalesce(nullif(btrim(ex->>'current_weight'), '')::real, 0))), 0);
    end if;
    v_key := nullif(ex->>'catalog_key', '');
    if char_length(v_key) > 200 or v_key !~ '^[a-z0-9-]+([|][a-z]+=[a-z0-9]+)*$' then v_key := null; end if;
    v_setup := nullif(left(btrim(coalesce(ex->>'setup_label', '')), 40), '');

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
        -- Older clients cannot send a load for a timed exercise. Theirs must not erase it.
        current_weight = case when v_ex_type = 'time' and not ex ? 'catalog_key' then case when exercise_type = 'time' then current_weight end else v_current_weight end,
        catalog_key = case when ex ? 'catalog_key' then v_key else catalog_key end,
        setup_label = case when ex ? 'setup_label' then v_setup else setup_label end,
        catalog_exercise_id = coalesce(v_catalog_id, catalog_exercise_id),
        catalog_muscle_ids = case when cardinality(v_muscle_ids) > 0 then v_muscle_ids else catalog_muscle_ids end,
        notes = v_notes
      where id = v_ex_id and user_id = uid
      returning * into row;
    else
      insert into public.exercises (
        user_id, name, exercise_type, target_sets, target_reps, target_reps_max,
        target_minutes, target_seconds, rest_minutes, rest_seconds, increment,
        current_weight, catalog_exercise_id, catalog_muscle_ids, notes, catalog_key, setup_label
      ) values (
        uid, v_ex_name, v_ex_type, v_target_sets, v_target_reps, v_target_reps_max,
        v_target_minutes, v_target_seconds, v_rest_minutes, v_rest_seconds, v_increment,
        v_current_weight, v_catalog_id, v_muscle_ids, v_notes, v_key, v_setup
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
      catalog_exercise_id,catalog_muscle_ids,notes,catalog_key,setup_label)
    select e.id,owner_id,e.name,e.exercise_type,e.target_sets,e.target_reps,
      case when e.exercise_type='reps' and e.target_reps_max > e.target_reps then e.target_reps_max end,
      e.target_minutes,e.target_seconds,e.rest_minutes,e.rest_seconds,e.increment,e.current_weight,
      (select w.id from public.wger_exercises w where w.id = e.catalog_exercise_id),coalesce(e.catalog_muscle_ids,'{}'),e.notes,e.catalog_key,e.setup_label
    from jsonb_populate_recordset(null::public.exercises,p_exercises) e
    where e.target_sets between 1 and 12 and nullif(btrim(e.name),'') is not null
      and coalesce(e.current_weight,0) between 0 and 500 and e.rest_minutes between 0 and 99 and e.rest_seconds between 0 and 59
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

-- -----------------------------------------------------------------------------
-- API access (same text as migrations/20261226000000_api_access.sql)
-- -----------------------------------------------------------------------------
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
      rest_minutes, rest_seconds, increment, current_weight, catalog_muscle_ids, notes, catalog_key, setup_label)
    select coalesce(e.id, gen_random_uuid()), p_user, btrim(e.name), e.exercise_type, e.target_sets, e.target_reps, e.target_reps_max, e.target_minutes, e.target_seconds,
      coalesce(e.rest_minutes, 0), coalesce(e.rest_seconds, 0), coalesce(e.increment, 0), e.current_weight, coalesce(e.catalog_muscle_ids, '{}'), e.notes, e.catalog_key, e.setup_label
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

-- -----------------------------------------------------------------------------
-- API editing (same text as migrations/20261227000000_api_editing.sql)
-- -----------------------------------------------------------------------------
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
      rest_minutes = ex.rest_minutes, rest_seconds = ex.rest_seconds, increment = ex.increment, current_weight = ex.current_weight, notes = ex.notes,
      catalog_key = ex.catalog_key, setup_label = ex.setup_label, catalog_muscle_ids = coalesce(ex.catalog_muscle_ids, '{}')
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
      when 'activity.goal_reached' then format('Step goal reached: %s steps', p_event.data->>'steps')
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
  writing boolean := p_action not in ('account','workouts','exercises','routines','bests','readings','metrics','metric_logs','events','webhooks',
    'activity','activity_sessions','activity_devices','check_ins','blocks');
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

  when 'activity', 'activity_sessions', 'activity_devices', 'check_ins', 'blocks', 'save_athlete', 'save_activity', 'delete_activity', 'delete_activity_session', 'delete_activity_device',
      'save_check_in', 'delete_check_in', 'save_block', 'delete_block' then
    out := public.api_training(uid, p_action, a, max_rows);

  else out := public.api_edit(uid, p_action, a);
  end case;

  return jsonb_build_object('data', out, 'key', case when key.id is not null then jsonb_build_object('id', key.id, 'name', key.name,
    'can_write', key.can_write, 'time_zone', key.time_zone, 'expires_at', key.expires_at, 'remaining', 300 - key.window_calls) end);
end;
$$;

notify pgrst, 'reload schema';

commit;

-- -----------------------------------------------------------------------------
-- Activity, check-ins and training blocks (same text as migrations/20261230000000_training_intelligence.sql)
-- -----------------------------------------------------------------------------
begin;

-- ---------------------------------------------------------------- who is training, and for what
-- Goal, level, focus, joints to protect, targets and notification choices. The app cleans it on read.
alter table public.profiles add column if not exists training jsonb default '{}'::jsonb not null;
alter table public.profiles drop constraint if exists profiles_training_check,
  add constraint profiles_training_check check (jsonb_typeof(training) = 'object' and octet_length(training::text) <= 8192);

create or replace function public.save_athlete(p_training jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if jsonb_typeof(p_training) is distinct from 'object' or octet_length(p_training::text) > 8192 then
    raise exception 'Invalid training profile' using errcode = 'PT422';
  end if;
  insert into public.profiles as p (user_id, training) values (uid, p_training)
    on conflict (user_id) do update set training = excluded.training, updated_at = now();
  return p_training;
end;
$$;
revoke all on function public.save_athlete(jsonb) from public, anon, authenticated;
grant execute on function public.save_athlete(jsonb) to authenticated;

-- ---------------------------------------------------------------- everyday activity
-- One row per local day. `readings` keeps what each source said; the columns are the answer.
-- Two phones carried together count the same steps, so sources are compared and never added.
create table if not exists public.activity_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  steps integer, distance_m integer, floors integer, active_minutes smallint, vigorous_minutes smallint,
  sleep_minutes smallint, resting_hr smallint, hrv_ms real,
  hours integer[],
  readings jsonb default '{}'::jsonb not null,
  updated_at timestamptz default now() not null,
  primary key (user_id, day)
);
-- Walks and runs found in the step data, and workouts other apps recorded.
create table if not exists public.activity_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (char_length(id) between 1 and 100),
  kind text not null check (kind ~ '^[a-z_]{2,30}$'),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  steps integer check (steps between 0 and 200000),
  distance_m integer check (distance_m between 0 and 1000000),
  source text not null check (char_length(source) between 1 and 60),
  primary key (user_id, id),
  check (ended_at > started_at and ended_at <= started_at + interval '2 days')
);
create index if not exists activity_sessions_user_start_idx on public.activity_sessions (user_id, started_at);
-- A phone's own credential. All it can do is add activity, so it is safe to keep in the background job.
create table if not exists public.activity_devices (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  token_hash bytea not null unique,
  created_at timestamptz default now() not null,
  last_seen_at timestamptz,
  window_started_at timestamptz default now() not null,
  window_calls integer default 0 not null
);
create index if not exists activity_devices_user_id_idx on public.activity_devices (user_id);

-- ---------------------------------------------------------------- how the day feels
create table if not exists public.check_ins (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  sleep_hours numeric(3,1) check (sleep_hours between 0 and 24),
  sleep_quality smallint check (sleep_quality between 1 and 5),
  energy smallint check (energy between 1 and 5),
  stress smallint check (stress between 1 and 5),
  soreness smallint check (soreness between 1 and 5),
  -- Muscle id to 1-5, and joint code to 1-5.
  sore jsonb default '{}'::jsonb not null check (jsonb_typeof(sore) = 'object' and octet_length(sore::text) <= 1000),
  pain jsonb default '{}'::jsonb not null check (jsonb_typeof(pain) = 'object' and octet_length(pain::text) <= 1000),
  note text check (char_length(note) <= 1000),
  updated_at timestamptz default now() not null,
  primary key (user_id, day)
);

-- ---------------------------------------------------------------- periodization
-- The routine stays as it is. A block says how each week bends it.
create table if not exists public.training_blocks (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  routine_id uuid references public.routines(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  goal text not null check (goal ~ '^[a-z]{2,20}$'),
  model text not null check (model ~ '^[a-z]{2,20}$'),
  starts_on date not null,
  weeks jsonb not null check (jsonb_typeof(weeks) = 'array' and jsonb_array_length(weeks) between 1 and 52 and octet_length(weeks::text) <= 65536),
  settings jsonb default '{}'::jsonb not null check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 16384),
  status text default 'active' not null check (status in ('active', 'done', 'stopped')),
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create index if not exists training_blocks_routine_id_idx on public.training_blocks (routine_id);
create index if not exists training_blocks_user_start_idx on public.training_blocks (user_id, starts_on);
create unique index if not exists training_blocks_one_active_idx on public.training_blocks (user_id) where (status = 'active');

alter table public.activity_days enable row level security;
alter table public.activity_sessions enable row level security;
alter table public.activity_devices enable row level security;
alter table public.check_ins enable row level security;
alter table public.training_blocks enable row level security;
revoke all on public.activity_days, public.activity_sessions, public.activity_devices, public.check_ins, public.training_blocks from public, anon, authenticated;
grant all on public.activity_days, public.activity_sessions, public.activity_devices, public.check_ins, public.training_blocks to service_role;
-- Writes go through the functions below, which check and merge.
grant select, delete on public.activity_days, public.activity_sessions, public.check_ins, public.training_blocks to authenticated;
grant select (id, user_id, name, created_at, last_seen_at), delete on public.activity_devices to authenticated;
do $$
declare t text;
begin
  foreach t in array array['activity_days', 'activity_sessions', 'activity_devices', 'check_ins', 'training_blocks'] loop
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_own', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
  end loop;
end;
$$;

/* A number inside a sane range, or nothing. A broken sensor must not poison a day. */
create or replace function public.sane(p_value jsonb, p_min numeric, p_max numeric)
returns numeric language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_value) = 'number' and p_value::text::numeric between p_min and p_max then p_value::text::numeric end
$$;
revoke all on function public.sane(jsonb, numeric, numeric) from public, anon, authenticated;

create or replace function public.merge_activity(p_user uuid, p_source text, p_days jsonb, p_sessions jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  clean jsonb;
  target date;
  row_was public.activity_days;
  row_now public.activity_days;
  goal int;
  saved int := 0;
begin
  if p_source !~ '^[a-z0-9-]{1,40}$' or jsonb_typeof(coalesce(p_days, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_sessions, '[]'::jsonb)) <> 'array'
    or jsonb_array_length(coalesce(p_days, '[]'::jsonb)) > 400 or jsonb_array_length(coalesce(p_sessions, '[]'::jsonb)) > 500 then
    raise exception 'Invalid activity' using errcode = 'PT422';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_user::text), -2);
  select public.sane(p.training->'step_goal', 500, 100000)::int into goal from public.profiles p where p.user_id = p_user;

  for item in select value from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) loop
    if coalesce(item->>'day', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid day' using errcode = 'PT422'; end if;
    target := (item->>'day')::date;
    if target < date '2000-01-01' or target > current_date + 1 then raise exception 'Invalid day' using errcode = 'PT422'; end if;
    clean := jsonb_strip_nulls(jsonb_build_object(
      'steps', round(public.sane(item->'steps', 0, 200000)), 'distance_m', round(public.sane(item->'distance_m', 0, 1000000)), 'floors', round(public.sane(item->'floors', 0, 2000)),
      'active_minutes', round(public.sane(item->'active_minutes', 0, 1440)), 'vigorous_minutes', round(public.sane(item->'vigorous_minutes', 0, 1440)),
      'sleep_minutes', round(public.sane(item->'sleep_minutes', 0, 1440)), 'resting_hr', round(public.sane(item->'resting_hr', 25, 150)), 'hrv_ms', round(public.sane(item->'hrv_ms', 1, 400), 1),
      'hours', case when jsonb_typeof(item->'hours') = 'array' and jsonb_array_length(item->'hours') = 24
        and not exists (select 1 from jsonb_array_elements(item->'hours') h where public.sane(h, 0, 60000) is null)
        then (select jsonb_agg(round(public.sane(h, 0, 60000)) order by n) from jsonb_array_elements(item->'hours') with ordinality x(h, n)) end));
    select * into row_was from public.activity_days d where d.user_id = p_user and d.day = target;
    -- A source that has nothing more to say about a day is taken out of it.
    if clean = '{}'::jsonb and row_was.day is null then continue; end if;
    insert into public.activity_days as d (user_id, day, readings) values (p_user, target, case when clean = '{}'::jsonb then clean else jsonb_build_object(p_source, clean) end)
      on conflict (user_id, day) do update set
        readings = case when clean = '{}'::jsonb then d.readings - p_source
          -- What a person typed is kept field by field; a device sends its whole day each time.
          when p_source = 'manual' then d.readings || jsonb_build_object('manual', coalesce(d.readings->'manual', '{}'::jsonb) || clean)
          else d.readings || jsonb_build_object(p_source, clean) end, updated_at = now();
    update public.activity_days d set
        steps = r.steps, distance_m = r.distance_m, floors = r.floors, active_minutes = r.active_minutes, vigorous_minutes = r.vigorous_minutes,
        sleep_minutes = r.sleep_minutes, resting_hr = r.resting_hr, hrv_ms = r.hrv_ms, hours = r.hours
      from (select
          coalesce(max((v->>'steps')::int) filter (where k = 'manual'), max((v->>'steps')::int)) steps,
          coalesce(max((v->>'distance_m')::int) filter (where k = 'manual'), max((v->>'distance_m')::int)) distance_m,
          coalesce(max((v->>'floors')::int) filter (where k = 'manual'), max((v->>'floors')::int)) floors,
          coalesce(max((v->>'active_minutes')::int) filter (where k = 'manual'), max((v->>'active_minutes')::int)) active_minutes,
          coalesce(max((v->>'vigorous_minutes')::int) filter (where k = 'manual'), max((v->>'vigorous_minutes')::int)) vigorous_minutes,
          coalesce(max((v->>'sleep_minutes')::int) filter (where k = 'manual'), max((v->>'sleep_minutes')::int)) sleep_minutes,
          coalesce(max((v->>'resting_hr')::int) filter (where k = 'manual'), min((v->>'resting_hr')::int)) resting_hr,
          coalesce(max((v->>'hrv_ms')::real) filter (where k = 'manual'), max((v->>'hrv_ms')::real)) hrv_ms,
          (select array(select h::int from jsonb_array_elements_text(b.value->'hours') h) from public.activity_days y, jsonb_each(y.readings) b
            where y.user_id = p_user and y.day = target and b.value ? 'hours' order by (b.value->>'steps')::int desc nulls last limit 1) hours
        from public.activity_days z, jsonb_each(z.readings) e(k, v) where z.user_id = p_user and z.day = target) r
      where d.user_id = p_user and d.day = target returning * into row_now;
    if row_now.readings = '{}'::jsonb then
      delete from public.activity_days d where d.user_id = p_user and d.day = target;
    elsif goal is not null and row_now.steps >= goal and coalesce(row_was.steps, 0) < goal and target >= current_date - 1 then
      perform public.emit_api_event(p_user, 'activity.goal_reached', jsonb_build_object('date', target, 'steps', row_now.steps, 'goal', goal), true);
    end if;
    saved := saved + 1;
  end loop;

  insert into public.activity_sessions as s (user_id, id, kind, started_at, ended_at, steps, distance_m, source)
    select distinct on (x->>'id') p_user, x->>'id', x->>'kind', (x->>'started_at')::timestamptz, (x->>'ended_at')::timestamptz,
        round(public.sane(x->'steps', 0, 200000))::int, round(public.sane(x->'distance_m', 0, 1000000))::int, left(coalesce(nullif(btrim(x->>'source'), ''), p_source), 60)
      from jsonb_array_elements(coalesce(p_sessions, '[]'::jsonb)) x where (x->>'started_at')::timestamptz <= now() + interval '1 day' order by x->>'id'
    on conflict (user_id, id) do update set kind = excluded.kind, started_at = excluded.started_at, ended_at = excluded.ended_at,
      steps = excluded.steps, distance_m = excluded.distance_m, source = excluded.source;
  return saved;
end;
$$;
revoke all on function public.merge_activity(uuid, text, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.save_activity(p_source text, p_days jsonb, p_sessions jsonb default '[]'::jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  return public.merge_activity(auth.uid(), p_source, p_days, p_sessions);
end;
$$;
revoke all on function public.save_activity(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_activity(text, jsonb, jsonb) to authenticated;

create or replace function public.add_activity_device(p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  token text := 'ld_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  made uuid;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  -- A reinstalled app registers again. Keep the list to phones that are still in use.
  delete from public.activity_devices d where d.user_id = uid and d.id in (
    select x.id from public.activity_devices x where x.user_id = uid order by coalesce(x.last_seen_at, x.created_at) desc offset 9);
  insert into public.activity_devices (user_id, name, token_hash) values (uid, left(coalesce(nullif(btrim(p_name), ''), 'Phone'), 60), sha256(convert_to(token, 'UTF8')))
    returning id into made;
  return jsonb_build_object('id', made, 'token', token);
end;
$$;
revoke all on function public.add_activity_device(text) from public, anon, authenticated;
grant execute on function public.add_activity_device(text) to authenticated;

-- The background job has no session to refresh, so it signs in with its own token.
create or replace function public.push_activity(p_token text, p_days jsonb, p_sessions jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  device public.activity_devices;
begin
  update public.activity_devices d set last_seen_at = now(),
      window_calls = case when d.window_started_at < now() - interval '1 hour' then 1 else d.window_calls + 1 end,
      window_started_at = case when d.window_started_at < now() - interval '1 hour' then now() else d.window_started_at end
    where d.token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) returning * into device;
  if not found then raise exception 'This phone is no longer connected' using errcode = 'PT401'; end if;
  if device.window_calls > 60 then raise exception 'Too many requests' using errcode = 'PT429'; end if;
  return jsonb_build_object('saved', public.merge_activity(device.user_id, device.id::text, p_days, p_sessions));
end;
$$;
revoke all on function public.push_activity(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.push_activity(text, jsonb, jsonb) to anon, authenticated;

create or replace function public.write_check_in(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  held public.check_ins;
  saved public.check_ins;
begin
  if (a->>'day')::date > current_date + 1 or (a->>'day')::date < date '2000-01-01' then raise exception 'Invalid day' using errcode = 'PT422'; end if;
  select * into held from public.check_ins c where c.user_id = p_user and c.day = (a->>'day')::date for update;
  if not found then held.sore := '{}'; held.pain := '{}'; end if;
  held := jsonb_populate_record(held, a - array['user_id', 'updated_at']);
  insert into public.check_ins as c (user_id, day, sleep_hours, sleep_quality, energy, stress, soreness, sore, pain, note)
    values (p_user, held.day, held.sleep_hours, held.sleep_quality, held.energy, held.stress, held.soreness, coalesce(held.sore, '{}'), coalesce(held.pain, '{}'), nullif(btrim(held.note), ''))
    on conflict (user_id, day) do update set sleep_hours = excluded.sleep_hours, sleep_quality = excluded.sleep_quality, energy = excluded.energy,
      stress = excluded.stress, soreness = excluded.soreness, sore = excluded.sore, pain = excluded.pain, note = excluded.note, updated_at = now()
    returning * into saved;
  return to_jsonb(saved) - 'user_id';
exception when check_violation then raise exception 'A value is outside the allowed range' using errcode = 'PT422';
end;
$$;
revoke all on function public.write_check_in(uuid, jsonb) from public, anon, authenticated;

create or replace function public.save_check_in(p_entry jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  return public.write_check_in(auth.uid(), p_entry);
end;
$$;
revoke all on function public.save_check_in(jsonb) from public, anon, authenticated;
grant execute on function public.save_check_in(jsonb) to authenticated;

create or replace function public.write_training_block(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  held public.training_blocks;
begin
  if a->>'id' is not null then
    select * into held from public.training_blocks b where b.id = (a->>'id')::uuid and b.user_id = p_user for update;
    if not found then
      if exists (select 1 from public.training_blocks b where b.id = (a->>'id')::uuid) then raise exception 'Block not found' using errcode = 'PT404'; end if;
      held := null;
    end if;
  end if;
  if held.id is null then
    held.id := coalesce((a->>'id')::uuid, gen_random_uuid()); held.settings := '{}'; held.status := 'active'; held.created_at := now();
  end if;
  held := jsonb_populate_record(held, a - array['id', 'user_id', 'created_at', 'updated_at']);
  if held.routine_id is not null and not exists (select 1 from public.routines r where r.id = held.routine_id and (r.user_id = p_user
      or exists (select 1 from public.routine_bookmarks k where k.user_id = p_user and k.routine_id = r.id))) then
    raise exception 'Routine not found' using errcode = 'PT404';
  end if;
  -- Following a new block ends the one before it.
  if held.status = 'active' then
    update public.training_blocks b set status = 'stopped', updated_at = now() where b.user_id = p_user and b.status = 'active' and b.id <> held.id;
  end if;
  insert into public.training_blocks as b (id, user_id, routine_id, name, goal, model, starts_on, weeks, settings, status, created_at)
    values (held.id, p_user, held.routine_id, btrim(held.name), held.goal, held.model, held.starts_on, held.weeks, held.settings, held.status, held.created_at)
    on conflict (id) do update set routine_id = excluded.routine_id, name = excluded.name, goal = excluded.goal, model = excluded.model,
      starts_on = excluded.starts_on, weeks = excluded.weeks, settings = excluded.settings, status = excluded.status, updated_at = now()
    returning * into held;
  return to_jsonb(held) - 'user_id';
exception when check_violation or not_null_violation then raise exception 'The block is not valid' using errcode = 'PT422';
end;
$$;
revoke all on function public.write_training_block(uuid, jsonb) from public, anon, authenticated;

create or replace function public.save_training_block(p_block jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  return public.write_training_block(auth.uid(), p_block);
end;
$$;
revoke all on function public.save_training_block(jsonb) from public, anon, authenticated;
grant execute on function public.save_training_block(jsonb) to authenticated;

-- ---------------------------------------------------------------- the same, for the API
create or replace function public.api_training(p_user uuid, p_action text, a jsonb, p_rows integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  out jsonb;
  forward boolean := coalesce((a->>'ascending')::boolean, false);
  gone text;
begin
  case p_action
  when 'activity' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.day end, x.day desc), '[]'::jsonb) into out from (
      select d.day, to_jsonb(d) - 'user_id' r from public.activity_days d where d.user_id = p_user
        and (a->>'from' is null or d.day >= (a->>'from')::date) and (a->>'to' is null or d.day <= (a->>'to')::date)
        and (a->>'after' is null or case when forward then d.day > (a->>'after')::date else d.day < (a->>'after')::date end)
      order by case when forward then d.day end, d.day desc limit p_rows) x;
  when 'activity_sessions' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.started_at end, x.started_at desc), '[]'::jsonb) into out from (
      select s.started_at, to_jsonb(s) - 'user_id' r from public.activity_sessions s where s.user_id = p_user
        and (a->>'from' is null or s.started_at >= (a->>'from')::timestamptz) and (a->>'to' is null or s.started_at < (a->>'to')::timestamptz)
        and (a->>'after' is null or case when forward then s.started_at > (a->>'after')::timestamptz else s.started_at < (a->>'after')::timestamptz end)
      order by case when forward then s.started_at end, s.started_at desc limit p_rows) x;
  when 'activity_devices' then
    select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'created_at', d.created_at, 'last_seen_at', d.last_seen_at) order by d.created_at), '[]'::jsonb)
      into out from public.activity_devices d where d.user_id = p_user;
  when 'check_ins' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.day end, x.day desc), '[]'::jsonb) into out from (
      select c.day, to_jsonb(c) - 'user_id' r from public.check_ins c where c.user_id = p_user
        and (a->>'from' is null or c.day >= (a->>'from')::date) and (a->>'to' is null or c.day <= (a->>'to')::date)
        and (a->>'after' is null or case when forward then c.day > (a->>'after')::date else c.day < (a->>'after')::date end)
      order by case when forward then c.day end, c.day desc limit p_rows) x;
  when 'blocks' then
    select coalesce(jsonb_agg(to_jsonb(b) - 'user_id' order by b.status = 'active' desc, b.starts_on desc, b.created_at desc), '[]'::jsonb) into out
      from public.training_blocks b where b.user_id = p_user and (a->>'status' is null or b.status = a->>'status');
  when 'save_athlete' then out := public.save_athlete(a->'training');
  when 'save_activity' then out := jsonb_build_object('saved', public.merge_activity(p_user, coalesce(a->>'source', 'manual'), a->'days', a->'sessions'));
  when 'delete_activity' then
    delete from public.activity_days d where d.user_id = p_user and d.day = (a->>'day')::date returning d.day::text into gone;
    if gone is null then raise exception 'No activity on %', a->>'day' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'delete_activity_session' then
    delete from public.activity_sessions s where s.user_id = p_user and s.id = a->>'id' returning s.id into gone;
    if gone is null then raise exception 'Activity not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'delete_activity_device' then
    delete from public.activity_devices d where d.user_id = p_user and d.id = (a->>'id')::uuid returning d.id::text into gone;
    if gone is null then raise exception 'Phone not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'save_check_in' then out := public.write_check_in(p_user, a);
  when 'delete_check_in' then
    delete from public.check_ins c where c.user_id = p_user and c.day = (a->>'day')::date returning c.day::text into gone;
    if gone is null then raise exception 'No check-in on %', a->>'day' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'save_block' then out := public.write_training_block(p_user, a);
  when 'delete_block' then
    delete from public.training_blocks b where b.user_id = p_user and b.id = (a->>'id')::uuid returning b.id::text into gone;
    if gone is null then raise exception 'Block not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  else raise exception 'Unknown action' using errcode = 'PT404';
  end case;
  return out;
end;
$$;
revoke all on function public.api_training(uuid, text, jsonb, integer) from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- -----------------------------------------------------------------------------
-- Several sessions a day (same text as migrations/20261231000000_sessions_and_discipline.sql)
-- -----------------------------------------------------------------------------
-- Several sessions a day, planned start times, nights and phone use, and small saved states.
begin;

create or replace function public.app_schema_version()
returns integer language sql immutable set search_path = '' as $$ select 20261231 $$;

-- ---------------------------------------------------------------- what is planned, and when
-- The routine still says which workout a day has. A row here gives that workout a start time,
-- adds another session beside it (a run, a second workout), or changes one single day.
create table if not exists public.planned_sessions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Null follows the person, whatever routine is active.
  routine_id uuid references public.routines(id) on delete cascade,
  days smallint[] check (days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[] and cardinality(days) between 1 and 7),
  cycle_slots smallint[] check (cardinality(cycle_slots) between 1 and 28 and 0 <= all (cycle_slots) and 28 > all (cycle_slots)),
  on_date date,
  -- True: this is about the routine's own workout of that day, not one more session.
  main boolean default false not null,
  -- Changes this other plan on one date: another time, or off.
  replaces uuid references public.planned_sessions(id) on delete cascade,
  template_id uuid references public.templates(id) on delete cascade,
  activity text check (activity ~ '^[a-z_]{2,30}$'),
  name text check (char_length(btrim(name)) between 1 and 60),
  start_minute smallint check (start_minute between 0 and 1439),
  minutes smallint check (minutes between 1 and 1440),
  distance_m integer check (distance_m between 1 and 1000000),
  grace_minutes smallint check (grace_minutes between 0 and 240),
  -- Called off for these days.
  off boolean default false not null,
  note text check (char_length(note) <= 500),
  starts_on date, ends_on date,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  check (num_nonnulls(days, cycle_slots, on_date) = 1),
  check (main or template_id is not null or activity is not null or (replaces is not null and on_date is not null))
);
create index if not exists planned_sessions_user_id_idx on public.planned_sessions (user_id, on_date);
create index if not exists planned_sessions_routine_id_idx on public.planned_sessions (routine_id);
create index if not exists planned_sessions_replaces_idx on public.planned_sessions (replaces);
create index if not exists planned_sessions_template_id_idx on public.planned_sessions (template_id);

-- Unfinished work that is neither a workout nor a setting, such as a routine still being written.
create table if not exists public.user_state (
  user_id uuid default auth.uid() not null references auth.users(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9:-]{1,60}$'),
  value jsonb not null check (octet_length(value::text) <= 262144),
  updated_at timestamptz default now() not null,
  primary key (user_id, key)
);

alter table public.planned_sessions enable row level security;
alter table public.user_state enable row level security;
revoke all on public.planned_sessions, public.user_state from public, anon, authenticated;
grant all on public.planned_sessions, public.user_state to service_role;
grant select, delete on public.planned_sessions to authenticated;
grant select, insert, update, delete on public.user_state to authenticated;
drop policy if exists planned_sessions_select_own on public.planned_sessions;
drop policy if exists planned_sessions_delete_own on public.planned_sessions;
drop policy if exists user_state_own on public.user_state;
create policy planned_sessions_select_own on public.planned_sessions for select to authenticated using (user_id = (select auth.uid()));
create policy planned_sessions_delete_own on public.planned_sessions for delete to authenticated using (user_id = (select auth.uid()));
create policy user_state_own on public.user_state to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.write_plan(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  held public.planned_sessions;
begin
  if a->>'id' is not null then
    select * into held from public.planned_sessions p where p.id = (a->>'id')::uuid and p.user_id = p_user for update;
    if not found and exists (select 1 from public.planned_sessions p where p.id = (a->>'id')::uuid) then
      raise exception 'Planned session not found' using errcode = 'PT404';
    end if;
  end if;
  if held.id is null then
    if (select count(*) from public.planned_sessions p where p.user_id = p_user and (p.on_date is null or p.on_date >= current_date - 1)) >= 200 then
      raise exception 'The limit is 200 planned sessions' using errcode = 'PT422';
    end if;
    held.id := coalesce((a->>'id')::uuid, gen_random_uuid()); held.main := false; held.off := false; held.created_at := now();
  end if;
  -- One kind of day at a time: naming weekdays drops the single date, and so on.
  if a->>'days' is not null then held.cycle_slots := null; held.on_date := null;
  elsif a->>'cycle_slots' is not null then held.days := null; held.on_date := null;
  elsif a->>'on_date' is not null then held.days := null; held.cycle_slots := null; end if;
  held := jsonb_populate_record(held, a - array['id', 'user_id', 'created_at', 'updated_at']);
  if held.routine_id is not null and not exists (select 1 from public.routines r where r.id = held.routine_id and (r.user_id = p_user
      or exists (select 1 from public.routine_bookmarks k where k.user_id = p_user and k.routine_id = r.id))) then
    raise exception 'Routine not found' using errcode = 'PT404';
  end if;
  if held.template_id is not null and not exists (select 1 from public.templates t join public.routines r on r.id = t.routine_id where t.id = held.template_id
      and (r.user_id = p_user or exists (select 1 from public.routine_bookmarks k where k.user_id = p_user and k.routine_id = r.id))) then
    raise exception 'Workout not found' using errcode = 'PT404';
  end if;
  if held.replaces is not null and not exists (select 1 from public.planned_sessions p where p.id = held.replaces and p.user_id = p_user and p.id <> held.id and not p.main) then
    raise exception 'Planned session not found' using errcode = 'PT404';
  end if;
  -- One answer per day for the routine's own workout, and for each plan changed on a date. The newest replaces the last.
  if held.on_date is not null then
    delete from public.planned_sessions p where p.user_id = p_user and p.on_date = held.on_date and p.id <> held.id and ((held.main and p.main) or p.replaces = held.replaces);
  end if;
  insert into public.planned_sessions as p (id, user_id, routine_id, days, cycle_slots, on_date, main, replaces, template_id, activity, name, start_minute, minutes,
      distance_m, grace_minutes, off, note, starts_on, ends_on, created_at)
    values (held.id, p_user, held.routine_id, held.days, held.cycle_slots, held.on_date, coalesce(held.main, false), held.replaces, held.template_id, held.activity, nullif(btrim(held.name), ''),
      held.start_minute, held.minutes, held.distance_m, held.grace_minutes, coalesce(held.off, false), nullif(btrim(held.note), ''), held.starts_on, held.ends_on, held.created_at)
    on conflict (id) do update set routine_id = excluded.routine_id, days = excluded.days, cycle_slots = excluded.cycle_slots, on_date = excluded.on_date,
      main = excluded.main, replaces = excluded.replaces, template_id = excluded.template_id, activity = excluded.activity, name = excluded.name, start_minute = excluded.start_minute,
      minutes = excluded.minutes, distance_m = excluded.distance_m, grace_minutes = excluded.grace_minutes, off = excluded.off, note = excluded.note,
      starts_on = excluded.starts_on, ends_on = excluded.ends_on, updated_at = now()
    returning * into held;
  return to_jsonb(held) - 'user_id';
exception when check_violation then raise exception 'The planned session is not valid. Give it one kind of day and a workout or an activity' using errcode = 'PT422';
end;
$$;
revoke all on function public.write_plan(uuid, jsonb) from public, anon, authenticated;

create or replace function public.save_plan(p_plan jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  return public.write_plan(auth.uid(), p_plan);
end;
$$;
revoke all on function public.save_plan(jsonb) from public, anon, authenticated;
grant execute on function public.save_plan(jsonb) to authenticated;

-- ---------------------------------------------------------------- several sessions a day
alter table public.workout_history add column if not exists session_no smallint default 1 not null;
-- Minutes after local midnight. What was planned is kept, so a later change of plan does not rewrite the past.
alter table public.workout_history add column if not exists planned_minute smallint;
alter table public.workout_history add column if not exists started_minute smallint;
alter table public.workout_history add column if not exists plan_id uuid;
-- How hard the whole session was, 1 to 10.
alter table public.workout_history add column if not exists effort smallint;
alter table public.workout_history drop constraint if exists workout_history_pkey, add constraint workout_history_pkey primary key (user_id, workout_date, session_no);
alter table public.workout_history drop constraint if exists workout_history_session_check, add constraint workout_history_session_check check (session_no between 1 and 9
  and planned_minute between 0 and 1439 and started_minute between 0 and 1439 and effort between 1 and 10);
alter table public.workout_history drop constraint if exists workout_history_plan_id_fkey,
  add constraint workout_history_plan_id_fkey foreign key (plan_id) references public.planned_sessions(id) on delete set null;
create index if not exists workout_history_plan_id_idx on public.workout_history (plan_id) where plan_id is not null;
alter table public.workout_cancellations add column if not exists session_no smallint default 1 not null;
alter table public.workout_cancellations drop constraint if exists workout_cancellations_pkey, add constraint workout_cancellations_pkey primary key (user_id, workout_date, session_no);

create or replace function public.next_session(p_user uuid, p_day date)
returns integer language plpgsql stable set search_path = '' as $$
declare
  slot int;
begin
  select min(n) into slot from generate_series(1, 9) n
    where not exists (select 1 from public.workout_history w where w.user_id = p_user and w.workout_date = p_day and w.session_no = n);
  if slot is null then raise exception 'A day can hold 9 sessions' using errcode = 'PT422'; end if;
  return slot;
end;
$$;
revoke all on function public.next_session(uuid, date) from public, anon, authenticated;

-- Effort and times of a session, after the fact.
create or replace function public.rate_workout(p_workout_date date, p_session integer, p_details jsonb)
returns public.workout_history language plpgsql security definer set search_path = '' as $$
declare
  log public.workout_history;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  update public.workout_history w set
      effort = case when p_details ? 'effort' then public.sane(p_details->'effort', 1, 10) else w.effort end,
      started_minute = case when p_details ? 'started_minute' then public.sane(p_details->'started_minute', 0, 1439) else w.started_minute end,
      planned_minute = case when p_details ? 'planned_minute' then public.sane(p_details->'planned_minute', 0, 1439) else w.planned_minute end
    where w.user_id = auth.uid() and w.workout_date = p_workout_date and w.session_no = p_session and w.workout_status <> 3 returning * into log;
  if not found then raise exception 'No workout on this day' using errcode = 'PT404'; end if;
  return log;
end;
$$;
revoke all on function public.rate_workout(date, integer, jsonb) from public, anon, authenticated;
grant execute on function public.rate_workout(date, integer, jsonb) to authenticated;

-- ---------------------------------------------------------------- nights, phone use, tags and larger settings
alter table public.profiles drop constraint if exists profiles_training_check,
  add constraint profiles_training_check check (jsonb_typeof(training) = 'object' and octet_length(training::text) <= 32768);
-- Night: minutes from midnight of the day someone woke up, so 23:30 the evening before is -30.
alter table public.activity_days add column if not exists night jsonb;
alter table public.activity_days add column if not exists phone jsonb;
alter table public.check_ins add column if not exists tags text[] default '{}'::text[] not null;
alter table public.check_ins add column if not exists bed_minute smallint;
alter table public.check_ins add column if not exists wake_minute smallint;
alter table public.check_ins drop constraint if exists check_ins_night_check, add constraint check_ins_night_check
  check (cardinality(tags) <= 12 and array_to_string(tags, ',') ~ '^[a-z0-9 _,-]{0,250}$' and bed_minute between -720 and 1439 and wake_minute between 0 and 1439);

create or replace function public.clean_night(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'object' and public.sane(p->'from', -1080, 1439) is not null and public.sane(p->'to', -720, 2160) > public.sane(p->'from', -1080, 1439)
      and public.sane(p->'to', -720, 2160) - public.sane(p->'from', -1080, 1439) between 30 and 1200
    then jsonb_strip_nulls(jsonb_build_object('from', round(public.sane(p->'from', -1080, 1439)), 'to', round(public.sane(p->'to', -720, 2160)),
      'awake', round(public.sane(p->'awake', 0, 600)), 'wakings', round(public.sane(p->'wakings', 0, 60)), 'sure', round(public.sane(p->'sure', 0, 1), 2),
      'kind', case when p->>'kind' in ('typed', 'measured', 'guess') then p->>'kind' else 'measured' end)) end
$$;
revoke all on function public.clean_night(jsonb) from public, anon, authenticated;
create or replace function public.clean_phone(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select nullif(jsonb_strip_nulls(jsonb_build_object('screen', round(public.sane(p->'screen', 0, 1440)), 'pickups', round(public.sane(p->'pickups', 0, 5000)),
    'late', round(public.sane(p->'late', 0, 600)))), '{}'::jsonb)
$$;
revoke all on function public.clean_phone(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- the functions that knew one workout a day

drop function public.logged_working_sets(uuid);
create or replace function public.logged_working_sets(p_user uuid)
returns table (exercise_id uuid, workout_date date, session_no smallint, weight real, reps integer, seconds integer, distance real, catalog_key text)
language sql stable set search_path = '' as $$
  select (e->>'exercise_id')::uuid, w.workout_date, w.session_no,
    case when s->>'weight' ~ '^[0-9]{1,4}(\.[0-9]+)?$' then (s->>'weight')::real else 0 end,
    case when s->>'reps_completed' ~ '^[0-9]{1,3}$' then (s->>'reps_completed')::int end,
    case when s->>'seconds_completed' ~ '^[0-9]{1,6}$' then (s->>'seconds_completed')::int end,
    case when s->>'distance' ~ '^[0-9]{1,7}(\.[0-9]+)?$' then (s->>'distance')::real end,
    nullif(e->>'catalog_key', '')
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

create or replace function public.rebuild_personal_bests(p_user uuid, p_ids uuid[] default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.exercise_personal_bests b
    where b.user_id = p_user and (p_ids is null or b.exercise_id = any(p_ids));
  insert into public.exercise_personal_bests as b
    (exercise_id, user_id, best_weight, best_reps, best_e1rm, best_seconds, best_distance, achieved_on, updated_at)
  select t.exercise_id, p_user, t.weight, t.reps, t.e1rm, t.seconds, t.distance, t.achieved_on, now()
  from (
    select distinct on (l.exercise_id) l.exercise_id, l.weight, coalesce(l.reps, 0)::smallint reps,
      case when lift.assisted then 0 else max(public.estimated_1rm(l.weight, l.reps)) over (partition by l.exercise_id) end e1rm,
      coalesce(max(l.seconds) over (partition by l.exercise_id), 0) seconds,
      coalesce(max(l.distance) over (partition by l.exercise_id), 0) distance,
      l.workout_date achieved_on
    from public.logged_working_sets(p_user) l
    join (select x.id, x.catalog_key, public.is_assisted(x.catalog_key) assisted from public.exercises x) lift on lift.id = l.exercise_id
    where (coalesce(l.reps, 0) > 0 or coalesce(l.seconds, 0) > 0)
      and (p_ids is null or l.exercise_id = any(p_ids))
      and public.is_assisted(coalesce(l.catalog_key, lift.catalog_key)) = lift.assisted
    order by l.exercise_id, case when lift.assisted then -l.weight else l.weight end desc, l.reps desc nulls last, l.workout_date, l.session_no
  ) t
  join public.exercises e on e.id = t.exercise_id
  where e.user_id = p_user or exists (
    select 1 from public.templates tp join public.routine_bookmarks rb on rb.routine_id = tp.routine_id
    where rb.user_id = p_user and t.exercise_id = any(tp.exercise_ids));
end;
$$;

drop function public.cancel_workout_draft(date, bigint);
create or replace function public.cancel_workout_draft(p_workout_date date, p_started_at bigint, p_session integer default 1)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or p_started_at is null or p_started_at <= 0 or p_workout_date is null
    or p_workout_date not between date '2000-01-01' and current_date + 1 or p_session not between 1 and 9 then
    raise exception 'Invalid draft';
  end if;
  -- Serialize even the first write, when there is no history row to lock yet.
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');
  insert into public.workout_cancellations as c (user_id, workout_date, session_no, started_at) values (uid, p_workout_date, p_session, p_started_at)
    on conflict (user_id, workout_date, session_no) do update
    set started_at = greatest(c.started_at, excluded.started_at);
  delete from public.workout_history w where w.user_id = uid and w.workout_date = p_workout_date and w.session_no = p_session
    and w.workout_status = 3 and w.performance_snapshot->>'started_at' = p_started_at::text;
  return found;
end;
$$;
revoke all on function public.cancel_workout_draft(date, bigint, integer) from public, anon, authenticated;
grant execute on function public.cancel_workout_draft(date, bigint, integer) to authenticated;

drop function public.complete_workout_session(date, uuid, text, integer, jsonb, jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.complete_workout_session(p_workout_date date, p_template_id uuid, p_template_name text, p_duration_seconds integer, p_reps jsonb, p_times jsonb, p_exercises jsonb, p_session integer default 1)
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
  easiest real;
  lift_key text;
  assisted boolean;
  plan_weight real;
  ex_top_weight real;
  ex_top_reps int;
  ex_e1rm real;
  ex_seconds int;
  ex_distance real;
  set_distance real;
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
  hold boolean;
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
    where user_id = uid and workout_date = p_workout_date and session_no = p_session for update;
  if found and workout_row.workout_status <> 3 then
    if workout_row.workout_status = 0 and workout_row.workout_snapshot->>'submission' = fingerprint then
      return jsonb_build_object('workout', to_jsonb(workout_row), 'updated_exercises', '[]'::jsonb, 'replayed', true);
    end if;
    raise exception 'This session already has a different log. Refresh before continuing.' using errcode = 'PT409';
  end if;
  session_start := (p_exercises->0->>'session_started_at')::bigint;
  session_note := nullif(left(btrim(coalesce(p_exercises->0->>'session_note', '')), 2000), '');
  if exists (select 1 from public.workout_cancellations c where c.user_id = uid
    and c.workout_date = p_workout_date and c.session_no = p_session and c.started_at >= coalesce(session_start, 0)) then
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
    -- A training block picked today's targets. They must not become the saved ones.
    hold := coalesce((ex->>'hold')::boolean, false);

    -- Validate before any write: accept the caller's own exercises, plus
    -- exercises referenced by the submitted template when that template's
    -- routine is owned or bookmarked by the caller.
    if ex_id is null or ex_id = any(seen_ids) or ex_type is null or ex_type not in ('reps','time')
      or coalesce((ex->>'target_sets')::int,0) not between 1 and 12
      or coalesce((ex->>'set_count')::int,0) not between 0 and 24
      or jsonb_typeof(coalesce(ex->'set_details','{}'::jsonb)) <> 'object'
      or coalesce((ex->>'current_weight')::numeric,0) not between 0 and 500
      or coalesce(ex->>'catalog_key','') !~ '^([a-z0-9-]+([|][a-z]+=[a-z0-9]+)*)?$' or char_length(coalesce(ex->>'catalog_key','')) > 200
      or coalesce((ex->>'increment')::numeric,0) not between 0 and (case when ex_type = 'time' then 1000 else 500 end)
      or (ex_type = 'reps' and (coalesce((ex->>'target_reps')::int,0) not between 1 and 999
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

    -- An older app leaves the variation out, so the saved exercise fills it in.
    lift_key := coalesce(nullif(ex->>'catalog_key', ''), (select e.catalog_key from public.exercises e where e.id = ex_id));
    assisted := public.is_assisted(lift_key);
    select * into best from public.exercise_personal_bests b where b.exercise_id = ex_id and b.user_id = uid;
    -- A first session sets the baseline. Calling it a record would make every one a record.
    has_best := found and not (assisted and ex_type = 'reps' and best.best_reps = 0);
    if not has_best then
      best.best_weight := 0; best.best_reps := 0; best.best_e1rm := 0; best.best_seconds := 0; best.best_distance := 0;
    end if;

    target_sets := (ex->>'target_sets')::int;
    set_count := greatest(target_sets, coalesce((ex->>'set_count')::int, 0));
    target_reps := coalesce((ex->>'target_reps')::int, 0);
    top_reps := greatest(target_reps, coalesce((ex->>'target_reps_max')::int, target_reps));
    target_secs := coalesce((ex->>'target_minutes')::int, 0) * 60 + coalesce((ex->>'target_seconds')::int, 0);
    current_weight := coalesce((ex->>'current_weight')::real, 0);
    -- No help planned yet is not the same as zero help.
    plan_weight := case when assisted then (ex->>'current_weight')::real else current_weight end;
    increment_val := coalesce((ex->>'increment')::real, 0);
    ex_sets := '[]'::jsonb;
    hits := 0; tops := 0; easiest := null; prs := '{}';
    ex_top_weight := case when has_best or not assisted then best.best_weight end; ex_top_reps := best.best_reps;
    ex_e1rm := best.best_e1rm; ex_seconds := best.best_seconds; ex_distance := best.best_distance;

    for s in 0..(set_count - 1) loop
      key := ex_id::text || '-' || s::text;
      detail := coalesce(ex->'set_details'->(s::text), '{}'::jsonb);
      set_type := coalesce(detail->>'type', 'working');
      if set_type not in ('working','warmup','drop','failure') then raise exception 'Invalid set type'; end if;
      set_rir := (detail->>'rir')::int;
      if set_rir is not null and set_rir not between 0 and 10 then raise exception 'Invalid effort'; end if;
      set_weight := coalesce((detail->>'weight')::real, current_weight);
      if set_weight not between 0 and 500 then raise exception 'Invalid set weight'; end if;
      set_distance := nullif((detail->>'distance')::real, 0);
      if set_distance is not null and set_distance not between 0 and 1000000 then raise exception 'Invalid distance'; end if;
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
          if not assisted then total_volume := total_volume + (rep_val * set_weight::numeric); end if;
          total_sets := total_sets + 1;
          if coalesce(not public.outdoes(plan_weight, set_weight, assisted), true) and rep_val >= target_reps then
            hits := hits + 1;
            if rep_val >= top_reps then
              tops := tops + 1;
              if public.outdoes(easiest, set_weight, assisted) or easiest is null then easiest := set_weight; end if;
            end if;
          end if;
          set_e1rm := case when assisted then 0 else public.estimated_1rm(set_weight, rep_val) end;
          if public.outdoes(set_weight, ex_top_weight, assisted) then
            set_prs := set_prs || 'weight'::text;
          elsif set_weight = ex_top_weight and rep_val > ex_top_reps then
            set_prs := set_prs || 'reps'::text;
          end if;
          if set_e1rm > ex_e1rm then set_prs := set_prs || 'e1rm'::text; end if;
          if public.outdoes(set_weight, ex_top_weight, assisted) or (set_weight = ex_top_weight and rep_val > ex_top_reps) then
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
          if set_weight > 0 then set_el := set_el || jsonb_build_object('weight', set_weight); end if;
          if set_distance is not null then set_el := set_el || jsonb_build_object('distance', set_distance); end if;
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
            if not assisted and set_weight > ex_top_weight then
              set_prs := set_prs || 'weight'::text;
              ex_top_weight := set_weight;
            end if;
            if set_distance > ex_distance then
              set_prs := set_prs || 'distance'::text;
              ex_distance := set_distance;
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
    ex_top_weight := coalesce(ex_top_weight, best.best_weight);
    if ex_top_weight <> best.best_weight or ex_top_reps > best.best_reps
      or ex_e1rm > best.best_e1rm or ex_seconds > best.best_seconds or ex_distance > best.best_distance then
      insert into public.exercise_personal_bests as b
        (exercise_id, user_id, best_weight, best_reps, best_e1rm, best_seconds, best_distance, achieved_on, updated_at)
      values (ex_id, uid, ex_top_weight, ex_top_reps, ex_e1rm, ex_seconds, ex_distance, p_workout_date, now())
      on conflict (exercise_id, user_id) do update set
        best_weight = excluded.best_weight, best_reps = excluded.best_reps,
        best_e1rm = excluded.best_e1rm, best_seconds = excluded.best_seconds, best_distance = excluded.best_distance,
        achieved_on = case when excluded.best_weight <> b.best_weight then excluded.achieved_on else b.achieved_on end,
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
    if hold then snap := snap || jsonb_build_object('hold', true); end if;
    if (ex->>'target_rir')::int between 0 and 10 then snap := snap || jsonb_build_object('target_rir', (ex->>'target_rir')::int); end if;
    -- Which variation this was, so history follows the lift and not its name.
    if lift_key is not null then snap := snap || jsonb_build_object('catalog_key', lift_key); end if;
    if nullif(btrim(coalesce(ex->>'setup_label', '')), '') is not null then
      snap := snap || jsonb_build_object('setup_label', left(btrim(ex->>'setup_label'), 40));
    end if;
    if nullif(btrim(coalesce(ex->>'exercise_note', '')), '') is not null then
      snap := snap || jsonb_build_object('note', left(btrim(ex->>'exercise_note'), 500));
    end if;

    if ex_type = 'reps' then
      -- With a rep range, load goes up only once every working set reaches the top of it.
      -- An assisted lift moves the other way: the help goes down.
      next_weight := plan_weight;
      if tops >= target_sets and assisted then
        next_weight := greatest(0, round((least(plan_weight, easiest) - increment_val)::numeric, 2));
      elsif tops >= target_sets then
        next_weight := least(500, round((greatest(current_weight, easiest) + increment_val)::numeric, 2));
      end if;
      -- Never advance a publisher's stored weight while following their routine.
      if hold then
        next_weight := plan_weight;
      elsif is_owned and not use_override then
        update public.exercises
        set current_weight = next_weight
        where id = ex_id
          and user_id = uid;
      elsif is_owned and use_override then
        update public.templates t set exercise_overrides =
          jsonb_set(t.exercise_overrides, array[ex_id::text, 'current_weight'], coalesce(to_jsonb(next_weight), 'null'::jsonb))
        where t.id = p_template_id and t.exercise_overrides ? ex_id::text
          and exists (select 1 from public.routines r where r.id = t.routine_id and r.user_id = uid);
      else
        next_weight := plan_weight;
      end if;
      if not hold then
        updated_exercises := updated_exercises || jsonb_build_array(
          jsonb_build_object('id', ex_id, 'current_weight', next_weight));
      end if;
      snap := snap || jsonb_build_object(
        'target_reps', target_reps,
        'weight_before', ex->'current_weight',
        'weight_after', next_weight);
      if top_reps > target_reps then snap := snap || jsonb_build_object('target_reps_max', top_reps); end if;
      if increment_val <> 0 then snap := snap || jsonb_build_object('increment', increment_val); end if;
    else
      next_secs := target_secs;
      if success and is_owned and not hold then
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
      if current_weight > 0 then snap := snap || jsonb_build_object('weight_before', ex->'current_weight', 'weight_after', ex->'current_weight'); end if;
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
    workout_snapshot,
    session_no,
    planned_minute,
    started_minute,
    plan_id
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
    ) || jsonb_strip_nulls(jsonb_build_object('started_at', session_start)),
    jsonb_strip_nulls(jsonb_build_object('notes', session_note, 'block', case when jsonb_typeof(p_exercises->0->'block') = 'object'
        and octet_length((p_exercises->0->'block')::text) <= 300 then p_exercises->0->'block' end))
      || jsonb_build_object('exercises', snap_exercises, 'submission', fingerprint),
    p_session,
    public.sane(p_exercises->0->'start'->'planned', 0, 1439), public.sane(p_exercises->0->'start'->'at', 0, 1439),
    (select p.id from public.planned_sessions p where p.id = (p_exercises->0->'start'->>'plan_id')::uuid and p.user_id = uid)
  )
  on conflict (user_id, workout_date, session_no) do update set
    template_id = excluded.template_id,
    template_name_snapshot = excluded.template_name_snapshot,
    workout_status = 0,
    is_skipped = false,
    duration_seconds = excluded.duration_seconds,
    is_perfect_day = excluded.is_perfect_day,
    performance_snapshot = excluded.performance_snapshot,
    workout_snapshot = excluded.workout_snapshot,
    planned_minute = coalesce(excluded.planned_minute, public.workout_history.planned_minute),
    started_minute = coalesce(excluded.started_minute, public.workout_history.started_minute),
    plan_id = coalesce(excluded.plan_id, public.workout_history.plan_id)
  returning * into workout_row;

  return jsonb_build_object(
    'workout', to_jsonb(workout_row),
    'updated_exercises', updated_exercises
  );
end;
$function$;
revoke all on function public.complete_workout_session(date, uuid, text, integer, jsonb, jsonb, jsonb, integer) from public, anon, authenticated;
grant execute on function public.complete_workout_session(date, uuid, text, integer, jsonb, jsonb, jsonb, integer) to authenticated;

drop function public.save_workout_progress(date, uuid, text, jsonb);
CREATE OR REPLACE FUNCTION public.save_workout_progress(p_workout_date date, p_template_id uuid, p_template_name text, p_performance_snapshot jsonb, p_session integer default 1)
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

  select * into row from public.workout_history where user_id = uid and workout_date = p_workout_date and session_no = p_session for update;
  if found and row.workout_status <> 3 then return row; end if;
  if exists (select 1 from public.workout_cancellations c
    where c.user_id = uid and c.workout_date = p_workout_date and c.session_no = p_session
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
      and (row.performance_snapshot - array['duration_seconds', 'start']) is distinct from (p_performance_snapshot - array['duration_seconds', 'start']))) then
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
    workout_snapshot,
    session_no,
    planned_minute,
    started_minute,
    plan_id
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
    '{"in_progress": true}'::jsonb,
    p_session,
    public.sane(p_performance_snapshot->'start'->'planned', 0, 1439), public.sane(p_performance_snapshot->'start'->'at', 0, 1439),
    (select p.id from public.planned_sessions p where p.id = (p_performance_snapshot->'start'->>'plan_id')::uuid and p.user_id = uid)
  )
  on conflict (user_id, workout_date, session_no) do update set
    template_id = excluded.template_id,
    template_name_snapshot = excluded.template_name_snapshot,
    workout_status = 3,
    is_skipped = false,
    duration_seconds = null,
    is_perfect_day = false,
    performance_snapshot = excluded.performance_snapshot,
    workout_snapshot = '{"in_progress": true}'::jsonb,
    planned_minute = coalesce(excluded.planned_minute, public.workout_history.planned_minute),
    started_minute = coalesce(excluded.started_minute, public.workout_history.started_minute),
    plan_id = coalesce(excluded.plan_id, public.workout_history.plan_id)
  returning * into row;

  return row;
end;
$function$;
revoke all on function public.save_workout_progress(date, uuid, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.save_workout_progress(date, uuid, text, jsonb, integer) to authenticated;

drop function public.skip_workout_log(date, uuid, text);
CREATE OR REPLACE FUNCTION public.skip_workout_log(p_workout_date date, p_template_id uuid, p_template_name text, p_session integer default 1, p_start jsonb default '{}'::jsonb)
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
  select * into row from public.workout_history where user_id = uid and workout_date = p_workout_date and session_no = p_session for update;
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
    workout_snapshot,
    session_no,
    planned_minute,
    plan_id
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
    '{"skipped": true}'::jsonb,
    p_session,
    public.sane(p_start->'planned', 0, 1439),
    (select p.id from public.planned_sessions p where p.id = (p_start->>'plan_id')::uuid and p.user_id = uid)
  )
  returning * into row;

  return row;
end;
$function$;
revoke all on function public.skip_workout_log(date, uuid, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.skip_workout_log(date, uuid, text, integer, jsonb) to authenticated;

drop function public.delete_workout_log(date);
CREATE OR REPLACE FUNCTION public.delete_workout_log(p_workout_date date, p_session integer default 1)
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
    and workout_date = p_workout_date and session_no = p_session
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
      where w.user_id = uid and w.workout_status = 0 and (w.workout_date, w.session_no) > (p_workout_date, p_session)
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
revoke all on function public.delete_workout_log(date, integer) from public, anon, authenticated;
grant execute on function public.delete_workout_log(date, integer) to authenticated;

drop function public.amend_workout_log(date, jsonb, text);
create or replace function public.amend_workout_log(p_workout_date date, p_exercises jsonb, p_notes text default null, p_session integer default 1)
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
  prior_weight real; prior_reps int; prior_e1rm real; prior_seconds int; prior_distance real; far real; has_prior boolean;
  prs text[]; set_prs text[];
  goal int;
  lift_key text; assisted boolean;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if jsonb_typeof(p_exercises) is distinct from 'object' or pg_column_size(p_exercises) > 262144 then
    raise exception 'Invalid workout payload';
  end if;
  perform pg_advisory_xact_lock(hashtext(uid::text), p_workout_date - date '2000-01-01');
  select * into log from public.workout_history w
    where w.user_id = uid and w.workout_date = p_workout_date and w.session_no = p_session and w.workout_status = 0 for update;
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
    lift_key := coalesce(nullif(ex->>'catalog_key', ''), (select e.catalog_key from public.exercises e where e.id = ex_id));
    assisted := public.is_assisted(lift_key);
    select case when assisted then min(l.weight) else max(l.weight) end, max(public.estimated_1rm(l.weight, l.reps)), max(l.seconds), max(l.distance), count(*) > 0
      into prior_weight, prior_e1rm, prior_seconds, prior_distance, has_prior
      from public.logged_working_sets(uid) l where l.exercise_id = ex_id and (l.workout_date, l.session_no) < (p_workout_date, p_session)
        and (coalesce(l.reps, 0) > 0 or coalesce(l.seconds, 0) > 0)
        and public.is_assisted(coalesce(l.catalog_key, lift_key)) = assisted;
    select max(l.reps) into prior_reps from public.logged_working_sets(uid) l
      where l.exercise_id = ex_id and (l.workout_date, l.session_no) < (p_workout_date, p_session) and l.weight = prior_weight
        and public.is_assisted(coalesce(l.catalog_key, lift_key)) = assisted;
    if not assisted then prior_weight := coalesce(prior_weight, 0); end if; prior_reps := coalesce(prior_reps, 0);
    prior_e1rm := coalesce(prior_e1rm, 0); prior_seconds := coalesce(prior_seconds, 0); prior_distance := coalesce(prior_distance, 0);

    item := '[]'::jsonb; n := 0; hits := 0; prs := '{}';
    for s in select value from jsonb_array_elements(sets) loop
      n := n + 1;
      set_prs := '{}';
      kind := coalesce(s->>'type', 'working');
      effort := (s->>'rir')::int;
      kg := coalesce((s->>'weight')::real, (ex->>'weight_before')::real, 0);
      amount := case when is_reps then (s->>'reps_completed')::int else (s->>'seconds_completed')::int end;
      far := nullif((s->>'distance')::real, 0);
      if kind not in ('working','warmup','drop','failure') or kg not between 0 and 500 or coalesce(far, 0) not between 0 and 1000000
        or coalesce(effort, 0) not between 0 and 10
        or coalesce(amount, 0) not between 0 and (case when is_reps then 999 else 86400 end) then
        raise exception 'Invalid set';
      end if;
      if coalesce(amount, 0) > 0 and kind <> 'warmup' then
        counted := counted + 1;
        if is_reps then
          if not assisted then volume := volume + amount * kg::numeric; end if;
          if amount >= goal and coalesce(not public.outdoes((ex->>'weight_before')::real, kg, assisted), true) then hits := hits + 1; end if;
          if public.outdoes(kg, prior_weight, assisted) then set_prs := set_prs || 'weight'::text;
          elsif kg = prior_weight and amount > prior_reps then set_prs := set_prs || 'reps'::text; end if;
          if not assisted and public.estimated_1rm(kg, amount) > prior_e1rm then set_prs := set_prs || 'e1rm'::text; end if;
          if public.outdoes(kg, prior_weight, assisted) or (kg = prior_weight and amount > prior_reps) then
            prior_weight := kg; prior_reps := amount;
          end if;
          prior_e1rm := greatest(prior_e1rm, public.estimated_1rm(kg, amount));
        else
          if amount >= goal then hits := hits + 1; end if;
          if amount > prior_seconds then set_prs := set_prs || 'time'::text; prior_seconds := amount; end if;
          if not assisted and kg > prior_weight then set_prs := set_prs || 'weight'::text; prior_weight := kg; end if;
          if far > prior_distance then set_prs := set_prs || 'distance'::text; prior_distance := far; end if;
        end if;
      end if;
      if not has_prior then set_prs := '{}'; end if;
      prs := array(select distinct x from unnest(prs || set_prs) x order by x);
      item := item || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'set_number', n,
        'reps_completed', case when is_reps and amount > 0 then amount end,
        'weight', case when amount > 0 and (is_reps or kg > 0) then kg end,
        'distance', case when not is_reps and amount > 0 then far end,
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
  where w.user_id = uid and w.workout_date = p_workout_date and w.session_no = p_session
  returning * into log;
  perform public.rebuild_personal_bests(uid, ids);
  return log;
end;
$$;
revoke all on function public.amend_workout_log(date, jsonb, text, integer) from public, anon, authenticated;
grant execute on function public.amend_workout_log(date, jsonb, text, integer) to authenticated;

create or replace function public.api_put_workout(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  day date := (a->>'date')::date;
  slot int := (a->>'session')::int;
  held public.workout_history;
  saved public.workout_history;
  stale uuid[];
  requests jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text), day - date '2000-01-01');
  if slot is null then
    -- The same request again, then a session this one fills in, then the next free place in the day.
    select w.session_no into slot from public.workout_history w where w.user_id = p_user and w.workout_date = day
      and (coalesce(w.workout_snapshot->'requests', '[]'::jsonb) ? (a->>'request') or w.workout_status = 2
        or (w.workout_status = 1 and (w.template_id is null or w.template_id = (a->>'template_id')::uuid or w.template_name_snapshot = a->>'name'))
        or (w.workout_status = 0 and (a->>'name' is null or w.template_name_snapshot = left(a->>'name', 80)) and not coalesce((a->>'another')::boolean, false)))
      order by coalesce(w.workout_snapshot->'requests', '[]'::jsonb) ? (a->>'request') desc, w.workout_status = 0 desc, w.session_no limit 1;
    slot := coalesce(slot, public.next_session(p_user, day));
  end if;
  select * into held from public.workout_history w where w.user_id = p_user and w.workout_date = day and w.session_no = slot for update;
  if held.workout_status = 0 and coalesce(held.workout_snapshot->'requests', '[]'::jsonb) ? (a->>'request') then
    return jsonb_build_object('workout', to_jsonb(held) - 'user_id', 'replayed', true);
  end if;
  if held.workout_status = 3 then
    raise exception 'This workout is still in progress in the app' using errcode = 'PT409', hint = 'workout_in_progress';
  end if;
  if held.workout_status = 0 and a->>'mode' = 'create' then
    raise exception '% is already logged on %', coalesce(held.template_name_snapshot, 'A workout'), day using errcode = 'PT409', hint = 'workout_exists';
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
      duration_seconds, is_perfect_day, performance_snapshot, workout_snapshot, session_no, planned_minute, started_minute, effort)
    values (p_user, day, (select t.id from public.templates t join public.routines r on r.id = t.routine_id
        where t.id = (a->>'template_id')::uuid and (r.user_id = p_user or exists (
          select 1 from public.routine_bookmarks b where b.user_id = p_user and b.routine_id = r.id))),
      left(a->>'name', 80), 0, false, case when a->>'duration_seconds' is not null then greatest(1, least(86400, (a->>'duration_seconds')::int)) end, false,
      jsonb_strip_nulls(jsonb_build_object('started_at', a->'started_at')),
      jsonb_build_object('exercises', a->'exercises', 'source', 'api') || jsonb_strip_nulls(jsonb_build_object('notes', nullif(left(btrim(a->>'notes'), 2000), ''))),
      slot, public.sane(a->'planned_minute', 0, 1439), public.sane(a->'started_minute', 0, 1439), public.sane(a->'effort', 1, 10))
    on conflict (user_id, workout_date, session_no) do update set template_id = excluded.template_id, template_name_snapshot = excluded.template_name_snapshot,
      workout_status = 0, is_skipped = false, duration_seconds = excluded.duration_seconds,
      performance_snapshot = excluded.performance_snapshot, workout_snapshot = excluded.workout_snapshot,
      planned_minute = case when a ? 'planned_minute' then excluded.planned_minute else w.planned_minute end,
      started_minute = case when a ? 'started_minute' then excluded.started_minute else w.started_minute end,
      effort = case when a ? 'effort' then excluded.effort else w.effort end;
  perform public.amend_workout_log(day, '{}'::jsonb, null, slot);
  if cardinality(stale) > 0 then perform public.rebuild_personal_bests(p_user, stale); end if;
  perform set_config('app.event', case when held.workout_status = 0 then 'workout.updated' else 'workout.completed' end, true);
  update public.workout_history w set workout_snapshot = (w.workout_snapshot - 'amended') || jsonb_build_object('requests', requests)
    where w.user_id = p_user and w.workout_date = day and w.session_no = slot returning * into saved;
  perform set_config('app.event', '', true);
  return jsonb_build_object('workout', to_jsonb(saved) - 'user_id', 'replayed', false);
end;
$$;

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
  slot int;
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
    perform pg_advisory_xact_lock(hashtext(p_user::text), (a->>'date')::date - date '2000-01-01');
    slot := (a->>'session')::int;
    if slot is null then
      select w.session_no into slot from public.workout_history w where w.user_id = p_user and w.workout_date = (a->>'date')::date
        and (a->>'template_id' is null or w.template_id = (a->>'template_id')::uuid) order by w.workout_status = 1, w.session_no limit 1;
      slot := coalesce(slot, public.next_session(p_user, (a->>'date')::date));
    end if;
    if exists (select 1 from public.workout_history w where w.user_id = p_user and w.workout_date = (a->>'date')::date and w.session_no = slot and w.workout_status <> 1) then
      raise exception 'Something is already logged on %', a->>'date' using errcode = 'PT409', hint = 'day_taken';
    end if;
    out := to_jsonb(public.skip_workout_log((a->>'date')::date, (a->>'template_id')::uuid, a->>'name', slot, coalesce(a->'start', '{}'::jsonb))) - 'user_id';

  when 'move_workout' then
    target := (a->>'to')::date;
    -- Always the earlier day first, so two moves cannot wait for each other.
    perform pg_advisory_xact_lock(hashtext(p_user::text), least(target, (a->>'date')::date) - date '2000-01-01');
    perform pg_advisory_xact_lock(hashtext(p_user::text), greatest(target, (a->>'date')::date) - date '2000-01-01');
    select * into log from public.workout_history w where w.user_id = p_user and w.workout_date = (a->>'date')::date and w.session_no = coalesce((a->>'session')::int, 1) and w.workout_status = 0 for update;
    if not found then raise exception 'No finished workout on %', a->>'date' using errcode = 'PT404'; end if;
    if a ? 'expected' and log.updated_at is distinct from (a->>'expected')::timestamptz then
      raise exception 'The workout changed while this request was running' using errcode = 'PT409', hint = 'workout_changed';
    end if;
    slot := public.next_session(p_user, target);
    -- A follower of the change feed knows workouts by their day: one goes, another appears.
    perform set_config('app.event', 'off', true);
    update public.workout_history w set workout_date = target, session_no = slot where w.user_id = p_user and w.workout_date = log.workout_date and w.session_no = log.session_no;
    perform public.amend_workout_log(target, '{}'::jsonb, null, slot);
    perform public.emit_api_event(p_user, 'workout.deleted', jsonb_build_object('date', log.workout_date, 'session', log.session_no, 'name', coalesce(log.template_name_snapshot, 'Workout')), log.workout_date >= current_date - 7);
    perform set_config('app.event', 'workout.completed', true);
    update public.workout_history w set workout_snapshot = w.workout_snapshot - 'amended' where w.user_id = p_user and w.workout_date = target and w.session_no = slot
      returning to_jsonb(w) - 'user_id' into out;
    perform set_config('app.event', '', true);

  else raise exception 'Unknown action' using errcode = 'PT404';
  end case;
  return out;
end;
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
    data := jsonb_build_object('date', r->>'workout_date', 'session', r->'session_no', 'name', coalesce(r->>'template_name_snapshot', 'Workout'));
    if kind in ('workout.completed', 'workout.updated') then
      data := data || jsonb_build_object('duration_seconds', r->'duration_seconds', 'sets', coalesce(r->'performance_snapshot'->'total_sets', '0'),
        'volume_kg', coalesce(r->'performance_snapshot'->'total_volume_kg', '0'), 'records', coalesce(r->'performance_snapshot'->'pr_count', '0'));
    end if;
    if kind in ('workout.started', 'workout.completed') and r->>'planned_minute' is not null and r->>'started_minute' is not null then
      data := data || jsonb_build_object('late_minutes', (r->>'started_minute')::int - (r->>'planned_minute')::int);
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

create or replace function public.api_event_json(p_event public.api_events)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p_event.id, 'type', p_event.type, 'created_at', p_event.created_at, 'data', p_event.data,
    'message', case p_event.type
      when 'workout.completed' then format('%s done: %s sets, %s kg%s%s', p_event.data->>'name', p_event.data->>'sets', p_event.data->>'volume_kg',
        ' in ' || greatest(1, round((p_event.data->>'duration_seconds')::numeric / 60)) || ' min',
        case when coalesce((p_event.data->>'records')::int, 0) > 0 then format(', records in %s', p_event.data->>'records')
          || case when (p_event.data->>'records')::int = 1 then ' exercise' else ' exercises' end else '' end)
      when 'workout.started' then format('%s started%s', p_event.data->>'name',
        case when (p_event.data->>'late_minutes')::int > 5 then format(', %s min late', p_event.data->>'late_minutes') else '' end)
      when 'workout.updated' then format('%s on %s was edited', p_event.data->>'name', p_event.data->>'date')
      when 'workout.skipped' then format('%s was skipped on %s', p_event.data->>'name', p_event.data->>'date')
      when 'workout.deleted' then format('%s on %s was deleted', p_event.data->>'name', p_event.data->>'date')
      when 'body.logged' then format('Weighed in at %s kg', trim_scale((p_event.data->>'weight_kg')::numeric))
      when 'body.updated' then format('The weigh-in of %s was corrected to %s kg', left(p_event.data->>'measured_at', 10), trim_scale((p_event.data->>'weight_kg')::numeric))
      when 'body.deleted' then format('The weigh-in of %s was deleted', left(p_event.data->>'measured_at', 10))
      when 'metric.deleted' then format('%s on %s was deleted', p_event.data->>'metric', p_event.data->>'date')
      when 'activity.goal_reached' then format('Step goal reached: %s steps', p_event.data->>'steps')
      when 'metric.logged' then btrim(format('%s: %s %s', p_event.data->>'metric', p_event.data->>'value', p_event.data->>'unit'))
      else 'Lift Tracker webhook test' end)
$$;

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
  writing boolean := p_action not in ('account','workouts','exercises','routines','bests','readings','metrics','metric_logs','events','webhooks',
    'activity','activity_sessions','activity_devices','check_ins','blocks','plans');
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
    select coalesce(jsonb_agg(x.r order by case when forward then x.workout_date end, case when forward then x.session_no end, x.workout_date desc, x.session_no desc), '[]'::jsonb) into out from (
      select w.workout_date, w.session_no, to_jsonb(w) - case when (a->>'slim')::boolean then array['user_id', 'workout_snapshot'] else array['user_id'] end r
      from public.workout_history w where w.user_id = uid
        and (a->'statuses' is null or w.workout_status in (select v::int from jsonb_array_elements_text(a->'statuses') v))
        and (a->>'from' is null or w.workout_date >= (a->>'from')::date)
        and (a->>'to' is null or w.workout_date <= (a->>'to')::date)
        and (a->>'updated_since' is null or w.updated_at > (a->>'updated_since')::timestamptz)
        and (a->>'after' is null or case when forward
          then (w.workout_date, w.session_no) > (left(a->>'after', 10)::date, coalesce(nullif(substr(a->>'after', 12), '')::int, 1))
          else (w.workout_date, w.session_no) < (left(a->>'after', 10)::date, coalesce(nullif(substr(a->>'after', 12), '')::int, 1)) end)
        and (a->>'session' is null or w.session_no = (a->>'session')::int)
        and (a->>'exercise' is null or exists (select 1 from jsonb_array_elements(
          case when jsonb_typeof(w.workout_snapshot->'exercises') = 'array' then w.workout_snapshot->'exercises' else '[]'::jsonb end) e
          where e->>'exercise_id' = a->>'exercise' or lower(btrim(e->>'name')) = lower(btrim(a->>'exercise'))))
      order by case when forward then w.workout_date end, case when forward then w.session_no end, w.workout_date desc, w.session_no desc limit max_rows) x;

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
    if not exists (select 1 from public.workout_history w where w.user_id = uid and w.workout_date = (a->>'date')::date
        and w.session_no = coalesce((a->>'session')::int, 1) and w.workout_status <> 3) then
      raise exception 'No workout on %', a->>'date' using errcode = 'PT404';
    end if;
    perform public.delete_workout_log((a->>'date')::date, coalesce((a->>'session')::int, 1));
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

  when 'activity', 'activity_sessions', 'activity_devices', 'check_ins', 'blocks', 'save_athlete', 'save_activity', 'delete_activity', 'delete_activity_session', 'delete_activity_device',
      'save_check_in', 'delete_check_in', 'save_block', 'delete_block', 'plans', 'save_plan', 'delete_plan', 'rate_workout' then
    out := public.api_training(uid, p_action, a, max_rows);

  else out := public.api_edit(uid, p_action, a);
  end case;

  return jsonb_build_object('data', out, 'key', case when key.id is not null then jsonb_build_object('id', key.id, 'name', key.name,
    'can_write', key.can_write, 'time_zone', key.time_zone, 'expires_at', key.expires_at, 'remaining', 300 - key.window_calls) end);
end;
$$;

create or replace function public.api_training(p_user uuid, p_action text, a jsonb, p_rows integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  out jsonb;
  forward boolean := coalesce((a->>'ascending')::boolean, false);
  gone text;
begin
  case p_action
  when 'activity' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.day end, x.day desc), '[]'::jsonb) into out from (
      select d.day, to_jsonb(d) - 'user_id' r from public.activity_days d where d.user_id = p_user
        and (a->>'from' is null or d.day >= (a->>'from')::date) and (a->>'to' is null or d.day <= (a->>'to')::date)
        and (a->>'after' is null or case when forward then d.day > (a->>'after')::date else d.day < (a->>'after')::date end)
      order by case when forward then d.day end, d.day desc limit p_rows) x;
  when 'activity_sessions' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.started_at end, x.started_at desc), '[]'::jsonb) into out from (
      select s.started_at, to_jsonb(s) - 'user_id' r from public.activity_sessions s where s.user_id = p_user
        and (a->>'from' is null or s.started_at >= (a->>'from')::timestamptz) and (a->>'to' is null or s.started_at < (a->>'to')::timestamptz)
        and (a->>'after' is null or case when forward then s.started_at > (a->>'after')::timestamptz else s.started_at < (a->>'after')::timestamptz end)
      order by case when forward then s.started_at end, s.started_at desc limit p_rows) x;
  when 'activity_devices' then
    select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'created_at', d.created_at, 'last_seen_at', d.last_seen_at) order by d.created_at), '[]'::jsonb)
      into out from public.activity_devices d where d.user_id = p_user;
  when 'check_ins' then
    select coalesce(jsonb_agg(x.r order by case when forward then x.day end, x.day desc), '[]'::jsonb) into out from (
      select c.day, to_jsonb(c) - 'user_id' r from public.check_ins c where c.user_id = p_user
        and (a->>'from' is null or c.day >= (a->>'from')::date) and (a->>'to' is null or c.day <= (a->>'to')::date)
        and (a->>'after' is null or case when forward then c.day > (a->>'after')::date else c.day < (a->>'after')::date end)
      order by case when forward then c.day end, c.day desc limit p_rows) x;
  when 'blocks' then
    select coalesce(jsonb_agg(to_jsonb(b) - 'user_id' order by b.status = 'active' desc, b.starts_on desc, b.created_at desc), '[]'::jsonb) into out
      from public.training_blocks b where b.user_id = p_user and (a->>'status' is null or b.status = a->>'status');
  when 'save_athlete' then out := public.save_athlete(a->'training');
  when 'save_activity' then out := jsonb_build_object('saved', public.merge_activity(p_user, coalesce(a->>'source', 'manual'), a->'days', a->'sessions'));
  when 'delete_activity' then
    delete from public.activity_days d where d.user_id = p_user and d.day = (a->>'day')::date returning d.day::text into gone;
    if gone is null then raise exception 'No activity on %', a->>'day' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'delete_activity_session' then
    delete from public.activity_sessions s where s.user_id = p_user and s.id = a->>'id' returning s.id into gone;
    if gone is null then raise exception 'Activity not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'delete_activity_device' then
    delete from public.activity_devices d where d.user_id = p_user and d.id = (a->>'id')::uuid returning d.id::text into gone;
    if gone is null then raise exception 'Phone not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'save_check_in' then out := public.write_check_in(p_user, a);
  when 'delete_check_in' then
    delete from public.check_ins c where c.user_id = p_user and c.day = (a->>'day')::date returning c.day::text into gone;
    if gone is null then raise exception 'No check-in on %', a->>'day' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'plans' then
    select coalesce(jsonb_agg(to_jsonb(p) - 'user_id' order by p.on_date nulls first, p.start_minute nulls last, p.created_at), '[]'::jsonb) into out
      from public.planned_sessions p where p.user_id = p_user and (a->>'since' is null or p.on_date is null or p.on_date >= (a->>'since')::date);
  when 'save_plan' then out := public.write_plan(p_user, a);
  when 'delete_plan' then
    delete from public.planned_sessions p where p.user_id = p_user and p.id = (a->>'id')::uuid returning p.id::text into gone;
    if gone is null then raise exception 'Planned session not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  when 'rate_workout' then out := to_jsonb(public.rate_workout((a->>'date')::date, coalesce((a->>'session')::int, 1), a - array['date', 'session'])) - 'user_id';
  when 'save_block' then out := public.write_training_block(p_user, a);
  when 'delete_block' then
    delete from public.training_blocks b where b.user_id = p_user and b.id = (a->>'id')::uuid returning b.id::text into gone;
    if gone is null then raise exception 'Block not found' using errcode = 'PT404'; end if;
    out := jsonb_build_object('deleted', true);
  else raise exception 'Unknown action' using errcode = 'PT404';
  end case;
  return out;
end;
$$;

create or replace function public.merge_activity(p_user uuid, p_source text, p_days jsonb, p_sessions jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  clean jsonb;
  target date;
  row_was public.activity_days;
  row_now public.activity_days;
  goal int;
  saved int := 0;
begin
  if p_source !~ '^[a-z0-9-]{1,40}$' or jsonb_typeof(coalesce(p_days, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_sessions, '[]'::jsonb)) <> 'array'
    or jsonb_array_length(coalesce(p_days, '[]'::jsonb)) > 400 or jsonb_array_length(coalesce(p_sessions, '[]'::jsonb)) > 500 then
    raise exception 'Invalid activity' using errcode = 'PT422';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_user::text), -2);
  select public.sane(p.training->'step_goal', 500, 100000)::int into goal from public.profiles p where p.user_id = p_user;

  for item in select value from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) loop
    if coalesce(item->>'day', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid day' using errcode = 'PT422'; end if;
    target := (item->>'day')::date;
    if target < date '2000-01-01' or target > current_date + 1 then raise exception 'Invalid day' using errcode = 'PT422'; end if;
    clean := jsonb_strip_nulls(jsonb_build_object(
      'steps', round(public.sane(item->'steps', 0, 200000)), 'distance_m', round(public.sane(item->'distance_m', 0, 1000000)), 'floors', round(public.sane(item->'floors', 0, 2000)),
      'active_minutes', round(public.sane(item->'active_minutes', 0, 1440)), 'vigorous_minutes', round(public.sane(item->'vigorous_minutes', 0, 1440)),
      'sleep_minutes', round(public.sane(item->'sleep_minutes', 0, 1440)), 'resting_hr', round(public.sane(item->'resting_hr', 25, 150)), 'hrv_ms', round(public.sane(item->'hrv_ms', 1, 400), 1),
      'night', public.clean_night(item->'night'), 'phone', public.clean_phone(item->'phone'),
      'hours', case when jsonb_typeof(item->'hours') = 'array' and jsonb_array_length(item->'hours') = 24
        and not exists (select 1 from jsonb_array_elements(item->'hours') h where public.sane(h, 0, 60000) is null)
        then (select jsonb_agg(round(public.sane(h, 0, 60000)) order by n) from jsonb_array_elements(item->'hours') with ordinality x(h, n)) end));
    select * into row_was from public.activity_days d where d.user_id = p_user and d.day = target;
    -- A source that has nothing more to say about a day is taken out of it.
    if clean = '{}'::jsonb and row_was.day is null then continue; end if;
    insert into public.activity_days as d (user_id, day, readings) values (p_user, target, case when clean = '{}'::jsonb then clean else jsonb_build_object(p_source, clean) end)
      on conflict (user_id, day) do update set
        readings = case when clean = '{}'::jsonb then d.readings - p_source
          -- What a person typed is kept field by field; a device sends its whole day each time.
          when p_source = 'manual' then d.readings || jsonb_build_object('manual', (coalesce(d.readings->'manual', '{}'::jsonb) - case when clean ? 'sleep_minutes' then 'night' else '' end) || clean)
          else d.readings || jsonb_build_object(p_source, clean) end, updated_at = now();
    update public.activity_days d set
        steps = r.steps, distance_m = r.distance_m, floors = r.floors, active_minutes = r.active_minutes, vigorous_minutes = r.vigorous_minutes,
        sleep_minutes = (r.sleep->>'sleep_minutes')::int, resting_hr = r.resting_hr, hrv_ms = r.hrv_ms, hours = r.hours, night = r.sleep->'night', phone = r.phone
      from (select
          coalesce(max((v->>'steps')::int) filter (where k = 'manual'), max((v->>'steps')::int)) steps,
          coalesce(max((v->>'distance_m')::int) filter (where k = 'manual'), max((v->>'distance_m')::int)) distance_m,
          coalesce(max((v->>'floors')::int) filter (where k = 'manual'), max((v->>'floors')::int)) floors,
          coalesce(max((v->>'active_minutes')::int) filter (where k = 'manual'), max((v->>'active_minutes')::int)) active_minutes,
          coalesce(max((v->>'vigorous_minutes')::int) filter (where k = 'manual'), max((v->>'vigorous_minutes')::int)) vigorous_minutes,
          -- Keep times and duration from the same source, including duration-only corrections.
          (array_agg(v order by k = 'manual' desc, coalesce(v->'night'->>'kind' = 'guess', false),
            v ? 'night' desc, (v->'night'->>'sure')::numeric desc nulls last,
            (v->>'sleep_minutes')::int desc nulls last, k)
            filter (where v ? 'sleep_minutes' or v ? 'night'))[1] sleep,
          coalesce(max((v->>'resting_hr')::int) filter (where k = 'manual'), min((v->>'resting_hr')::int)) resting_hr,
          coalesce(max((v->>'hrv_ms')::real) filter (where k = 'manual'), max((v->>'hrv_ms')::real)) hrv_ms,
          (select array(select h::int from jsonb_array_elements_text(b.value->'hours') h) from public.activity_days y, jsonb_each(y.readings) b
            where y.user_id = p_user and y.day = target and b.value ? 'hours' order by (b.value->>'steps')::int desc nulls last limit 1) hours,
          (select b.value->'phone' from public.activity_days y, jsonb_each(y.readings) b where y.user_id = p_user and y.day = target and b.value ? 'phone'
            order by (b.value->'phone'->>'screen')::int desc nulls last limit 1) phone
        from public.activity_days z, jsonb_each(z.readings) e(k, v) where z.user_id = p_user and z.day = target) r
      where d.user_id = p_user and d.day = target returning * into row_now;
    if row_now.readings = '{}'::jsonb then
      delete from public.activity_days d where d.user_id = p_user and d.day = target;
    elsif goal is not null and row_now.steps >= goal and coalesce(row_was.steps, 0) < goal and target >= current_date - 1 then
      perform public.emit_api_event(p_user, 'activity.goal_reached', jsonb_build_object('date', target, 'steps', row_now.steps, 'goal', goal), true);
    end if;
    saved := saved + 1;
  end loop;

  insert into public.activity_sessions as s (user_id, id, kind, started_at, ended_at, steps, distance_m, source)
    select distinct on (x->>'id') p_user, x->>'id', x->>'kind', (x->>'started_at')::timestamptz, (x->>'ended_at')::timestamptz,
        round(public.sane(x->'steps', 0, 200000))::int, round(public.sane(x->'distance_m', 0, 1000000))::int, left(coalesce(nullif(btrim(x->>'source'), ''), p_source), 60)
      from jsonb_array_elements(coalesce(p_sessions, '[]'::jsonb)) x where (x->>'started_at')::timestamptz <= now() + interval '1 day' order by x->>'id'
    on conflict (user_id, id) do update set kind = excluded.kind, started_at = excluded.started_at, ended_at = excluded.ended_at,
      steps = excluded.steps, distance_m = excluded.distance_m, source = excluded.source;
  return saved;
end;
$$;

create or replace function public.write_check_in(p_user uuid, a jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  held public.check_ins;
  saved public.check_ins;
begin
  if (a->>'day')::date > current_date + 1 or (a->>'day')::date < date '2000-01-01' then raise exception 'Invalid day' using errcode = 'PT422'; end if;
  select * into held from public.check_ins c where c.user_id = p_user and c.day = (a->>'day')::date for update;
  if not found then held.sore := '{}'; held.pain := '{}'; held.tags := '{}'; end if;
  held := jsonb_populate_record(held, a - array['user_id', 'updated_at']);
  insert into public.check_ins as c (user_id, day, sleep_hours, sleep_quality, energy, stress, soreness, sore, pain, note, tags, bed_minute, wake_minute)
    values (p_user, held.day, held.sleep_hours, held.sleep_quality, held.energy, held.stress, held.soreness, coalesce(held.sore, '{}'), coalesce(held.pain, '{}'), nullif(btrim(held.note), ''),
      array(select distinct lower(btrim(t)) from unnest(coalesce(held.tags, '{}')) t where btrim(t) <> '' order by 1), held.bed_minute, held.wake_minute)
    on conflict (user_id, day) do update set sleep_hours = excluded.sleep_hours, sleep_quality = excluded.sleep_quality, energy = excluded.energy,
      stress = excluded.stress, soreness = excluded.soreness, sore = excluded.sore, pain = excluded.pain, note = excluded.note,
      tags = excluded.tags, bed_minute = excluded.bed_minute, wake_minute = excluded.wake_minute, updated_at = now()
    returning * into saved;
  return to_jsonb(saved) - 'user_id';
exception when check_violation then raise exception 'A value is outside the allowed range' using errcode = 'PT422';
end;
$$;

create or replace function public.save_athlete(p_training jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if jsonb_typeof(p_training) is distinct from 'object' or octet_length(p_training::text) > 32768 then
    raise exception 'Invalid training profile' using errcode = 'PT422';
  end if;
  insert into public.profiles as p (user_id, training) values (uid, p_training)
    on conflict (user_id) do update set training = excluded.training, updated_at = now();
  return p_training;
end;
$$;

notify pgrst, 'reload schema';

commit;

-- -----------------------------------------------------------------------------
-- More to learn from, less to store (same text as migrations/20270101000000_smart_coach.sql)
-- -----------------------------------------------------------------------------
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
