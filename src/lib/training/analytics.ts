/**
 * Everything the app can say about past training, computed from finished logs.
 * Pure functions: the same input gives the same answer online and offline.
 */
import { MAX_BASE_KG } from '$lib/exerciseSanitize';
import type { WorkoutHistory, WorkoutSnapshotExercise } from '$lib/db';
import { addDays, daysBetween, parseDateStr } from '$lib/dates';
import { identityOf, musclesFor, sameLift, variationOf, type ExerciseRef } from './library';

export type SetKind = 'working' | 'warmup' | 'drop' | 'failure';
export type LoggedSet = {
	index: number;
	kind: SetKind;
	reps: number | null;
	seconds: number | null;
	kg: number;
	/** Metres, for carries, sleds and cardio. */
	distance: number;
	rir: number | null;
	prs: string[];
	/** Seconds into the workout when it was logged, if known. */
	at?: number | null;
};
export type ExerciseSession = {
	date: string;
	id: string;
	name: string;
	timed: boolean;
	note: string;
	targetSets: number;
	targetReps: number;
	workingKg: number | null;
	sets: LoggedSet[];
	topKg: number;
	topReps: number;
	e1rm: number;
	volume: number;
	seconds: number;
	distance: number;
	/** Which catalog variation was done, and the person's own label for the setup. */
	catalog_key: string | null;
	setup_label: string | null;
	/** The weight is help from a machine, so more is easier. */
	assisted: boolean;
	/** What hurt during it, 1 to 5. */
	pain?: { level: number; joint?: string } | null;
	/** The workout it belongs to. */
	log?: WorkoutHistory;
};
type LiftRef = ExerciseRef & { id?: string | null };

/** Epley, the same formula and 12-rep cap the database uses. */
export function estimated1rm(kg: number, reps: number): number {
	if (!(kg > 0) || !(reps > 0) || reps > 12) return 0;
	return reps === 1 ? kg : kg * (1 + reps / 30);
}

/** Reps you could expect at a load, from an estimated max. */
export function repsAt(e1rm: number, kg: number): number {
	if (!(e1rm > 0) || !(kg > 0) || kg > e1rm) return 0;
	return Math.max(1, Math.round(30 * (e1rm / kg - 1)));
}

/** A session's place in time as text: the date, and `.2` and up for more sessions on that day. Sorts correctly. */
export const logKey = (log: Pick<WorkoutHistory, 'workout_date' | 'session_no'>): string => (log.session_no ?? 1) > 1 ? `${log.workout_date}.${log.session_no}` : log.workout_date;
export const keyOf = (date: string, session = 1): string => session > 1 ? `${date}.${session}` : date;
export const readKey = (key: string): { date: string; session: number } => ({ date: key.slice(0, 10), session: Number(key.slice(11)) || 1 });

export function isFinished(log: WorkoutHistory | null | undefined): log is WorkoutHistory {
	return !!log && log.workout_status === 0 && !log.is_skipped &&
		!log.workout_snapshot?.is_rest && !log.workout_snapshot?.in_progress;
}

/** The one log that stands for a day with several: the running one, else the last one finished, else whatever there is. */
export function dayLog<T extends WorkoutHistory>(logs: T[]): T | null {
	const own = [...logs].sort((a, b) => logKey(a).localeCompare(logKey(b)));
	return own.find((log) => log.workout_status === 3) ?? own.filter(isFinished).at(-1) ?? own.at(-1) ?? null;
}
/** Free place for one more session on a day. A day holds nine. */
export const nextSession = (logs: Pick<WorkoutHistory, 'workout_date' | 'session_no'>[], date: string): number | null => {
	const used = new Set(logs.filter((log) => log.workout_date === date).map((log) => log.session_no ?? 1));
	return [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !used.has(n)) ?? null;
};

