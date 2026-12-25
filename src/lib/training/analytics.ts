/**
 * Everything the app can say about past training, computed from finished logs.
 * Pure functions: the same input gives the same answer online and offline.
 */
import type { WorkoutHistory, WorkoutSnapshotExercise } from '$lib/db';
import { addDays, daysBetween, parseDateStr } from '$lib/dates';
import { musclesFor } from './library';

export type SetKind = 'working' | 'warmup' | 'drop' | 'failure';
export type LoggedSet = {
	index: number;
	kind: SetKind;
	reps: number | null;
	seconds: number | null;
	kg: number;
	rir: number | null;
	prs: string[];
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
};
type ExerciseRef = { id?: string | null; name: string };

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

export function isFinished(log: WorkoutHistory | null | undefined): log is WorkoutHistory {
	return !!log && log.workout_status === 0 && !log.is_skipped &&
		!log.workout_snapshot?.is_rest && !log.workout_snapshot?.in_progress;
}

const KINDS = new Set(['warmup', 'drop', 'failure']);
const legacySeconds = (value: unknown) => {
	const m = /^(\d+)(?:m|:)(\d+)s?$/.exec(String(value ?? ''));
	return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export function exerciseSession(row: WorkoutSnapshotExercise, date: string): ExerciseSession {
	const raw = row as WorkoutSnapshotExercise & Record<string, any>;
	const timed = raw.exercise_type === 'time';
	const base = raw.weight_before ?? raw.current_weight ?? null;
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
			kg: Number(set.weight ?? base ?? 0) || 0,
			rir: Number.isInteger(set.rir) ? set.rir : null,
			prs: Array.isArray(set.prs) ? set.prs : []
		}];
	});
	const counted = sets.filter((set) => set.kind !== 'warmup');
	const top = counted.reduce((best, set) =>
		set.kg > best.kg || (set.kg === best.kg && (set.reps ?? 0) > best.reps) ? { kg: set.kg, reps: set.reps ?? 0 } : best,
		{ kg: 0, reps: 0 });
	return {
		date, id: raw.exercise_id ?? raw.id, name: raw.name ?? 'Exercise', timed, note: String(raw.note ?? ''),
		targetSets: raw.target_sets ?? 0, targetReps: raw.target_reps ?? 0, workingKg: base, sets,
		topKg: top.kg, topReps: top.reps,
		e1rm: Math.max(0, ...counted.map((set) => estimated1rm(set.kg, set.reps ?? 0))),
		volume: counted.reduce((sum, set) => sum + set.kg * (set.reps ?? 0), 0),
		seconds: Math.max(0, ...counted.map((set) => set.seconds ?? 0))
	};
}

/** Oldest first. Copies of an exercise in another routine count as the same lift. */
export function exerciseHistory(logs: WorkoutHistory[], ref: ExerciseRef): ExerciseSession[] {
	const name = ref.name.trim().toLowerCase();
	const out: ExerciseSession[] = [];
	for (const log of logs) {
		if (!isFinished(log)) continue;
		const rows = log.workout_snapshot?.exercises ?? [];
		const row = rows.find((ex) => ref.id && ex.exercise_id === ref.id) ??
			rows.find((ex) => (ex.name ?? '').trim().toLowerCase() === name);
		if (!row) continue;
		const session = exerciseSession(row, log.workout_date);
		if (session.sets.length) out.push(session);
	}
	out.sort((a, b) => a.date.localeCompare(b.date));
	markRecords(out);
	return out;
}

/** Flag each set that beat everything before it. The first session is the baseline. */
function markRecords(sessions: ExerciseSession[]) {
	const best = { topKg: 0, topReps: 0, e1rm: 0, seconds: 0 };
	sessions.forEach((session, i) => {
		for (const set of session.sets) {
			if (set.kind === 'warmup') { set.prs = []; continue; }
			set.prs = i ? setRecords(best, set) : [];
			const reps = set.reps ?? 0;
			if (set.kg > best.topKg || (set.kg === best.topKg && reps > best.topReps)) { best.topKg = set.kg; best.topReps = reps; }
			best.e1rm = Math.max(best.e1rm, estimated1rm(set.kg, reps));
			best.seconds = Math.max(best.seconds, set.seconds ?? 0);
		}
	});
}

