/** Planned, done and on-target sets, from a live session or a stored log. */
import type { Template, WorkoutSnapshot } from '$lib/db';
import { meetsTarget, setKey, type SessionDetail } from './detail';

export type Counts = { total: number; done: number; green: number };
export type Outcome = 'green' | 'yellow' | 'neutral' | 'untouched';

export function liveCounts(template: Pick<Template, 'exercises'>, detail: SessionDetail, reps: Record<string, number>, times: Record<string, { met: boolean }>): Counts {
	const out = { total: 0, done: 0, green: 0 };
	for (const ex of template.exercises) {
		out.total += ex.target_sets || 0;
		for (let i = 0; i < (ex.target_sets || 0); i++) {
			const key = setKey(ex.id, i);
			const timed = ex.exercise_type === 'time';
			if (timed ? !times[key] : !(reps[key] > 0)) continue;
			out.done++;
			if (timed ? times[key].met : meetsTarget(detail, ex, i, reps[key])) out.green++;
		}
	}
	return out;
}

const seconds = (value: unknown) => {
	const m = /^(\d+)(?:m|:)(\d+)s?$/.exec(String(value ?? ''));
	return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};

/** One stored set. A lighter load than planned was done, but not on target. */
export function loggedSet(ex: any, index: number): { done: boolean; met: boolean } {
	const row = Array.isArray(ex?.sets) ? ex.sets[index] : null;
	const timed = ex?.exercise_type === 'time';
	const value = Array.isArray(ex?.sets) ? (timed ? row?.seconds_completed : row?.reps_completed)
		: timed ? seconds(ex?.performed_times?.[index]) : ex?.performed_sets?.[index];
	if (!(value > 0)) return { done: false, met: false };
	const target = timed ? (ex.target_minutes || 0) * 60 + (ex.target_seconds || 0) : ex.target_reps || 0;
	const light = !timed && row?.weight != null && ex.weight_before != null && row.weight < ex.weight_before - 0.001;
	return { done: true, met: value >= target && !light && row?.type !== 'warmup' };
}

export function snapshotCounts(snap: WorkoutSnapshot | null | undefined): Counts {
	const out = { total: 0, done: 0, green: 0 };
	for (const ex of snap?.exercises ?? []) {
		out.total += ex.target_sets || 0;
		for (let i = 0; i < (ex.target_sets || 0); i++) {
			const set = loggedSet(ex, i);
			if (set.done) out.done++;
			if (set.met) out.green++;
		}
	}
	return out;
}

export function snapshotOutcome(snap: WorkoutSnapshot | null | undefined): Outcome {
	if (snap?.skipped || !snap?.exercises?.length) return 'neutral';
	const { total, done, green } = snapshotCounts(snap);
	if (!total) return 'yellow';
	return !done ? 'untouched' : green === total ? 'green' : 'yellow';
}
