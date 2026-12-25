/**
 * Every endpoint, once. The router, the OpenAPI file, the docs page and the MCP tools
 * are all generated from this table.
 */
import { addDays, parseDateStr } from '$lib/dates';
import { readPreferences } from '$lib/preferences';
import { advise, estimated1rm, exerciseHistory, exerciseSession, isFinished, lastSession, muscleSets, weekStartOf, weekStreak } from '$lib/training/analytics';
import { findMovement, muscleName, searchLibrary } from '$lib/training/library';
import { toDisplayLoad } from '$lib/units';
import { applyExerciseOverride } from '$lib/training/plan';
import { addMonths, ApiError, dayStart, invalid, missing, type Context } from './core';
import { duration, exerciseFromSets, findExercise, mass, note, number, oneOrMany, only, rawExercise, rawSet, readExercise, repRange, text, type InputExercise } from './input';
import type { Node, SchemaName } from './schema';
import {
	allHistories, calendar, daysAgo, entryOut, exerciseOut, metricOut, movementOut, nextPlanned, plannedWorkout, readingOut, recordsOut, routineOut, sessionOut,
	SET_COLUMNS, setRows, statusName, templateOn, total, WEEKDAYS, weekday, workoutOut, type Plan
} from './shape';

type Json = Record<string, any>;
export type Param = { name: string; about: string; type?: 'string' | 'integer' | 'boolean'; example?: string; enum?: readonly string[]; default?: string };
export type Route = {
	method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	path: string;
	/** operationId, and the tool name for AI clients. */
	name: string;
	group: string;
	summary: string;
	about?: string;
	query?: Param[];
	body?: { about: string; schema: Json; example: unknown };
	returns: SchemaName | [SchemaName] | null;
	/** Paged lists get limit, after and order. */
	paged?: boolean;
	csv?: boolean;
	/** Left out of the MCP tools. */
	quiet?: boolean;
	status?: number;
	run: (ctx: Context) => Promise<unknown>;
	/** Rows for CSV when they differ from the JSON. */
	rows?: (ctx: Context) => Promise<{ rows: Json[]; columns?: string[] }>;
};

const p = {
	from: { name: 'from', about: 'First day. YYYY-MM-DD, today, yesterday or a span such as -30d, -12w, -6m, -1y', example: '-30d' },
	to: { name: 'to', about: 'Last day, included', example: 'today' },
	exercise: { name: 'exercise', about: 'Only workouts with this exercise. Name or id', example: 'Bench press' },
	status: { name: 'status', about: 'completed by default', enum: ['completed', 'in_progress', 'skipped', 'rest', 'all'] },
	since: { name: 'updated_since', about: 'Only rows changed after this time, for syncing', example: '2026-12-01T00:00:00Z' }
} satisfies Record<string, Param>;
const PATHS: Record<string, string> = {
	date: 'The day: YYYY-MM-DD, today, yesterday or latest', exercise: 'Exercise name or id. Case does not matter', routine: 'Routine name or id, or active', metric: 'Metric name or id', id: 'The id'
};
export const pathAbout = (name: string) => PATHS[name] ?? name;

/* ---- request bodies ---- */
const weightSchema = { type: ['number', 'string'], description: 'In the request’s units, or text with its own unit such as "135 lb"' };
const setSchema = {
	type: 'object', additionalProperties: false, properties: {
		reps: { type: 'integer' }, weight: weightSchema, seconds: { type: ['integer', 'string'], description: 'For timed sets, instead of reps' },
		type: { type: 'string', enum: ['working', 'warmup', 'drop', 'failure'] }, rir: { type: 'integer', description: 'Reps left in reserve' }, rpe: { type: 'number' }, count: { type: 'integer', description: 'Repeat this set' }
	}
};
const setsSchema = { description: 'Text such as "3x8@60" or "8@60, 7@60", a list of sets, or a number together with reps', oneOf: [{ type: 'string' }, { type: 'integer' }, { type: 'array', items: { anyOf: [setSchema, { type: 'integer' }, { type: 'string' }] } }] };
const loggedSchema = {
	type: 'object', required: ['exercise'], properties: {
		exercise: { type: 'string', description: 'Name or id. An unknown name becomes a new exercise' }, sets: setsSchema, reps: { type: 'integer' }, weight: weightSchema, seconds: { type: ['integer', 'string'] }, note: { type: 'string' }
	}
};
const workoutProps = {
	date: { type: 'string', description: 'YYYY-MM-DD, today or yesterday. Defaults to today' }, name: { type: 'string', description: 'A name from your routines links the workout to it' },
	duration_minutes: { type: 'number' }, duration_seconds: { type: 'integer' }, started_at: { type: 'string', format: 'date-time' }, ended_at: { type: 'string', format: 'date-time' },
	notes: { type: 'string' }, exercises: { type: 'array', items: loggedSchema }
};
const WORKOUT_FIELDS = Object.keys(workoutProps);

const weighProps = { weight: weightSchema, measured_at: { type: 'string', format: 'date-time', description: 'Defaults to now. Required in a list' }, heart_rate: { type: ['integer', 'null'] }, device: { type: ['string', 'null'], description: 'Where it came from' } };
const entryProps = { value: { type: 'number' }, date: { type: 'string', description: 'Defaults to today. Required in a list' }, unit: { type: 'string', description: 'Used when the metric is new. Up to 6 characters' } };
const metricProps = { name: { type: 'string', description: 'Up to 24 characters' }, unit: { type: 'string', description: 'Up to 6 characters' }, target: { type: ['number', 'null'] }, lower_is_better: { type: 'boolean', description: 'Whether the target is a ceiling' } };
const SEXES = ['male', 'female', 'other'];
const ACTIVITY = ['sedentary', 'light', 'moderate', 'high', 'athlete'];
const accountProps = {
	weekly_goal: { type: 'integer', description: 'Sessions a week the streak expects, 1 to 7' }, units: { type: 'string', enum: ['kg', 'lb'], description: 'What the app shows. The API stays in kg unless asked' }, week_starts_on: { type: 'string', enum: ['Sunday', 'Monday'] },
	profile: { type: 'object', properties: { height_cm: { type: ['number', 'null'] }, sex: { type: ['string', 'null'], enum: [...SEXES, null] }, date_of_birth: { type: ['string', 'null'], format: 'date' }, activity: { type: ['string', 'null'], enum: [...ACTIVITY, null] } } }
};

/* ---- shared reads ---- */
const plan = (ctx: Context, active = true): Promise<Plan> => ctx.call('routines', active ? { active: true } : {});
const allLogs = async (ctx: Context, args: Json = {}): Promise<Json[]> => {
	const out: Json[] = [];
	for (let after: string | undefined; ;) {
		const rows: Json[] = await ctx.call('workouts', { statuses: [0], limit: 1000, ...args, ...(after ? { after } : {}) });
		out.push(...rows);
		if (rows.length < 1000) return out;
		after = rows[rows.length - 1].workout_date;
	}
};
async function logOn(ctx: Context, value: string): Promise<Json> {
	if (value === 'latest') {
		const [row] = await ctx.call('workouts', { statuses: [0], limit: 1 });
		if (!row) throw missing('No workouts have been logged yet');
		return row;
	}
	const date = await ctx.date(value, 'date');
	const [row] = await ctx.call('workouts', { from: date, to: date, limit: 1 });
	if (!row) throw missing(`Nothing is logged on ${date}`);
	return row;
}
async function exerciseBy(ctx: Context, ref: string): Promise<{ row: Json; library: Json[] }> {
	const library: Json[] = await ctx.call('exercises');
	const row = findExercise(ref, library as { id: string; name: string }[]);
	if (!row) {
		const close = library.filter((item) => ref.toLowerCase().split(/\W+/).some((word) => word.length > 2 && item.name.toLowerCase().includes(word))).slice(0, 5).map((item) => item.name);
		throw missing(`There is no exercise called "${ref}"`, close.length ? `Did you mean ${close.join(', ')}?` : 'GET /exercises lists the names.');
	}
	return { row, library };
}
async function routineBy(ctx: Context, ref: string, all: Plan): Promise<Json> {
	const wanted = ref.trim().toLowerCase();
	const row = wanted === 'active' ? all.routines.find((item) => item.active) : all.routines.find((item) => item.id === wanted) ?? all.routines.find((item) => item.name.trim().toLowerCase() === wanted);
	if (!row) throw missing(wanted === 'active' ? 'No routine is active' : `There is no routine called "${ref}"`, 'GET /routines lists them.');
	return row;
}
async function metricBy(ctx: Context, ref: string): Promise<Json> {
	const wanted = ref.trim().toLowerCase();
	const list: Json[] = await ctx.call('metrics');
	const row = list.find((item) => item.id === wanted) ?? list.find((item) => item.name.trim().toLowerCase() === wanted);
	if (!row) throw missing(`There is no metric called "${ref}"`, list.length ? `You have ${list.map((item) => item.name).join(', ')}.` : 'POST /metrics/{name}/entries creates it.');
	return row;
}
const statuses = (value?: string) => value === 'all' ? {} : { statuses: [{ completed: 0, skipped: 1, rest: 2, in_progress: 3 }[value ?? 'completed']] };
async function workoutArgs(ctx: Context): Promise<Json> {
	const since = ctx.query.updated_since;
	if (since && Number.isNaN(Date.parse(since))) throw invalid('updated_since is not a time', 'updated_since', 'Use a timestamp such as 2026-12-01T00:00:00Z.');
	let exercise = ctx.query.exercise;
	if (exercise) {
		// "bench press" should find workouts logged as "Barbell bench press".
		const found = findExercise(exercise, (await ctx.call('exercises')) as { id: string; name: string }[]);
		if (found) exercise = found.name;
	}
	return { ...statuses(ctx.query.status), ...(await ctx.range()), ...(exercise ? { exercise } : {}), ...(since ? { updated_since: new Date(since).toISOString() } : {}) };
}

