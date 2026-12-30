/**
 * Training history as the database sends it: about a seventh of the plain rows. A name, a lift with its targets
 * and a set shape are written once and pointed at. `compact_log` in the database is the other half. No client imports.
 */
import type { WorkoutHistory } from '$lib/db';

type Json = Record<string, any>;
export type PackedLog = {
	/** When the answer was made. Send it back as `since` to get only what changed after it. */
	at: string;
	/** Rows the account has in all, so a missing one is noticed. */
	count: number;
	names: [string | null, string | null][]; lifts: Json[]; rows: any[][];
};

const KINDS: Record<string, string> = { w: 'warmup', d: 'drop', f: 'failure' };
const RECORDS: Record<string, string> = { w: 'weight', r: 'reps', e: 'e1rm', t: 'time', d: 'distance' };
const WORD = /^([wdf]?)(?:(\d[\d.]*)(s?)|-)(?:x([\d.]+))?(?:@([\d.]+))?(?:m([\d.]+))?(?:\+([\d.]+))?(?:!([wretd]+))?$/;

/** "8x60@2+95!we" back into the set it stands for. */
export function readSets(packed: unknown): unknown {
	if (typeof packed !== 'string') return packed;
	return packed ? packed.split(' ').map((word, i) => {
		const m = WORD.exec(word);
		if (!m) throw new Error(`Unknown set "${word}"`);
		const prs = [...(m[8] ?? '')].map((c) => RECORDS[c]);
		return {
			set_number: i + 1, ...(m[2] && m[3] ? { seconds_completed: Number(m[2]) } : { reps_completed: m[2] ? Number(m[2]) : null }), ...(m[4] ? { weight: Number(m[4]) } : {}), ...(m[6] ? { distance: Number(m[6]) } : {}),
			...(m[1] ? { type: KINDS[m[1]] } : {}), ...(m[5] ? { rir: Number(m[5]) } : {}), ...(m[7] ? { at: Number(m[7]) } : {}), ...(prs.length ? { prs, is_pr: true } : {})
		};
	}) : [];
}

export const unpackLogs = (packed: PackedLog): WorkoutHistory[] => packed.rows.map((r) => {
	const [date, session, status, flags, name, seconds, planned, started, plan, effort, enjoyment, began, sets, created, lifts, rest] = r, [template_id, template_name_snapshot] = packed.names[name];
	return {
		workout_date: date, session_no: session, workout_status: status, is_skipped: !!(flags & 1), is_perfect_day: !!(flags & 2), template_id, template_name_snapshot, duration_seconds: seconds,
		planned_minute: planned, started_minute: started, plan_id: plan, effort: effort == null ? null : Number(effort), enjoyment, created_at: new Date(created * 1000).toISOString(),
		performance_snapshot: { total_sets: sets ?? undefined, started_at: began ?? undefined },
		workout_snapshot: { ...rest, ...(lifts ? { exercises: lifts.map(([i, done, before, after, more]: [number, unknown, number | null, number | null, Json?]) => ({ ...packed.lifts[i], sets: readSets(done), weight_before: before, weight_after: after, ...more })) } : {}) }
	} as unknown as WorkoutHistory;
});
