/**
 * Finished workouts the server has not confirmed yet.
 *
 * Finishing must work with no signal, so a finished session is written here
 * first and sent afterwards. It survives a restart, and several days can wait
 * at once. Sending twice is safe: the server recognises the start time and
 * revision and answers with the workout it already has.
 */
import type { PerformanceSnapshot, Template, WorkoutHistory, WorkoutSnapshotExercise } from '$lib/db';
import { emptyDetail, readDetail, setKey, setLoad, setTotal, type SessionDetail } from './detail';
import type { TimedSetResult } from './sessionBackup';

export type PendingFinish = {
	owner: string;
	/** Day the session started on. */
	date: string;
	template: Template;
	reps: Record<string, number>;
	times: Record<string, TimedSetResult>;
	detail: SessionDetail;
	duration: number;
	startedAt: number;
	revision: number;
	/** Why the server refused it. Absent while it only waits for a connection. */
	refused?: string;
};

const PREFIX = 'lift-tracker:finished:';
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function read(owner: string): PendingFinish[] {
	try {
		const rows: unknown = JSON.parse(localStorage.getItem(PREFIX + owner) ?? '[]');
		if (!Array.isArray(rows)) return [];
		return rows.filter((row): row is PendingFinish => isRecord(row) && row.owner === owner &&
			typeof row.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(row.date) && Number.isFinite(row.startedAt) &&
			isRecord(row.template) && Array.isArray(row.template.exercises) && isRecord(row.reps) && isRecord(row.times))
			.map((row) => ({ ...row, detail: readDetail(row.detail) }));
	} catch { return []; }
}

/** False when the device could not keep it. The caller must then hold on to the draft. */
function write(owner: string, rows: PendingFinish[]): boolean {
	try {
		if (rows.length) localStorage.setItem(PREFIX + owner, JSON.stringify(rows));
		else localStorage.removeItem(PREFIX + owner);
		return true;
	} catch { return false; }
}

export const pendingFinishes = read;
export const queueFinish = (item: PendingFinish): boolean =>
	write(item.owner, [...read(item.owner).filter((row) => row.date !== item.date), item]);
export const dropFinish = (owner: string, date: string): boolean =>
	write(owner, read(owner).filter((row) => row.date !== date));

/** No answer, or an answer that says "later". Anything else is a real refusal. */
export function isRetryable(error: unknown): boolean {
	const { code, message, status } = (isRecord(error) || error instanceof Error ? error : {}) as { code?: unknown; message?: unknown; status?: unknown };
	if (typeof status === 'number' && (status === 0 || status === 408 || status === 429 || status >= 500)) return true;
	if (code) return /^(08|53|57|40|PGRST00|PGRST30)/.test(String(code));
	return /failed to fetch|fetch failed|networkerror|network request|network connection|load failed|timed? ?out|abort|upstream|bad gateway|unavailable/i.test(String(message ?? ''));
}

const seconds = (result: string) => {
	const m = /^(\d+)(?:m|:)(\d+)s?$/.exec(result);
	return m ? Number(m[1]) * 60 + Number(m[2]) : Number(result) || 0;
};

/** The same shape the server will answer with, so every screen can show it now. */
export function pendingLog(item: PendingFinish): WorkoutHistory {
	const detail = item.detail ?? emptyDetail();
	const exercises = item.template.exercises.map((ex): WorkoutSnapshotExercise => {
		const timed = ex.exercise_type === 'time';
		return {
			exercise_id: ex.id, name: ex.name, exercise_type: ex.exercise_type, exercise_is_pr: false,
			target_sets: ex.target_sets, target_reps: ex.target_reps, target_minutes: ex.target_minutes, target_seconds: ex.target_seconds,
			rest_minutes: ex.rest_minutes, rest_seconds: ex.rest_seconds, increment: ex.increment,
			weight_before: timed ? null : ex.current_weight, weight_after: timed ? null : ex.current_weight,
			...(detail.notes[ex.id]?.trim() ? { note: detail.notes[ex.id].trim() } : {}),
			sets: Array.from({ length: setTotal(detail, ex) }, (_, i) => {
				const key = setKey(ex.id, i);
				const own = detail.sets[key];
				const reps = timed ? null : item.reps[key] || null;
				return {
					set_number: i + 1, reps_completed: reps,
					seconds_completed: timed && item.times[key] ? seconds(item.times[key].result) : null,
					weight: timed ? null : setLoad(detail, ex, i), is_pr: false,
					...(own?.type ? { type: own.type } : {}), ...(own?.rir != null ? { rir: own.rir } : {})
				};
			})
		};
	});
	const performance: PerformanceSnapshot = { started_at: item.startedAt, revision: item.revision, duration_seconds: item.duration };
	return {
		user_id: item.owner, workout_date: item.date, template_id: item.template.id, template_name_snapshot: item.template.name,
		workout_status: 0, is_skipped: false, duration_seconds: item.duration, is_perfect_day: false,
		performance_snapshot: performance,
		workout_snapshot: { template_name: item.template.name, duration_seconds: item.duration, exercises,
			...(detail.note.trim() ? { notes: detail.note.trim() } : {}) },
		created_at: new Date(item.startedAt).toISOString()
	};
}
