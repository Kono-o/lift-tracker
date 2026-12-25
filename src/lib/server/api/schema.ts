/**
 * Shapes in a compact notation: "type? - description". A trailing ? means the value can be null.
 * The OpenAPI file, the docs page and the tests all read these, so they cannot drift apart.
 */
export type Node = string | { [key: string]: Node } | [Node];
type Json = Record<string, any>;

const units = 'string - Unit of every weight in this response: kg or lb';

export const SCHEMAS = {
	Set: {
		number: 'integer - Position in the exercise, from 1', type: 'string - working, warmup, drop or failure', weight: 'number? - Load. Null for timed sets',
		reps: 'integer?', seconds: 'integer? - Length of a timed set', rir: 'integer? - Reps left in reserve', estimated_1rm: 'number? - Epley estimate, up to 12 reps',
		records: ['string - weight, reps, e1rm or time']
	},
	LoggedExercise: {
		id: 'string', name: 'string', kind: 'string - reps or time', note: 'string?', muscles: ['string - Main muscles'],
		target_sets: 'integer?', target_reps: 'integer?', target_reps_max: 'integer? - Top of the rep range', target_seconds: 'integer?',
		volume: 'number - Weight times reps over working sets', top_weight: 'number?', top_reps: 'integer?', estimated_1rm: 'number?', sets: ['#Set']
	},
	Workout: {
		date: 'date - Local calendar day. Also the id: there is one workout per day', name: 'string', status: 'string - completed, in_progress, skipped or rest',
		workout_id: 'string? - The routine workout it came from', duration_seconds: 'integer?', notes: 'string?', sets: 'integer - Working sets', volume: 'number',
		records: 'integer - Exercises with a new record', hit_all_targets: 'boolean', exercises: ['#LoggedExercise'], started_at: 'datetime?', created_at: 'datetime', updated_at: 'datetime'
	},
	SetRow: {
		date: 'date', workout: 'string', exercise_id: 'string', exercise: 'string', set: 'integer', type: 'string', weight: 'number?', reps: 'integer?', seconds: 'integer?',
		rir: 'integer?', volume: 'number', estimated_1rm: 'number?', records: 'string - Space-separated', exercise_note: 'string?', workout_note: 'string?'
	},
	Exercise: {
		id: 'string', name: 'string', kind: 'string - reps or time', weight: 'number? - Load for the next session', sets: 'integer', reps: 'integer?', reps_max: 'integer?',
		seconds: 'integer?', increment: 'number - Added once every set reaches its target', rest_seconds: 'integer', note: 'string?', muscles: ['string'], supporting_muscles: ['string']
	},
	PlannedExercise: {
		id: 'string', name: 'string', kind: 'string', sets: 'integer', reps: 'integer?', reps_max: 'integer?', seconds: 'integer?', weight: 'number?', rest_seconds: 'integer',
		note: 'string?', superset_with_next: 'boolean'
	},
	PlannedWorkout: { id: 'string', name: 'string', estimated_minutes: 'integer', exercises: ['#PlannedExercise'] },
	ExerciseSession: {
		date: 'date', sets: ['#Set'], volume: 'number', top_weight: 'number?', top_reps: 'integer?', estimated_1rm: 'number?', best_seconds: 'integer?', note: 'string?'
	},
	ExerciseDetail: {
		exercise: '#Exercise', last_session: '#ExerciseSession?', records: '#Records?',
		suggestion: { weight: 'number? - Set when the advice is a specific load', title: 'string', why: 'string' }
	},
	Records: {
		exercise_id: 'string', exercise: 'string', top_weight: 'number?', top_reps: 'integer? - Reps at the top weight', estimated_1rm: 'number?', best_volume: 'number - Best single session',
		best_seconds: 'integer?', rep_maxes: [{ reps: 'integer', weight: 'number', date: 'date' }], sessions: 'integer', last_date: 'date'
	},
	Today: {
		date: 'date', status: 'string - planned, rest, in_progress, completed or skipped', planned: '#PlannedWorkout?', log: '#Workout?',
		next: { date: 'date', name: 'string' }
	},
	Summary: {
		date: 'date', username: 'string?', today: { status: 'string', name: 'string?' },
		week: { start: 'date', sessions: 'integer', goal: 'integer', sets: 'integer', volume: 'number', duration_seconds: 'integer' },
		streak_weeks: 'integer - Weeks in a row that met the goal', total_sessions: 'integer',
		last_workout: { date: 'date', name: 'string', days_ago: 'integer', sets: 'integer', volume: 'number' },
		next_workout: { date: 'date', name: 'string' }, body_weight: { weight: 'number', measured_at: 'datetime' }
	},
	Stat: {
		period: 'string? - First day of the period, when grouped by time', exercise: 'string?', muscle: 'string?', sessions: 'integer', sets: 'number - Working sets. Supporting muscles count half',
		reps: 'integer?', volume: 'number?', duration_seconds: 'integer?', estimated_1rm: 'number?'
	},
	Routine: {
		id: 'string', name: 'string', active: 'boolean', owned: 'boolean - False for a routine you follow', mode: 'string - weekly or cycle',
		cycle_length: 'integer?', cycle_start: 'date?', days: [{ day: 'string - Weekday, or day number in a cycle', workout: 'string?' }], workouts: ['#PlannedWorkout']
	},
	Day: { date: 'date', weekday: 'string', workout_id: 'string?', workout: 'string? - Null on a rest day', status: 'string? - Set once something is logged' },
	BodyReading: { id: 'string', measured_at: 'datetime', weight: 'number', heart_rate: 'integer?', source: 'string - scale or manual', device: 'string?' },
	Metric: { id: 'string', name: 'string', unit: 'string', target: 'number?', lower_is_better: 'boolean - Whether the target is a ceiling', latest: { date: 'date', value: 'number' } },
	MetricEntry: { date: 'date', value: 'number', metric: 'string', metric_id: 'string', unit: 'string' },
	Movement: { name: 'string', muscles: ['string'], supporting_muscles: ['string'], equipment: ['string'], kind: 'string', tip: 'string?' },
	Event: { id: 'integer - Cursor for the after parameter', type: 'string', created_at: 'datetime', message: 'string - Ready to show to a person', data: 'object' },
	Webhook: { id: 'string', url: 'string', events: ['string'], active: 'boolean', last_status: 'integer?', last_error: 'string?', last_delivered_at: 'datetime?', created_at: 'datetime' },
	Account: {
		username: 'string?', created_at: 'datetime?', units: 'string - Preferred lifting unit in the app', weekly_goal: 'integer', week_starts_on: 'string', time_zone: 'string', today: 'date',
		profile: { height_cm: 'number?', sex: 'string?', date_of_birth: 'date?', activity: 'string?' },
		key: { name: 'string', can_write: 'boolean', expires_at: 'datetime?', remaining: 'integer - Calls left this minute' }
	},
	Deleted: { deleted: 'boolean' },
	Error: { error: { code: 'string - Stable, safe to branch on', message: 'string', hint: 'string?', param: 'string?' } }
} satisfies Record<string, Node>;
export type SchemaName = keyof typeof SCHEMAS;
export const UNITS_NOTE = units;

