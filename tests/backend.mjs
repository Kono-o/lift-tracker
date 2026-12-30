// A stateful stand-in for one account, installed per page so tests cannot leak into each other.
const uuid = (/** @type {number} */ n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
export const ids = { user: '11111111-1111-4111-8111-111111111111', routine: uuid(1), push: uuid(2), pull: uuid(3), bench: uuid(11), incline: uuid(12), plank: uuid(13), row: uuid(14) };
const own = { user_id: ids.user };
const day = (/** @type {number} */ offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** @param {string} id @param {string} name @param {object} over */
const ex = (id, name, over = {}) => ({ ...own, id, name, exercise_type: 'reps', target_sets: 3, target_reps: 8, target_reps_max: null, target_minutes: null, target_seconds: null,
  current_weight: 60, increment: 2.5, rest_minutes: 1, rest_seconds: 30, catalog_key: null, setup_label: null, catalog_exercise_id: null, catalog_muscle_ids: null, notes: null, ...over });

/** @param {any} item @param {(number|null)[]} values @param {(number|null)[]} [loads] */
function loggedExercise(item, values, loads = []) {
  const timed = item.exercise_type === 'time';
  return {
    ...(item.catalog_key ? { catalog_key: item.catalog_key } : {}), ...(item.setup_label ? { setup_label: item.setup_label } : {}),
    exercise_id: item.id, name: item.name, exercise_type: item.exercise_type, exercise_is_pr: false, target_sets: item.target_sets, target_reps: item.target_reps,
    target_minutes: item.target_minutes, target_seconds: item.target_seconds, increment: item.increment, weight_before: item.current_weight, weight_after: item.current_weight,
    sets: values.map((v, i) => ({ set_number: i + 1, reps_completed: timed ? null : v, seconds_completed: timed ? v : null, weight: timed ? loads[i] || null : loads[i] ?? item.current_weight, is_pr: false }))
  };
}
/** @param {string} date @param {string} name @param {any[]} exercises */
const finished = (date, name, exercises, minutes = 48) => ({
  ...own, workout_date: date, template_id: ids.push, template_name_snapshot: name, workout_status: 0, is_skipped: false, duration_seconds: minutes * 60, is_perfect_day: false,
  performance_snapshot: { started_at: Date.parse(date + 'T10:00:00Z'), total_sets: exercises.reduce((n, e) => n + e.sets.length, 0),
    total_volume_kg: exercises.reduce((n, e) => n + e.sets.reduce((/** @type {number} */ m, /** @type {any} */ s) => m + (s.weight ?? 0) * (s.reps_completed ?? 0), 0), 0) },
  workout_snapshot: { template_name: name, exercises }, created_at: date + 'T11:00:00Z'
});

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ schema?: number; history?: boolean; restToday?: boolean; empty?: boolean }} [options] `empty` is an account that was just made.
 */
