/** Turning what people naturally send into rows the app would have written itself. */
import { lbToKg, type LoadUnits } from '$lib/units';
import { resolve as readVariation, trackKey } from '$lib/catalog/engine';
import { exerciseFrom, identityOf, takesWeight, variationOf, type ExerciseRef } from '$lib/training/library';
import { JOINTS } from '$lib/catalog/vocab';
import { invalid } from './core';

export type SetKind = 'working' | 'warmup' | 'drop' | 'failure';
export type InputSet = { reps: number | null; seconds: number | null; kg: number | null; distance?: number | null; kind: SetKind; rir: number | null; /** Seconds into the workout. */ at?: number | null };
export type InputExercise = { ref: string; sets: InputSet[]; note?: string | null; pain?: { level: number; joint?: string } | null; remove?: boolean };
type Json = Record<string, any>;

const KINDS: Record<string, SetKind> = { working: 'working', work: 'working', normal: 'working', warmup: 'warmup', 'warm-up': 'warmup', w: 'warmup', drop: 'drop', dropset: 'drop', d: 'drop', failure: 'failure', fail: 'failure', f: 'failure' };
const SET_LIMIT = 24;

/** Edits needed to turn one word into the other. Two swapped letters are one edit. */
function distance(a: string, b: string): number {
	const rows = [Array.from({ length: b.length + 1 }, (_, i) => i)];
	for (let i = 1; i <= a.length; i++) {
		rows[i] = [i];
		for (let j = 1; j <= b.length; j++) {
			const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
			rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), swapped ? rows[i - 2][j - 2] + 1 : Infinity);
		}
	}
	return rows[a.length][b.length];
}
/** The name someone probably meant, or null. */
export function closest(word: string, names: readonly string[]): string | null {
	if (word.length > 60) return null;
	const wanted = word.toLowerCase();
	const [best] = names.map((name) => ({ name, off: distance(wanted, name.toLowerCase()) })).sort((a, b) => a.off - b.off);
	return best && best.off <= Math.max(1, Math.floor(wanted.length / 3)) ? best.name : null;
}
/** Typos should be told, not ignored. */
export function only(value: unknown, allowed: string[], at: string): Json {
	if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid(`${at || 'The body'} must be an object`, at || undefined);
	const row: Json = { ...value };
	const place = (key: string) => at ? `${at}.${key}` : key;
	// weight_kg and weight_lb say the unit in the name, which many tools do.
	if (allowed.includes('weight')) for (const unit of ['kg', 'lb']) {
		const key = `weight_${unit}`;
		if (!(key in row)) continue;
		if (row.weight != null) throw invalid(`Send either ${place('weight')} or ${place(key)}`, place(key));
		row.weight = row[key] == null ? null : `${number(row[key], place(key), 0, 1200)} ${unit}`;
		delete row[key];
	}
	for (const key of Object.keys(row)) if (!allowed.includes(key)) {
		const meant = closest(key, allowed);
		throw invalid(`Unknown field ${place(key)}`, place(key), `${meant ? `Did you mean ${meant}? ` : ''}Expected: ${allowed.join(', ')}.`);
	}
	return row;
}
/** One object or a list of up to `max`, told apart for the answer. */
export function oneOrMany(value: unknown, fields: string[], max: number): { rows: Json[]; many: boolean; at: (i: number) => (name: string) => string } {
	const many = Array.isArray(value);
	const list: unknown[] = many ? value as unknown[] : [value];
	if (!list.length || list.length > max) throw invalid(`Send between 1 and ${max} at once`);
	return { rows: list.map((row, i) => only(row, fields, many ? `[${i}]` : '')), many, at: (i) => (name) => many ? `[${i}].${name}` : name };
}
export function text(value: unknown, at: string, max: number, required = false): string | undefined {
	if (value == null || value === '') { if (required) throw invalid(`${at} is required`, at); return undefined; }
	if (typeof value !== 'string' && typeof value !== 'number') throw invalid(`${at} must be text`, at);
	const out = String(value).replace(/\s+/g, ' ').trim();
	if (!out && required) throw invalid(`${at} is required`, at);
	if (out.length > max) throw invalid(`${at} can have at most ${max} characters`, at);
	return out || undefined;
}
/** Long text keeps its line breaks. */
export function note(value: unknown, at: string, max: number): string | null {
	if (value == null) return null;
	if (typeof value !== 'string') throw invalid(`${at} must be text`, at);
	if (value.length > max) throw invalid(`${at} can have at most ${max} characters`, at);
	return value.trim();
}
export function number(value: unknown, at: string, min: number, max: number, whole = false): number {
	const n = typeof value === 'string' && value.trim() ? Number(value.trim().replace(/^(-?\d+),(\d+)$/, '$1.$2')) : value;
	if (typeof n !== 'number' || !Number.isFinite(n)) throw invalid(`${at} must be a number`, at);
	if (whole && !Number.isInteger(n)) throw invalid(`${at} must be a whole number`, at);
	if (n < min || n > max) throw invalid(`${at} must be between ${min} and ${max}`, at);
	return n;
}
/** "18:00", "6:30" or "6:30 pm" as minutes after midnight. */
export function minuteOfDay(value: unknown, at: string): number {
	const [, hour, minute, half] = /^(\d{1,2}):([0-5]\d)(?::\d{2})?\s*([ap]m)?$/i.exec(String(value).trim()) ?? [], h = Number(hour);
	if (!hour || h > (half ? 12 : 23) || (half && !h)) throw invalid(`${at} must be a time such as 18:00`, at);
	return (half ? h % 12 + (/p/i.test(half) ? 12 : 0) : h) * 60 + Number(minute);
}
/** A number in the request's unit, or text that names its own: "135 lb". */
export function mass(value: unknown, units: LoadUnits, at: string, decimals = 2): number {
	const m = typeof value === 'string' ? /^\s*(\d+(?:[.,]\d+)?)\s*(kgs?|lbs?)?\s*$/i.exec(value) : null;
	if (typeof value === 'string' && !m) throw invalid(`${at} is not a weight`, at, 'Send a number, or text such as "60 kg" or "135 lb".');
	const amount = m ? Number(m[1].replace(',', '.')) : value;
	if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) throw invalid(`${at} must be a positive number`, at);
	const unit = m?.[2] ? m[2].toLowerCase().slice(0, 2) : units;
	const kg = unit === 'lb' ? lbToKg(amount) : amount;
	if (kg > 500) throw invalid(`${at} can be at most 500 kg`, at);
	// The app keeps pounds to 0.1 kg. Any other rounding would turn a tie into a false record.
	if (unit === 'lb') decimals = Math.min(decimals, decimals === 3 ? 3 : 1);
	return Math.round(kg * 10 ** decimals) / 10 ** decimals;
}
export function duration(value: unknown, at: string): number {
	if (typeof value === 'number') return number(value, at, 1, 86400, true);
	const raw = String(value).trim().toLowerCase();
	const clock = /^(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(raw);
	const spelled = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/.exec(raw);
	const seconds = /^\d+$/.test(raw) ? Number(raw) : clock ? (clock[3] ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) : Number(clock[1]) * 60 + Number(clock[2]))
		: raw && spelled ? Number(spelled[1] ?? 0) * 3600 + Number(spelled[2] ?? 0) * 60 + Number(spelled[3] ?? 0) : NaN;
	if (!(seconds > 0) || seconds > 86400) throw invalid(`${at} is not a duration`, at, 'Send seconds, or text such as "1:30" or "45 min".');
	return seconds;
}

