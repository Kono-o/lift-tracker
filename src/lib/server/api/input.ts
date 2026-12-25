/** Turning what people naturally send into rows the app would have written itself. */
import { lbToKg, type LoadUnits } from '$lib/units';
import { exerciseFrom, findMovement } from '$lib/training/library';
import { invalid } from './core';

export type SetKind = 'working' | 'warmup' | 'drop' | 'failure';
export type InputSet = { reps: number | null; seconds: number | null; kg: number | null; kind: SetKind; rir: number | null };
export type InputExercise = { ref: string; sets: InputSet[]; note?: string | null; remove?: boolean };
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
	const clock = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(raw);
	const spelled = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/.exec(raw);
	const seconds = /^\d+$/.test(raw) ? Number(raw) : clock ? (clock[3] ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) : Number(clock[1]) * 60 + Number(clock[2]))
		: raw && spelled ? Number(spelled[1] ?? 0) * 3600 + Number(spelled[2] ?? 0) * 60 + Number(spelled[3] ?? 0) : NaN;
	if (!(seconds > 0) || seconds > 86400) throw invalid(`${at} is not a duration`, at, 'Send seconds, or text such as "1:30" or "45 min".');
	return seconds;
}

const SHORT = /^(?:(\d+)\s*[x×*]\s*)?(\d+(?::\d{2})?)\s*(s|sec|min|m)?(?:\s*@\s*(\d+(?:\.\d+)?)\s*(kgs?|lbs?)?)?(?:\s+(?:rir\s*(\d+)|rpe\s*(\d+(?:\.\d+)?)))?(?:\s+(warmup|warm-up|w|drop|d|failure|f))?$/i;
/** "3x8@60", "8 @ 62.5 kg rir 2", "10@40 warmup", "3x45s", "2x1:30". Separate different sets with commas. */
export function shorthand(value: string, units: LoadUnits, at: string): InputSet[] {
	const out = value.split(/[,;\n]/).map((part) => part.trim()).filter(Boolean).flatMap((part) => {
		const m = SHORT.exec(part);
		if (!m) throw invalid(`${at}: "${part}" is not a set`, at, 'Write sets as "3x8@60" (3 sets of 8 reps at 60), "8@60, 7@60" or "3x45s".');
		const timed = !!m[3] || m[2].includes(':');
		const amount = m[2].includes(':') ? duration(m[2], at) : Number(m[2]) * (/^m/i.test(m[3] ?? '') ? 60 : 1);
		return Array.from({ length: Math.min(SET_LIMIT + 1, Number(m[1] ?? 1)) }, (): InputSet => ({
			reps: timed ? null : number(amount, at, 1, 999, true), seconds: timed ? number(amount, at, 1, 86400) : null,
			kg: m[4] ? mass(m[4] + (m[5] ?? ''), units, at) : null, kind: KINDS[(m[8] ?? 'working').toLowerCase()],
			rir: m[6] ? number(m[6], at, 0, 10) : m[7] ? fromRpe(m[7], at) : null
		}));
	});
	if (!out.length) throw invalid(`${at} is empty`, at);
	return out;
}
const fromRpe = (value: unknown, at: string) => Math.round(10 - number(value, at, 0, 10));

const SET_FIELDS = ['reps', 'weight', 'seconds', 'type', 'rir', 'rpe', 'count'];
function oneSet(value: unknown, units: LoadUnits, at: string, kg: number | null): InputSet[] {
	if (typeof value === 'number') return [{ reps: number(value, at, 1, 999, true), seconds: null, kg, kind: 'working', rir: null }];
	if (typeof value === 'string') return shorthand(value, units, at).map((set) => ({ ...set, kg: set.kg ?? kg }));
	const row = only(value, SET_FIELDS, at);
	if ((row.reps == null) === (row.seconds == null)) throw invalid(`${at} needs either reps or seconds`, at);
	const kind = KINDS[String(row.type ?? 'working').toLowerCase()];
	if (!kind) throw invalid(`${at}.type must be working, warmup, drop or failure`, `${at}.type`);
	const set: InputSet = {
		reps: row.reps == null ? null : number(row.reps, `${at}.reps`, 1, 999, true), seconds: row.seconds == null ? null : duration(row.seconds, `${at}.seconds`),
		kg: row.weight == null ? kg : mass(row.weight, units, `${at}.weight`), kind,
		rir: row.rir != null ? number(row.rir, `${at}.rir`, 0, 10, true) : row.rpe != null ? fromRpe(row.rpe, `${at}.rpe`) : null
	};
	return Array.from({ length: row.count == null ? 1 : number(row.count, `${at}.count`, 1, SET_LIMIT, true) }, () => ({ ...set }));
}

