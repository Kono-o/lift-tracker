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
  current_weight: 60, increment: 2.5, rest_minutes: 1, rest_seconds: 30, catalog_exercise_id: null, catalog_muscle_ids: null, notes: null, ...over });

/** @param {any} item @param {(number|null)[]} values @param {(number|null)[]} [loads] */
function loggedExercise(item, values, loads = []) {
  const timed = item.exercise_type === 'time';
  return {
    exercise_id: item.id, name: item.name, exercise_type: item.exercise_type, exercise_is_pr: false, target_sets: item.target_sets, target_reps: item.target_reps,
    target_minutes: item.target_minutes, target_seconds: item.target_seconds, increment: item.increment, weight_before: item.current_weight, weight_after: item.current_weight,
    sets: values.map((v, i) => ({ set_number: i + 1, reps_completed: timed ? null : v, seconds_completed: timed ? v : null, weight: timed ? null : loads[i] ?? item.current_weight, is_pr: false }))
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
 * @param {{ schema?: number; history?: boolean; restToday?: boolean }} [options]
 */
export async function installBackend(page, { schema = 20261226, history = true, restToday = false } = {}) {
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
  /** @type {{ name: string; body: any }[]} */
  const calls = [];
  const state = { tables, calls, offline: false, delay: 0, schema };
  let nextId = 100;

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
    const put = (/** @type {any} */ log) => {
      tables.workout_history = [...tables.workout_history.filter((row) => row.workout_date !== log.workout_date), log];
      return log;
    };
    if (url.pathname.includes('/rpc/')) {
      if (name === 'app_schema_version') return state.schema ? send(state.schema) : send({ code: 'PGRST202', message: 'Could not find the function' }, 404);
      if (name === 'save_workout_progress') return send(put({ ...own, workout_date: body.p_workout_date, template_id: body.p_template_id, template_name_snapshot: body.p_template_name,
        workout_status: 3, is_skipped: false, duration_seconds: null, performance_snapshot: body.p_performance_snapshot, workout_snapshot: { in_progress: true } }));
      if (name === 'complete_workout_session') {
        const log = finished(body.p_workout_date, body.p_template_name, body.p_exercises.map((/** @type {any} */ item) => {
          const count = item.set_count ?? item.target_sets;
          const row = loggedExercise(item, Array.from({ length: count }, (_, i) => (item.exercise_type === 'time' ? body.p_times : body.p_reps)[`${item.id}-${i}`] ?? null),
            Array.from({ length: count }, (_, i) => item.set_details?.[i]?.weight ?? item.current_weight));
          row.sets = row.sets.map((set, i) => ({ ...set, ...(item.set_details?.[i]?.type ? { type: item.set_details[i].type } : {}), ...(item.set_details?.[i]?.rir != null ? { rir: item.set_details[i].rir } : {}) }));
          return { ...row, ...(item.exercise_note ? { note: item.exercise_note } : {}) };
        }), Math.max(1, Math.round(body.p_duration_seconds / 60)));
        log.template_id = body.p_template_id;
        if (body.p_exercises[0]?.session_note) Object.assign(log.workout_snapshot, { notes: body.p_exercises[0].session_note });
        return send({ workout: put(log), updated_exercises: [] });
      }
      if (name === 'amend_workout_log') {
        const log = structuredClone(tables.workout_history.find((row) => row.workout_date === body.p_workout_date));
        for (const item of log.workout_snapshot.exercises) {
          const edit = body.p_exercises[item.exercise_id];
          if (edit) item.sets = edit.sets.map((/** @type {any} */ set, /** @type {number} */ i) => ({ set_number: i + 1, reps_completed: null, seconds_completed: null, is_pr: false, ...set, type: set.type === 'working' ? undefined : set.type }));
        }
        Object.assign(log.workout_snapshot, { notes: body.p_notes, amended: true });
        return send(put(log));
      }
      if (name === 'delete_workout_log') { tables.workout_history = tables.workout_history.filter((row) => row.workout_date !== body.p_workout_date); return send(null); }
      if (name === 'cancel_workout_draft') { tables.workout_history = tables.workout_history.filter((row) => row.workout_date !== body.p_workout_date || row.workout_status === 0); return send(null); }
      return send(null);
    }
    if (request.method() === 'POST') {
      const rows = (Array.isArray(body) ? body : [body]).map((row) => ({ ...(name === 'exercises' ? { ...ex(uuid(nextId++), ''), ...row } : row) }));
      tables[name] = [...(tables[name] ?? []), ...rows];
      return send(rows, 201);
    }
    let rows = tables[name] ?? [];
    if (name === 'workout_history') {
      for (const filter of url.searchParams.getAll('workout_date')) {
        const [op, value] = [filter.slice(0, filter.indexOf('.')), filter.slice(filter.indexOf('.') + 1)];
        rows = rows.filter((row) => op === 'eq' ? row.workout_date === value : op === 'gte' ? row.workout_date >= value : op === 'lt' ? row.workout_date < value : op === 'lte' ? row.workout_date <= value : true);
      }
      rows = [...rows].sort((a, b) => b.workout_date.localeCompare(a.workout_date));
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