/* ---- writing workouts ---- */
const digest = async (value: unknown) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value))))].map((n) => n.toString(16).padStart(2, '0')).join('').slice(0, 32);
/** Match each exercise to the library, collecting the ones that have to be created. */
function resolve(inputs: InputExercise[], library: Json[]) {
	const created: Json[] = [];
	const merged = new Map<string, { row: Json; input: InputExercise }>();
	inputs.forEach((input, i) => {
		let row: Json | null = findExercise(input.ref, [...library, ...created] as { id: string; name: string }[]);
		if (!row) {
			if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(input.ref)) throw invalid(`exercises[${i}]: there is no exercise with this id`, `exercises[${i}].exercise`);
			if (!input.sets.length) throw invalid(`exercises[${i}]: "${input.ref}" is not part of this workout`, `exercises[${i}].exercise`);
			row = exerciseFromSets(input.ref, input.sets);
			created.push(row);
		}
		if (input.sets.length && (input.sets[0].seconds != null) !== (row.exercise_type === 'time')) {
			throw invalid(`${row.name} is ${row.exercise_type === 'time' ? 'timed, so send seconds' : 'counted in reps, so send reps'}`, `exercises[${i}].sets`);
		}
		const held = merged.get(row.id);
		// The same lift twice in one workout is one entry with more sets.
		if (held) held.input = { ...held.input, sets: [...held.input.sets, ...input.sets], note: [held.input.note, input.note].filter(Boolean).join('\n') || undefined };
		else merged.set(row.id, { row, input });
	});
	return { items: [...merged.values()], created };
}
const append = (log: Json, items: { row: Json; input: InputExercise }[]) => {
	const exercises: Json[] = structuredClone(log.workout_snapshot?.exercises ?? []);
	for (const { row, input } of items) {
		const held = exercises.find((item) => item.exercise_id === row.id);
		if (held) {
			held.sets = [...held.sets.map(clean), ...input.sets.map((set) => rawSet(set, Number(held.weight_before) || Number(row.current_weight) || 0))];
			if (input.note) held.note = [held.note, input.note].filter(Boolean).join('\n').slice(0, 500);
			if (held.sets.length > 24) throw invalid(`${row.name} would have more than 24 sets`);
		} else exercises.push(rawExercise(row, input.sets, input.note));
	}
	return exercises;
};
/** Records and numbering are worked out again on save. */
const clean = ({ is_pr: _, prs: __, set_number: ___, ...set }: Json) => set;
function timing(body: Json) {
	const at = (key: string) => {
		if (body[key] == null) return null;
		const value = Date.parse(body[key]);
		if (Number.isNaN(value)) throw invalid(`${key} is not a time`, key, 'Use a timestamp such as 2026-12-01T18:00:00Z.');
		return value;
	};
	const [start, end] = [at('started_at'), at('ended_at')];
	if (start && end && end <= start) throw invalid('ended_at is before started_at', 'ended_at');
	const seconds = body.duration_seconds != null ? duration(body.duration_seconds, 'duration_seconds') : body.duration_minutes != null ? Math.max(1, Math.round(number(body.duration_minutes, 'duration_minutes', 0, 1440) * 60))
		: start && end ? Math.min(86400, Math.round((end - start) / 1000)) : null;
	return { started_at: start, duration_seconds: seconds };
}
async function saveWorkout(ctx: Context, body: Json, options: { date?: string; conflict: string; fresh?: boolean }) {
	const started = body.started_at ? String(body.started_at) : null;
	const date = options.date ?? await ctx.date(String(body.date ?? started ?? 'today'), 'date');
	if (date > addDays(await ctx.today(), 1)) throw invalid('A workout cannot be in the future', 'date');
	if (!Array.isArray(body.exercises) || !body.exercises.length) throw invalid('exercises needs at least one exercise', 'exercises', 'For example [{"exercise": "Bench press", "sets": "3x8@60"}].');
	if (body.exercises.length > 50) throw invalid('A workout can have at most 50 exercises', 'exercises');
	const inputs = body.exercises.map((row: unknown, i: number) => readExercise(row, ctx.units, `exercises[${i}]`));
	if (inputs.some((row: InputExercise) => !row.sets.length)) throw invalid('Every exercise needs sets', 'exercises');
	const [library, [held], plans] = [await ctx.call('exercises'), await ctx.call('workouts', { from: date, to: date, limit: 1 }), body.name ? await plan(ctx, false) : null];
	const name = text(body.name, 'name', 80);
	const linked = name && plans ? plans.templates.find((row) => row.name.trim().toLowerCase() === name.toLowerCase()) : null;
	const { items, created } = resolve(inputs, linked ? [...library, ...plans!.exercises.filter((row) => !library.some((own: Json) => own.id === row.id))] : library);
	const adding = options.conflict === 'append' && held?.workout_status === 0;
	const when = timing(body);
	// The same request sent twice is one workout. Two identical quick sets are two sets, unless the caller names them.
	const request = ctx.idempotencyKey ? await digest([ctx.idempotencyKey]) : options.fresh ? crypto.randomUUID() : await digest([date, body]);
	const saved = await ctx.call('put_workout', {
		date, mode: options.conflict === 'error' ? 'create' : 'replace', request, new_exercises: created,
		name: name ?? (adding ? held.template_name_snapshot : null) ?? 'Workout', template_id: linked?.id ?? (adding ? held.template_id : null),
		duration_seconds: when.duration_seconds ?? (adding ? held.duration_seconds : null), started_at: when.started_at ?? (adding ? held.performance_snapshot?.started_at ?? null : null),
		notes: [adding ? held.workout_snapshot?.notes : null, note(body.notes, 'notes', 2000)].filter(Boolean).join('\n').slice(0, 2000) || null,
		exercises: adding ? append(held, items) : items.map(({ row, input }) => rawExercise(row, input.sets, input.note)),
		...(adding ? { expected: held.updated_at } : {})
	});
	if (created.length && !saved.replayed) ctx.meta.created_exercises = [...(ctx.meta.created_exercises as string[] ?? []), ...created.map((row) => row.name)];
	return workoutOut(saved.workout, ctx.units);
}

/* ---- totals ---- */
async function buckets(ctx: Context) {
	const by = ctx.query.by ?? 'week';
	const range = await ctx.range(by === 'exercise' || by === 'muscle' ? '-4w' : by === 'day' ? '-30d' : by === 'year' ? '-5y' : by === 'month' ? '-1y' : '-12w');
	const today = await ctx.today();
	const to = range.to ?? today;
	const from = range.from!;
	const logs = await allLogs(ctx, { from, to, ...(ctx.query.exercise ? { exercise: (await workoutArgs(ctx)).exercise } : {}) }) as any[];
	const blank = { period: null as string | null, exercise: null as string | null, muscle: null as string | null, sessions: 0, sets: 0, reps: 0 as number | null, volume: 0 as number | null, duration_seconds: 0 as number | null, estimated_1rm: null as number | null };
	if (by === 'muscle') {
		return [...muscleSets(logs, from, to)].sort((a, b) => b[1] - a[1]).map(([id, sets]) => ({ ...blank, muscle: muscleName(id), sets, reps: null, volume: null, duration_seconds: null,
			sessions: logs.filter((log) => muscleSets([log], from, to).has(id)).length }));
	}
	const only = ctx.query.exercise ? findMovement(ctx.query.exercise) : null;
	const wanted = (await workoutArgs(ctx)).exercise?.toLowerCase();
	const lifts = (log: any) => (log.workout_snapshot?.exercises ?? []).map((row: any) => exerciseSession(row, log.workout_date))
		.filter((s: any) => s.sets.length && (!wanted || s.id === wanted || s.name.trim().toLowerCase() === wanted || (only && findMovement(s.name) === only)));
	const add = (row: typeof blank, s: any) => {
		const work = s.sets.filter((set: any) => set.kind !== 'warmup');
		row.sets += work.length;
		row.reps! += work.reduce((sum: number, set: any) => sum + (set.reps ?? 0), 0);
		row.volume! += s.volume;
		row.estimated_1rm = Math.max(row.estimated_1rm ?? 0, s.e1rm);
	};
	const finishRow = (row: typeof blank) => ({ ...row, volume: total(row.volume!, ctx.units), estimated_1rm: row.estimated_1rm ? total(row.estimated_1rm, ctx.units) : null });
	if (by === 'exercise') {
		const rows = new Map<string, typeof blank>();
		for (const log of logs) for (const s of lifts(log)) {
			const key = s.name.trim().toLowerCase();
			const row = rows.get(key) ?? { ...blank, exercise: s.name, duration_seconds: null };
			row.sessions++;
			add(row, s);
			rows.set(key, row);
		}
		return [...rows.values()].sort((a, b) => b.sets - a.sets).map(finishRow);
	}
	const startsOn = readPreferences((await ctx.account())?.preferences).week_starts_on;
	const start = (date: string) => by === 'day' ? date : by === 'week' ? weekStartOf(date, startsOn) : by === 'month' ? date.slice(0, 7) + '-01' : date.slice(0, 4) + '-01-01';
	const rows = new Map<string, typeof blank>();
	// Empty periods stay in, so a chart shows the gap instead of hiding it.
	for (let at = start(from); at <= to && rows.size < 2000; at = by === 'day' ? addDays(at, 1) : by === 'week' ? addDays(at, 7) : addMonths(at, by === 'month' ? 1 : 12)) rows.set(at, { ...blank, period: at });
	for (const log of logs) {
		const row = rows.get(start(log.workout_date));
		const done = lifts(log);
		if (!row || !done.length) continue;
		row.sessions++;
		row.duration_seconds! += log.duration_seconds ?? 0;
		for (const s of done) add(row, s);
	}
	return [...rows.values()].map(finishRow);
}