const SHORT = /^(?:(\d+)\s*[x×*]\s*)?(\d+(?::\d{2})?)\s*(s|sec|min|m)?(?:\s*@\s*(\d+(?:\.\d+)?)\s*(kgs?|lbs?)?)?(?:\s+(?:rir\s*(\d+)|rpe\s*(\d+(?:\.\d+)?)))?(?:\s+(warmup|warm-up|w|drop|d|failure|f))?$/i;
/** "3x8@60", "8 @ 62.5 kg rir 2", "10@40 warmup", "3x45s", "2x1:30". Separate different sets with commas. */
export function shorthand(value: string, units: LoadUnits, at: string): InputSet[] {
	const parts = value.split(/[,;\n]/).map(part => part.trim()).filter(Boolean);
	if (parts.length > SET_LIMIT) throw invalid(`${at} can have at most ${SET_LIMIT} sets`, at);
	const out = parts.flatMap((part) => {
		const m = SHORT.exec(part);
		if (!m) throw invalid(`${at}: "${part}" is not a set`, at, 'Write sets as "3x8@60" (3 sets of 8 reps at 60), "8@60, 7@60" or "3x45s".');
		const timed = !!m[3] || m[2].includes(':');
		const amount = m[2].includes(':') ? duration(m[2], at) : Number(m[2]) * (/^m/i.test(m[3] ?? '') ? 60 : 1);
		return Array.from({ length: number(m[1] ?? 1, at, 1, SET_LIMIT, true) }, (): InputSet => ({
			reps: timed ? null : number(amount, at, 1, 999, true), seconds: timed ? number(amount, at, 1, 86400) : null,
			kg: m[4] ? mass(m[4] + (m[5] ?? ''), units, at) : null, kind: KINDS[(m[8] ?? 'working').toLowerCase()],
			rir: m[6] ? number(m[6], at, 0, 10) : m[7] ? fromRpe(m[7], at) : null
		}));
	});
	if (!out.length) throw invalid(`${at} is empty`, at);
	return out;
}
const fromRpe = (value: unknown, at: string) => Math.round(10 - number(value, at, 0, 10));

