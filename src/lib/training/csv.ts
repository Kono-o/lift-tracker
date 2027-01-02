/** Strong, Hevy and FitNotes imports, and a plain CSV of everything logged here. */
import type { WorkoutHistory, WorkoutSnapshot, WorkoutSnapshotExercise } from '$lib/db';
import { daysBetween, parseDateStr } from '$lib/dates';
import { lbToKg } from '$lib/units';
import { exerciseFrom, takesWeight, variationOf } from './library';
import { estimated1rm, exerciseSession, isFinished, logKey, type SetKind } from './analytics';

export type ImportedSet = { reps: number | null; seconds: number | null; kg: number; distance?: number; kind: SetKind; rir: number | null };
export type ImportedExercise = { name: string; note: string; sets: ImportedSet[] };
/** `session` is set from the second workout of a day on, `start` is in minutes after midnight. */
export type ImportedWorkout = { date: string; session?: number; start?: number; name: string; seconds: number; note: string; exercises: ImportedExercise[] };
/** A day holds at most this many. */
const MAX_PER_DAY = 9;
export type ImportResult = { app: 'Hevy' | 'Strong' | 'FitNotes'; workouts: ImportedWorkout[]; skipped: number; needsUnit: boolean };

export const MAX_IMPORT_BYTES = 12 * 1024 * 1024;

/** RFC 4180 with either separator. Quoted notes may span lines. */
export function parseCsv(text: string): string[][] {
	if (text.length > MAX_IMPORT_BYTES || new TextEncoder().encode(text).length > MAX_IMPORT_BYTES)
		throw new Error('CSV files can be up to 12 MB.');
	const source = text.replace(/^\uFEFF/, '');
	let end = source.search(/[\r\n]/);
	if (end < 0) end = source.length;
	const head = source.slice(0, end);
	const separator = (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ';' : ',';
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = '';
	let quoted = false;
	for (let i = 0; i < source.length; i++) {
		const c = source[i];
		if (quoted) {
			if (c === '"' && source[i + 1] === '"') { cell += '"'; i++; }
			else if (c === '"') quoted = false;
			else cell += c;
		} else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
		else if (c === separator) {
			if (row.length >= 256) throw new Error('Too many columns. Check the CSV separator.');
			row.push(cell); cell = '';
		}
		else if (c === '\n' || c === '\r') {
			if (c === '\r' && source[i + 1] === '\n') i++;
			row.push(cell);
			if (row.some((value) => value.trim())) rows.push(row);
			row = [];
			cell = '';
		} else cell += c;
	}
	if (quoted) throw new Error('A quoted CSV field is incomplete. Export the file again.');
	row.push(cell);
	if (row.some((value) => value.trim())) rows.push(row);
	return rows;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number | string) => String(n).padStart(2, '0');

/** The wall-clock day as written. Converting zones could move a late workout to another day. */
export function parseStamp(value: string): { date: string; minutes: number } | null {
	const text = value.trim();
	const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]+(\d{1,2}):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/i.exec(text);
	const named = /^(\d{1,2})\.? ([a-z]{3})[a-z]*\.?,? (\d{4})(?:,? +(\d{1,2}):([0-5]\d)(?::[0-5]\d)?(?: ?([ap])\.?m\.?)?)?$/i.exec(text);
	if (!iso && !named) return null;
	const parts = iso ?? named!;
	const month = iso ? Number(iso[2]) : MONTHS.indexOf(parts[2].toLowerCase()) + 1;
	const date = iso ? `${iso[1]}-${pad(month)}-${pad(iso[3])}` : `${parts[3]}-${pad(month)}-${pad(parts[1])}`;
	let hour = Number(parts[4] ?? 0);
	if (parts[6]) {
		if (hour < 1 || hour > 12) return null;
		hour = hour % 12 + (parts[6].toLowerCase() === 'p' ? 12 : 0);
	}
	return hour < 24 && parseDateStr(date) ? { date, minutes: hour * 60 + Number(parts[5] ?? 0) } : null;
}

