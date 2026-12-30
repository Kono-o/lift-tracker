/**
 * Finished workouts the server has not confirmed yet.
 *
 * Finishing must work with no signal, so a finished session is written here
 * first and sent afterwards. It is gone from the device as soon as the server has
 * it. It survives a restart, and several sessions can wait at once. Sending twice is safe: the server recognises the start time and
 * revision and answers with the workout it already has.
 */
import type { PerformanceSnapshot, Template, WorkoutHistory, WorkoutSnapshotExercise } from '$lib/db';
import { emptyDetail, readDetail, setKey, setLoad, setTotal, type SessionDetail } from './detail';
import { parseDateStr } from '$lib/dates';
import { keyOf } from '$lib/training/analytics';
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

// An unavailable or truncated queue is different from an empty one. Never
// overwrite it after a failed read, even if storage would accept the write.
function stored(owner: string): unknown[] | null {
	try {
		const rows: unknown = JSON.parse(localStorage.getItem(PREFIX + owner) ?? '[]');
		return Array.isArray(rows) ? rows : null;
	} catch { return null; }
}

function valid(row: unknown, owner: string): row is PendingFinish {
	return isRecord(row) && row.owner === owner && typeof row.date === 'string' && !!parseDateStr(row.date) &&
		typeof row.startedAt === 'number' && Number.isSafeInteger(row.startedAt) && row.startedAt > 0 && row.startedAt <= 8.64e15 &&
		isRecord(row.template) && Array.isArray(row.template.exercises) &&
		row.template.exercises.every(ex => isRecord(ex) && typeof ex.id === 'string' && Number.isInteger(ex.target_sets)) &&
		isRecord(row.reps) && isRecord(row.times) &&
		(!isRecord(row.detail) || row.detail.session == null || (Number.isInteger(row.detail.session) &&
			Number(row.detail.session) >= 1 && Number(row.detail.session) <= 9));
}

function read(owner: string): PendingFinish[] {
	return (stored(owner) ?? []).flatMap(row => valid(row, owner) ? [{ ...row, detail: readDetail(row.detail) }] : []);
}

/** False when the device could not keep it. The caller must then hold on to the draft. */
function write(owner: string, rows: unknown[]): boolean {
	try {
		if (rows.length) localStorage.setItem(PREFIX + owner, JSON.stringify(rows));
		else localStorage.removeItem(PREFIX + owner);
		return true;
	} catch { return false; }
}

/** The day, and which session of it. */
export const finishKey = (item: Pick<PendingFinish, 'date' | 'detail'>): string => keyOf(item.date, item.detail?.session ?? 1);
export const pendingFinishes = read;
export function queueFinish(item: PendingFinish): boolean {
	const rows = stored(item.owner);
	if (!rows || !valid(item, item.owner)) return false;
	const key = finishKey(item);
	const keep = rows.filter(row => !valid(row, item.owner) || finishKey(row) !== key);
	return write(item.owner, [...keep, item]);
}
export function dropFinish(owner: string, key: string): boolean {
	const rows = stored(owner);
	return rows != null && write(owner, rows.filter(row => !valid(row, owner) || finishKey(row) !== key));
}

/** No answer, or an answer that says "later". Anything else is a real refusal. */
export function isRetryable(error: unknown): boolean {
	if (error instanceof Error && ['AbortError', 'TimeoutError', 'AuthRetryableFetchError'].includes(error.name)) return true;
	const { code, message, status } = (isRecord(error) || error instanceof Error ? error : {}) as { code?: unknown; message?: unknown; status?: unknown };
	if (typeof status === 'number' && (status === 0 || status === 408 || status === 429 || status >= 500)) return true;
	if (code) return /^(ECONN|ENET|ETIMEDOUT|EAI_AGAIN|08|53|57|40|PGRST00|PGRST30)/.test(String(code));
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
			target_sets: ex.target_sets, target_reps: ex.target_reps, target_reps_max: ex.target_reps_max, target_minutes: ex.target_minutes, target_seconds: ex.target_seconds,
			rest_minutes: ex.rest_minutes, rest_seconds: ex.rest_seconds, increment: ex.increment,
			weight_before: timed ? ex.current_weight || null : ex.current_weight, weight_after: timed ? ex.current_weight || null : ex.current_weight,
			...(ex.catalog_key ? { catalog_key: ex.catalog_key } : {}), ...(ex.setup_label ? { setup_label: ex.setup_label } : {}),
			...(detail.notes[ex.id]?.trim() ? { note: detail.notes[ex.id].trim() } : {}), ...(detail.pain?.[ex.id] ? { pain: detail.pain[ex.id] } : {}),
			sets: Array.from({ length: setTotal(detail, ex) }, (_, i) => {
				const key = setKey(ex.id, i);
				const own = detail.sets[key];
				const reps = timed ? null : item.reps[key] || null;
				return {
					set_number: i + 1, reps_completed: reps,
					seconds_completed: timed && item.times[key] ? seconds(item.times[key].result) : null,
					weight: timed ? setLoad(detail, ex, i) || null : setLoad(detail, ex, i), is_pr: false, ...(timed && own?.distance ? { distance: own.distance } : {}),
					...(own?.type ? { type: own.type } : {}), ...(own?.rir != null ? { rir: own.rir } : {}), ...(own?.at != null && (reps || timed) ? { at: own.at } : {})
				};
			})
		};
	});
	const performance: PerformanceSnapshot = { started_at: item.startedAt, revision: item.revision, duration_seconds: item.duration };
	return {
		user_id: item.owner, workout_date: item.date, ...(detail.session ? { session_no: detail.session } : {}), ...(detail.start ? { started_minute: detail.start.at, planned_minute: detail.start.planned, plan_id: detail.start.plan_id } : {}), template_id: item.template.id, template_name_snapshot: item.template.name,
		workout_status: 0, is_skipped: false, duration_seconds: item.duration, is_perfect_day: false,
		performance_snapshot: performance,
		workout_snapshot: { template_name: item.template.name, duration_seconds: item.duration, exercises,
			...(detail.note.trim() ? { notes: detail.note.trim() } : {}) },
		created_at: new Date(item.startedAt).toISOString()
	};
}