const SET_FIELDS = ['reps', 'weight', 'seconds', 'distance', 'type', 'rir', 'rpe', 'count', 'at'];
function oneSet(value: unknown, units: LoadUnits, at: string, kg: number | null): InputSet[] {
	if (typeof value === 'number') return [{ reps: number(value, at, 1, 999, true), seconds: null, kg, kind: 'working', rir: null }];
	if (typeof value === 'string') return shorthand(value, units, at).map((set) => ({ ...set, kg: set.kg ?? kg }));
	const row = only(value, SET_FIELDS, at);
	if ((row.reps == null) === (row.seconds == null)) throw invalid(`${at} needs either reps or seconds`, at);
	if (row.distance != null && row.seconds == null) throw invalid(`${at}.distance needs seconds`, `${at}.distance`);
	const kind = KINDS[String(row.type ?? 'working').toLowerCase()];
	if (row.rir != null && row.rpe != null) throw invalid('Send either RIR or RPE for a set', at);
	if (typeof kind !== 'string') throw invalid(`${at}.type must be working, warmup, drop or failure`, `${at}.type`);
	const set: InputSet = {
		reps: row.reps == null ? null : number(row.reps, `${at}.reps`, 1, 999, true), seconds: row.seconds == null ? null : duration(row.seconds, `${at}.seconds`),
		kg: row.weight == null ? kg : mass(row.weight, units, `${at}.weight`), kind,
		...(row.distance != null ? { distance: number(row.distance, `${at}.distance`, 0, 1_000_000) } : {}),
		rir: row.rir != null ? number(row.rir, `${at}.rir`, 0, 10, true) : row.rpe != null ? fromRpe(row.rpe, `${at}.rpe`) : null,
		...(row.at != null ? { at: Math.round(number(row.at, `${at}.at`, 0, 86400)) } : {})
	};
	return Array.from({ length: row.count == null ? 1 : number(row.count, `${at}.count`, 1, SET_LIMIT, true) }, () => ({ ...set }));
}