export function parseDuration(value: string): number {
	const text = value.trim().toLowerCase();
	const clock = /^(\d{1,6}):([0-5]\d)(?::([0-5]\d))?$/.exec(text);
	if (clock) return clock[3] ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) : Number(clock[1]) * 60 + Number(clock[2]);
	if (/^\d{1,7}(?:\.\d+)?$/.test(text)) return Math.round(Number(text));
	const parts = /^(?:(\d{1,5})\s*h\s*)?(?:(\d{1,6})\s*m\s*)?(?:(\d{1,7})\s*s)?$/.exec(text);
	return parts ? Number(parts[1] ?? 0)*3600 + Number(parts[2] ?? 0)*60 + Number(parts[3] ?? 0) : 0;
}

const number = (value: string) => {
	if (!value) return 0;
	if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(value)) return NaN;
	return Number(value.replace(',', '.'));
};
const secondOf = (value: string) => Number(/\d:\d{2}:(\d{2})/.exec(value)?.[1] ?? 0);
const cleanName = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 40).trim();

/** `several` is off for a server that holds one log per day: workouts of one day are then joined. */
export function parseTrainingCsv(text: string, plainUnit: 'kg' | 'lb', several = true): ImportResult {
	const rows = parseCsv(text);
	const header = (rows.shift() ?? []).map((value) => value.trim().toLowerCase());
	const at = (...names: string[]) => names.map((name) => header.indexOf(name)).find((i) => i >= 0) ?? -1;
	const hevy = at('exercise_title') >= 0;
	// FitNotes has no workout names, one row a set and how long a set took as h:mm:ss.
	const fitNotes = !hevy && at('exercise') >= 0 && at('category') >= 0 && at('date') >= 0;
	const col = hevy ? {
		date: at('start_time'), end: at('end_time'), workout: at('title'), exercise: at('exercise_title'),
		note: at('exercise_notes'), description: at('description'), order: at('set_type'), kg: at('weight_kg'), lb: at('weight_lbs', 'weight_lb'), weight: -1, unit: -1,
		reps: at('reps'), seconds: at('duration_seconds'), rpe: at('rpe'), duration: -1, km: at('distance_km'), mi: at('distance_miles'), metres: -1, distance: -1, distanceUnit: -1
	} : fitNotes ? {
		date: at('date'), end: -1, workout: -1, exercise: at('exercise'), note: at('comment', 'comments', 'notes'), description: -1, order: -1,
		kg: at('weight (kg)', 'weight (kgs)'), lb: at('weight (lbs)', 'weight (lb)'), weight: at('weight'), unit: at('weight unit'), reps: at('reps'), seconds: at('time'), rpe: -1, duration: -1,
		km: -1, mi: -1, metres: -1, distance: at('distance'), distanceUnit: at('distance unit')
	} : {
		date: at('date'), end: -1, workout: at('workout name'), exercise: at('exercise name'),
		note: at('notes'), description: at('workout notes'), order: at('set order'), kg: at('weight (kg)', 'weight kg'), lb: at('weight (lbs)', 'weight (lb)', 'weight lbs'),
		weight: at('weight'), unit: at('weight unit'), reps: at('reps'), seconds: at('seconds'), rpe: at('rpe'), duration: at('duration', 'workout duration', 'duration (sec)'), km: at('distance (km)'), mi: at('distance (mi)', 'distance (miles)'), metres: at('distance (meters)', 'distance (m)', 'distance meters'), distance: at('distance'), distanceUnit: at('distance unit')
	};
	if (col.date < 0 || col.exercise < 0 || (col.reps < 0 && col.seconds < 0)) {
		throw new Error('This file is not a Strong, Hevy or FitNotes export.');
	}
	const cell = (row: string[], index: number) => index < 0 ? '' : (row[index] ?? '').trim();
	const needsUnit = col.kg < 0 && col.lb < 0 && col.weight >= 0 &&
		(col.unit < 0 || rows.some(row => cell(row, col.weight) && !cell(row, col.unit)));
	const days = new Map<string, ImportedWorkout & { sources: Map<string, number>; byExercise: Map<string, ImportedExercise> }>();
	const modes = new Map<string, Set<string>>();
	let skipped = 0;
	for (const row of rows) {
		const stamp = parseStamp(cell(row, col.date));
		const name = cleanName(cell(row, col.exercise));
		if (!stamp || !name) { skipped++; continue; }
		const order = cell(row, col.order).toLowerCase();
		const exerciseNote = cell(row, col.note);
		const source = JSON.stringify([cell(row, col.date), cell(row, col.workout)]), clock = /\d:\d{2}/.test(cell(row, col.date));
		const slot = several ? `${stamp.date} ${source}` : stamp.date;
		let day = days.get(slot);
		if (!day) {
			day = { date: stamp.date, ...(several && clock ? { start: stamp.minutes } : {}), name: cleanName(cell(row, col.workout)) || 'Imported workout', seconds: 0, note: '', exercises: [], sources: new Map(), byExercise: new Map() };
			days.set(slot, day);
		}
		if (!day.sources.has(source)) {
			const startText = cell(row, col.date), endText = cell(row, col.end);
			const end = parseStamp(endText);
			const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i;
			const elapsed = end && zoned.test(startText) && zoned.test(endText)
				? Math.round((Date.parse(endText) - Date.parse(startText)) / 1000) : NaN;
			const length = Number.isFinite(elapsed) ? elapsed : end
				? (daysBetween(stamp.date, end.date) * 1440 + end.minutes - stamp.minutes) * 60 + secondOf(endText) - secondOf(startText)
				: parseDuration(cell(row, col.duration));
			day.sources.set(source, length);
			day.seconds += Math.max(0, Math.min(length, 86400));
			const description = cell(row, col.description);
			if (description) day.note = [day.note, description].filter(Boolean).join('\n').slice(0, 2000);
		}
		if (order.includes('rest') || order === 'note') continue;
		const lb = cell(row, col.lb) !== '';
		const label = cell(row, col.unit).toLowerCase();
		const raw = number(cell(row, lb ? col.lb : col.kg >= 0 ? col.kg : col.weight));
		const pounds = lb || (col.kg < 0 && (label ? /^(?:lbs?|pounds?)$/.test(label) : plainUnit === 'lb'));
		const kg = Math.round((pounds ? lbToKg(raw) : raw) * 100) / 100;
		const reps = number(cell(row, col.reps));
		const clocked = cell(row, col.seconds), seconds = fitNotes ? parseDuration(clocked) : Math.round(number(clocked));
		const unit = cell(row, col.distanceUnit).toLowerCase() || (pounds ? 'mi' : 'km');
		const plain = number(cell(row, col.distance));
		const measured = [col.metres,col.km,col.mi].map(index => number(cell(row,index)));
		const metres = plain ? plain * (unit.startsWith('mi') ? 1609.344 : unit.startsWith('k') ? 1000 : 1)
			: measured[0] || measured[1] * 1000 || measured[2] * 1609.344;
		if (!Number.isFinite(kg) || kg > 500 || !Number.isInteger(reps) || reps > 999 ||
			(!reps && (!seconds || seconds > 99999 || !Number.isFinite(plain) || !measured.every(Number.isFinite) || metres > 1_000_000)) ||
			(raw && col.kg < 0 && !lb && label && !/^(?:lbs?|kgs?|pounds?|kilograms?)$/.test(label)) ||
			(plain && !/^(?:mi|miles?|km|kilomet(?:er|re)s?|m|met(?:er|re)s?)$/.test(unit))) { skipped++; continue; }
		const mode = reps ? 'reps' : 'time';
		const key = name.toLowerCase();
		const group = key + '/' + mode;
		let exercise = day.byExercise.get(group);
		if (!exercise) {
			exercise = { name, note: '', sets: [] };
			day.byExercise.set(group, exercise);
			day.exercises.push(exercise);
			if (!modes.has(key)) modes.set(key, new Set());
			modes.get(key)!.add(mode);
		}
		if (exercise.sets.length >= 24) { skipped++; continue; }
		if (exerciseNote && !exercise.note.includes(exerciseNote)) exercise.note = [exercise.note, exerciseNote].filter(Boolean).join('\n').slice(0, 2000);
		const rpe = number(cell(row, col.rpe));
		exercise.sets.push({
			reps: reps || null, seconds: reps ? null : seconds, kg, ...(!reps && metres > 0 && metres <= 1_000_000 ? { distance: Math.round(metres * 100) / 100 } : {}),
			kind: order.startsWith('w') ? 'warmup' : order.startsWith('d') ? 'drop' : order.startsWith('f') ? 'failure' : 'working',
			rir: rpe >= 5 && rpe <= 10 ? Math.round(10 - rpe) : null
		});
	}
	// The library indexes exercises by name. Keep timed sets distinct when
	// the source uses one name for two incompatible logging modes.
	const timedNames = new Map<string, string>();
	const used = new Set(modes.keys());
	for (const day of days.values()) for (const exercise of day.exercises) {
		const key = exercise.name.toLowerCase();
		if (modes.get(key)?.size !== 2 || exercise.sets[0].reps) continue;
		if (!timedNames.has(key)) {
			let suffix = ' (time)', n = 1;
			while (used.has((key.slice(0, 40 - suffix.length) + suffix))) suffix = ' (time ' + (++n) + ')';
			const title = exercise.name.slice(0, 40 - suffix.length) + suffix;
			timedNames.set(key, title);
			used.add(title.toLowerCase());
		}
		exercise.name = timedNames.get(key)!;
	}
	let count = { date: '', n: 0 };
	const workouts = [...days.values()].map(({ sources: _, byExercise: __, ...day }) => ({ ...day, exercises: day.exercises.filter((ex) => ex.sets.length) }))
		.filter((day) => day.exercises.length).sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? 0) - (b.start ?? 0))
		.flatMap((day): ImportedWorkout[] => {
			const session = count.date === day.date ? ++count.n : (count = { date: day.date, n: 1 }).n;
			if (session > MAX_PER_DAY) { skipped += day.exercises.reduce((sum, ex) => sum + ex.sets.length, 0); return []; }
			return [session > 1 ? { ...day, session } : day];
		});
	if (!workouts.length) throw new Error('No sets with reps or time were found in this file.');
	return { app: hevy ? 'Hevy' : fitNotes ? 'FitNotes' : 'Strong', workouts, skipped, needsUnit };
}

