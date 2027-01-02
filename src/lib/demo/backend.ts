/** Stands in for the server while somebody tries the app. One account, kept in memory. */
import { addDays, toDateStr } from '$lib/dates';
import { REQUIRED_SCHEMA } from '$lib/schemaVersion';
import { exerciseFrom, identityOf, variationOf, type ExerciseRef } from '$lib/training/library';
import { range, usualPlates, USUAL_BARS } from '$lib/training/places';
import { DEMO_USER } from './mode';

// Rows are whatever the tables hold, as in the database client.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const own = { user_id: DEMO_USER };
let count = 0;
const uuid = () => `${String(++count).padStart(8, '0')}-0000-4000-8000-00000000de30`;
const REFUSED = new Set(['register_username', 'rename_username', 'create_api_key', 'delete_own_account', 'copy_routine', 'bookmark_routine', 'account_archive', 'restore_archive']);

/** Name, sets, reps, top of the range, load twelve weeks ago, load now. */
type Spec = [name: string, sets: number, reps: number, max: number | null, from: number, to: number];
export const WORKOUTS: [name: string, color: number, lifts: Spec[]][] = [
	['Push', 242, [['Barbell bench press', 3, 6, 8, 60, 77.5], ['Incline dumbbell press', 3, 8, 10, 20, 27.5], ['Dumbbell lateral raise', 3, 12, 15, 7.5, 10], ['Triceps pushdown', 3, 10, 12, 20, 30]]],
	['Pull', 120, [['Barbell row', 3, 6, 8, 50, 67.5], ['Lat pulldown', 3, 8, 10, 45, 60], ['Dumbbell hammer curl', 3, 10, 12, 10, 15]]],
	['Legs', 30, [['Barbell back squat', 3, 5, null, 75, 102.5], ['Romanian deadlift', 3, 8, 10, 60, 85], ['Leg press', 3, 10, 12, 100, 145]]]
];
/** Days from today, so there is always a workout to start. */
const WEEK: Record<number, number> = { 0: 0, 1: 1, 3: 2, 4: 0 };

const logged = (ex: Row, reps: (number | null)[], loads: number[]) => ({
	catalog_key: ex.catalog_key, exercise_id: ex.id, name: ex.name, exercise_type: ex.exercise_type, exercise_is_pr: false, target_sets: ex.target_sets, target_reps: ex.target_reps, target_reps_max: ex.target_reps_max,
	target_minutes: ex.target_minutes, target_seconds: ex.target_seconds, increment: ex.increment, weight_before: ex.current_weight, weight_after: ex.current_weight,
	sets: reps.map((n, i) => ({ set_number: i + 1, reps_completed: ex.exercise_type === 'time' ? null : n, seconds_completed: ex.exercise_type === 'time' ? n : null, weight: loads[i] ?? ex.current_weight, is_pr: false }))
});
const finished = (date: string, template: Row, exercises: Row[], seconds: number, began = Date.parse(`${date}T17:30:00`)): Row => ({
	...own, workout_date: date, session_no: 1, template_id: template.id, template_name_snapshot: template.name, workout_status: 0, is_skipped: false, duration_seconds: seconds, is_perfect_day: false, created_at: new Date(began + seconds * 1000).toISOString(),
	performance_snapshot: { started_at: began, total_sets: exercises.reduce((n, ex) => n + ex.sets.length, 0), total_volume_kg: exercises.reduce((n, ex) => n + ex.sets.reduce((m: number, s: Row) => m + (s.weight ?? 0) * (s.reps_completed ?? 0), 0), 0) },
	workout_snapshot: { template_name: template.name, exercises }
});