/** Sets as text, as a list, or as `sets: 3, reps: 8, weight: 60`. */
export function readSets(row: Json, units: LoadUnits, at: string): InputSet[] {
	const kg = row.weight == null ? null : mass(row.weight, units, `${at}.weight`);
	let sets: InputSet[];
	if (row.reps != null || row.seconds != null) {
		if (row.sets != null && typeof row.sets !== 'number') throw invalid(`${at}: with reps or seconds, sets must be a number`, `${at}.sets`);
		sets = oneSet({ reps: row.reps, seconds: row.seconds, distance: row.distance, count: row.sets ?? 1, type: row.type, rir: row.rir, rpe: row.rpe }, units, at, kg);
	} else if (typeof row.sets === 'string') sets = oneSet(row.sets, units, `${at}.sets`, kg);
	else if (Array.isArray(row.sets)) {
		sets = [];
		for (const [i, set] of row.sets.entries()) {
			sets.push(...oneSet(set, units, `${at}.sets[${i}]`, kg));
			if (sets.length > SET_LIMIT) throw invalid(`${at} can have at most ${SET_LIMIT} sets`, `${at}.sets`);
		}
	}
	else throw invalid(`${at} needs sets`, `${at}.sets`, 'For example "sets": "3x8@60" or "sets": [{"reps": 8, "weight": 60}].');
	if (!sets.length) throw invalid(`${at} needs at least one set`, `${at}.sets`);
	if (sets.length > SET_LIMIT) throw invalid(`${at} can have at most ${SET_LIMIT} sets`, `${at}.sets`);
	if (new Set(sets.map((set) => set.seconds != null)).size > 1) throw invalid(`${at} mixes reps and time`, `${at}.sets`);
	return sets;
}
export const EXERCISE_FIELDS = ['exercise', 'name', 'id', 'sets', 'reps', 'weight', 'seconds', 'distance', 'type', 'rir', 'rpe', 'note', 'notes', 'pain', 'remove'];
/** 1 to 5, or a level with the joint that hurts. Null takes it back. */
export function readPain(value: unknown, at: string): { level: number; joint?: string } | null {
	if (value === null) return null;
	const row = typeof value === 'number' ? { level: value } : only(value, ['level', 'joint'], at), level = number(row.level, `${at}.level`, 1, 5, true); if (row.joint == null) return { level };
	const wanted = String(row.joint).trim().toLowerCase(), joint = Object.entries(JOINTS).find(([code, name]) => code === wanted || name.toLowerCase() === wanted)?.[0];
	if (!joint) throw invalid(`${at}.joint is not known`, `${at}.joint`, `Use ${Object.values(JOINTS).join(', ')}.`);
	return { level, joint };
}
export function readExercise(value: unknown, units: LoadUnits, at: string): InputExercise {
	const row = only(value, EXERCISE_FIELDS, at);
	const ref = text(row.id ?? row.exercise ?? row.name, `${at}.exercise`, 60, true)!;
	if (row.remove != null && typeof row.remove !== 'boolean') throw invalid('remove must be a boolean', `${at}.remove`);
	if (row.remove && Object.keys(row).some(key => !['exercise', 'id', 'name', 'remove'].includes(key)))
		throw invalid('Cannot remove and edit an exercise together', `${at}.remove`);
	const words = row.note !== undefined ? row.note : row.notes;
	return {
		ref, sets: row.remove === true || ((words !== undefined || row.pain !== undefined) && row.sets === undefined && row.reps === undefined && row.seconds === undefined) ? [] : readSets(row, units, at),
		...(words !== undefined ? { note: note(words, `${at}.note`, 500) } : {}), ...(row.pain !== undefined ? { pain: readPain(row.pain, `${at}.pain`) } : {}), ...(row.remove === true ? { remove: true } : {})
	};
}

/** The same exercise under a slightly different name: exact first, then the movement it refers to. */
export function findExercise<T extends { id: string } & ExerciseRef>(ref: string, library: T[]): T | null {
	const wanted = ref.trim().toLowerCase();
	const exact = library.find((row) => row.id === wanted) ?? library.find((row) => row.name.trim().toLowerCase() === wanted);
	if (exact) return exact;
	const v = variationOf({ name: ref });
	if (!v) return null;
	const same = library.filter((row) => identityOf(row) === trackKey(v.key));
	return new Set(same.map((row) => row.name.trim().toLowerCase())).size === 1 ? same[0] : null;
}

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
/** A new exercise, with targets taken from what was just done. */
export function exerciseFromSets(name: string, sets: InputSet[]): Json {
	const timed = sets[0].seconds != null;
	const match = variationOf({ name });
	// A timed set of a rep-counted lift is somebody's own thing, so it is not linked to the catalog.
	const v = match && match.timed === timed ? match : null;
	const known = v ? exerciseFrom(v) : null;
	const work = sets.some((set) => set.kind !== 'warmup') ? sets.filter((set) => set.kind !== 'warmup') : sets;
	const seconds = Math.min(5999, middle(work.map((set) => set.seconds ?? 0)));
	const loads = work.map(set => set.kg ?? 0);
	const kg = known && v?.counts === 'assist' ? Math.min(...loads) : Math.max(...loads);
	return {
		id: crypto.randomUUID(), name: name.slice(0, 40).trim(), exercise_type: timed ? 'time' : 'reps', target_sets: Math.min(12, work.length),
		target_reps: timed ? null : middle(work.map((set) => set.reps ?? 0)), target_minutes: timed ? Math.floor(seconds / 60) : null, target_seconds: timed ? seconds % 60 : null,
		rest_minutes: known?.rest_minutes ?? 1, rest_seconds: known?.rest_seconds ?? 30, increment: timed ? 0 : known?.increment ?? 2.5,
		current_weight: timed ? (takesWeight(v) && kg ? Math.round(kg * 10) / 10 : null) : Math.round(kg * 10) / 10, catalog_key: known?.catalog_key ?? null, catalog_muscle_ids: known?.catalog_muscle_ids ?? []
	};
}