const typeOf = (sets: ImportedSet[]): 'reps' | 'time' => sets.some((set) => set.reps) ? 'reps' : 'time';
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Exercises to create, with targets taken from the most recent session. */
export function importedExercises(workouts: ImportedWorkout[]) {
	const latest = new Map<string, { name: string; exercise_type: 'reps' | 'time'; target_sets: number; target_reps: number | null; target_minutes: number | null; target_seconds: number | null; current_weight: number | null; catalog_key?: string; catalog_muscle_ids?: number[] }>();
	for (const workout of workouts) for (const ex of workout.exercises) {
		const type = typeOf(ex.sets);
		const work = ex.sets.filter((set) => set.kind !== 'warmup' && (type === 'reps' ? set.reps : set.seconds));
		const sets = work.length ? work : ex.sets;
		const seconds = Math.min(5999, middle(sets.map((set) => set.seconds ?? 0)) || 30);
		// Only a sure match links to the catalog, and only when it is logged the same way.
		const v = variationOf({ name: ex.name });
		const known = v && v.timed === (type === 'time') ? v : null;
		const loads = sets.map((set) => set.kg);
		const kg = Math.round((known?.counts === 'assist' ? Math.min(...loads) : Math.max(0, ...loads)) * 10) / 10;
		latest.set(ex.name.toLowerCase(), {
			name: ex.name, exercise_type: type, target_sets: Math.max(1, Math.min(12, sets.length)),
			target_reps: type === 'reps' ? Math.max(1, middle(sets.map((set) => set.reps ?? 0))) : null,
			target_minutes: type === 'time' ? Math.floor(seconds / 60) : null,
			target_seconds: type === 'time' ? seconds % 60 : null,
			current_weight: type === 'reps' ? kg : takesWeight(known) && kg ? kg : null,
			...(known ? { catalog_key: known.key, catalog_muscle_ids: exerciseFrom(known).catalog_muscle_ids } : {})
		});
	}
	return latest;
}