export function account(today = toDateStr(new Date())): Record<string, Row[]> {
	const routine = uuid(), weekday = new Date(`${today}T12:00`).getDay(), exercises: Row[] = [], templates: Row[] = [];
	const lift = ([name, target_sets, target_reps, target_reps_max, , current_weight]: Spec): Row => {
		const v = variationOf({ name }), base = v ? exerciseFrom(v) : { exercise_type: 'reps', increment: 2.5, rest_minutes: 2, rest_seconds: 0, target_minutes: null, target_seconds: null, catalog_key: null, catalog_muscle_ids: null };
		const row = { ...own, setup_label: null, catalog_exercise_id: null, notes: null, ...base, id: uuid(), increment: 2.5, name, target_sets, target_reps, target_reps_max, current_weight };
		exercises.push(row);
		return row;
	};
	for (const [name, color, lifts] of WORKOUTS) templates.push({ id: uuid(), name, routine_id: routine, exercise_ids: lifts.map((spec) => lift(spec).id), routines: own, color, icon: 1 });
	const spare = lift(['Dumbbell bench press', 3, 8, 10, 0, 30]), held = new Map(exercises.map((ex) => [ex.id, ex]));
	const history: Row[] = [];
	for (let back = 84; back > 0; back--) {
		const date = addDays(today, -back), at = WEEK[(((-back) % 7) + 7) % 7];
		if (at == null) continue;
		const template = templates[at], share = 1 - back / 84;
		history.push(finished(date, template, WORKOUTS[at][2].map(([, sets, reps, max, from, to], i) => {
			const ex = held.get(template.exercise_ids[i])!, step = ex.increment, top = (to - from) / step, now = share * top, kg = from + Math.floor(now) * step;
			// Reps climb inside the range until the load goes up.
			const best = reps + Math.floor((now % 1) * ((max ?? reps) - reps + 1));
			return logged({ ...ex, current_weight: kg }, Array.from({ length: sets }, (_, n) => Math.max(reps - 1, best - (n === sets - 1 && back % 3 ? 1 : 0))), []);
		}), (46 + back % 9) * 60));
	}
	const day = (n: number) => addDays(today, n), stamp = `${today}T07:00:00Z`;
	const schedule = Array.from({ length: 7 }, (_, d) => ({ day_of_week: d, template_id: templates[WEEK[(d - weekday + 7) % 7]]?.id ?? null }));
	return {
		usernames: [{ ...own, username: 'demo', active_routine_id: routine, preferences: {} }],
		routines: [{ ...own, id: routine, name: 'Push pull legs', schedule_mode: 'weekly', routine_schedules: schedule, templates: templates.map(({ id }) => ({ id })) }],
		schedule: schedule.map((row) => ({ ...own, ...row })), routine_schedules: schedule.map((row) => ({ ...row, routine_id: routine })), templates, exercises, workout_history: history,
		profiles: [{ ...own, height_cm: 178, sex: null, date_of_birth: null, activity: 'moderate', training: { goal: 'muscle', level: 'intermediate', days_per_week: 4, minutes: 60, weight_target: { kg: 80, by: null }, targets: [{ name: 'Barbell bench press', catalog_key: exercises[0].catalog_key, kg: 100, reps: 1, by: day(90) }] } }],
		check_ins: Array.from({ length: 10 }, (_, i) => ({ ...own, day: day(-i - 1), sleep_hours: 7 + (i % 3) / 2, sleep_quality: 4, energy: 3 + i % 2, stress: 2, soreness: 2, sore: {}, pain: {}, note: null, tags: [], bed_minute: -40, wake_minute: 410, marks: {}, updated_at: stamp })),
		body_readings: Array.from({ length: 24 }, (_, i) => ({ ...own, id: uuid(), measured_at: `${day(-i * 3)}T07:00:00Z`, weight_kg: Math.round((78.4 - i * 0.09 + (i % 3) * 0.25) * 10) / 10, heart_rate: null, impedance_ohms: null, impedance_source: null, captured_version: 2, source: 'manual', device_label: null, profile_snapshot: null })),
		user_state: [{ ...own, key: 'onboarding', value: { done: true }, updated_at: stamp }, ...kitRows(exercises[0], spare, stamp)],
		activity_days: [], activity_sessions: [], planned_sessions: [], training_blocks: [], profile_shares: [], tracked_stats: [], stat_logs: [], api_keys: []
	};
}
/** A gym and a backup for the bench press, so both can be tried. */
function kitRows(bench: Row, spare: Row, updated_at: string): Row[] {
	const value = { at: 1, place: 'demo-gym', places: [{ id: 'demo-gym', name: 'Demo gym', unit: 'kg', kit: [], bars: USUAL_BARS.kg, plates: usualPlates('kg'), dumbbells: range(2.5, 50, 2.5), stacks: {} }], backups: { [identityOf(bench as ExerciseRef)]: `id:${spare.id}` }, waiting: {} };
	return [{ ...own, key: 'kit', value, updated_at }];
}

