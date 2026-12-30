/** What every calendar in the app needs to know about a day: what was planned and what came of it. */
import { getContext, setContext } from 'svelte';
import { isWorkoutInProgress, type WorkoutHistory } from '$lib/db';
import { parseDateStr } from '$lib/dates';
import { coaching } from '$lib/coach/store.svelte';
import { dayLog } from '$lib/training/analytics';
import { training } from '$lib/training/store.svelte';
import type { AppStore } from './app.svelte';

export type DayState = 'done' | 'partly' | 'skipped' | 'missed' | 'active' | 'planned' | 'rest' | 'none';
export const STATE_NAMES: Record<DayState, string> = { done: 'Done, on target', partly: 'Done, short of target', skipped: 'Skipped', missed: 'Missed', active: 'In progress', planned: 'Planned', rest: 'Rest', none: 'Nothing planned' };

export class Days {
	private app: AppStore;
	constructor(app: AppStore) { this.app = app; }
	private byDate = $derived.by(() => {
		const map = new Map<string, WorkoutHistory[]>();
		for (const log of training.logs) { const row = map.get(log.workout_date); if (row) row.push(log); else map.set(log.workout_date, [log]); }
		return map;
	});
	/** Finished, skipped and running workouts of a day, in order. */
	logs(date: string): WorkoutHistory[] {
		if (date === this.app.REAL_TODAY_STR) return this.app.todayLogs;
		const all = this.byDate.get(date);
		if (all) return all;
		const seen = this.app.weekLogs[date];
		return seen ? [seen] : [];
	}
	/** Name of the workout planned for a day. Null is rest. */
	plan(date: string): string | null {
		const at = parseDateStr(date), id = at && this.app.activeRoutineId ? this.app.templateIdForDate(date, at.getDay()) : null;
		return id ? this.app.templates.find((t) => t.id === id)?.name ?? null : null;
	}
	state(date: string): DayState {
		const { app } = this, today = app.REAL_TODAY_STR;
		if (date === today && app.workoutState === 'active') return 'active';
		const log = dayLog(this.logs(date));
		if (log && isWorkoutInProgress(log)) return 'active';
		if (log?.workout_snapshot?.is_rest) return 'rest';
		if (log) return ({ green: 'done', yellow: 'partly', skipped: 'skipped', untouched: 'missed', neutral: 'partly' } as const)[app.completionStatusForLog(log)];
		if (!app.activeRoutineId) return 'none';
		const planned = !!this.plan(date);
		if (date >= today) return planned ? 'planned' : 'rest';
		const since = coaching.ready ? coaching.coach?.agenda.since : null;
		return since && date >= since ? planned ? 'missed' : 'rest' : 'none';
	}
	/** For screen readers and tooltips. */
	say(date: string): string {
		const state = this.state(date);
		// Before the plan began nobody knows what was meant to happen, only that nothing was logged.
		if (state === 'none' && date < this.app.REAL_TODAY_STR) return 'Nothing logged';
		const name = dayLog(this.logs(date))?.template_name_snapshot ?? (state === 'none' ? null : this.plan(date));
		return STATE_NAMES[state] + (name ? `, ${name}` : '');
	}
}
const KEY = Symbol('days');
export const provideDays = (app: AppStore) => setContext(KEY, new Days(app));
export const useDays = () => getContext<Days>(KEY);