export const rawSet = (set: InputSet, fallbackKg: number): Json => ({
	...(set.seconds != null ? { seconds_completed: set.seconds, ...((set.kg ?? fallbackKg) ? { weight: set.kg ?? fallbackKg } : {}), ...(set.distance ? { distance: set.distance } : {}) } : { reps_completed: set.reps, weight: set.kg ?? fallbackKg }),
	...(set.kind !== 'working' ? { type: set.kind } : {}), ...(set.rir != null ? { rir: set.rir } : {}), ...(set.at != null ? { at: set.at } : {})
});
/** An exercise as it is stored inside a finished workout. */
export function rawExercise(row: Json, sets: InputSet[], words?: string | null, pain?: InputExercise['pain']): Json {
	const timed = row.exercise_type === 'time';
	const usual = Number(row.current_weight) || 0;
	const work = sets.filter((set) => set.kind !== 'warmup');
	const loads = (work.length ? work : sets).map(set => set.kg ?? usual);
	const workingKg = !timed && variationOf({ name: row.name, catalog_key: row.catalog_key })?.counts === 'assist'
		? Math.min(...loads) : Math.max(0, ...loads);
	return {
		...(row.catalog_key ? { catalog_key: row.catalog_key } : {}), ...(row.setup_label ? { setup_label: row.setup_label } : {}),
		exercise_id: row.id, name: row.name, exercise_type: row.exercise_type, target_sets: row.target_sets || sets.length,
		rest_minutes: row.rest_minutes ?? 0, rest_seconds: row.rest_seconds ?? 0, increment: row.increment ?? 0,
		...(timed ? { target_minutes: row.target_minutes ?? 0, target_seconds: row.target_seconds ?? 0, ...(workingKg ? { weight_before: workingKg } : {}) }
			: { target_reps: row.target_reps ?? 1, ...(row.target_reps_max ? { target_reps_max: row.target_reps_max } : {}), weight_before: workingKg }),
		...(words ? { note: words } : {}), ...(pain ? { pain } : {}), sets: sets.map((set) => rawSet(set, usual))
	};
}

/** A catalog key such as "preacher-curl|equipment=machine", in its shortest form. */
export function catalogKey(value: unknown, at: string): string | null {
	if (value == null || value === '') return null;
	const v = typeof value === 'string' && value.length <= 200 ? readVariation(value) : null;
	if (!v) throw invalid(`${at} is not in the catalog`, at, 'GET /movements lists the keys.');
	return v.key;
}

/** "8", "8-12", 8 */
export function repRange(value: unknown, at: string): { reps: number; max: number | null } {
	const m = typeof value === 'string' ? /^\s*(\d+)\s*(?:-|–|to)\s*(\d+)\s*$/.exec(value) : null;
	if (!m) return { reps: number(value, at, 1, 999, true), max: null };
	const [low, high] = [number(m[1], at, 1, 999), number(m[2], at, 1, 999)];
	if (high < low) throw invalid(`${at} must go from low to high`, at);
	return { reps: low, max: high > low ? high : null };
}