let tables: Record<string, Row[]> | null = null;
const held = () => tables ??= account();
/** The load for next time, by the rule the server has. */
export function nextWeight(item: Row, reps: (number | null)[], loads: (number | null)[]): number | null {
	const goal = item.target_reps_max ?? item.target_reps, now = item.current_weight;
	if (item.exercise_type !== 'reps' || now == null || item.hold || !item.increment || !reps.length || !reps.every((n) => (n ?? 0) >= goal)) return null;
	const less = variationOf({ name: item.name ?? '', catalog_key: item.catalog_key })?.counts === 'assist', used = loads.map((kg) => kg ?? now);
	return less ? Math.max(0, Math.min(now, ...used) - item.increment) : Math.min(500, Math.max(now, Math.min(...used)) + item.increment);
}

function call(name: string, p: Row): unknown {
	const t = held(), one = <T extends Row>(table: string, match: (row: Row) => boolean, row: T) => { t[table] = [...(t[table] ?? []).filter((r) => !match(r)), row]; return row; };
	const same = (row: Row) => row.workout_date === p.p_workout_date && (row.session_no ?? 1) === (p.p_session ?? 1);
	switch (name) {
		case 'app_schema_version': return REQUIRED_SCHEMA;
		case 'is_username_available': return false;
		case 'save_workout_progress': return one('workout_history', same, { ...own, workout_date: p.p_workout_date, session_no: p.p_session ?? 1, template_id: p.p_template_id, template_name_snapshot: p.p_template_name, workout_status: 3, is_skipped: false, duration_seconds: null, is_perfect_day: false, performance_snapshot: p.p_performance_snapshot, workout_snapshot: { in_progress: true }, created_at: new Date().toISOString() });
		case 'complete_workout_session': {
			const updated: Row[] = [], rows = (p.p_exercises as Row[]).map((item) => {
				const at = Array.from({ length: item.set_count ?? item.target_sets }, (_, i) => i), timed = item.exercise_type === 'time', info = (i: number): Row => item.set_details?.[i] ?? {};
				const values = at.map((i) => (timed ? p.p_times : p.p_reps)?.[`${item.id}-${i}`] ?? null), loads = at.map((i) => info(i).weight ?? item.current_weight), work = at.filter((i) => info(i).type !== 'warmup');
				const next = nextWeight(item, work.map((i) => values[i]), work.map((i) => loads[i])), lib = t.exercises.find((ex) => ex.id === item.id);
				if (next != null && lib) { lib.current_weight = next; updated.push({ id: item.id, current_weight: next }); }
				const row = logged(item, values, loads);
				return { ...row, ...(next != null ? { weight_after: next } : {}), ...(item.exercise_note ? { note: item.exercise_note } : {}), sets: row.sets.map((set, i) => { const { type, rir, distance } = info(i); return { ...set, ...(type ? { type } : {}), ...(rir != null ? { rir } : {}), ...(distance ? { distance } : {}) }; }) };
			});
			const seconds = Math.max(1, Math.round(p.p_duration_seconds)), log: Row = { ...finished(p.p_workout_date, { id: p.p_template_id, name: p.p_template_name }, rows, seconds, Date.now() - seconds * 1000), session_no: p.p_session ?? 1 };
			if (p.p_exercises[0]?.session_note) log.workout_snapshot.notes = p.p_exercises[0].session_note;
			return { workout: one('workout_history', same, log), updated_exercises: updated };
		}
		case 'amend_workout_log': {
			const log = structuredClone(t.workout_history.find(same)!);
			for (const item of log.workout_snapshot.exercises) { const edit = p.p_exercises[item.exercise_id]; if (edit) item.sets = edit.sets.map((set: Row, i: number) => ({ set_number: i + 1, reps_completed: null, seconds_completed: null, is_pr: false, ...set, type: set.type === 'working' ? undefined : set.type })); }
			Object.assign(log.workout_snapshot, { notes: p.p_notes, amended: true });
			return one('workout_history', same, log);
		}
		case 'skip_workout_log': return one('workout_history', same, { ...own, workout_date: p.p_workout_date, session_no: p.p_session ?? 1, template_id: p.p_template_id ?? null, template_name_snapshot: p.p_template_name ?? null, workout_status: 1, is_skipped: true, duration_seconds: null, is_perfect_day: false, performance_snapshot: {}, workout_snapshot: null, created_at: new Date().toISOString() });
		case 'delete_workout_log': t.workout_history = t.workout_history.filter((row) => !same(row)); return null;
		case 'cancel_workout_draft': t.workout_history = t.workout_history.filter((row) => !same(row) || row.workout_status === 0); return null;
		case 'rate_workout': return Object.assign(t.workout_history.find(same)!, p.p_details);
		case 'save_athlete': return Object.assign(t.profiles[0], { training: p.p_training }).training;
		case 'save_profile': return Object.assign(t.profiles[0], { sex: p.p_sex, date_of_birth: p.p_date_of_birth, height_cm: p.p_height_cm, activity: p.p_activity });
		case 'save_user_preferences': t.usernames[0].preferences = p.p_preferences; return null;
		case 'save_check_in': {
			const { bed: _, wake: __, marks, ...entry } = p.p_entry, old = t.check_ins.find((row) => row.day === entry.day);
			return one('check_ins', (row) => row === old, { ...own, sleep_hours: null, sleep_quality: null, energy: null, stress: null, soreness: null, sore: {}, pain: {}, note: null, tags: [], bed_minute: null, wake_minute: null, ...old, ...entry, marks: Object.fromEntries(Object.entries({ ...old?.marks, ...marks }).filter(([, v]) => v != null)), updated_at: new Date().toISOString() });
		}
		case 'save_plan': {
			const old = t.planned_sessions.find((row) => row.id === p.p_plan.id), kinds = ['days', 'cycle_slots', 'on_date'].some((key) => p.p_plan[key] != null);
			return one('planned_sessions', (row) => row === old, { ...own, id: uuid(), routine_id: null, days: null, cycle_slots: null, on_date: null, main: false, replaces: null, template_id: null, activity: null, name: null, start_minute: null, minutes: null, distance_m: null, grace_minutes: null, off: false, note: null, starts_on: null, ends_on: null, created_at: new Date().toISOString(), ...old, ...(kinds ? { days: null, cycle_slots: null, on_date: null } : {}), ...p.p_plan });
		}
		case 'save_training_block': { const old = t.training_blocks.find((row) => row.id === p.p_block.id), row = { ...own, id: uuid(), created_at: new Date().toISOString(), status: 'active', ...old, ...p.p_block }; t.training_blocks = [row, ...t.training_blocks.filter((item) => item !== old)]; return row; }
		case 'save_activity': for (const entry of p.p_days as Row[]) { const old = t.activity_days.find((row) => row.day === entry.day); one('activity_days', (row) => row === old, { ...own, hours: null, night: null, phone: null, ...old, ...entry, updated_at: new Date().toISOString() }); } t.activity_sessions.push(...(p.p_sessions as Row[]).map((row) => ({ ...own, ...row }))); return p.p_days.length;
		case 'deliver_reading': case 'save_body_reading': {
			const fields = p.p_data ?? Object.fromEntries(Object.entries(p).map(([key, value]) => [key.slice(2), value])), id = p.p_id ?? uuid(), old = t.body_readings.find((item) => item.id === id);
			return one('body_readings', (item) => item === old, { ...own, profile_snapshot: null, ...old, ...fields, id, measured_at: fields.measured_at ?? old?.measured_at ?? new Date().toISOString() });
		}
		case 'save_template_exercises': {
			const rows = (p.p_exercises as Row[]).map((row) => { const old = t.exercises.find((item) => item.id === row.id); return { ...own, ...old, ...row, id: old?.id ?? uuid() }; });
			t.exercises = [...t.exercises.filter((item) => !rows.some((row) => row.id === item.id)), ...rows];
			const saved = t.templates.find((item) => item.id === p.p_template_id);
			if (saved) saved.exercise_ids = rows.map((row) => row.id);
			return rows;
		}
		case 'create_template': { const row = { id: uuid(), name: p.p_name, routine_id: p.p_routine_id, exercise_ids: [], routines: own, color: 242, icon: 1 }; t.templates.push(row); return row; }
		case 'set_active_routine': t.usernames[0].active_routine_id = p.p_routine_id; t.schedule = week(t, p.p_routine_id); return null;
		case 'save_routine_schedule': case 'reset_routine_to_weekly': {
			const row = t.routines.find((item) => item.id === p.p_routine_id)!;
			Object.assign(row, { schedule_mode: 'weekly', cycle_slots: null, cycle_length: null });
			if (p.p_schedule) { t.routine_schedules = [...t.routine_schedules.filter((item) => item.routine_id !== row.id), ...(p.p_schedule as Row[]).map((item) => ({ ...item, routine_id: row.id }))]; row.routine_schedules = p.p_schedule; }
			if (t.usernames[0].active_routine_id === row.id) t.schedule = week(t, row.id);
			return null;
		}
		case 'save_routine_cycle': Object.assign(t.routines.find((item) => item.id === p.p_routine_id)!, { schedule_mode: 'cycle', cycle_length: p.p_length, cycle_anchor_date: p.p_anchor_date, cycle_slots: p.p_slots }); return null;
		case 'import_workout_program': {
			const cycle = p.p_mode === 'cycle', days = (p.p_days as (string | null)[]).map((template_id, day_of_week) => ({ day_of_week, template_id }));
			const row = { ...own, id: p.p_id, name: p.p_name, schedule_mode: p.p_mode, routine_schedules: cycle ? [] : days, templates: p.p_templates, ...(cycle ? { cycle_length: p.p_days.length, cycle_anchor_date: p.p_anchor, cycle_slots: p.p_days } : {}) };
			t.routines.push(row); t.templates.push(...(p.p_templates as Row[]).map((item) => ({ ...item, routine_id: row.id, routines: own }))); t.exercises.push(...(p.p_exercises as Row[]).map((item) => ({ ...own, setup_label: null, notes: null, ...item })));
			if (!cycle) t.routine_schedules.push(...days.map((item) => ({ ...item, routine_id: row.id })));
			return row;
		}
		case 'update_template_display_orders': return null;
		case 'delete_own_routine': t.routines = t.routines.filter((row) => row.id !== p.p_routine_id); t.templates = t.templates.filter((row) => row.routine_id !== p.p_routine_id); return null;
		case 'save_tracked_stats': return t.tracked_stats = (p.p_stats as Row[]).map((row) => ({ ...own, ...row, id: row.id ?? uuid() }));
		case 'save_stat_log': { const stat = t.tracked_stats.find((row) => row.id === p.p_stat_id); one('stat_logs', (row) => row.stat_id === p.p_stat_id && row.log_date === p.p_log_date, { ...own, stat_id: p.p_stat_id, log_date: p.p_log_date, value: p.p_value, stat_name_snapshot: stat?.name, stat_unit_snapshot: stat?.unit }); return null; }
		default: return null;
	}
}
const week = (t: Record<string, Row[]>, id: string) => Array.from({ length: 7 }, (_, d) => ({ ...own, day_of_week: d, template_id: t.routine_schedules.find((row) => row.routine_id === id && row.day_of_week === d)?.template_id ?? null }));

