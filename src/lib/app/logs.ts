/** Finished workouts outside the running session: erase any of them, add one that was never logged, rate one. */
import { db, type WorkoutHistory } from '$lib/db';
import { coaching } from '$lib/coach/store.svelte';
import { unshareWorkout } from '$lib/coach/phone';
import { dayLog, keyOf, logKey, nextSession, readKey } from '$lib/training/analytics';
import { importedLog, type ImportedWorkout } from '$lib/training/csv';
import { training } from '$lib/training/store.svelte';
import { parseDateStr } from '$lib/dates';
import type { AppStore } from './app.svelte';

/** The shown day keeps its own copy of the log, so it is read again when that day changed. */
async function reload(app: AppStore, date: string) {
	await app.refresh();
	const at = parseDateStr(date);
	if (app.selectedDateStr === date && at) await app.retrySelectedDayLog();
}
export async function eraseLog(app: AppStore, log: WorkoutHistory) {
	const key = logKey(log), waiting = app.waitingFinishes.find((item) => keyOf(item.date, item.detail.session ?? 1) === key);
	if (waiting) return app.discardFinish(waiting);
	// The day on screen has rollback of its own.
	const shown = log.workout_date === app.selectedDateStr ? app.isViewingToday ? app.todayLog : app.viewedLog : null;
	if (shown && logKey(shown) === key && (!app.isViewingToday || app.workoutState === 'done' || app.workoutState === 'skipped')) return app.beginEraseRevert();
	await db.deleteWorkoutLog(key);
	training.put(key, null);
	unshareWorkout(key);
	await reload(app, log.workout_date);
}
/** A workout done without the app. It counts for everything but does not move the next loads. */
export async function addPast(app: AppStore, workout: ImportedWorkout, ids: Map<string, { id: string; key: string | null }>): Promise<WorkoutHistory | null> {
	const own = training.logs.filter((log) => log.workout_date === workout.date), rest = own.find((log) => log.workout_snapshot?.is_rest);
	const session = nextSession(own.filter((log) => log !== rest), workout.date);
	if (!session) throw new Error('This day is full.');
	if (rest) await db.deleteLogForDate(workout.date);
	const known = (name: string) => ids.get(name);
	const added = await db.importLogs([importedLog({ ...workout, session }, (name) => known(name)?.id, 'Added later', (name) => known(name)?.key)]);
	if (!added.length) throw new Error('This day already has that workout. Open it to edit it.');
	await db.refreshRecords().catch((cause) => console.warn('records refresh failed', cause));
	await training.sync(true);
	await reload(app, workout.date);
	return training.logs.find((log) => logKey(log) === keyOf(workout.date, session)) ?? null;
}
export async function rate(log: WorkoutHistory, details: { effort?: number; enjoyment?: number }) {
	training.put(logKey(log), await coaching.rate(logKey(log), details));
}
export const logOf = (key: string) => { const { date, session } = readKey(key); return training.logs.find((log) => log.workout_date === date && (log.session_no ?? 1) === session) ?? null; };
export { dayLog, logKey };