export async function installBackend(page, { schema = 20270105, history = true, restToday = false, empty = false } = {}) {
  const exercises = [ex(ids.bench, 'Barbell bench press'), ex(ids.incline, 'Incline dumbbell press', { current_weight: 22.5, target_reps: 10 }),
    ex(ids.plank, 'Plank', { exercise_type: 'time', target_reps: null, target_minutes: 0, target_seconds: 45, current_weight: null, increment: 0 }),
    ex(ids.row, 'Barbell row', { current_weight: 55 })];
  const template = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string[]} */ list, /** @type {number} */ color) => ({ id, name, routine_id: ids.routine, exercise_ids: list, routines: own, color, icon: 1 });
  const today = new Date().getDay();
  /** @type {Record<string, any[]>} */
  const tables = {
    routines: [{ ...own, id: ids.routine, name: 'Upper split', schedule_mode: 'weekly', routine_schedules: [], templates: [{ id: ids.push }, { id: ids.pull }] }],
    usernames: [{ ...own, username: 'alex', active_routine_id: ids.routine, preferences: { auto_rest_timer: false } }],
    schedule: Array.from({ length: 7 }, (_, d) => ({ ...own, day_of_week: d, template_id: d === today ? (restToday ? null : ids.push) : d % 2 ? ids.pull : null })),
    templates: [template(ids.push, 'Push', [ids.bench, ids.incline, ids.plank], 242), template(ids.pull, 'Pull', [ids.row], 120)],
    exercises,
    workout_history: history ? Array.from({ length: 24 }, (_, i) => {
      const kg = 45 + Math.round((23 - i) * 0.65 / 1.25) * 1.25;
      const back = -(i * 3 + 2);
      return i % 3 === 2
        ? { ...finished(day(back), 'Pull', [loggedExercise({ ...exercises[3], current_weight: kg - 5 }, [8, 8, 7])], 31), template_id: ids.pull }
        : finished(day(back), 'Push', [loggedExercise({ ...exercises[0], current_weight: kg }, [8, 8, i % 4 ? 8 : 6]), loggedExercise(exercises[1], [10, 9, 8]), loggedExercise(exercises[2], [45, 40, 50])], 44 + (i % 5) * 3);
    }) : []
  };
  if (!empty) Object.assign(tables, {
    profiles: [{ ...own, height_cm: 180, sex: 'male', date_of_birth: '1995-04-02', activity: 'moderate', training: { goal: 'muscle', level: 'intermediate', days_per_week: 4, minutes: 60, step_goal: 8000, targets: [{ name: 'Barbell bench press', catalog_key: null, kg: 80, reps: 1, by: day(120) }] } }],
    check_ins: Array.from({ length: 12 }, (_, i) => ({ ...own, day: day(-i * 2 - 1), sleep_hours: 6.5 + (i % 3) / 2, sleep_quality: 3, energy: 2 + i % 4, stress: 2, soreness: 2, sore: {}, pain: {}, note: null, tags: [], bed_minute: -40, wake_minute: 410, marks: {}, updated_at: day(-1) + 'T08:00:00Z' })),
    activity_days: Array.from({ length: 40 }, (_, i) => ({ ...own, day: day(-i), steps: 5000 + (i * 977) % 6000, distance_m: 4000 + (i * 700) % 4000, floors: 4, active_minutes: 20 + (i * 7) % 40, vigorous_minutes: 5, sleep_minutes: 400 + (i * 13) % 90, resting_hr: 56 + i % 5, hrv_ms: 60 + i % 12, hours: null, night: null, phone: null, updated_at: day(-1) + 'T08:00:00Z' })),
    activity_sessions: [{ ...own, id: 'run-1', kind: 'run', started_at: day(-1) + 'T06:30:00Z', ended_at: day(-1) + 'T07:02:00Z', steps: 5200, distance_m: 5400, source: 'Phone' }],
    planned_sessions: [], training_blocks: [], profile_shares: [], user_state: [],
    body_readings: Array.from({ length: 30 }, (_, i) => ({ ...own, id: uuid(500 + i), measured_at: day(-i * 4) + 'T07:00:00Z', weight_kg: 80 + i * 0.12 + (i % 3) * 0.2, heart_rate: 60 + i % 6, impedance_ohms: 500 + i % 9, impedance_source: 'measured', captured_version: 2, source: 'scale', device_label: 'Scale', profile_snapshot: { sex: 'male', date_of_birth: '1995-04-02', height_cm: 180, activity: 'moderate' } })),
    tracked_stats: [{ ...own, id: uuid(700), name: 'WAIST', unit: 'CM', display_order: 0, start_value: 90, has_target: true, target_value: 80, target_prefers_lower: true, icon: 1, color: 10 }],
    stat_logs: Array.from({ length: 10 }, (_, i) => ({ ...own, stat_id: uuid(700), log_date: day(-i * 7), value: 84 + i * 0.4, stat_name_snapshot: 'WAIST', stat_unit_snapshot: 'CM' }))
  });
  if (empty) {
    Object.assign(tables, { routines: [], schedule: [], templates: [], exercises: [], workout_history: [], profiles: [], check_ins: [], activity_days: [], activity_sessions: [], planned_sessions: [], training_blocks: [], profile_shares: [], user_state: [], body_readings: [], tracked_stats: [], stat_logs: [] });
    tables.usernames[0].active_routine_id = null;
  }
  /** @type {{ name: string; body: any }[]} */
  const calls = [];
  const state = { tables, calls, offline: false, delay: 0, schema };
  let nextId = 900;
  const week = (/** @type {string | null} */ id) => Array.from({ length: 7 }, (_, d) => ({ ...own, day_of_week: d, template_id: (tables.routine_schedules ?? []).find((row) => row.routine_id === id && row.day_of_week === d)?.template_id ?? null }));

  await page.route('http://127.0.0.1:5199/rest/v1/**', async (route) => {
    if (state.offline) return route.abort('internetdisconnected');
    if (state.delay) await new Promise((done) => setTimeout(done, state.delay));
    const request = route.request();
    const url = new URL(request.url());
    const name = url.pathname.split('/').pop() ?? '';
    // Keys live in the fixture's real database, where the API can check them.
    if (name === 'create_api_key' || name === 'api_keys') return route.continue();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ headers });
    const body = request.postData() ? request.postDataJSON() : null;
    if (request.method() !== 'GET' && request.method() !== 'HEAD') calls.push({ name, body });
    const send = (/** @type {unknown} */ json, status = 200, extra = {}) => route.fulfill({ status, headers: { ...headers, ...extra }, json });
    // Before sessions had numbers there was one workout a day.
    const same = (/** @type {any} */ row, /** @type {string} */ date, session = 1) => row.workout_date === date && (row.session_no ?? 1) === (session ?? 1);
    const put = (/** @type {any} */ log) => {
      tables.workout_history = [...tables.workout_history.filter((row) => !same(row, log.workout_date, log.session_no)), log];
      return log;
    };
    if (url.pathname.includes('/rpc/')) {
      if (name === 'app_schema_version') return state.schema ? send(state.schema) : send({ code: 'PGRST202', message: 'Could not find the function' }, 404);
      if (name === 'save_workout_progress') return send(put({ ...own, workout_date: body.p_workout_date, ...(body.p_session ? { session_no: body.p_session } : {}), template_id: body.p_template_id, template_name_snapshot: body.p_template_name,
        workout_status: 3, is_skipped: false, duration_seconds: null, performance_snapshot: body.p_performance_snapshot, workout_snapshot: { in_progress: true } }));
      if (name === 'complete_workout_session') {
        const log = finished(body.p_workout_date, body.p_template_name, body.p_exercises.map((/** @type {any} */ item) => {
          const count = item.set_count ?? item.target_sets;
          const row = loggedExercise(item, Array.from({ length: count }, (_, i) => (item.exercise_type === 'time' ? body.p_times : body.p_reps)[`${item.id}-${i}`] ?? null),
            Array.from({ length: count }, (_, i) => item.set_details?.[i]?.weight ?? item.current_weight));
          row.sets = row.sets.map((set, i) => ({ ...set, ...(item.set_details?.[i]?.distance ? { distance: item.set_details[i].distance } : {}), ...(item.set_details?.[i]?.type ? { type: item.set_details[i].type } : {}), ...(item.set_details?.[i]?.rir != null ? { rir: item.set_details[i].rir } : {}) }));
          return { ...row, ...(item.exercise_note ? { note: item.exercise_note } : {}) };
        }), Math.max(1, Math.round(body.p_duration_seconds / 60)));
        log.template_id = body.p_template_id;
        if (body.p_session) Object.assign(log, { session_no: body.p_session });
        if (body.p_exercises[0]?.session_note) Object.assign(log.workout_snapshot, { notes: body.p_exercises[0].session_note });
        return send({ workout: put(log), updated_exercises: [] });
      }
      if (name === 'amend_workout_log') {
        const log = structuredClone(tables.workout_history.find((row) => same(row, body.p_workout_date, body.p_session)));
        for (const item of log.workout_snapshot.exercises) {
          const edit = body.p_exercises[item.exercise_id];
          if (edit) item.sets = edit.sets.map((/** @type {any} */ set, /** @type {number} */ i) => ({ set_number: i + 1, reps_completed: null, seconds_completed: null, is_pr: false, ...set, type: set.type === 'working' ? undefined : set.type }));
        }
        Object.assign(log.workout_snapshot, { notes: body.p_notes, amended: true });
        return send(put(log));
      }
      if (name === 'save_athlete') { tables.profiles = [{ ...own, height_cm: null, sex: null, date_of_birth: null, ...tables.profiles[0], training: body.p_training }]; return send(tables.profiles[0].training); }
      if (name === 'save_check_in') {
        const { bed, wake, marks, ...entry } = body.p_entry, held = tables.check_ins.find((row) => row.day === entry.day);
        const row = { ...own, sleep_hours: null, sleep_quality: null, energy: null, stress: null, soreness: null, sore: {}, pain: {}, note: null, tags: [], bed_minute: null, wake_minute: null, ...held, ...entry, marks: Object.fromEntries(Object.entries({ ...held?.marks, ...marks }).filter(([, v]) => v != null)), updated_at: new Date().toISOString() };
        tables.check_ins = [...tables.check_ins.filter((item) => item !== held), row];
        return send(row);
      }
      if (name === 'save_plan') {
        const held = tables.planned_sessions.find((row) => row.id === body.p_plan.id), kind = ['days', 'cycle_slots', 'on_date'].filter((key) => body.p_plan[key] != null);
        const row = { ...own, id: uuid(nextId++), routine_id: null, days: null, cycle_slots: null, on_date: null, main: false, replaces: null, template_id: null, activity: null, name: null, start_minute: null, minutes: null, distance_m: null, grace_minutes: null, off: false, note: null, starts_on: null, ends_on: null, created_at: new Date().toISOString(), ...held, ...(kind.length ? { days: null, cycle_slots: null, on_date: null } : {}), ...body.p_plan };
        if (['days', 'cycle_slots', 'on_date'].filter((key) => row[key] != null).length !== 1) return send({ message: 'The planned session is not valid.' }, 422);
        tables.planned_sessions = [...tables.planned_sessions.filter((item) => item.id !== row.id), row];
        return send(row);
      }
      if (name === 'save_training_block') {
        const held = tables.training_blocks.find((row) => row.id === body.p_block.id), row = { ...own, id: uuid(nextId++), created_at: new Date().toISOString(), status: 'active', ...held, ...body.p_block };
        tables.training_blocks = [row, ...tables.training_blocks.filter((item) => item.id !== row.id)];
        return send(row);
      }
      if (name === 'save_activity') {
        for (const entry of body.p_days) { const held = tables.activity_days.find((row) => row.day === entry.day); tables.activity_days = [...tables.activity_days.filter((row) => row !== held), { ...own, hours: null, night: null, phone: null, ...held, ...entry, updated_at: new Date().toISOString() }]; }
        tables.activity_sessions.push(...body.p_sessions.map((/** @type {any} */ row) => ({ ...own, ...row })));
        return send(body.p_days.length);
      }
      if (name === 'rate_workout') { const log = tables.workout_history.find((row) => same(row, body.p_workout_date, body.p_session)); Object.assign(log, body.p_details); return send(log); }
      if (name === 'deliver_reading') { const row = { ...own, id: body.p_id, ...body.p_data }; tables.body_readings = [...tables.body_readings.filter((item) => item.id !== row.id), row]; return send(row); }
      if (name === 'save_user_preferences') { tables.usernames[0].preferences = body.p_preferences; return send(null); }
      if (name === 'save_template_exercises') {
        const rows = body.p_exercises.map((/** @type {any} */ row) => {
          const held = tables.exercises.find((item) => item.id === row.id);
          return { ...(held ?? ex(uuid(nextId++), '')), ...row, id: held?.id ?? uuid(nextId - 1) };
        });
        tables.exercises = [...tables.exercises.filter((item) => !rows.some((/** @type {any} */ row) => row.id === item.id)), ...rows];
        const saved = tables.templates.find((item) => item.id === body.p_template_id);
        if (saved) saved.exercise_ids = rows.map((/** @type {any} */ row) => row.id);
        return send(rows);
      }
      if (name === 'delete_workout_log') { tables.workout_history = tables.workout_history.filter((row) => !same(row, body.p_workout_date, body.p_session)); return send(null); }
      if (name === 'cancel_workout_draft') { tables.workout_history = tables.workout_history.filter((row) => !same(row, body.p_workout_date, body.p_session) || row.workout_status === 0); return send(null); }
      if (name === 'create_template') { const row = { ...template(uuid(nextId++), body.p_name, [], 242), routine_id: body.p_routine_id }; tables.templates.push(row); return send(row); }
      if (name === 'set_active_routine') { tables.usernames[0].active_routine_id = body.p_routine_id; tables.schedule = week(body.p_routine_id); return send(null); }
      if (name === 'save_routine_schedule' || name === 'reset_routine_to_weekly') {
        const held = tables.routines.find((row) => row.id === body.p_routine_id);
        Object.assign(held, { schedule_mode: 'weekly', cycle_slots: null, cycle_length: null });
        if (body.p_schedule) tables.routine_schedules = [...(tables.routine_schedules ?? []).filter((row) => row.routine_id !== held.id), ...body.p_schedule.map((/** @type {any} */ row) => ({ ...row, routine_id: held.id }))];
        if (tables.usernames[0].active_routine_id === held.id && body.p_schedule) tables.schedule = week(held.id);
        return send(null);
      }
      if (name === 'save_routine_cycle') { Object.assign(tables.routines.find((row) => row.id === body.p_routine_id), { schedule_mode: 'cycle', cycle_length: body.p_length, cycle_anchor_date: body.p_anchor_date, cycle_slots: body.p_slots }); return send(null); }
      if (name === 'import_workout_program') {
        const row = { ...own, id: body.p_id, name: body.p_name, schedule_mode: body.p_mode, routine_schedules: [], templates: body.p_templates, ...(body.p_mode === 'cycle' ? { cycle_length: body.p_days.length, cycle_anchor_date: body.p_anchor, cycle_slots: body.p_days } : {}) };
        tables.routines.push(row); tables.templates.push(...body.p_templates.map((/** @type {any} */ item) => ({ ...item, routine_id: row.id, routines: own }))); tables.exercises.push(...body.p_exercises.map((/** @type {any} */ item) => ({ ...ex(item.id, ''), ...item })));
        if (body.p_mode !== 'cycle') tables.routine_schedules = [...(tables.routine_schedules ?? []), ...body.p_days.map((/** @type {any} */ template_id, /** @type {number} */ day_of_week) => ({ routine_id: row.id, day_of_week, template_id }))];
        return send(row);
      }
      if (name === 'delete_own_routine') { tables.routines = tables.routines.filter((row) => row.id !== body.p_routine_id); tables.templates = tables.templates.filter((row) => row.routine_id !== body.p_routine_id); return send(null); }
      if (name === 'save_tracked_stats') { tables.tracked_stats = body.p_stats.map((/** @type {any} */ row) => ({ ...own, ...row, id: row.id ?? uuid(nextId++) })); return send(tables.tracked_stats); }
      if (name === 'save_stat_log') { const stat = tables.tracked_stats.find((row) => row.id === body.p_stat_id); tables.stat_logs = [...tables.stat_logs.filter((row) => row.stat_id !== body.p_stat_id || row.log_date !== body.p_log_date), { ...own, stat_id: body.p_stat_id, log_date: body.p_log_date, value: body.p_value, stat_name_snapshot: stat?.name, stat_unit_snapshot: stat?.unit }]; return send(null); }
      if (name === 'save_profile') { tables.profiles = [{ ...own, ...tables.profiles?.[0], sex: body.p_sex, date_of_birth: body.p_date_of_birth, height_cm: body.p_height_cm, activity: body.p_activity }]; return send(tables.profiles[0]); }
      if (name === 'get_avatar_seed') return send(null);
      return send(null);
    }
    const match = (/** @type {any} */ row) => [...url.searchParams].every(([key, value]) => !value.startsWith('eq.') || row[key] === undefined || String(row[key]) === value.slice(3));
    if (request.method() === 'DELETE') { tables[name] = (tables[name] ?? []).filter((row) => !match(row)); return send([]); }
    if (request.method() === 'PATCH') { const rows = (tables[name] ?? []).filter(match); for (const row of rows) Object.assign(row, body); return send(request.headers().accept?.includes('object') ? rows[0] ?? null : rows); }
    if (request.method() === 'POST') {
      const rows = (Array.isArray(body) ? body : [body]).map((row) => ({ ...(name === 'exercises' ? { ...ex(uuid(nextId++), ''), ...row } : ['routines', 'templates', 'tracked_stats'].includes(name) ? { ...own, id: uuid(nextId++), ...(name === 'templates' ? { routines: own, exercise_ids: [] } : name === 'routines' ? { schedule_mode: 'weekly', templates: [], routine_schedules: [] } : {}), ...row } : row) }));
      tables[name] = [...(tables[name] ?? []).filter((held) => !rows.some((row) => row.id ? row.id === held.id : name === 'user_state' && row.key === held.key)), ...rows];
      return send(request.headers().accept?.includes('object') ? rows[0] : rows, 201);
    }
    let rows = tables[name] ?? [];
    if (name === 'workout_history') {
      for (const filter of url.searchParams.getAll('workout_date')) {
        const [op, value] = [filter.slice(0, filter.indexOf('.')), filter.slice(filter.indexOf('.') + 1)];
        rows = rows.filter((row) => op === 'eq' ? row.workout_date === value : op === 'gte' ? row.workout_date >= value : op === 'lt' ? row.workout_date < value : op === 'lte' ? row.workout_date <= value : true);
      }
      rows = [...rows].sort((a, b) => b.workout_date.localeCompare(a.workout_date) || (b.session_no ?? 1) - (a.session_no ?? 1));
      const total = rows.length;
      const limit = Number(url.searchParams.get('limit'));
      if (limit) rows = rows.slice(0, limit);
      if (request.method() === 'HEAD') return route.fulfill({ headers: { ...headers, 'content-range': `*/${total}` } });
    }
    return send(request.headers().accept?.includes('object') ? rows[0] ?? null : rows);
  });
  return state;
}

/** @param {import('@playwright/test').Page} page */
export async function signIn(page) {
  await page.goto('/');
  await page.locator('.auth-mode-switch').last().click();
  await page.getByLabel('Username', { exact: true }).fill('alex');
  await page.locator('input[autocomplete=current-password]').fill('training');
  await page.locator('form button[type=submit]').click();
  await page.locator('.boot-overlay').waitFor({ state: 'detached' });
}