/** The filters of the data API that the app uses. A column nobody filled in does not exclude a row. */
function matches(row: Row, params: URLSearchParams): boolean {
	return [...params].every(([key, filter]) => {
		if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or', 'and'].includes(key) || row[key] === undefined) return true;
		const at = filter.indexOf('.'), op = filter.slice(0, at), want = filter.slice(at + 1), value = row[key], text = String(value);
		if (op === 'in') return want.slice(1, -1).split(',').map((item) => item.replace(/^"|"$/g, '')).includes(text);
		if (op === 'is') return text === want;
		if (op === 'eq') return text === want;
		if (op === 'neq') return text !== want;
		if (op === 'gte') return text >= want;
		if (op === 'gt') return text > want;
		if (op === 'lte') return text <= want;
		return op === 'lt' ? text < want : true;
	});
}
const ORDER: Record<string, (a: Row, b: Row) => number> = {
	workout_history: (a, b) => b.workout_date.localeCompare(a.workout_date) || (b.session_no ?? 1) - (a.session_no ?? 1),
	body_readings: (a, b) => b.measured_at.localeCompare(a.measured_at), stat_logs: (a, b) => b.log_date.localeCompare(a.log_date)
};

export async function answer(request: Request, user: object): Promise<Response> {
	const url = new URL(request.url), name = url.pathname.split('/').pop() ?? '', object = !!request.headers.get('accept')?.includes('object');
	const refuse = () => Response.json({ code: 'demo', message: 'This needs an account. The demo has none.' }, { status: 403 });
	// Callers may change what they get, and a server would have sent a copy.
	const send = (value: unknown, status = 200) => Response.json(value ?? null, { status });
	if (url.pathname.includes('/auth/v1/')) return name === 'logout' ? new Response(null, { status: 204 }) : name === 'user' && request.method === 'GET' ? send(user) : refuse();
	if (!url.pathname.includes('/rest/v1/')) return refuse();
	const text = request.method === 'GET' || request.method === 'HEAD' ? '' : await request.text(), body = text ? JSON.parse(text) : null, t = held();
	if (url.pathname.includes('/rpc/')) return REFUSED.has(name) ? refuse() : send(call(name, body ?? {}));
	const hit = (row: Row) => matches(row, url.searchParams);
	if (request.method === 'DELETE') { t[name] = (t[name] ?? []).filter((row) => !hit(row)); return send([]); }
	if (request.method === 'PATCH') { const rows = (t[name] ?? []).filter(hit); for (const row of rows) Object.assign(row, body); return send(object ? rows[0] : rows); }
	if (request.method === 'POST') {
		const rows: Row[] = (Array.isArray(body) ? body : [body]).map((row: Row) => ({ ...own, ...(name === 'user_state' ? {} : { id: uuid() }), ...(name === 'routines' ? { schedule_mode: 'weekly', templates: [], routine_schedules: [] } : name === 'exercises' ? { setup_label: null, notes: null, target_reps_max: null } : {}), ...row }));
		const keys = url.searchParams.get('on_conflict')?.split(',') ?? (name === 'user_state' ? ['key'] : ['id']);
		t[name] = [...(t[name] ?? []).filter((old) => !rows.some((row) => keys.every((key) => old[key] === row[key]))), ...rows];
		return send(object ? rows[0] : rows, 201);
	}
	let rows = (t[name] ?? []).filter(hit);
	if (ORDER[name]) rows = rows.sort(ORDER[name]);
	const total = rows.length, offset = Number(url.searchParams.get('offset')) || 0, limit = Number(url.searchParams.get('limit'));
	if (request.method === 'HEAD') return new Response(null, { headers: { 'content-range': `*/${total}` } });
	rows = rows.slice(offset, limit ? offset + limit : undefined);
	return new Response(JSON.stringify(object ? rows[0] ?? null : rows), { headers: { 'content-type': 'application/json', 'content-range': `0-${Math.max(0, rows.length - 1)}/${total}` } });
}