const DAY_KEYS = Object.fromEntries(WEEKDAYS.flatMap((name, i) => [[name.toLowerCase(), i], [name.slice(0, 3).toLowerCase(), i]]));
export const ROUTES: Route[] = [
	/* ---------------- the quick ones ---------------- */
	{
		method: 'GET', path: '/today', name: 'get_today', group: 'Start here', summary: 'What to train today, and what is already done',
		about: 'Sets, reps, loads and rest for the planned workout, plus the log once there is one. Pass date for another day.',
		query: [{ name: 'date', about: 'Another day', example: 'tomorrow' }], returns: 'Today',
		run: async (ctx) => {
			const date = ctx.query.date ? await ctx.date(ctx.query.date, 'date') : await ctx.today();
			const [week, [log]] = [await plan(ctx), await ctx.call('workouts', { from: date, to: date, limit: 1 })];
			const template = templateOn(week, date);
			return {
				date, status: log ? statusName(log.workout_status) : template ? 'planned' : 'rest',
				planned: template ? plannedWorkout(template, new Map(week.exercises.map((row) => [row.id, row])), ctx.units) : null,
				log: log ? workoutOut(log, ctx.units) : null, next: nextPlanned(week, addDays(date, 1))
			};
		}
	},
	{
		method: 'GET', path: '/summary', name: 'get_summary', group: 'Start here', summary: 'The numbers for a widget or a dashboard tile',
		about: 'This week, streak, last and next workout, body weight. One small request.', returns: 'Summary',
		run: async (ctx) => {
			const account = await ctx.account();
			const prefs = readPreferences(account?.preferences);
			const date = await ctx.today();
			const logs = (await allLogs(ctx, { slim: true, limit: 5000 })) as any[];
			const week = await plan(ctx);
			const [log] = await ctx.call('workouts', { from: date, to: date, limit: 1, slim: true });
			const [reading] = await ctx.call('readings', { limit: 1 });
			const start = weekStartOf(date, prefs.week_starts_on);
			const recent = logs.filter((row) => row.workout_date >= start);
			const sum = (rows: any[], read: (row: any) => unknown) => rows.reduce((n, row) => n + (Number(read(row)) || 0), 0);
			const last = logs[0];
			const template = templateOn(week, date);
			return {
				date, username: account?.username ?? null, today: { status: log ? statusName(log.workout_status) : template ? 'planned' : 'rest', name: log?.template_name_snapshot ?? template?.name ?? null },
				week: { start, sessions: recent.length, goal: prefs.weekly_goal, sets: sum(recent, (row) => row.performance_snapshot?.total_sets), volume: total(sum(recent, (row) => row.performance_snapshot?.total_volume_kg), ctx.units), duration_seconds: sum(recent, (row) => row.duration_seconds) },
				streak_weeks: weekStreak(logs, date, prefs.week_starts_on, prefs.weekly_goal), total_sessions: logs.length,
				last_workout: last ? { date: last.workout_date, name: last.template_name_snapshot ?? 'Workout', days_ago: daysAgo(last.workout_date, date), sets: Number(last.performance_snapshot?.total_sets) || 0, volume: total(Number(last.performance_snapshot?.total_volume_kg) || 0, ctx.units) } : null,
				next_workout: nextPlanned(week, log?.workout_status === 0 ? addDays(date, 1) : date), body_weight: reading ? (({ weight, measured_at }) => ({ weight, measured_at }))(readingOut(reading, ctx.units)) : null
			};
		}
	},
	{
		method: 'POST', path: '/sets', name: 'log_sets', group: 'Start here', summary: 'Log sets as you do them', status: 201,
		about: 'Adds to today’s workout and starts one if there is none. Made for voice shortcuts and buttons. Two identical requests are two sets. Send an Idempotency-Key header if your tool retries.',
		body: { about: 'One exercise', schema: { ...loggedSchema, properties: { ...loggedSchema.properties, date: workoutProps.date } }, example: { exercise: 'Bench press', sets: '8@60' } }, returns: 'Workout',
		run: async (ctx) => {
			const { date, ...exercise } = only(ctx.body, ['date', 'exercise', 'name', 'id', 'sets', 'reps', 'weight', 'seconds', 'type', 'rir', 'rpe', 'note', 'notes'], '');
			return saveWorkout(ctx, { ...(date ? { date } : {}), exercises: [exercise] }, { conflict: 'append', fresh: true });
		}
	},
	/* ---------------- workouts ---------------- */
	{
		method: 'GET', path: '/workouts', name: 'list_workouts', group: 'Workouts', summary: 'Workouts with every exercise and set, newest first', paged: true, csv: true,
		query: [p.from, p.to, p.exercise, p.status, p.since], returns: ['Workout'],
		run: async (ctx) => (await ctx.list('workouts', await workoutArgs(ctx), (row) => row.workout_date)).map((row) => workoutOut(row, ctx.units)),
		rows: async (ctx) => ({ rows: (await ctx.list('workouts', await workoutArgs(ctx), (row) => row.workout_date)).flatMap((row) => setRows(row, ctx.units)), columns: SET_COLUMNS })
	},
	{
		method: 'GET', path: '/workouts/{date}', name: 'get_workout', group: 'Workouts', summary: 'One workout', about: 'Use latest for the most recent one.', csv: true, returns: 'Workout',
		run: async (ctx) => workoutOut(await logOn(ctx, ctx.params.date) as any, ctx.units),
		rows: async (ctx) => ({ rows: setRows(await logOn(ctx, ctx.params.date) as any, ctx.units), columns: SET_COLUMNS })
	},
	{
		method: 'POST', path: '/workouts', name: 'log_workout', group: 'Workouts', summary: 'Log a finished workout, or up to 50 at once', status: 201,
		about: 'Only exercises are required. Name them the way you would say them: a match in your library is used, anything else is created. Sending the same request twice does not log it twice.',
		query: [{ name: 'on_conflict', about: 'If the day already has a workout', enum: ['error', 'append', 'replace'], default: 'error' }],
		body: {
			about: 'A workout, or a list of them', schema: { oneOf: [{ type: 'object', required: ['exercises'], properties: workoutProps }, { type: 'array', maxItems: 50, items: { type: 'object', required: ['exercises'], properties: workoutProps } }] },
			example: { name: 'Push', duration_minutes: 48, exercises: [{ exercise: 'Bench press', sets: '3x8@60' }, { exercise: 'Plank', sets: '3x45s' }] }
		}, returns: 'Workout',
		run: async (ctx) => {
			const conflict = ctx.query.on_conflict ?? 'error';
			if (!Array.isArray(ctx.body)) return saveWorkout(ctx, only(ctx.body, WORKOUT_FIELDS, ''), { conflict });
			if (!ctx.body.length || ctx.body.length > 50) throw invalid('Send between 1 and 50 workouts');
			if (ctx.idempotencyKey) throw invalid('Idempotency-Key works with a single workout', undefined, 'Lists are already safe to send again.');
			const rows = ctx.body.map((row, i) => only(row, WORKOUT_FIELDS, `[${i}]`));
			const out: Json[] = [];
			for (const [i, row] of rows.entries()) {
				try { out.push(await saveWorkout(ctx, row, { conflict })); } catch (cause) {
					if (cause instanceof ApiError) throw new ApiError(cause.status, cause.code, `Workout ${i + 1} of ${rows.length}: ${cause.message}`, `${i} were saved. ${cause.hint ?? 'Fix it and send the list again.'}`, cause.param, cause.retryAfter);
					throw cause;
				}
			}
			return out;
		}
	},
	{
		method: 'PUT', path: '/workouts/{date}', name: 'replace_workout', group: 'Workouts', summary: 'Set a day’s workout, whatever was there', quiet: true,
		body: { about: 'A workout', schema: { type: 'object', required: ['exercises'], properties: workoutProps }, example: { name: 'Pull', exercises: [{ exercise: 'Barbell row', sets: '3x8@55' }] } }, returns: 'Workout',
		run: async (ctx) => saveWorkout(ctx, only(ctx.body, WORKOUT_FIELDS.filter((key) => key !== 'date'), ''), { date: await ctx.date(ctx.params.date, 'date'), conflict: 'replace' })
	},
	{
		method: 'PATCH', path: '/workouts/{date}', name: 'edit_workout', group: 'Workouts', summary: 'Correct a workout', about: 'Send only what changes. A listed exercise gets the new sets, or is taken out with "remove": true. The rest stays. A new date moves the workout to that day. Totals and records follow.',
		body: { about: 'The changes', schema: { type: 'object', properties: { new_date: { type: 'string', description: 'Move the workout to this day' }, name: workoutProps.name, notes: workoutProps.notes, duration_minutes: workoutProps.duration_minutes, exercises: { type: 'array', items: { ...loggedSchema, properties: { ...loggedSchema.properties, remove: { type: 'boolean' } } } } } }, example: { notes: 'Felt strong', exercises: [{ exercise: 'Bench press', sets: '3x8@62.5' }] } }, returns: 'Workout',
		run: async (ctx) => {
			const body = only(ctx.body, ['new_date', 'name', 'notes', 'duration_minutes', 'duration_seconds', 'started_at', 'ended_at', 'exercises'], '');
			let log = await logOn(ctx, ctx.params.date);
			if (log.workout_status !== 0) throw new ApiError(409, 'not_completed', 'Only a finished workout can be edited');
			let exercises: Json[] = structuredClone(log.workout_snapshot?.exercises ?? []).map((row: Json) => ({ ...row, sets: (row.sets ?? []).map(clean) }));
			let created: Json[] = [];
			if (body.exercises != null) {
				if (!Array.isArray(body.exercises)) throw invalid('exercises must be a list', 'exercises');
				const inputs = body.exercises.map((row: unknown, i: number) => readExercise(row, ctx.units, `exercises[${i}]`));
				const inLog = exercises.map((row) => ({ ...row, id: row.exercise_id, current_weight: row.weight_before })) as Json[];
				const library: Json[] = await ctx.call('exercises');
				const found = resolve(inputs, [...inLog, ...library.filter((row) => !inLog.some((held) => held.id === row.id))]);
				created = found.created;
				for (const { row, input } of found.items) {
					const held = exercises.find((item) => item.exercise_id === row.id);
					if (input.remove) { exercises = exercises.filter((item) => item !== held); continue; }
					if (!held) {
						if (!input.sets.length) throw invalid(`${row.name} is not part of this workout`, 'exercises');
						exercises.push(rawExercise(row, input.sets, input.note));
						continue;
					}
					if (input.sets.length) held.sets = input.sets.map((set) => rawSet(set, Number(held.weight_before) || 0));
					if (input.note !== undefined) { if (input.note) held.note = input.note; else delete held.note; }
				}
			}
			if (!exercises.length) throw invalid('A workout needs at least one exercise', 'exercises', 'Use DELETE to remove the workout.');
			const when = timing(body);
			const name = text(body.name, 'name', 80) ?? log.template_name_snapshot ?? 'Workout';
			const notes = body.notes === undefined ? log.workout_snapshot?.notes ?? null : note(body.notes, 'notes', 2000);
			const target = body.new_date == null ? log.workout_date : await ctx.date(String(body.new_date), 'new_date');
			if (target > addDays(await ctx.today(), 1)) throw invalid('A workout cannot be in the future', 'new_date');
			// Everything above is checked first, so a refused edit has not moved anything.
			if (target !== log.workout_date) {
				log = await ctx.call('move_workout', { date: log.workout_date, to: target, expected: log.updated_at });
				if (Object.keys(body).length === 1) return workoutOut(log as any, ctx.units);
			}
			const saved = await ctx.call('put_workout', {
				date: log.workout_date, mode: 'replace', request: crypto.randomUUID(), expected: log.updated_at, new_exercises: created, exercises, template_id: log.template_id, name, notes,
				duration_seconds: when.duration_seconds ?? log.duration_seconds, started_at: when.started_at ?? log.performance_snapshot?.started_at ?? null
			});
			return workoutOut(saved.workout, ctx.units);
		}
	},
	{
		method: 'POST', path: '/workouts/{date}/skip', name: 'skip_workout', group: 'Workouts', summary: 'Mark a day’s planned workout as skipped', about: 'DELETE the workout to take it back.', returns: 'Workout', quiet: true,
		run: async (ctx) => {
			const date = await ctx.date(ctx.params.date, 'date');
			if (date > addDays(await ctx.today(), 1)) throw invalid('Only today, tomorrow and past days can be skipped', 'date');
			const template = templateOn(await plan(ctx), date);
			if (!template) throw invalid(`Nothing is planned on ${date}`, 'date');
			return workoutOut(await ctx.call('skip_workout', { date, template_id: template.id, name: template.name }), ctx.units);
		}
	},
	{
		method: 'DELETE', path: '/workouts/{date}', name: 'delete_workout', group: 'Workouts', summary: 'Delete a workout', about: 'Takes back the records and load increases it caused, as in the app.', returns: 'Deleted', quiet: true,
		run: async (ctx) => ctx.call('delete_workout', { date: await ctx.date(ctx.params.date, 'date') })
	},
	{
		method: 'GET', path: '/sets', name: 'list_sets', group: 'Workouts', summary: 'One flat row per set', about: 'For spreadsheets, notebooks and SQL. limit counts workouts, so a day is never cut in half.', paged: true, csv: true, quiet: true,
		query: [p.from, p.to, p.exercise, p.since], returns: ['SetRow'],
		run: async (ctx) => (await ctx.list('workouts', await workoutArgs(ctx), (row) => row.workout_date)).flatMap((row) => setRows(row, ctx.units)),
		rows: async (ctx) => ({ rows: (await ctx.list('workouts', await workoutArgs(ctx), (row) => row.workout_date)).flatMap((row) => setRows(row, ctx.units)), columns: SET_COLUMNS })
	},
	/* ---------------- progress ---------------- */
	{
		method: 'GET', path: '/stats', name: 'get_stats', group: 'Progress', summary: 'Totals by day, week, month, year, exercise or muscle', csv: true,
		about: 'Empty periods are included, so the result can go straight into a chart.',
		query: [{ name: 'by', about: 'How to group', enum: ['day', 'week', 'month', 'year', 'exercise', 'muscle'], default: 'week' }, p.from, p.to, p.exercise], returns: ['Stat'], run: buckets
	},
	{
		method: 'GET', path: '/records', name: 'list_records', group: 'Progress', summary: 'Personal records for every exercise', about: 'Heaviest set, estimated 1RM, best session and best load for each rep count.', csv: true, returns: ['Records'],
		run: async (ctx) => allHistories(await allLogs(ctx) as any[]).map((sessions) => recordsOut(sessions, ctx.units)).sort((a, b) => a.exercise.localeCompare(b.exercise))
	},
	{
		method: 'GET', path: '/exercises/{exercise}/history', name: 'get_exercise_history', group: 'Progress', summary: 'Every session of one exercise, oldest first', csv: true, query: [p.from, p.to], returns: ['ExerciseSession'],
		run: async (ctx) => {
			const { row } = await exerciseBy(ctx, ctx.params.exercise);
			const range = await ctx.range();
			// Records depend on everything before the range, so filter last.
			return exerciseHistory(await allLogs(ctx, { exercise: row.name }) as any[], row as any).filter((s) => (!range.from || s.date >= range.from) && (!range.to || s.date <= range.to)).map((s) => sessionOut(s, ctx.units));
		}
	},
	/* ---------------- exercises ---------------- */
	{
		method: 'GET', path: '/exercises', name: 'list_exercises', group: 'Exercises', summary: 'Your exercises with current loads and targets', csv: true, returns: ['Exercise'],
		run: async (ctx) => (await ctx.call('exercises')).map((row: any) => exerciseOut(row, ctx.units))
	},
	{
		method: 'GET', path: '/exercises/{exercise}', name: 'get_exercise', group: 'Exercises', summary: 'One exercise: targets, last session, records and what to do next', returns: 'ExerciseDetail',
		run: async (ctx) => {
			const { row } = await exerciseBy(ctx, ctx.params.exercise);
			const history = exerciseHistory(await allLogs(ctx, { exercise: row.name }) as any[], row as any);
			const today = await ctx.today();
			const tip = advise(history, today, { kg: row.current_weight, increment: row.increment, targetReps: row.target_reps ?? 0, targetRepsMax: row.target_reps_max, timed: row.exercise_type === 'time' });
			const last = lastSession(history, addDays(today, 1));
			return {
				exercise: exerciseOut(row as any, ctx.units), last_session: last ? sessionOut(last, ctx.units) : null, records: history.length ? recordsOut(history, ctx.units) : null,
				suggestion: { weight: tip.kg == null ? null : toDisplayLoad(tip.kg, ctx.units), title: tip.title, why: tip.why }
			};
		}
	},
	{
		method: 'POST', path: '/exercises', name: 'create_exercise', group: 'Exercises', summary: 'Add an exercise', status: 201, quiet: true, about: 'A known movement brings its muscles, rest and increment.',
		body: { about: 'The exercise', schema: { type: 'object', required: ['name'], properties: exerciseProps() }, example: { name: 'Incline dumbbell press', sets: 3, reps: '8-12', weight: 22.5 } }, returns: 'Exercise',
		run: async (ctx) => {
			const body = only(ctx.body, Object.keys(exerciseProps()), '');
			const name = text(body.name, 'name', 40, true)!;
			const library: Json[] = await ctx.call('exercises');
			if (library.some((row) => row.name.trim().toLowerCase() === name.toLowerCase())) throw new ApiError(409, 'exercise_exists', `You already have ${name}`, 'Use PATCH to change it.');
			const { id: _, ...row } = plannedRow(ctx, body, '');
			return exerciseOut(await ctx.call('save_exercise', row), ctx.units);
		}
	},
	{
		method: 'PATCH', path: '/exercises/{exercise}', name: 'edit_exercise', group: 'Exercises', summary: 'Change an exercise’s load, targets, rest, name or note',
		body: { about: 'Only what changes', schema: { type: 'object', properties: exerciseProps() }, example: { weight: 65, reps: '6-8' } }, returns: 'Exercise',
		run: async (ctx) => {
			const body = only(ctx.body, Object.keys(exerciseProps()), '');
			const { row } = await exerciseBy(ctx, ctx.params.exercise);
			return exerciseOut(await ctx.call('save_exercise', { ...exerciseChange(ctx, row, body, ''), id: row.id }), ctx.units);
		}
	},
	{
		method: 'DELETE', path: '/exercises/{exercise}', name: 'delete_exercise', group: 'Exercises', summary: 'Remove an exercise from your library', about: 'Logged workouts keep it.', returns: 'Deleted', quiet: true,
		run: async (ctx) => ctx.call('delete_exercise', { id: (await exerciseBy(ctx, ctx.params.exercise)).row.id })
	},
	{
		method: 'GET', path: '/movements', name: 'search_movements', group: 'Exercises', summary: 'Search the built-in movement library', about: 'Names, muscles, equipment and a form tip.', csv: true,
		query: [{ name: 'q', about: 'Words in the name', example: 'press' }, { name: 'muscle', about: 'Trains this muscle', example: 'Chest' }], returns: ['Movement'],
		run: async (ctx) => {
			const muscle = ctx.query.muscle?.trim().toLowerCase();
			const rows = searchLibrary({ query: ctx.query.q, limit: 500 }).rows.map(movementOut);
			return muscle ? rows.filter((row) => row.muscles.some((name) => name.toLowerCase() === muscle)) : rows;
		}
	},
	/* ---------------- plans ---------------- */
	{
		method: 'GET', path: '/schedule', name: 'get_schedule', group: 'Plans', summary: 'What is planned on each day', csv: true, query: [{ ...p.from, example: 'today', default: 'today' }, { ...p.to, example: '+4w', default: '+13d' }], returns: ['Day'],
		run: async (ctx) => {
			const from = await ctx.date(ctx.query.from ?? 'today', 'from');
			const to = ctx.query.to ? await ctx.date(ctx.query.to, 'to') : addDays(from, 13);
			if (from > to) throw invalid('from is after to', 'from');
			if (addDays(from, 366) < to) throw invalid('A schedule can cover at most a year', 'to');
			const [week, logs] = [await plan(ctx), await ctx.call('workouts', { from, to, limit: 400, slim: true })];
			const done = new Map<string, Json>(logs.map((row: Json) => [row.workout_date, row]));
			const out: Json[] = [];
			for (let date = from; date <= to; date = addDays(date, 1)) {
				const template = templateOn(week, date);
				const log = done.get(date);
				out.push({ date, weekday: weekday(date), workout_id: log?.template_id ?? template?.id ?? null, workout: log?.template_name_snapshot ?? template?.name ?? null, status: log ? statusName(log.workout_status) : null });
			}
			return out;
		}
	},
	{
		method: 'GET', path: '/routines', name: 'list_routines', group: 'Plans', summary: 'Your routines with their workouts and days', returns: ['Routine'],
		run: async (ctx) => { const all = await plan(ctx, false); return all.routines.map((row) => routineOut(row, all, ctx.units)); }
	},
	{
		method: 'GET', path: '/routines/{routine}', name: 'get_routine', group: 'Plans', summary: 'One routine', about: 'Use active for the one you are following.', returns: 'Routine', quiet: true,
		run: async (ctx) => { const all = await plan(ctx, false); return routineOut(await routineBy(ctx, ctx.params.routine, all), all, ctx.units); }
	},
	{
		method: 'POST', path: '/routines', name: 'create_routine', group: 'Plans', summary: 'Create a routine in one request', status: 201,
		about: 'Give each workout its weekdays. For a rotating plan send cycle_length and use day numbers. Loads you leave out come from your library.',
		body: {
			about: 'The routine', schema: {
				type: 'object', required: ['name', 'workouts'], properties: {
					name: { type: 'string' }, activate: { type: 'boolean', description: 'Start following it now' }, cycle_length: { type: 'integer', description: 'Days in a rotating plan, 1 to 28' }, start_date: { type: 'string', description: 'Day 1 of a rotating plan. Defaults to today' },
					workouts: { type: 'array', items: { type: 'object', required: ['name', 'exercises'], properties: { name: { type: 'string' }, days: { type: 'array', items: { type: ['string', 'integer'] }, description: '"monday", "thu", or 1 to cycle_length' }, exercises: { type: 'array', items: { type: 'object', required: ['name'], properties: { ...exerciseProps(), superset_with_next: { type: 'boolean' } } } } } } }
				}
			},
			example: { name: 'Two-day split', activate: true, workouts: [{ name: 'Upper', days: ['monday', 'thursday'], exercises: [{ name: 'Bench press', sets: 3, reps: '6-8', weight: 60, rest_seconds: 120 }] }, { name: 'Lower', days: ['tuesday', 'friday'], exercises: [{ name: 'Back squat', sets: 3, reps: 5, weight: 80 }] }] }
		}, returns: 'Routine', run: createRoutine
	},
	{
		method: 'PATCH', path: '/routines/{routine}', name: 'edit_routine', group: 'Plans', summary: 'Change a routine in place',
		about: 'Send only what changes. A listed workout is matched by name: it gets the new exercises, days or new_name, is added if it is new, or goes with "remove": true. Its exercise list replaces the old one in the order sent; a plain name keeps that exercise as it is, an object changes the fields it has. Loads and history stay.',
		body: {
			about: 'The changes', schema: {
				type: 'object', properties: {
					name: { type: 'string' }, activate: { type: 'boolean' }, cycle_length: { type: ['integer', 'null'], description: 'Switch to a rotating plan of this many days, or null for weekdays' }, start_date: { type: 'string', description: 'Day 1 of a rotating plan' },
					workouts: { type: 'array', items: { type: 'object', required: ['name'], properties: {
						name: { type: 'string', description: 'Name or id of the workout' }, new_name: { type: 'string' }, remove: { type: 'boolean' }, days: { type: 'array', items: { type: ['string', 'integer'] }, description: 'All its days. Takes them from any other workout. [] takes it off the schedule' },
						exercises: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'object', required: ['name'], properties: { ...exerciseProps(), superset_with_next: { type: 'boolean' } } }] } }
					} } }
				}
			}, example: { workouts: [{ name: 'Upper', days: ['monday', 'friday'], exercises: ['Bench press', { name: 'Barbell row', sets: 4, reps: '8-10' }] }] }
		}, returns: 'Routine', run: editRoutine
	},
	{
		method: 'POST', path: '/routines/{routine}/activate', name: 'activate_routine', group: 'Plans', summary: 'Follow this routine', returns: 'Routine',
		run: async (ctx) => {
			await ctx.call('activate_routine', { id: (await routineBy(ctx, ctx.params.routine, await plan(ctx, false))).id });
			const all = await plan(ctx);
			return routineOut(all.routines[0], all, ctx.units);
		}
	},
	{
		method: 'DELETE', path: '/routines/{routine}', name: 'delete_routine', group: 'Plans', summary: 'Delete a routine you own', about: 'Logged workouts stay.', returns: 'Deleted', quiet: true,
		run: async (ctx) => {
			if (ctx.params.routine === 'active') throw invalid('Name the routine to delete', 'routine');
			return ctx.call('delete_routine', { id: (await routineBy(ctx, ctx.params.routine, await plan(ctx, false))).id });
		}
	},
	/* ---------------- body ---------------- */
	{
		method: 'GET', path: '/body', name: 'list_body_weight', group: 'Body and metrics', summary: 'Weigh-ins, newest first', paged: true, csv: true, query: [p.from, p.to], returns: ['BodyReading'],
		run: async (ctx) => {
			const { from, to } = await ctx.range();
			const zone = from || to ? await ctx.timeZone() : 'UTC';
			return (await ctx.list('readings', { ...(from ? { from: dayStart(zone, from) } : {}), ...(to ? { to: dayStart(zone, addDays(to, 1)) } : {}) }, (row) => row.measured_at)).map((row) => readingOut(row, ctx.units));
		}
	},
	{
		method: 'POST', path: '/body', name: 'log_body_weight', group: 'Body and metrics', summary: 'Log your weight, or up to 500 weigh-ins at once', status: 201,
		about: 'weight_kg and weight_lb work too. A weigh-in with the same measured_at is updated, so a list can be sent again.',
		body: { about: 'A weigh-in, or a list of them', schema: { oneOf: [{ type: 'object', required: ['weight'], properties: weighProps }, { type: 'array', maxItems: 500, items: { type: 'object', required: ['weight'], properties: weighProps } }] }, example: { weight: 80.4 } }, returns: 'BodyReading',
		run: async (ctx) => {
			const { rows, many, at } = oneOrMany(ctx.body, Object.keys(weighProps), 500);
			const saved: Json[] = await ctx.call('save_readings', { rows: rows.map((row, i) => {
				if (row.weight == null) throw invalid(`${at(i)('weight')} is required`, at(i)('weight'));
				if (many && row.measured_at == null) throw invalid(`${at(i)('measured_at')} is required in a list`, at(i)('measured_at'));
				return weighIn(ctx, row, at(i));
			}) });
			const out = saved.map((row) => readingOut(row, ctx.units));
			return many ? out : out[0];
		}
	},
	{
		method: 'PATCH', path: '/body/{id}', name: 'edit_body_weight', group: 'Body and metrics', summary: 'Correct a weigh-in', quiet: true,
		body: { about: 'Only what changes', schema: { type: 'object', properties: weighProps }, example: { weight: 79.8 } }, returns: 'BodyReading',
		run: async (ctx) => readingOut(await ctx.call('edit_reading', { id: uuid(ctx.params.id), ...weighIn(ctx, only(ctx.body, Object.keys(weighProps), ''), (name) => name) }), ctx.units)
	},
	{ method: 'DELETE', path: '/body/{id}', name: 'delete_body_weight', group: 'Body and metrics', summary: 'Delete a weigh-in', returns: 'Deleted', quiet: true, run: (ctx) => ctx.call('delete_reading', { id: uuid(ctx.params.id) }) },
	{ method: 'GET', path: '/metrics', name: 'list_metrics', group: 'Body and metrics', summary: 'Your own metrics with their latest value', csv: true, returns: ['Metric'], run: async (ctx) => (await ctx.call('metrics')).map(metricOut) },
	{
		method: 'POST', path: '/metrics', name: 'create_metric', group: 'Body and metrics', summary: 'Add a metric with a unit and a target', status: 201, quiet: true, about: 'Not needed before logging. The first value creates it.',
		body: { about: 'The metric', schema: { type: 'object', required: ['name'], properties: metricProps }, example: { name: 'Steps', target: 10000, lower_is_better: false } }, returns: 'Metric', run: async (ctx) => saveMetric(ctx, null)
	},
	{
		method: 'PATCH', path: '/metrics/{metric}', name: 'edit_metric', group: 'Body and metrics', summary: 'Rename a metric, or change its unit or target', quiet: true, about: 'A target of null removes it.',
		body: { about: 'Only what changes', schema: { type: 'object', properties: metricProps }, example: { target: 8 } }, returns: 'Metric', run: async (ctx) => saveMetric(ctx, await metricBy(ctx, ctx.params.metric))
	},
	{
		method: 'DELETE', path: '/metrics/{metric}', name: 'delete_metric', group: 'Body and metrics', summary: 'Stop tracking a metric', returns: 'Deleted', quiet: true, about: 'It leaves the app together with its chart, as when you remove it there.',
		run: async (ctx) => ctx.call('delete_metric', { id: (await metricBy(ctx, ctx.params.metric)).id })
	},
	{
		method: 'GET', path: '/metrics/{metric}/entries', name: 'list_metric_entries', group: 'Body and metrics', summary: 'Values of one metric, newest first', paged: true, csv: true, query: [p.from, p.to], returns: ['MetricEntry'],
		run: async (ctx) => (await ctx.list('metric_logs', { metric_id: (await metricBy(ctx, ctx.params.metric)).id, ...(await ctx.range()) }, (row) => row.log_date)).map(entryOut)
	},
	{
		method: 'POST', path: '/metrics/{metric}/entries', name: 'log_metric', group: 'Body and metrics', summary: 'Log a value for a metric, or up to 500 at once', status: 201, about: 'One value per day; a second one replaces the first. A new name creates the metric.',
		body: { about: 'The value, or a list of them', schema: { oneOf: [{ type: 'object', required: ['value'], properties: entryProps }, { type: 'array', maxItems: 500, items: { type: 'object', required: ['value', 'date'], properties: entryProps } }] }, example: { value: 8.5, unit: 'h' } }, returns: 'MetricEntry',
		run: async (ctx) => {
			const { rows, many, at } = oneOrMany(ctx.body, Object.keys(entryProps), 500);
			const id = /^[0-9a-f]{8}-/.test(ctx.params.metric);
			const name = id ? ctx.params.metric : metricName(ctx.params.metric, 'metric');
			if (id) await metricBy(ctx, name);
			const list: Json[] = [];
			for (const [i, row] of rows.entries()) {
				const value = number(row.value, at(i)('value'), 0, 999999);
				if (value <= 0) throw invalid(`${at(i)('value')} must be above 0`, at(i)('value'));
				if (many && row.date == null) throw invalid(`${at(i)('date')} is required in a list`, at(i)('date'));
				list.push({ value, date: await ctx.date(String(row.date ?? 'today'), at(i)('date')) });
			}
			const saved: Json[] = await ctx.call('log_metrics', { metric: name, unit: unitName(rows.find((row) => row.unit != null)?.unit) ?? '', rows: list });
			const out = saved.map(entryOut);
			return many ? out : out[0];
		}
	},
	{
		method: 'DELETE', path: '/metrics/{metric}/entries/{date}', name: 'delete_metric_entry', group: 'Body and metrics', summary: 'Delete one value', returns: 'Deleted', quiet: true,
		run: async (ctx) => ctx.call('delete_metric_log', { metric_id: (await metricBy(ctx, ctx.params.metric)).id, date: await ctx.date(ctx.params.date, 'date') })
	},
	/* ---------------- keeping in step ---------------- */
	{
		method: 'GET', path: '/events', name: 'list_events', group: 'Stay in sync', summary: 'Everything that changed, in order', about: 'Remember the last id and pass it as after. Deletions are included. Kept for 90 days.', quiet: true,
		query: [{ name: 'after', about: 'Id of the last event you have', type: 'integer' }, { name: 'type', about: 'Comma-separated types', example: 'workout.completed' }, { name: 'limit', about: '1 to 500', type: 'integer', default: '50' }], returns: ['Event'],
		run: async (ctx) => {
			const limit = limitOf(ctx.query.limit);
			const after = ctx.query.after;
			if (after !== undefined && !/^\d{1,18}$/.test(after)) throw invalid('after must be an event id', 'after');
			const types = ctx.query.type?.split(',').map((type) => type.trim()).filter(Boolean);
			if (types) checkTypes(types, 'type');
			const rows: Json[] = await ctx.call('events', { limit, ...(after !== undefined ? { after } : {}), ...(types ? { types } : {}) });
			// Always a place to continue from, even when nothing new happened.
			const cursor = rows.length ? rows[rows.length - 1].id : after;
			if (cursor !== undefined) ctx.meta.cursor = Number(cursor);
			if (after !== undefined && rows.length === limit) {
				const next = new URL(ctx.url);
				next.searchParams.delete('key');
				next.searchParams.set('after', String(cursor));
				ctx.next = next.toString();
			}
			return rows.map((row) => ({ ...row, created_at: new Date(row.created_at).toISOString() }));
		}
	},
	{ method: 'GET', path: '/webhooks', name: 'list_webhooks', group: 'Stay in sync', summary: 'Your webhooks and how their last delivery went', quiet: true, returns: ['Webhook'], run: async (ctx) => (await ctx.call('webhooks')).map(hookOut) },
	{
		method: 'POST', path: '/webhooks', name: 'create_webhook', group: 'Stay in sync', summary: 'Get a request whenever something happens', status: 201, quiet: true,
		about: 'Works with n8n, Zapier, Make, Home Assistant and your own server. Discord and Slack webhook addresses get a readable message. Requests are signed with the returned secret using the Standard Webhooks scheme, and failed ones are retried for about ten hours.',
		body: { about: 'Where to send', schema: { type: 'object', required: ['url'], properties: { url: { type: 'string', format: 'uri', description: 'A public https address' }, events: { type: 'array', items: { type: 'string', enum: eventTypes() }, description: 'Leave out for all' } } }, example: { url: 'https://example.com/hooks/lifts', events: ['workout.completed'] } }, returns: 'Webhook',
		run: async (ctx) => {
			const body = only(ctx.body, ['url', 'events'], '');
			const events = body.events ?? [];
			if (!Array.isArray(events)) throw invalid('events must be a list', 'events');
			checkTypes(events, 'events');
			const hook = await ctx.call('create_webhook', { url: text(body.url, 'url', 2000, true), events });
			ctx.meta.secret = hook.secret;
			return hookOut(hook);
		}
	},
	{
		method: 'PATCH', path: '/webhooks/{id}', name: 'edit_webhook', group: 'Stay in sync', summary: 'Pause a webhook, turn it back on or change its events', quiet: true, about: 'A webhook that failed too often is paused. "active": true starts it again.',
		body: { about: 'Only what changes', schema: { type: 'object', properties: { active: { type: 'boolean' }, events: { type: 'array', items: { type: 'string', enum: eventTypes() }, description: 'Empty for all' } } }, example: { active: true } }, returns: 'Webhook',
		run: async (ctx) => {
			const body = only(ctx.body, ['active', 'events'], '');
			if (body.events !== undefined) { if (!Array.isArray(body.events)) throw invalid('events must be a list', 'events'); checkTypes(body.events, 'events'); }
			return hookOut(await ctx.call('edit_webhook', { id: uuid(ctx.params.id), ...(body.events !== undefined ? { events: body.events } : {}), ...(body.active !== undefined ? { active: flag(body.active, 'active') } : {}) }));
		}
	},
	{ method: 'POST', path: '/webhooks/{id}/test', name: 'test_webhook', group: 'Stay in sync', summary: 'Send a test event', quiet: true, returns: null, run: (ctx) => ctx.call('test_webhook', { id: uuid(ctx.params.id) }) },
	{ method: 'DELETE', path: '/webhooks/{id}', name: 'delete_webhook', group: 'Stay in sync', summary: 'Stop a webhook', quiet: true, returns: 'Deleted', run: (ctx) => ctx.call('delete_webhook', { id: uuid(ctx.params.id) }) },
	/* ---------------- everything ---------------- */
	{
		method: 'GET', path: '/me', name: 'get_account', group: 'Account', summary: 'Who this key belongs to and what it may do', returns: 'Account', quiet: true,
		run: accountOut
	},
	{
		method: 'PATCH', path: '/me', name: 'edit_account', group: 'Account', summary: 'Change your weekly goal, units, week start or body profile', quiet: true, about: 'Null clears a profile field.',
		body: { about: 'Only what changes', schema: { type: 'object', properties: accountProps }, example: { weekly_goal: 4, profile: { height_cm: 178 } } }, returns: 'Account',
		run: async (ctx) => {
			const body = only(ctx.body, Object.keys(accountProps), '');
			const pick = <T>(value: unknown, choices: readonly T[], at: string): T => {
				const found = choices.find((item) => String(item).toLowerCase() === String(value).toLowerCase());
				if (found === undefined) throw invalid(`${at} must be ${choices.join(', ')}`, at);
				return found;
			};
			const preferences: Json = {};
			if (body.units !== undefined) preferences.load_units = pick(body.units, ['kg', 'lb'], 'units');
			if (body.weekly_goal !== undefined) preferences.weekly_goal = number(body.weekly_goal, 'weekly_goal', 1, 7, true);
			if (body.week_starts_on !== undefined) preferences.week_starts_on = WEEKDAYS.indexOf(pick(body.week_starts_on, ['Sunday', 'Monday'], 'week_starts_on'));
			let profile: Json | null = null;
			if (body.profile !== undefined) {
				const row = only(body.profile, Object.keys(accountProps.profile.properties), 'profile');
				profile = {};
				if (row.height_cm !== undefined) profile.height_cm = row.height_cm === null ? null : number(row.height_cm, 'profile.height_cm', 30, 280);
				if (row.sex !== undefined) profile.sex = row.sex === null ? null : pick(row.sex, SEXES, 'profile.sex');
				if (row.activity !== undefined) profile.activity = row.activity === null ? null : pick(row.activity, ACTIVITY, 'profile.activity');
				if (row.date_of_birth !== undefined) {
					if (row.date_of_birth !== null && (!parseDateStr(String(row.date_of_birth)) || row.date_of_birth < '1900-01-01' || row.date_of_birth > await ctx.today())) throw invalid('profile.date_of_birth is not a past date', 'profile.date_of_birth', 'Use YYYY-MM-DD.');
					profile.date_of_birth = row.date_of_birth;
				}
			}
			await ctx.call('edit_account', { ...(Object.keys(preferences).length ? { preferences } : {}), ...(profile ? { profile } : {}) });
			ctx.forgetAccount();
			return accountOut(ctx);
		}
	},
	{
		method: 'GET', path: '/export', name: 'export_all', group: 'Account', summary: 'Everything in one JSON file', about: 'Workouts, exercises, routines, weigh-ins and metrics. Good for a nightly backup.', returns: null, quiet: true,
		run: async (ctx) => {
			ctx.query.limit = 'all';
			const [account, exercises, all, workouts, body, metrics] = [await ctx.account(), await ctx.call('exercises'), await plan(ctx, false), await ctx.list('workouts', {}, (row) => row.workout_date), await ctx.list('readings', {}, (row) => row.measured_at), await ctx.call('metrics')];
			return {
				app: 'lift-tracker', version: 2, exported_at: new Date().toISOString(), username: account?.username ?? null, exercises: exercises.map((row: any) => exerciseOut(row, ctx.units)), routines: all.routines.map((row) => routineOut(row, all, ctx.units)),
				workouts: workouts.map((row) => workoutOut(row, ctx.units)), body: body.map((row) => readingOut(row, ctx.units)),
				metrics: await Promise.all(metrics.map(async (row: Json) => ({ ...metricOut(row), entries: (await ctx.list('metric_logs', { metric_id: row.id }, (entry) => entry.log_date)).map(entryOut) })))
			};
		}
	},
	{
		method: 'GET', path: '/calendar.ics', name: 'get_calendar', group: 'Account', summary: 'A calendar to subscribe to', about: 'Finished workouts from the last year and the next eight weeks of the plan. Use it as calendar.ics?key=… with a read-only key.', returns: null, quiet: true,
		run: async (ctx) => {
			// People read this one, so it speaks the unit they lift in.
			if (!ctx.query.units) ctx.units = readPreferences((await ctx.account())?.preferences).load_units;
			const today = await ctx.today();
			const [week, logs] = [await plan(ctx), await allLogs(ctx, { from: addDays(today, -365) })];
			const load = new Map(week.exercises.map((row) => [row.id, row]));
			const events = logs.filter((log) => isFinished(log as any)).map((log) => {
				const w = workoutOut(log as any, ctx.units);
				return { uid: `log-${w.date}`, date: w.date, title: `✓ ${w.name}`, text: [`${w.sets} sets, ${w.volume} ${ctx.units}${w.duration_seconds ? `, ${Math.round(w.duration_seconds / 60)} min` : ''}`, ...w.exercises.map((ex) => `${ex.name}: ${ex.sets.map((set) => set.seconds != null ? `${set.seconds}s` : `${set.reps}@${set.weight}`).join(', ')}`), ...(w.notes ? [w.notes] : [])].join('\n') };
			});
			const done = new Set(events.map((event) => event.date));
			for (let i = 0; i < 56; i++) {
				const date = addDays(today, i);
				const template = done.has(date) ? null : templateOn(week, date);
				if (!template) continue;
				const planned = plannedWorkout(template, load, ctx.units);
				events.push({ uid: `plan-${date}`, date, title: planned.name, text: planned.exercises.map((ex) => `${ex.name}: ${ex.sets}×${ex.seconds != null ? `${ex.seconds}s` : `${ex.reps}${ex.reps_max ? `–${ex.reps_max}` : ''}`}${ex.weight ? ` at ${ex.weight} ${ctx.units}` : ''}`).join('\n') });
			}
			return new Response(calendar(events, new Date()), { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } });
		}
	}
];