/** Sets as text, as a list, or as `sets: 3, reps: 8, weight: 60`. */
export function readSets(row: Json, units: LoadUnits, at: string): InputSet[] {
	const kg = row.weight == null ? null : mass(row.weight, units, `${at}.weight`);
	let sets: InputSet[];
	if (row.reps != null || row.seconds != null) {
		if (row.sets != null && typeof row.sets !== 'number') throw invalid(`${at}: with reps or seconds, sets must be a number`, `${at}.sets`);
		sets = oneSet({ reps: row.reps, seconds: row.seconds, count: row.sets ?? 1, type: row.type, rir: row.rir, rpe: row.rpe }, units, at, kg);
	} else if (typeof row.sets === 'string') sets = oneSet(row.sets, units, `${at}.sets`, kg);
	else if (Array.isArray(row.sets)) sets = row.sets.flatMap((set: unknown, i: number) => oneSet(set, units, `${at}.sets[${i}]`, kg));
	else throw invalid(`${at} needs sets`, `${at}.sets`, 'For example "sets": "3x8@60" or "sets": [{"reps": 8, "weight": 60}].');
	if (!sets.length) throw invalid(`${at} needs at least one set`, `${at}.sets`);
	if (sets.length > SET_LIMIT) throw invalid(`${at} can have at most ${SET_LIMIT} sets`, `${at}.sets`);
	if (new Set(sets.map((set) => set.seconds != null)).size > 1) throw invalid(`${at} mixes reps and time`, `${at}.sets`);
	return sets;
}
export const EXERCISE_FIELDS = ['exercise', 'name', 'id', 'sets', 'reps', 'weight', 'seconds', 'type', 'rir', 'rpe', 'note', 'notes', 'remove'];
export function readExercise(value: unknown, units: LoadUnits, at: string): InputExercise {
	const row = only(value, EXERCISE_FIELDS, at);
	const ref = text(row.id ?? row.exercise ?? row.name, `${at}.exercise`, 60, true)!;
	const words = row.note ?? row.notes;
	return {
		ref, sets: row.remove === true || (words !== undefined && row.sets === undefined && row.reps === undefined && row.seconds === undefined) ? [] : readSets(row, units, at),
		...(words !== undefined ? { note: note(words, `${at}.note`, 500) } : {}), ...(row.remove === true ? { remove: true } : {})
	};
}

/** The same exercise under a slightly different name: exact first, then the movement it refers to. */
export function findExercise<T extends { id: string; name: string }>(ref: string, library: T[]): T | null {
	const wanted = ref.trim().toLowerCase();
	const exact = library.find((row) => row.id === wanted) ?? library.find((row) => row.name.trim().toLowerCase() === wanted);
	if (exact) return exact;
	const movement = findMovement(ref);
	if (!movement) return null;
	const same = library.filter((row) => findMovement(row.name) === movement);
	return new Set(same.map((row) => row.name.trim().toLowerCase())).size === 1 ? same[0] : null;
}

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
/** A new exercise, with targets taken from what was just done. */
export function exerciseFromSets(name: string, sets: InputSet[]): Json {
	const movement = findMovement(name);
	const known = movement ? exerciseFrom(movement) : null;
	const timed = sets[0].seconds != null;
	const work = sets.some((set) => set.kind !== 'warmup') ? sets.filter((set) => set.kind !== 'warmup') : sets;
	const seconds = Math.min(5999, middle(work.map((set) => set.seconds ?? 0)));
	const kg = Math.max(0, ...work.map((set) => set.kg ?? 0));
	return {
		id: crypto.randomUUID(), name: name.slice(0, 40).trim(), exercise_type: timed ? 'time' : 'reps', target_sets: Math.min(12, work.length),
		target_reps: timed ? null : middle(work.map((set) => set.reps ?? 0)), target_minutes: timed ? Math.floor(seconds / 60) : null, target_seconds: timed ? seconds % 60 : null,
		rest_minutes: known?.rest_minutes ?? 1, rest_seconds: known?.rest_seconds ?? 30, increment: timed ? 0 : known?.increment ?? 2.5,
		current_weight: timed ? null : Math.round(kg * 10) / 10, catalog_muscle_ids: known?.catalog_muscle_ids ?? []
	};
}

export const rawSet = (set: InputSet, fallbackKg: number): Json => ({
	...(set.seconds != null ? { seconds_completed: set.seconds } : { reps_completed: set.reps, weight: set.kg ?? fallbackKg }),
	...(set.kind !== 'working' ? { type: set.kind } : {}), ...(set.rir != null ? { rir: set.rir } : {})
});
/** An exercise as it is stored inside a finished workout. */
export function rawExercise(row: Json, sets: InputSet[], words?: string | null): Json {
	const timed = row.exercise_type === 'time';
	const usual = Number(row.current_weight) || 0;
	const work = sets.filter((set) => set.kind !== 'warmup');
	return {
		exercise_id: row.id, name: row.name, exercise_type: row.exercise_type, target_sets: row.target_sets || sets.length,
		rest_minutes: row.rest_minutes ?? 0, rest_seconds: row.rest_seconds ?? 0, increment: row.increment ?? 0,
		...(timed ? { target_minutes: row.target_minutes ?? 0, target_seconds: row.target_seconds ?? 0 }
			: { target_reps: row.target_reps ?? 1, ...(row.target_reps_max ? { target_reps_max: row.target_reps_max } : {}), weight_before: Math.max(0, ...(work.length ? work : sets).map((set) => set.kg ?? usual)) }),
		...(words ? { note: words } : {}), sets: sets.map((set) => rawSet(set, usual))
	};
}

/** "8", "8-12", 8 */
export function repRange(value: unknown, at: string): { reps: number; max: number | null } {
	const m = typeof value === 'string' ? /^\s*(\d+)\s*(?:-|–|to)\s*(\d+)\s*$/.exec(value) : null;
	if (!m) return { reps: number(value, at, 1, 999, true), max: null };
	const [low, high] = [number(m[1], at, 1, 999), number(m[2], at, 1, 999)];
	if (high < low) throw invalid(`${at} must go from low to high`, at);
	return { reps: low, max: high > low ? high : null };
}
