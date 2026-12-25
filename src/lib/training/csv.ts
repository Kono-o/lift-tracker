/** Strong and Hevy imports, and a plain CSV of everything logged here. */
import type { WorkoutHistory, WorkoutSnapshot, WorkoutSnapshotExercise } from '$lib/db';
import { parseDateStr } from '$lib/dates';
import { lbToKg } from '$lib/units';
import { estimated1rm, exerciseSession, isFinished, type SetKind } from './analytics';

export type ImportedSet = { reps: number | null; seconds: number | null; kg: number; kind: SetKind; rir: number | null };
export type ImportedExercise = { name: string; note: string; sets: ImportedSet[] };
export type ImportedWorkout = { date: string; name: string; seconds: number; note: string; exercises: ImportedExercise[] };
export type ImportResult = { app: 'Hevy' | 'Strong'; workouts: ImportedWorkout[]; skipped: number; needsUnit: boolean };

export const MAX_IMPORT_BYTES = 12 * 1024 * 1024;

/** RFC 4180 with either separator. Quoted notes may span lines. */
export function parseCsv(text: string): string[][] {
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
		else if (c === separator) { row.push(cell); cell = ''; }
		else if (c === '\n' || c === '\r') {
			if (c === '\r' && source[i + 1] === '\n') i++;
			row.push(cell);
			if (row.some((value) => value.trim())) rows.push(row);
			row = [];
			cell = '';
		} else cell += c;
	}
	row.push(cell);
	if (row.some((value) => value.trim())) rows.push(row);
	return rows;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number | string) => String(n).padStart(2, '0');

/** The wall-clock day as written. Converting zones could move a late workout to another day. */
export function parseStamp(value: string): { date: string; minutes: number } | null {
	const text = value.trim();
	const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]+(\d{1,2}):(\d{2}))?/.exec(text);
	const named = /^(\d{1,2})\.? ([A-Za-z]{3})[a-z]*\.?,? (\d{4})(?:,? +(\d{1,2}):(\d{2})(?::\d{2})?(?: ?([AaPp])\.?[Mm])?)?/.exec(text);
	let date = '', hour = 0, minute = 0;
	if (iso) {
		date = `${iso[1]}-${pad(iso[2])}-${pad(iso[3])}`;
		hour = Number(iso[4] ?? 0); minute = Number(iso[5] ?? 0);
	} else if (named) {
		const month = MONTHS.indexOf(named[2].toLowerCase()) + 1;
		if (!month) return null;
		date = `${named[3]}-${pad(month)}-${pad(named[1])}`;
		hour = Number(named[4] ?? 0); minute = Number(named[5] ?? 0);
		if (named[6]) hour = (hour % 12) + (named[6].toLowerCase() === 'p' ? 12 : 0);
	}
	return parseDateStr(date) ? { date, minutes: hour * 60 + minute } : null;
}

export function parseDuration(value: string): number {
	const text = value.trim().toLowerCase();
	if (/^\d+(\.\d+)?$/.test(text)) return Math.round(Number(text));
	const clock = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(text);
	if (clock) return clock[3] ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) : Number(clock[1]) * 60 + Number(clock[2]);
	const part = (unit: string) => Number(new RegExp(`(\\d+) ?${unit}`).exec(text)?.[1] ?? 0);
	return part('h') * 3600 + part('m') * 60 + part('s');
}

const number = (value: string | undefined) => {
	const n = Number((value ?? '').trim().replace(/^(-?\d+),(\d+)$/, '$1.$2'));
	return Number.isFinite(n) && n > 0 ? n : 0;
};
const cleanName = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 40).trim();