/** "60 kg × 8, 8, 7": the load is repeated only when it changes. */
export function describeSets(session: ExerciseSession, load: (kg: number) => string, clock: (seconds: number) => string): string {
	let kg = -1;
	return session.sets.filter((set) => set.kind !== 'warmup').map((set) => {
		if (session.timed) return clock(set.seconds ?? 0);
		const same = set.kg === kg;
		kg = set.kg;
		return same || !set.kg ? String(set.reps) : `${load(set.kg)} × ${set.reps}`;
	}).join(', ');
}

export function lastSession(sessions: ExerciseSession[], before: string): ExerciseSession | null {
	for (let i = sessions.length - 1; i >= 0; i--) if (sessions[i].date < before) return sessions[i];
	return null;
}

export type Records = {
	topKg: number; topReps: number; e1rm: number; volume: number; seconds: number;
	/** Best load for each rep count, already made monotonic: a 5RM is also a 3RM. */
	repMax: { reps: number; kg: number; date: string }[];
};
export function records(sessions: ExerciseSession[]): Records {
	const best = new Map<number, { kg: number; date: string }>();
	const out: Records = { topKg: 0, topReps: 0, e1rm: 0, volume: 0, seconds: 0, repMax: [] };
	for (const session of sessions) {
		if (session.topKg > out.topKg || (session.topKg === out.topKg && session.topReps > out.topReps)) {
			out.topKg = session.topKg;
			out.topReps = session.topReps;
		}
		out.e1rm = Math.max(out.e1rm, session.e1rm);
		out.volume = Math.max(out.volume, session.volume);
		out.seconds = Math.max(out.seconds, session.seconds);
		for (const set of session.sets) {
			if (set.kind === 'warmup' || !set.reps || set.kg <= 0) continue;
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

/** What a set beats right now. Mirrors the server so the badge appears before syncing. */
export function setRecords(best: Pick<Records, 'topKg' | 'topReps' | 'e1rm' | 'seconds'>, set: { kg: number; reps?: number | null; seconds?: number | null }) {
	const out: string[] = [];
	if (set.seconds) return set.seconds > best.seconds ? ['time'] : out;
	const reps = set.reps ?? 0;
	if (!reps) return out;
	if (set.kg > best.topKg) out.push('weight');
	else if (set.kg === best.topKg && reps > best.topReps) out.push('reps');
	if (Math.fround(estimated1rm(set.kg, reps)) > Math.fround(best.e1rm)) out.push('e1rm');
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
	if (!last) return { kind: 'start', kg: null, title: 'First session', why: 'Pick a load that leaves two or three reps in reserve. It becomes your baseline.' };
	if (plan.timed || kg == null || kg <= 0) return { kind: 'hold', kg: null, title: 'Repeat and add a little', why: 'Match the last session, then add a rep or a few seconds.' };
	const size = plan.increment > 0 && plan.increment < 2.5 ? plan.increment : 2.5;
	const gap = daysBetween(last.date, today);
	if (gap >= 21) {
		const eased = step(kg * (gap >= 42 ? 0.8 : 0.9), size);
		if (eased < kg) return { kind: 'ease', kg: eased, title: 'Ease back in', why: `${gap} days since you last did this. Start lighter and climb back over a session or two.` };
	}
	const past = sessions.filter((s) => s.date < today);
	const stuck: ExerciseSession[] = [];
	for (let i = past.length - 1; i >= 0 && stuck.length < 3; i--) {
		const s = past[i];
		const hits = s.sets.filter((set) => set.kind !== 'warmup' && set.kg >= kg && (set.reps ?? 0) >= plan.targetReps).length;
		if (s.workingKg == null || Math.abs(s.workingKg - kg) > 0.05 || hits >= Math.max(1, s.targetSets)) break;
		stuck.push(s);
	}
	if (stuck.length === 3) {
		const eased = step(kg * 0.9, size);
		if (eased < kg) return { kind: 'deload', kg: eased, title: 'Take 10% off', why: 'Three sessions at this load came up short. Drop back, hit every rep, then climb past it.' };
	}
	const effort = last.sets.filter((set) => set.kind !== 'warmup' && set.rir != null);
	const spare = effort.length ? effort.reduce((sum, set) => sum + (set.rir ?? 0), 0) / effort.length : null;
	const atOrAbove = last.workingKg != null && Math.abs(last.workingKg - kg) <= 0.05;
	if (spare != null && spare >= 3.5 && atOrAbove && plan.increment > 0) {
		return { kind: 'up', kg: Math.round((kg + plan.increment) * 10) / 10, title: 'Room to add load', why: `You left about ${Math.round(spare)} reps in reserve last time.` };
	}
	if (last.workingKg != null && kg > last.workingKg + 0.05) return { kind: 'up', kg: null, title: 'Load went up', why: 'You reached every target last time, so this session is heavier.' };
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
		if (!isFinished(log)) continue;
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

/** Hard sets per muscle. A supporting muscle gets half a set. */
export function muscleSets(logs: WorkoutHistory[], from: string, to: string,
	savedMuscles: (id: string) => number[] | null | undefined = () => null): Map<number, number> {
	const out = new Map<number, number>();
	for (const log of logs) {
		if (!isFinished(log) || log.workout_date < from || log.workout_date > to) continue;
		for (const row of log.workout_snapshot?.exercises ?? []) {
			const count = exerciseSession(row, log.workout_date).sets.filter((set) => set.kind !== 'warmup').length;
			if (!count) continue;
			const { primary, secondary } = musclesFor({ name: row.name ?? '', catalog_muscle_ids: savedMuscles(row.exercise_id) });
			for (const id of primary) out.set(id, (out.get(id) ?? 0) + count);
			for (const id of secondary) out.set(id, (out.get(id) ?? 0) + count / 2);
		}
	}
	return out;
}

/** Weeks in a row with at least `goal` sessions. The current week counts only once it is reached. */
export function weekStreak(logs: WorkoutHistory[], today: string, startsOn: 0 | 1, goal = 1): number {
	const counts = new Map<string, number>();
	for (const log of logs) {
		if (!isFinished(log)) continue;
		const start = weekStartOf(log.workout_date, startsOn);
		counts.set(start, (counts.get(start) ?? 0) + 1);
	}
	let start = weekStartOf(today, startsOn);
	let streak = 0;
	if ((counts.get(start) ?? 0) >= goal) streak++;
	for (start = addDays(start, -7); (counts.get(start) ?? 0) >= goal; start = addDays(start, -7)) streak++;
	return streak;
}

export type LiftTrend = { id: string; name: string; sessions: number; latest: number; change: number; lastDate: string; stalled: boolean };
/** Recent lifts by estimated max. Stalled means no new best in the last four sessions and three weeks. */
export function liftTrends(logs: WorkoutHistory[], today: string, days = 90): LiftTrend[] {
	const since = addDays(today, -days);
	const groups = new Map<string, ExerciseSession[]>();
	for (const log of logs) {
		if (!isFinished(log) || log.workout_date < since) continue;
		for (const row of log.workout_snapshot?.exercises ?? []) {
			const session = exerciseSession(row, log.workout_date);
			if (session.e1rm <= 0) continue;
			const key = session.name.trim().toLowerCase();
			groups.set(key, [...(groups.get(key) ?? []), session]);
		}
	}
	return [...groups.values()].map((group) => {
		group.sort((a, b) => a.date.localeCompare(b.date));
		const latest = group[group.length - 1];
		const recent = group.slice(-4);
		const before = Math.max(0, ...group.slice(0, -4).map((s) => s.e1rm));
		return {
			id: latest.id, name: latest.name, sessions: group.length, latest: latest.e1rm, lastDate: latest.date,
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
	const previous = logs.filter((item) => isFinished(item) && item.workout_date < log.workout_date &&
		(log.template_id ? item.template_id === log.template_id : item.template_name_snapshot === name))
		.sort((a, b) => b.workout_date.localeCompare(a.workout_date))[0] ?? null;
	const total = (list: ExerciseSession[]) => list.reduce((sum, row) => sum + row.volume, 0);
	const volume = total(rows);
	const before = previous ? total((previous.workout_snapshot?.exercises ?? []).map((row) => exerciseSession(row, previous.workout_date))) : 0;
	const muscles = [...muscleSets([log], log.workout_date, log.workout_date)].sort((a, b) => b[1] - a[1]);
	return {
		sets: rows.reduce((sum, row) => sum + row.sets.filter((set) => set.kind !== 'warmup').length, 0),
		volume, previousDate: previous?.workout_date ?? null,
		volumeChange: before > 0 ? volume / before - 1 : null,
		records: rows.flatMap((row) => {
			const earlier = logs.filter((item) => item.workout_date < log.workout_date);
			const judged = exerciseHistory([...earlier, log], row).at(-1) ?? row;
			const prs = [...new Set(judged.sets.flatMap((set) => set.prs))];
			return prs.length ? [{ name: row.name, prs, kg: row.topKg, reps: row.topReps, e1rm: row.e1rm, seconds: row.seconds }] : [];
		}),
		muscles
	};
}