/** A finished log in the shape the app writes itself. */
export function importedLog(workout: ImportedWorkout, idFor: (name: string) => string | undefined, app: string, keyFor: (name: string) => string | null | undefined = () => null) {
	let volume = 0;
	let count = 0;
	const seen = new Set<string>();
	const exercises = workout.exercises.flatMap((ex): WorkoutSnapshotExercise[] => {
		const id = idFor(ex.name);
		if (!id || seen.has(id)) throw new Error(`Could not uniquely match “${ex.name}”. Check the exercise names and retry.`);
		seen.add(id);
		const type = typeOf(ex.sets);
		const work = ex.sets.filter((set) => set.kind !== 'warmup');
		// Help from a machine is not load lifted, and the least of it is the working weight.
		const assisted = variationOf({ name: ex.name, catalog_key: keyFor(ex.name) })?.counts === 'assist';
		for (const set of work) { if (!assisted) volume += set.kg * (set.reps ?? 0); count++; }
		return [{
			...(keyFor(ex.name) ? { catalog_key: keyFor(ex.name) } : {}),
			exercise_id: id, name: ex.name, exercise_type: type, exercise_is_pr: false,
			target_sets: Math.max(1, Math.min(12, work.length)),
			...(type === 'reps' ? { target_reps: 1 } : { target_minutes: 0, target_seconds: 1 }),
			weight_before: (assisted && work.length ? Math.min(...work.map((set) => set.kg)) : Math.max(0, ...work.map((set) => set.kg))) || (type === 'reps' ? 0 : null),
			...(ex.note ? { note: ex.note } : {}),
			sets: ex.sets.map((set, i) => ({
				set_number: i + 1, reps_completed: set.reps, seconds_completed: set.seconds,
				weight: type === 'reps' ? set.kg : set.kg || null, is_pr: false, ...(type === 'time' && set.distance ? { distance: set.distance } : {}),
				...(set.kind !== 'working' ? { type: set.kind } : {}), ...(set.rir != null ? { rir: set.rir } : {})
			}))
		}];
	});
	const duration = workout.seconds > 0 ? workout.seconds : null;
	const snapshot: WorkoutSnapshot & { imported_from: string } = {
		template_name: workout.name, ...(duration ? { duration_seconds: duration } : {}), is_perfect_day: false, exercises, imported_from: app,
		...(workout.note ? { notes: workout.note } : {})
	};
	return {
		workout_date: workout.date, ...(workout.session ? { session_no: workout.session } : {}), ...(workout.start != null ? { started_minute: workout.start } : {}), template_id: null, template_name_snapshot: workout.name, workout_status: 0, is_skipped: false,
		duration_seconds: duration, is_perfect_day: false,
		performance_snapshot: { total_volume_kg: Math.round(volume * 100) / 100, total_sets: count, pr_count: 0, ...(duration ? { duration_seconds: duration } : {}) },
		workout_snapshot: snapshot
	};
}