export function parseTrainingCsv(text: string, plainUnit: 'kg' | 'lb'): ImportResult {
	const rows = parseCsv(text);
	const header = (rows.shift() ?? []).map((value) => value.trim().toLowerCase());
	const at = (...names: string[]) => names.map((name) => header.indexOf(name)).find((i) => i >= 0) ?? -1;
	const hevy = at('exercise_title') >= 0;
	const col = hevy ? {
		date: at('start_time'), end: at('end_time'), workout: at('title'), exercise: at('exercise_title'),
		note: at('exercise_notes'), description: at('description'), order: at('set_type'), kg: at('weight_kg'), lb: at('weight_lbs', 'weight_lb'), weight: -1, unit: -1,
		reps: at('reps'), seconds: at('duration_seconds'), rpe: at('rpe'), duration: -1
	} : {
		date: at('date'), end: -1, workout: at('workout name'), exercise: at('exercise name'),
		note: at('notes'), description: at('workout notes'), order: at('set order'), kg: at('weight (kg)', 'weight kg'), lb: at('weight (lbs)', 'weight (lb)', 'weight lbs'),
		weight: at('weight'), unit: at('weight unit'), reps: at('reps'), seconds: at('seconds'), rpe: at('rpe'), duration: at('duration', 'workout duration', 'duration (sec)')
	};
	if (col.date < 0 || col.exercise < 0 || col.reps < 0) {
		throw new Error('This file is not a Strong or Hevy workout export.');
	}
	const cell = (row: string[], index: number) => index < 0 ? '' : (row[index] ?? '').trim();
	const needsUnit = col.kg < 0 && col.lb < 0 && col.weight >= 0 && col.unit < 0;
	const days = new Map<string, ImportedWorkout & { sources: Map<string, number> }>();
	let skipped = 0;
	for (const row of rows) {
		const stamp = parseStamp(cell(row, col.date));
		const name = cleanName(cell(row, col.exercise));
		if (!stamp || !name) { skipped++; continue; }
		const order = cell(row, col.order).toLowerCase();
		const exerciseNote = cell(row, col.note);
		let day = days.get(stamp.date);
		if (!day) {
			day = { date: stamp.date, name: cleanName(cell(row, col.workout)) || 'Imported workout', seconds: 0, note: '', exercises: [], sources: new Map() };
			days.set(stamp.date, day);
		}
		// Two workouts on one day become one log, because a day holds one log.
		const source = cell(row, col.date) + cell(row, col.workout);
		if (!day.sources.has(source)) {
			const end = parseStamp(cell(row, col.end));
			const length = end ? ((end.minutes - stamp.minutes + (end.date > stamp.date ? 1440 : 0)) * 60) : parseDuration(cell(row, col.duration));
			day.sources.set(source, length);
			day.seconds += Math.max(0, Math.min(length, 86400));
			const description = cell(row, col.description);
			if (description) day.note = [day.note, description].filter(Boolean).join('\n').slice(0, 2000);
		}
		let exercise = day.exercises.find((item) => item.name.toLowerCase() === name.toLowerCase());
		if (!exercise) {
			exercise = { name, note: '', sets: [] };
			day.exercises.push(exercise);
		}
		if (exerciseNote && !exercise.note.includes(exerciseNote)) exercise.note = [exercise.note, exerciseNote].filter(Boolean).join('\n').slice(0, 2000);
		if (order.includes('rest') || order === 'note') continue;
		const lb = col.lb >= 0 && cell(row, col.lb) !== '';
		const raw = number(cell(row, lb ? col.lb : col.kg >= 0 ? col.kg : col.weight));
		const pounds = lb || (col.kg < 0 && (col.unit >= 0 ? cell(row, col.unit).toLowerCase().startsWith('lb') : plainUnit === 'lb'));
		const kg = Math.round((pounds ? lbToKg(raw) : raw) * 100) / 100;
		const reps = Math.round(number(cell(row, col.reps)));
		const seconds = Math.round(number(cell(row, col.seconds)));
		if ((!reps && !seconds) || kg > 500 || reps > 999 || seconds > 99999 || exercise.sets.length >= 24) { skipped++; continue; }
		const rpe = number(cell(row, col.rpe));
		exercise.sets.push({
			reps: reps || null, seconds: reps ? null : seconds, kg,
			kind: order.startsWith('w') ? 'warmup' : order.startsWith('d') ? 'drop' : order.startsWith('f') ? 'failure' : 'working',
			rir: rpe >= 5 && rpe <= 10 ? Math.round(10 - rpe) : null
		});
	}
	const workouts = [...days.values()].map(({ sources: _, ...day }) => ({ ...day, exercises: day.exercises.filter((ex) => ex.sets.length) }))
		.filter((day) => day.exercises.length).sort((a, b) => a.date.localeCompare(b.date));
	if (!workouts.length) throw new Error('No sets with reps or time were found in this file.');
	return { app: hevy ? 'Hevy' : 'Strong', workouts, skipped, needsUnit };
}