const KINDS = new Set(['warmup', 'drop', 'failure']);
const legacySeconds = (value: unknown) => {
	const m = /^(\d+)(?:m|:)(\d+)s?$/.exec(String(value ?? ''));
	return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Help from a machine or a band: a smaller number is the harder lift. Mirrors `outdoes` in the database. */
const outdoes = (kg: number, than: number, assisted: boolean) => assisted ? kg < than : kg > than;

/** Everything that was lifted in one workout, in kilograms. */
export const volumeOf = (log: WorkoutHistory) => (log.workout_snapshot?.exercises ?? []).reduce((sum, ex) => sum + exerciseSession(ex, log.workout_date).volume, 0);

/** `key` is the variation saved with the exercise, for logs from before it was kept with them. */
export function exerciseSession(row: WorkoutSnapshotExercise, date: string, key: string | null = null): ExerciseSession {
	const raw = row as WorkoutSnapshotExercise & Record<string, any>;
	const timed = raw.exercise_type === 'time';
	const base = raw.weight_before ?? raw.current_weight ?? null;
	// Retain the resolved identity when old snapshots only carry a catalog
	// number. Grouping, debriefs and history lookups must use the same key.
	const catalogKey = raw.catalog_exercise_id ? variationOf(raw)?.key ?? raw.catalog_key : raw.catalog_key;
	const known = catalogKey ?? key;
	const assisted = !!known && variationOf({ name: raw.name ?? '', catalog_key: known })?.counts === 'assist';
	// Rows from before typed sets kept plain arrays.
	const source: any[] = Array.isArray(raw.sets) ? raw.sets
		: timed ? (raw.performed_times ?? []).map((value: unknown) => ({ seconds_completed: legacySeconds(value) }))
			: (raw.performed_sets ?? []).map((value: unknown) => ({ reps_completed: value }));
	const sets: LoggedSet[] = source.flatMap((set, index) => {
		const reps = Number(set?.reps_completed) || 0;
		const seconds = Number(set?.seconds_completed) || 0;
		if (timed ? seconds <= 0 : reps <= 0) return [];
		return [{
			index, kind: KINDS.has(set.type) ? set.type : 'working',
			reps: timed ? null : reps, seconds: timed ? seconds : null,
			kg: Number(set.weight ?? base ?? 0) || 0, distance: Number(set.distance) || 0,
			rir: Number.isInteger(set.rir) ? set.rir : null,
			prs: Array.isArray(set.prs) ? set.prs : [], ...(typeof set.at === 'number' ? { at: set.at } : {})
		}];
	});
	const counted = sets.filter((set) => set.kind !== 'warmup');
	const top = counted.reduce((best, set) =>
		!best || outdoes(set.kg, best.kg, assisted && !timed) || (set.kg === best.kg && (set.reps ?? 0) > best.reps) ? { kg: set.kg, reps: set.reps ?? 0 } : best,
		null as { kg: number; reps: number } | null) ?? { kg: 0, reps: 0 };
	return {
		date, id: raw.exercise_id ?? raw.id, name: raw.name ?? 'Exercise', timed, note: String(raw.note ?? ''),
		targetSets: raw.target_sets ?? 0, targetReps: raw.target_reps ?? 0, workingKg: base, sets,
		topKg: top.kg, topReps: top.reps,
		e1rm: assisted ? 0 : Math.max(0, ...counted.map((set) => estimated1rm(set.kg, set.reps ?? 0))),
		volume: assisted ? 0 : counted.reduce((sum, set) => sum + set.kg * (set.reps ?? 0), 0),
		seconds: Math.max(0, ...counted.map((set) => set.seconds ?? 0)), distance: Math.max(0, ...counted.map((set) => set.distance)),
		catalog_key: catalogKey ?? null, setup_label: raw.setup_label ?? null, assisted, ...(raw.pain?.level ? { pain: raw.pain } : {})
	};
}

/**
 * Rest before each working set, in seconds, from the time each one was logged. Null for the first, and where the
 * times say nothing: several sets logged at once, or a pause too long to be rest.
 */
export function restsOf(session: Pick<ExerciseSession, 'sets'>): (number | null)[] {
	const work = session.sets.filter((set) => set.kind !== 'warmup');
	return work.map((set, i) => {
		const before = work[i - 1];
		if (!before || set.at == null || before.at == null) return null;
		const rest = set.at - before.at - (set.seconds ?? (set.reps ?? 0) * 3);
		return rest >= 15 && rest <= 900 ? Math.round(rest) : null;
	});
}

/** Oldest first. Copies of an exercise in another routine count as the same lift. A new variation starts its own history. */
export function exerciseHistory(logs: WorkoutHistory[], ref: LiftRef): ExerciseSession[] {
	const own = (ex: WorkoutSnapshotExercise) => !!ref.id && ex.exercise_id === ref.id;
	const out: ExerciseSession[] = [];
	for (const log of logs) {
		if (!isFinished(log)) continue;
		const rows = log.workout_snapshot?.exercises ?? [];
		const matches = rows.filter((ex) => own(ex) ? !ex.catalog_key || !ref.catalog_key || sameLift(ex, ref) : sameLift(ex, ref));
		let combined: ExerciseSession | undefined;
		for (const row of matches) {
			const session = exerciseSession(row, log.workout_date, own(row) ? ref.catalog_key : null);
			if (!session.sets.length) continue;
			if (!combined) combined = session;
			else if (sameLift(row, combined)) mergeBlocks(combined, session);
		}
		if (combined) { Object.defineProperty(combined, 'log', { value: log, enumerable: false }); out.push(combined); }
	}
	out.sort((a, b) => logKey(a.log!).localeCompare(logKey(b.log!)));
	markRecords(out);
	return out;
}

// A top set and a separate back-off block are one exposure, with all work retained.
function mergeBlocks(first: ExerciseSession, next: ExerciseSession) {
	const offset = first.sets.at(-1)!.index + 1;
	const hasWork = first.sets.some((s) => s.kind !== 'warmup');
	for (const set of next.sets) first.sets.push({ ...set, index: offset + set.index });
	if (next.sets.some((s) => s.kind !== 'warmup') && (!hasWork || outdoes(next.topKg, first.topKg, first.assisted)
		|| (next.topKg === first.topKg && next.topReps > first.topReps))) {
		first.topKg = next.topKg;
		first.topReps = next.topReps;
	}
	first.targetSets += next.targetSets;
	first.volume += next.volume;
	first.e1rm = Math.max(first.e1rm, next.e1rm);
	first.seconds = Math.max(first.seconds, next.seconds);
	first.distance = Math.max(first.distance, next.distance);
	if (next.note) first.note = [first.note, next.note].filter(Boolean).join('\n');
	if (next.pain && next.pain.level > (first.pain?.level ?? 0)) first.pain = next.pain;
}

/** Flag each set that beat everything before it. The first session is the baseline. */
function markRecords(sessions: ExerciseSession[]) {
	const best = { topKg: 0, topReps: 0, e1rm: 0, seconds: 0, distance: 0 };
	let hasBaseline = false;
	for (const session of sessions) {
		const assisted = session.assisted && !session.timed;
		for (const set of session.sets) {
			if (set.kind === 'warmup') { set.prs = []; continue; }
			set.prs = hasBaseline ? setRecords(best, set, session.assisted) : [];
			const reps = set.reps ?? 0;
			if (assisted && !best.topReps || outdoes(set.kg, best.topKg, assisted) || (set.kg === best.topKg && reps > best.topReps)) { best.topKg = set.kg; best.topReps = reps; }
			if (!session.assisted) best.e1rm = Math.max(best.e1rm, estimated1rm(set.kg, reps));
			best.seconds = Math.max(best.seconds, set.seconds ?? 0);
			best.distance = Math.max(best.distance, set.distance);
		}
		if (session.sets.some(set => set.kind !== 'warmup')) hasBaseline = true;
	}
}

/** "60 kg × 8, 8, 7": the load is repeated only when it changes. */
export function describeSets(session: ExerciseSession, load: (kg: number) => string, clock: (seconds: number) => string, far: (metres: number) => string = (m) => `${m} m`): string {
	let kg = -1;
	return session.sets.filter((set) => set.kind !== 'warmup').map((set) => {
		if (session.timed) return [set.kg ? load(set.kg) : '', set.distance ? far(set.distance) : '', clock(set.seconds ?? 0)].filter(Boolean).join(' × ');
		const same = set.kg === kg;
		kg = set.kg;
		return same || !set.kg ? String(set.reps) : `${load(set.kg)} × ${set.reps}`;
	}).join(', ');
}

export function lastSession(sessions: ExerciseSession[], before: string): ExerciseSession | null {
	for (let i = sessions.length - 1; i >= 0; i--) if (sessions[i].date < before && sessions[i].sets.some(set => set.kind !== 'warmup')) return sessions[i];
	return null;
}

export type Records = {
	topKg: number; topReps: number; e1rm: number; volume: number; seconds: number; distance: number;
	/** Best load for each rep count, already made monotonic: a 5RM is also a 3RM. */
	repMax: { reps: number; kg: number; date: string }[];
};
export function records(sessions: ExerciseSession[]): Records {
	const best = new Map<number, { kg: number; date: string }>();
	const out: Records = { topKg: 0, topReps: 0, e1rm: 0, volume: 0, seconds: 0, distance: 0, repMax: [] };
	for (const session of sessions) {
		const assisted = session.assisted && !session.timed;
		if (assisted && !session.topReps) { /* Warm-ups only. */ }
		else if (assisted && !out.topReps || outdoes(session.topKg, out.topKg, assisted) || (session.topKg === out.topKg && session.topReps > out.topReps)) {
			out.topKg = session.topKg;
			out.topReps = session.topReps;
		}
		out.e1rm = Math.max(out.e1rm, session.e1rm);
		out.volume = Math.max(out.volume, session.volume);
		out.seconds = Math.max(out.seconds, session.seconds);
		out.distance = Math.max(out.distance, session.distance);
		for (const set of session.sets) {
			if (session.assisted || set.kind === 'warmup' || !set.reps || set.kg <= 0) continue;
			const reps = Math.min(set.reps, 20);
			const held = best.get(reps);
			if (!held || set.kg > held.kg) best.set(reps, { kg: set.kg, date: session.date });
		}
	}
	let ceiling: { kg: number; date: string } | null = null;
	for (let reps = 20; reps >= 1; reps--) {
		const own = best.get(reps);
		if (own && (!ceiling || own.kg > ceiling.kg)) {
			ceiling = own;
			out.repMax.unshift({ reps, ...own });
		}
	}
	return out;
}

/** What a set beats right now. Mirrors the server so the badge appears before syncing. For an assisted lift, less help is the record. */
export function setRecords(best: Pick<Records, 'topKg' | 'topReps' | 'e1rm' | 'seconds'> & { distance?: number }, set: { kg: number; reps?: number | null; seconds?: number | null; distance?: number }, assisted = false) {
	const out: string[] = [];
	if (set.seconds) {
		if (set.seconds > best.seconds) out.push('time');
		if (!assisted && set.kg > best.topKg) out.push('weight');
		if ((set.distance ?? 0) > (best.distance ?? 0)) out.push('distance');
		return out;
	}
	const reps = set.reps ?? 0;
	if (!reps) return out;
	if (assisted && !best.topReps) return out;
	if (outdoes(set.kg, best.topKg, assisted)) out.push('weight');
	else if (set.kg === best.topKg && reps > best.topReps) out.push('reps');
	if (!assisted && Math.fround(estimated1rm(set.kg, reps)) > Math.fround(best.e1rm)) out.push('e1rm');
	return out;
}

export type Advice = { kind: 'start' | 'hold' | 'up' | 'ease' | 'deload'; kg: number | null; title: string; why: string };
const step = (kg: number, size: number) => Math.max(0, Math.round(kg / size) * size);

/** One suggestion for the next session, with the reason. It never changes a load on its own. */
export function advise(
	sessions: ExerciseSession[], today: string,
	plan: { kg: number | null; increment: number; targetReps: number; targetRepsMax?: number | null; timed: boolean }
): Advice {
	const last = lastSession(sessions, today);
	const kg = plan.kg;
	if (!last) return { kind: 'start', kg: null, title: 'First session', why: plan.timed ? 'Pick an effort you can hold for the whole set. It becomes your baseline.' : 'Pick a load that leaves two or three reps in reserve. It becomes your baseline.' };
	if (plan.timed || kg == null || kg <= 0) return { kind: 'hold', kg: null, title: 'Repeat and add a little', why: 'Match the last session, then add a rep or a few seconds.' };
	const size = plan.increment > 0 && plan.increment < 2.5 ? plan.increment : 2.5;
	const gap = daysBetween(last.date, today);
	const assisted = last.assisted;
	const helped = (by: number) => Math.min(500, Math.max(kg + size, step(kg * by, size)));
	if (gap >= 21) {
		if (assisted) return { kind: 'ease', kg: helped(gap >= 42 ? 1.2 : 1.1), title: 'Ease back in', why: `${gap} days since you last did this. Take more help and bring it down over a session or two.` };
		const eased = step(kg * (gap >= 42 ? 0.8 : 0.9), size);
		if (eased < kg) return { kind: 'ease', kg: eased, title: 'Ease back in', why: `${gap} days since you last did this. Start lighter and climb back over a session or two.` };
	}
	const past = sessions.filter((s) => s.date < today && s.sets.some(set => set.kind !== 'warmup'));
	const stuck: ExerciseSession[] = [];
	for (let i = past.length - 1; i >= 0 && stuck.length < 3; i--) {
		const s = past[i];
		const hits = s.sets.filter((set) => set.kind !== 'warmup' && !outdoes(kg, set.kg, assisted) && (set.reps ?? 0) >= plan.targetReps).length;
		if (s.workingKg == null || Math.abs(s.workingKg - kg) > 0.05 || hits >= Math.max(1, s.targetSets)) break;
		stuck.push(s);
	}
	if (stuck.length === 3) {
		if (assisted) return { kind: 'deload', kg: helped(1.1), title: 'Take 10% more help', why: 'Three sessions at this help came up short. Add some, hit every rep, then bring it down again.' };
		const eased = step(kg * 0.9, size);
		if (eased < kg) return { kind: 'deload', kg: eased, title: 'Take 10% off', why: 'Three sessions at this load came up short. Drop back, hit every rep, then climb past it.' };
	}
	// A single rated set or an easy back-off set cannot establish readiness
	// for a heavier load. Finish the full rep range at the planned load first.
	const work = last.sets.filter(set => set.kind !== 'warmup' && set.kind !== 'drop');
	const goal = Math.max(plan.targetReps, plan.targetRepsMax ?? 0);
	const complete = work.length >= Math.max(1, last.targetSets) && work.every(set =>
		set.kind === 'working' && set.rir != null && set.rir > 0 &&
		(set.reps ?? 0) >= goal && !outdoes(kg, set.kg, assisted));
	if (complete && !last.pain && last.workingKg != null && Math.abs(last.workingKg - kg) <= 0.05 && plan.increment > 0) {
		const spare = work.reduce((sum, set) => sum + set.rir!, 0) / work.length;
		const next = Math.round((kg + (assisted ? -1 : 1) * plan.increment) * 100) / 100;
		if (spare >= 3.5 && next >= 0 && next <= MAX_BASE_KG && next !== kg)
			return { kind: 'up', kg: next, title: assisted ? 'Room for less help' : 'Room to add load', why: `You left about ${Math.round(spare)} reps in reserve last time.` };
	}
	if (assisted) {
		if (last.workingKg != null && kg < last.workingKg - 0.05) return { kind: 'up', kg: null, title: 'Less help this time', why: 'Your planned assistance is lower than last time.' };
		return { kind: 'hold', kg: null, title: 'Same help', why: `${plan.targetRepsMax && plan.targetRepsMax > plan.targetReps ? `Add reps until every set reaches ${plan.targetRepsMax}.` : 'Hit every target rep.'} Then use a little less help.` };
	}
	if (last.workingKg != null && kg > last.workingKg + 0.05) return { kind: 'up', kg: null, title: 'Load went up', why: 'Your planned load is higher than last time.' };
	return { kind: 'hold', kg: null, title: 'Same load', why: plan.targetRepsMax && plan.targetRepsMax > plan.targetReps
		? `Add reps until every set reaches ${plan.targetRepsMax}. Then the load goes up.` : 'Hit every target rep and the load goes up next time.' };
}

export const weekStartOf = (date: string, startsOn: 0 | 1): string => {
	const day = parseDateStr(date)?.getDay() ?? 0;
	return addDays(date, -((day - startsOn + 7) % 7));
};

export type Week = { start: string; sessions: number; sets: number; volume: number; minutes: number };
/** Every week in the window, empty ones included, oldest first. */
export function weeklyTotals(logs: WorkoutHistory[], today: string, count: number, startsOn: 0 | 1): Week[] {
	const current = weekStartOf(today, startsOn);
	const weeks = Array.from({ length: count }, (_, i): Week =>
		({ start: addDays(current, (i - count + 1) * 7), sessions: 0, sets: 0, volume: 0, minutes: 0 }));
	const byStart = new Map(weeks.map((week) => [week.start, week]));
	for (const log of logs) {
		if (!isFinished(log) || log.workout_date > today) continue;
		const week = byStart.get(weekStartOf(log.workout_date, startsOn));
		if (!week) continue;
		week.sessions++;
		week.minutes += Math.round((log.duration_seconds ?? 0) / 60);
		for (const row of log.workout_snapshot?.exercises ?? []) {
			const session = exerciseSession(row, log.workout_date);
			week.volume += session.volume;
			week.sets += session.sets.filter((set) => set.kind !== 'warmup').length;
		}
	}
	return weeks;
}

/** Hard sets per muscle. Each muscle gets its share of the set, so a bench press is one set of chest and part of one for triceps. */
export function muscleSets(logs: WorkoutHistory[], from: string, to: string,
	saved: (id: string) => Partial<ExerciseRef> | null | undefined = () => null): Map<number, number> {
	const out = new Map<number, number>();
	for (const log of logs) {
		if (!isFinished(log) || log.workout_date < from || log.workout_date > to) continue;
		for (const row of log.workout_snapshot?.exercises ?? []) {
			const count = exerciseSession(row, log.workout_date).sets.filter((set) => set.kind !== 'warmup').length;
			if (!count) continue;
			// The log says what was done. The saved exercise fills in what older logs left out.
			const own = row.catalog_key ? null : saved(row.exercise_id);
			const { share } = musclesFor({ name: row.name ?? '', catalog_key: row.catalog_key, catalog_exercise_id: own?.catalog_exercise_id, catalog_muscle_ids: own?.catalog_muscle_ids });
			for (const [id, part] of share) out.set(id, (out.get(id) ?? 0) + count * part);
		}
	}
	for (const [id, sets] of out) out.set(id, Math.round(sets * 10) / 10);
	return out;
}

/** Weeks in a row with at least `goal` sessions. The current week counts only once it is reached. */
export function weekStreaks(logs: WorkoutHistory[], today: string, startsOn: 0 | 1, goal = 1) {
	const counts = new Map<string, number>();
	const seen = new Set<string>();
	if (!Number.isInteger(goal) || goal < 1 || !parseDateStr(today)) return { current: 0, best: 0 };
	for (const log of logs) {
		if (!isFinished(log) || log.workout_date > today || !parseDateStr(log.workout_date)) continue;
		const key = logKey(log);
		if (seen.has(key)) continue;
		seen.add(key);
		const start = weekStartOf(log.workout_date, startsOn);
		counts.set(start, (counts.get(start) ?? 0) + 1);
	}
	// Missing weeks break a run. An unfinished current week still has time.
	let previous = '', run = 0, best = 0;
	for (const start of [...counts.keys()].sort()) {
		if (counts.get(start)! < goal) continue;
		run = previous && daysBetween(previous, start) === 7 ? run + 1 : 1;
		best = Math.max(best, run);
		previous = start;
	}
	const current = previous && daysBetween(previous, weekStartOf(today, startsOn)) <= 7 ? run : 0;
	return { current, best };
}

export function weekStreak(logs: WorkoutHistory[], today: string, startsOn: 0 | 1, goal = 1): number {
	return weekStreaks(logs, today, startsOn, goal).current;
}

export type LiftTrend = { id: string; name: string; catalog_key: string | null; setup_label: string | null; sessions: number; latest: number; change: number; lastDate: string; stalled: boolean };
/** Recent lifts by estimated max. Stalled means no new best in the last four sessions and three weeks. */
export function liftTrends(logs: WorkoutHistory[], today: string, days = 90): LiftTrend[] {
	const since = addDays(today, -days);
	const recentLogs = logs.filter(log => log.workout_date >= since && log.workout_date <= today);
	return allHistories(recentLogs).map(history => history.filter(s => s.e1rm > 0))
		.filter(group => group.length > 0).map(group => {
		const latest = group[group.length - 1];
		const recent = group.slice(-4);
		const before = Math.max(0, ...group.slice(0, -4).map((s) => s.e1rm));
		return {
			id: latest.id, name: latest.name, catalog_key: latest.catalog_key, setup_label: latest.setup_label, sessions: group.length, latest: latest.e1rm, lastDate: latest.date,
			change: group.length > 1 ? latest.e1rm / group[0].e1rm - 1 : 0,
			stalled: group.length >= 5 && Math.max(...recent.map((s) => s.e1rm)) <= before &&
				daysBetween(recent[0].date, latest.date) >= 14
		};
	}).sort((a, b) => b.sessions - a.sessions || b.lastDate.localeCompare(a.lastDate));
}

/** Totals for one finished workout, compared with the previous time the same day was trained. */
export function summarize(log: WorkoutHistory, logs: WorkoutHistory[]) {
	const rows = (log.workout_snapshot?.exercises ?? []).map((row) => exerciseSession(row, log.workout_date));
	const name = log.template_name_snapshot ?? log.workout_snapshot?.template_name;
	const previous = logs.filter((item) => isFinished(item) && logKey(item) < logKey(log) &&
		(log.template_id ? item.template_id === log.template_id : item.template_name_snapshot === name))
		.sort((a, b) => logKey(b).localeCompare(logKey(a)))[0] ?? null;
	const total = (list: ExerciseSession[]) => list.reduce((sum, row) => sum + row.volume, 0);
	const volume = total(rows);
	const before = previous ? total((previous.workout_snapshot?.exercises ?? []).map((row) => exerciseSession(row, previous.workout_date))) : 0;
	const earlier = logs.filter(item => logKey(item) < logKey(log));
	const seen = new Set<string>();
	const muscles = [...muscleSets([log], log.workout_date, log.workout_date)].sort((a, b) => b[1] - a[1]);
	return {
		sets: rows.reduce((sum, row) => sum + row.sets.filter((set) => set.kind !== 'warmup').length, 0),
		volume, previousDate: previous?.workout_date ?? null,
		volumeChange: before > 0 ? volume / before - 1 : null,
		records: rows.flatMap((row) => {
			const key = identityOf(row);
			if (seen.has(key) || !row.sets.length) return [];
			seen.add(key);
			const judged = exerciseHistory([...earlier, log], row).at(-1);
			if (!judged || judged.log !== log) return [];
			const prs = [...new Set(judged.sets.flatMap((set) => set.prs))];
			return prs.length ? [{ name: row.name, prs, kg: judged.topKg, reps: judged.topReps, e1rm: judged.e1rm, seconds: judged.seconds, distance: judged.distance, timed: row.timed }] : [];
		}),
		muscles
	};
}

/** Every lift ever logged. A copy in another routine is the same lift, and so is another name for the same variation. */
export function allHistories(logs: WorkoutHistory[]): ExerciseSession[][] {
	const histories = new Map<string, ExerciseSession[]>();
	for (const log of logs) {
		if (!isFinished(log)) continue;
		for (const row of log.workout_snapshot?.exercises ?? []) {
			if (!row.name?.trim()) continue;
			const session = exerciseSession(row, log.workout_date);
			if (!session.sets.length) continue;
			const key = identityOf(row);
			let history = histories.get(key);
			if (!history) histories.set(key, history = []);
			const previous = history.at(-1);
			if (previous?.log === log) mergeBlocks(previous, session);
			else {
				Object.defineProperty(session, 'log', { value: log, enumerable: false });
				history.push(session);
			}
		}
	}
	for (const history of histories.values()) {
		history.sort((a, b) => logKey(a.log!).localeCompare(logKey(b.log!)));
		markRecords(history);
	}
	return [...histories.values()];
}