/* ---- small pieces the table uses ---- */
export function eventTypes() { return ['workout.completed', 'workout.started', 'workout.updated', 'workout.skipped', 'workout.deleted', 'body.logged', 'body.updated', 'body.deleted', 'metric.logged', 'metric.deleted']; }
function checkTypes(types: unknown[], param: string) {
	const wrong = types.find((type) => !eventTypes().includes(String(type)));
	if (wrong !== undefined) throw invalid(`Unknown event "${wrong}"`, param, `Expected: ${eventTypes().join(', ')}.`);
}
export function limitOf(value: string | undefined): number { return value === undefined ? 50 : number(value, 'limit', 1, 500, true); }
function flag(value: unknown, at: string): boolean {
	if (typeof value !== 'boolean') throw invalid(`${at} must be true or false`, at);
	return value;
}
function uuid(value: string): string {
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw missing('There is nothing with this id');
	return value;
}
const hookOut = (row: Json) => ({ id: row.id, url: row.url, events: row.events, active: row.active, last_status: row.last_status, last_error: row.last_error, last_delivered_at: row.last_delivered_at ? new Date(row.last_delivered_at).toISOString() : null, created_at: new Date(row.created_at).toISOString() });
function exerciseProps(): Json {
	return {
		name: { type: 'string' }, sets: { type: 'integer', description: 'Defaults to 3' }, reps: { type: ['integer', 'string'], description: 'A number, or a range such as "8-12". With a range the load goes up once every set reaches the top' }, seconds: { type: ['integer', 'string'], description: 'For a timed exercise, instead of reps' },
		weight: weightSchema, increment: { type: 'number', description: 'Added after a successful session' }, rest_seconds: { type: 'integer' }, note: { type: 'string' }
	};
}
/** Current values in the shape a caller would send, so a PATCH can be laid over them. */
function exerciseFields(row: Json, ctx: Context): Json {
	const out = exerciseOut(row as any, ctx.units);
	return { sets: out.sets || 3, ...(out.kind === 'time' ? { seconds: out.seconds || 30 } : { reps: out.reps_max ? `${out.reps}-${out.reps_max}` : out.reps || 8, ...(out.weight != null ? { weight: out.weight } : {}) }), increment: out.increment, rest_seconds: out.rest_seconds, ...(out.note ? { note: out.note } : {}) };
}
const OVERRIDABLE = ['target_sets', 'target_reps', 'target_reps_max', 'target_minutes', 'target_seconds', 'rest_minutes', 'rest_seconds', 'increment', 'current_weight'];
/** The stored columns behind the fields that were sent, and no others. */
function exerciseChange(ctx: Context, row: Json, body: Json, at: string): Json {
	const timed = row.exercise_type === 'time';
	if (timed ? body.reps != null || body.weight != null : body.seconds != null) throw invalid(`${row.name} is ${timed ? 'timed. Send seconds' : 'counted in reps. Send reps and weight'}`, at || undefined);
	const next = plannedRow(ctx, { ...exerciseFields(row, ctx), ...body, name: body.name ?? row.name }, at);
	const columns: Record<string, string[]> = { name: ['name'], sets: ['target_sets'], reps: ['target_reps', 'target_reps_max'], seconds: ['target_minutes', 'target_seconds'], weight: ['current_weight'], increment: ['increment'], rest_seconds: ['rest_minutes', 'rest_seconds'], note: ['notes'] };
	// Converting units back and forth must not nudge a load the caller did not mention.
	return Object.fromEntries(Object.keys(body).flatMap((field) => columns[field] ?? []).map((column) => [column, next[column]]));
}
/** A library row from {name, sets, reps, weight, rest_seconds…}. */
function plannedRow(ctx: Context, row: Json, at: string, library: Json[] = []): Json {
	const key = (name: string) => at ? `${at}.${name}` : name;
	const name = text(row.name, key('name'), 40, true)!;
	if (row.reps != null && row.seconds != null) throw invalid(`${at || 'The exercise'} has both reps and seconds`, key('reps'));
	const known = findExercise(name, library as { id: string; name: string }[]) as Json | null;
	const movement = exerciseFromSets(name, [{ reps: 10, seconds: null, kg: null, kind: 'working', rir: null }]);
	const timed = row.seconds != null || (row.reps == null && (known ? known.exercise_type === 'time' : !!findMovement(name)?.timed));
	const range = timed ? null : repRange(row.reps ?? known?.target_reps ?? 10, key('reps'));
	const seconds = timed ? duration(row.seconds ?? 30, key('seconds')) : 0;
	if (seconds > 5999) throw invalid(`${key('seconds')} can be at most 5999`, key('seconds'));
	const rest = row.rest_seconds == null ? movement.rest_minutes * 60 + movement.rest_seconds : number(row.rest_seconds, key('rest_seconds'), 0, 5999, true);
	return {
		id: crypto.randomUUID(), name, exercise_type: timed ? 'time' : 'reps', target_sets: number(row.sets ?? 3, key('sets'), 1, 12, true), target_reps: range?.reps ?? null, target_reps_max: range?.max ?? null,
		target_minutes: timed ? Math.floor(seconds / 60) : null, target_seconds: timed ? seconds % 60 : null, rest_minutes: Math.floor(rest / 60), rest_seconds: rest % 60,
		increment: timed ? number(row.increment ?? 0, key('increment'), 0, 1000) : row.increment == null ? movement.increment : mass(row.increment, ctx.units, key('increment')),
		current_weight: timed ? null : row.weight == null ? known?.current_weight ?? null : mass(row.weight, ctx.units, key('weight'), 1), notes: note(row.note, key('note'), 500) || null, catalog_muscle_ids: movement.catalog_muscle_ids
	};
}
async function createRoutine(ctx: Context) {
	const body = only(ctx.body, ['name', 'activate', 'cycle_length', 'start_date', 'workouts'], '');
	const name = text(body.name, 'name', 40, true)!;
	if (!Array.isArray(body.workouts) || !body.workouts.length || body.workouts.length > 28) throw invalid('workouts needs between 1 and 28 workouts', 'workouts');
	const length = body.cycle_length == null ? null : number(body.cycle_length, 'cycle_length', 1, 28, true);
	const days: (string | null)[] = Array.from({ length: length ?? 7 }, () => null);
	const library: Json[] = await ctx.call('exercises');
	const exercises: Json[] = [];
	const templates = body.workouts.map((raw: unknown, i: number) => {
		const at = `workouts[${i}]`;
		const workout = only(raw, ['name', 'days', 'exercises'], at);
		if (!Array.isArray(workout.exercises) || !workout.exercises.length || workout.exercises.length > 50) throw invalid(`${at}.exercises needs between 1 and 50 exercises`, `${at}.exercises`);
		const id = crypto.randomUUID();
		const rows = workout.exercises.map((row: unknown, j: number) => plannedRow(ctx, only(row, [...Object.keys(exerciseProps()), 'superset_with_next'], `${at}.exercises[${j}]`), `${at}.exercises[${j}]`, library));
		exercises.push(...rows);
		if (workout.days != null && !Array.isArray(workout.days)) throw invalid(`${at}.days must be a list`, `${at}.days`);
		for (const day of workout.days ?? []) {
			const index = length ? Number(day) - 1 : DAY_KEYS[String(day).trim().toLowerCase()];
			if (!Number.isInteger(index) || index < 0 || index >= days.length) throw invalid(`${at}.days: "${day}" is not a day`, `${at}.days`, length ? `Use numbers from 1 to ${length}.` : 'Use weekday names such as monday.');
			if (days[index]) throw invalid(`Two workouts share ${length ? `day ${day}` : WEEKDAYS[index]}`, `${at}.days`);
			days[index] = id;
		}
		return {
			id, name: text(workout.name, `${at}.name`, 40, true), color: (242 + i * 47) % 256, icon: 1, display_order: i, exercise_ids: rows.map((row: Json) => row.id), exercise_overrides: {},
			superset_with_next: rows.filter((_: Json, j: number) => workout.exercises[j].superset_with_next === true && j < rows.length - 1).map((row: Json) => row.id)
		};
	});
	const id = crypto.randomUUID();
	await ctx.call('create_routine', { id, name, mode: length ? 'cycle' : 'weekly', anchor: body.start_date ? await ctx.date(String(body.start_date), 'start_date') : await ctx.today(), days, templates, exercises, activate: body.activate === true });
	const all: Plan = await ctx.call('routines', { id });
	return routineOut(all.routines[0], all, ctx.units);
}
/** Fields of a weigh-in that were sent, in the units they are stored in. */
function weighIn(ctx: Context, row: Json, at: (name: string) => string): Json {
	const out: Json = {};
	if (row.weight != null) {
		out.weight_kg = mass(row.weight, ctx.units, at('weight'), 3);
		if (out.weight_kg < 20) throw invalid(`${at('weight')} is too low for a person`, at('weight'), 'Check the unit. Add ?units=lb or send "176 lb".');
	}
	if (row.measured_at != null) {
		const time = Date.parse(row.measured_at);
		if (Number.isNaN(time)) throw invalid(`${at('measured_at')} is not a time`, at('measured_at'), 'Use a timestamp such as 2026-12-01T07:00:00Z.');
		if (time > ctx.clock() + 86_400_000) throw invalid(`${at('measured_at')} is in the future`, at('measured_at'));
		out.measured_at = new Date(time).toISOString();
	}
	if (row.heart_rate !== undefined) out.heart_rate = row.heart_rate === null ? null : number(row.heart_rate, at('heart_rate'), 20, 260, true);
	if (row.device !== undefined) out.source = text(row.device, at('device'), 40) ?? null;
	return out;
}
/** The app keeps metric names in capitals, 24 characters at most. */
function metricName(value: unknown, at: string): string {
	const name = String(value ?? '').toUpperCase().replace(/[^\p{L}\p{N}_\s\-+%./]/gu, '').trim().slice(0, 24).trim();
	if (!name) throw invalid('The metric needs a name', at);
	return name;
}
const unitName = (value: unknown) => text(value, 'unit', 6)?.toUpperCase();
async function saveMetric(ctx: Context, held: Json | null) {
	const body = only(ctx.body, Object.keys(metricProps), '');
	const target = body.target == null ? null : number(body.target, 'target', 0, 999999);
	if (target === 0) throw invalid('target must be above 0', 'target', 'Send null to remove it.');
	return metricOut({ ...await ctx.call('save_metric', {
		...(held ? { id: held.id } : {}), ...(!held || body.name !== undefined ? { name: metricName(body.name, 'name') } : {}), ...(body.unit !== undefined ? { unit: unitName(body.unit) ?? '' } : {}),
		...(body.target !== undefined ? { target } : {}), ...(body.lower_is_better !== undefined ? { lower_is_better: flag(body.lower_is_better, 'lower_is_better') } : {})
	}), latest: held?.latest ?? null });
}
async function accountOut(ctx: Context) {
	const account = await ctx.account();
	const prefs = readPreferences(account?.preferences);
	const profile = account?.profile;
	return {
		username: account?.username ?? null, created_at: account?.created_at ? new Date(account.created_at).toISOString() : null, units: prefs.load_units, weekly_goal: prefs.weekly_goal, week_starts_on: WEEKDAYS[prefs.week_starts_on],
		time_zone: await ctx.timeZone(), today: await ctx.today(),
		profile: profile ? { height_cm: profile.height_cm == null ? null : Number(profile.height_cm), sex: profile.sex ?? null, date_of_birth: profile.date_of_birth ?? null, activity: profile.activity ?? null } : null,
		key: ctx.key ? { name: ctx.key.name, can_write: ctx.key.can_write, expires_at: ctx.key.expires_at ? new Date(ctx.key.expires_at).toISOString() : null, remaining: ctx.key.remaining } : null
	};
}
/** Lay the changes over the stored routine and send back only the workouts and exercises that differ. */
async function editRoutine(ctx: Context) {
	const body = only(ctx.body, ['name', 'activate', 'cycle_length', 'start_date', 'workouts'], '');
	const all = await plan(ctx, false);
	const routine = await routineBy(ctx, ctx.params.routine, all);
	if (!routine.owned) throw new ApiError(403, 'not_owned', 'You follow this routine but do not own it', 'Copy it in the app to get your own version.');
	const stored = all.templates.filter((row) => row.routine_id === routine.id);
	const byId = new Map(all.exercises.map((row) => [row.id, row as Json]));
	const library: Json[] = await ctx.call('exercises');

	// The days as they are now, resized when the plan changes shape.
	const wasCycle = routine.schedule_mode === 'cycle';
	const length = body.cycle_length === undefined ? (wasCycle ? routine.cycle_length : null) : body.cycle_length === null ? null : number(body.cycle_length, 'cycle_length', 1, 28, true);
	const now: (string | null)[] = wasCycle ? Array.from({ length: routine.cycle_length }, (_, i) => routine.cycle_slots?.[i] ?? null) : Array.from({ length: 7 }, (_, i) => all.week.find((row) => row.routine_id === routine.id && row.day_of_week === i)?.template_id ?? null);
	const days = (length !== null) === wasCycle ? Array.from({ length: length ?? 7 }, (_, i) => now[i] ?? null) : Array.from({ length: length ?? 7 }, () => null as string | null);
	if (body.start_date != null && length === null) throw invalid('start_date only applies to a rotating plan', 'start_date', 'Send cycle_length as well.');

	if (body.workouts !== undefined && (!Array.isArray(body.workouts) || body.workouts.length > 28)) throw invalid('workouts must be a list of at most 28', 'workouts');
	const changed: Json[] = [], created: Json[] = [], edited: Json[] = [], removed: string[] = [];
	const claimed = new Map<number, string>();
	const seen = new Set<string>();
	let order = Math.max(-1, ...stored.map((row) => row.display_order ?? 0));
	(body.workouts ?? []).forEach((raw: unknown, i: number) => {
		const at = `workouts[${i}]`;
		const row = only(raw, ['name', 'new_name', 'remove', 'days', 'exercises'], at);
		const name = text(row.name, `${at}.name`, 40, true)!;
		const held = stored.find((item) => item.id === name.toLowerCase()) ?? stored.find((item) => item.name.trim().toLowerCase() === name.toLowerCase());
		const key = held?.id ?? name.toLowerCase();
		if (seen.has(key)) throw invalid(`${name} is listed twice`, `${at}.name`);
		seen.add(key);
		if (row.remove === true) {
			if (!held) throw missing(`This routine has no workout called "${name}"`, `It has ${stored.map((item) => item.name).join(', ')}.`);
			removed.push(held.id);
			days.forEach((id, day) => { if (id === held.id) days[day] = null; });
			return;
		}
		if (!held && row.exercises === undefined) throw invalid(`This routine has no workout called "${name}"`, `${at}.name`, `Send exercises to add it. The routine has ${stored.map((item) => item.name).join(', ')}.`);
		const id = held?.id ?? crypto.randomUUID();
		const template: Json = held ? { id, name: held.name, display_order: held.display_order, exercise_ids: held.exercise_ids ?? [], exercise_overrides: held.exercise_overrides ?? {}, superset_with_next: held.superset_with_next ?? [] }
			: { id, name, color: (242 + ++order * 47) % 256, icon: 1, display_order: order, exercise_ids: [], exercise_overrides: {}, superset_with_next: [] };
		if (row.new_name !== undefined) template.name = text(row.new_name, `${at}.new_name`, 40, true)!;
		if (row.exercises !== undefined) {
			if (!Array.isArray(row.exercises) || !row.exercises.length || row.exercises.length > 50) throw invalid(`${at}.exercises needs between 1 and 50 exercises`, `${at}.exercises`);
			const here = (held?.exercise_ids ?? []).flatMap((ref: string) => byId.get(ref) ?? []) as Json[];
			const overrides: Json = {}, ids: string[] = [], links: string[] = [];
			row.exercises.forEach((entry: unknown, j: number) => {
				const place = `${at}.exercises[${j}]`;
				const wanted = typeof entry === 'string' ? { name: entry } as Json : only(entry, [...Object.keys(exerciseProps()), 'superset_with_next'], place);
				const ref = text(wanted.name, `${place}.name`, 40, true)!;
				const own = findExercise(ref, here.filter((item) => !ids.includes(item.id)) as { id: string; name: string }[]) as Json | null;
				if (!own) {
					const fresh = plannedRow(ctx, wanted, place, library);
					created.push(fresh);
					ids.push(fresh.id);
				} else {
					ids.push(own.id);
					const special = held!.exercise_overrides?.[own.id];
					const { name: _, superset_with_next: __, ...fields } = wanted;
					const change = Object.keys(fields).length ? exerciseChange(ctx, applyExerciseOverride(own as any, special), fields, place) : null;
					// A day with its own targets keeps them apart from the other days.
					if (special) overrides[own.id] = change ? { ...special, ...Object.fromEntries(Object.entries(change).filter(([field]) => OVERRIDABLE.includes(field)).map(([field, value]) => [field, value ?? 0])) } : special;
					const base = change && (special ? ('notes' in change ? { notes: change.notes } : null) : change);
					if (base) edited.push({ id: own.id, ...base });
				}
				if (wanted.superset_with_next === undefined ? !!own && (held!.superset_with_next ?? []).includes(own.id) : flag(wanted.superset_with_next, `${place}.superset_with_next`)) links.push(ids[ids.length - 1]);
			});
			Object.assign(template, { exercise_ids: ids, exercise_overrides: overrides, superset_with_next: links.filter((link) => link !== ids[ids.length - 1]) });
		}
		if (row.new_name !== undefined || row.exercises !== undefined) changed.push(template);
		if (row.days !== undefined) {
			if (!Array.isArray(row.days)) throw invalid(`${at}.days must be a list`, `${at}.days`);
			days.forEach((held, day) => { if (held === id) days[day] = null; });
			for (const day of row.days) {
				const index = length ? Number(day) - 1 : DAY_KEYS[String(day).trim().toLowerCase()];
				if (!Number.isInteger(index) || index < 0 || index >= days.length) throw invalid(`${at}.days: "${day}" is not a day`, `${at}.days`, length ? `Use numbers from 1 to ${length}.` : 'Use weekday names such as monday.');
				if (claimed.has(index)) throw invalid(`Two workouts share ${length ? `day ${day}` : WEEKDAYS[index]}`, `${at}.days`);
				claimed.set(index, id);
			}
		}
	});
	claimed.forEach((id, index) => { days[index] = id; });
	const moved = (length !== null) !== wasCycle || days.length !== now.length || days.some((id, i) => id !== now[i]) || body.start_date != null;
	await ctx.call('edit_routine', {
		id: routine.id, ...(body.name !== undefined ? { name: text(body.name, 'name', 40, true) } : {}), new_exercises: created, exercises: edited, workouts: changed, remove: removed,
		...(moved ? { days, mode: length ? 'cycle' : 'weekly', anchor: body.start_date != null ? await ctx.date(String(body.start_date), 'start_date') : wasCycle ? routine.cycle_anchor_date : await ctx.today() } : {}),
		...(body.activate !== undefined && flag(body.activate, 'activate') ? { activate: true } : {})
	});
	const after: Plan = await ctx.call('routines', { id: routine.id });
	return routineOut(after.routines[0], after, ctx.units);
}
export type { Node };