const typeOf = (sets: ImportedSet[]): 'reps' | 'time' => sets.some((set) => set.reps) ? 'reps' : 'time';
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Exercises to create, with targets taken from the most recent session. */
export function importedExercises(workouts: ImportedWorkout[]) {
	const latest = new Map<string, { name: string; exercise_type: 'reps' | 'time'; target_sets: number; target_reps: number | null; target_minutes: number | null; target_seconds: number | null; current_weight: number | null }>();
	for (const workout of workouts) for (const ex of workout.exercises) {
		const type = typeOf(ex.sets);
		const work = ex.sets.filter((set) => set.kind !== 'warmup' && (type === 'reps' ? set.reps : set.seconds));
		const sets = work.length ? work : ex.sets;
		const seconds = Math.min(5999, middle(sets.map((set) => set.seconds ?? 0)) || 30);
		latest.set(ex.name.toLowerCase(), {
			name: ex.name, exercise_type: type, target_sets: Math.max(1, Math.min(12, sets.length)),
			target_reps: type === 'reps' ? Math.max(1, middle(sets.map((set) => set.reps ?? 0))) : null,
			target_minutes: type === 'time' ? Math.floor(seconds / 60) : null,
			target_seconds: type === 'time' ? seconds % 60 : null,
			current_weight: type === 'reps' ? Math.round(Math.max(0, ...sets.map((set) => set.kg)) * 10) / 10 : null
		});
	}
	return latest;
}

/** A finished log in the shape the app writes itself. */
export function importedLog(workout: ImportedWorkout, idFor: (name: string) => string | undefined, app: string) {
	let volume = 0;
	let count = 0;
	const seen = new Set<string>();
	const exercises = workout.exercises.flatMap((ex): WorkoutSnapshotExercise[] => {
		const id = idFor(ex.name);
		if (!id || seen.has(id)) return [];
		seen.add(id);
		const type = typeOf(ex.sets);
		const work = ex.sets.filter((set) => set.kind !== 'warmup');
		for (const set of work) { volume += set.kg * (set.reps ?? 0); count++; }
		return [{
			exercise_id: id, name: ex.name, exercise_type: type, exercise_is_pr: false,
			target_sets: Math.max(1, Math.min(12, ex.sets.length)),
			...(type === 'reps' ? { target_reps: 1 } : { target_minutes: 0, target_seconds: 1 }),
			weight_before: type === 'reps' ? Math.max(0, ...work.map((set) => set.kg)) : null,
			...(ex.note ? { note: ex.note } : {}),
			sets: ex.sets.map((set, i) => ({
				set_number: i + 1, reps_completed: set.reps, seconds_completed: set.seconds,
				weight: type === 'reps' ? set.kg : null, is_pr: false,
				...(set.kind !== 'working' ? { type: set.kind } : {}), ...(set.rir != null ? { rir: set.rir } : {})
			}))
		}];
	});
	const duration = Math.max(1, workout.seconds);
	const snapshot: WorkoutSnapshot & { imported_from: string } = {
		template_name: workout.name, duration_seconds: duration, is_perfect_day: false, exercises, imported_from: app,
		...(workout.note ? { notes: workout.note } : {})
	};
	return {
		workout_date: workout.date, template_id: null, template_name_snapshot: workout.name, workout_status: 0, is_skipped: false,
		duration_seconds: duration, is_perfect_day: false,
		performance_snapshot: { total_volume_kg: Math.round(volume * 100) / 100, total_sets: count, pr_count: 0, duration_seconds: duration },
		workout_snapshot: snapshot
	};
}

const quote = (value: unknown) => {
	let text = value == null ? '' : String(value);
	// A leading = + - @ would run as a formula in a spreadsheet.
	if (/^[=+\-@\t]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
	return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function exportCsv(logs: WorkoutHistory[]): string {
	const lines = [['date', 'workout', 'duration_seconds', 'exercise', 'set', 'set_type', 'weight_kg', 'reps', 'seconds', 'rir', 'estimated_1rm_kg', 'records', 'exercise_note', 'workout_note']];
	for (const log of [...logs].sort((a, b) => a.workout_date.localeCompare(b.workout_date))) {
		if (!isFinished(log)) continue;
		for (const row of log.workout_snapshot?.exercises ?? []) {
			const session = exerciseSession(row, log.workout_date);
			for (const set of session.sets) lines.push([
				log.workout_date, log.template_name_snapshot, log.duration_seconds, session.name, set.index + 1, set.kind,
				session.timed ? '' : set.kg, set.reps, set.seconds, set.rir,
				set.reps ? Math.round(estimated1rm(set.kg, set.reps) * 10) / 10 || '' : '', set.prs.join(' '), session.note, log.workout_snapshot?.notes
			].map((value) => value == null ? '' : String(value)));
		}
	}
	return lines.map((line) => line.map(quote).join(',')).join('\r\n') + '\r\n';
}