const quote = (value: unknown) => {
	let text = value == null ? '' : String(value);
	// A leading = + - @ would run as a formula in a spreadsheet.
	if (/^\s*[=+\-@]|^[\t\r\n]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
	return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function exportCsv(logs: WorkoutHistory[]): string {
	const lines = [['date', 'workout', 'duration_seconds', 'exercise', 'set', 'set_type', 'weight_kg', 'reps', 'seconds', 'rir', 'estimated_1rm_kg', 'records', 'exercise_note', 'workout_note', 'distance_m', 'catalog_key', 'setup', 'session', 'start']];
	for (const log of [...logs].sort((a, b) => logKey(a).localeCompare(logKey(b)))) {
		if (!isFinished(log)) continue;
		for (const row of log.workout_snapshot?.exercises ?? []) {
			const session = exerciseSession(row, log.workout_date);
			for (const set of session.sets) lines.push([
				log.workout_date, log.template_name_snapshot, log.duration_seconds, session.name, set.index + 1, set.kind,
				session.timed ? set.kg || '' : set.kg, set.reps, set.seconds, set.rir,
				set.reps && !session.assisted ? Math.round(estimated1rm(set.kg, set.reps) * 10) / 10 || '' : '', set.prs.join(' '), session.note, log.workout_snapshot?.notes,
				set.distance || '', session.catalog_key, session.setup_label, log.session_no ?? 1,
				log.started_minute == null ? '' : `${pad(Math.floor(log.started_minute / 60))}:${pad(log.started_minute % 60)}`
			].map((value) => value == null ? '' : String(value)));
		}
	}
	return lines.map((line) => line.map(quote).join(',')).join('\r\n') + '\r\n';
}