/** These whole objects can be missing. Every other nested object is always there. */
const NULLABLE = new Set(['Today.next', 'Summary.last_workout', 'Summary.next_workout', 'Summary.body_weight', 'Metric.latest', 'Account.profile', 'Account.key']);

const TYPES: Record<string, Json> = {
	string: { type: 'string' }, integer: { type: 'integer' }, number: { type: 'number' }, boolean: { type: 'boolean' }, object: { type: 'object' },
	date: { type: 'string', format: 'date' }, datetime: { type: 'string', format: 'date-time' }
};

export function toJsonSchema(node: Node, path = '', ref = (name: string) => '#/components/schemas/' + name): Json {
	if (Array.isArray(node)) return { type: 'array', items: toJsonSchema(node[0], path + '[]', ref) };
	if (typeof node === 'object') {
		const out: Json = {
			type: NULLABLE.has(path) ? ['object', 'null'] : 'object',
			properties: Object.fromEntries(Object.entries(node).map(([key, value]) => [key, toJsonSchema(value, path ? path + '.' + key : key, ref)])),
			required: Object.keys(node)
		};
		return out;
	}
	const [, kind, optional, description] = /^(#?\w+)(\?)?(?: - (.*))?$/.exec(node)!;
	const about = description ? { description } : {};
	if (kind.startsWith('#')) {
		const target = { $ref: ref(kind.slice(1)) };
		return optional ? { oneOf: [target, { type: 'null' }], ...about } : target;
	}
	const base = TYPES[kind];
	return { ...base, ...(optional ? { type: [base.type, 'null'] } : {}), ...about };
}

/** Where a value differs from its schema. Used by the tests against real responses. */
export function mismatches(value: unknown, node: Node, at = '', path = ''): string[] {
	if (Array.isArray(node)) return Array.isArray(value) ? value.flatMap((item, i) => mismatches(item, node[0], `${at}[${i}]`, path + '[]')) : [`${at}: expected a list`];
	if (typeof node === 'object') {
		if (value === null && NULLABLE.has(path)) return [];
		if (!value || typeof value !== 'object') return [`${at}: expected an object`];
		const extra = Object.keys(value).filter((key) => !(key in node)).map((key) => `${at}.${key}: not documented`);
		return [...extra, ...Object.entries(node).flatMap(([key, child]) => key in value
			? mismatches((value as Json)[key], child, `${at}.${key}`, path ? path + '.' + key : key) : [`${at}.${key}: missing`])];
	}
	const [, kind, optional] = /^(#?\w+)(\?)?/.exec(node)!;
	if (value === null) return optional ? [] : [`${at}: null`];
	if (kind.startsWith('#')) return mismatches(value, SCHEMAS[kind.slice(1) as SchemaName], at, kind.slice(1));
	const ok = kind === 'integer' ? Number.isInteger(value) : kind === 'date' ? /^\d{4}-\d{2}-\d{2}$/.test(String(value))
		: kind === 'datetime' ? typeof value === 'string' && !Number.isNaN(Date.parse(value)) : typeof value === kind;
	return ok ? [] : [`${at}: ${JSON.stringify(value)} is not ${kind}`];
}
