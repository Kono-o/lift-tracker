/** Steps, sleep and everyday movement, made useful. Works from plain daily rows, whatever counted them. */
import { addDays, daysBetween, parseDateStr } from '$lib/dates';

export type ActivityDay = {
	day: string; steps: number | null; distance_m: number | null; floors: number | null; active_minutes: number | null; vigorous_minutes: number | null;
	sleep_minutes: number | null; resting_hr: number | null; hrv_ms: number | null; hours: number[] | null;
	/** The night before this day, in minutes from this day's midnight: 23:30 is -30. */
	night?: NightReading | null;
	/** Minutes of screen, times picked up, and minutes used in the last two hours before bed. */
	phone?: { screen?: number; pickups?: number; late?: number } | null;
};
export type NightReading = { from: number; to: number; awake?: number; wakings?: number; /** 0 to 1 */ sure?: number; kind: 'typed' | 'measured' | 'guess' };
export type ActivitySession = { id: string; kind: string; started_at: string; ended_at: string; steps: number | null; distance_m: number | null; source: string };

export const mean = (list: number[]) => list.length ? list.reduce((sum, n) => sum + n, 0) / list.length : 0;
export const median = (list: number[]) => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length ? s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 : 0; };
export const quantile = (list: number[], q: number) => { const s = [...list].sort((a, b) => a - b), at = (s.length - 1) * q, i = Math.floor(at); return s.length ? s[i] + ((s[i + 1] ?? s[i]) - s[i]) * (at - i) : 0; };
export const spread = (list: number[]) => { const m = mean(list); return list.length > 1 ? Math.sqrt(list.reduce((sum, n) => sum + (n - m) ** 2, 0) / (list.length - 1)) : 0; };
/** Values of one field between two days, oldest first, without gaps. */
export const values = (days: ActivityDay[], field: keyof ActivityDay, from: string, to: string) =>
	days.filter((d) => d.day >= from && d.day <= to && typeof d[field] === 'number').sort((a, b) => a.day.localeCompare(b.day)).map((d) => d[field] as number);

/** Metres walked when nothing measured them. Step length is about 41% of height, and longer at a run. */
export const metresFrom = (steps: number, heightCm: number | null | undefined, running = false) => Math.round(steps * (heightCm && heightCm > 100 ? heightCm : 170) / 100 * (running ? 0.6 : 0.414));

/**
 * A goal just past what you already do: the 60th percentile of two weeks, a bit more, never past the one you chose.
 * People keep goals they reach on most days. Null until there is a week to judge by.
 */
export function nextStepGoal(days: ActivityDay[], today: string, chosen: number): number | null {
	const recent = values(days, 'steps', addDays(today, -14), addDays(today, -1)).filter((n) => n > 200);
	if (recent.length < 7) return null;
	return Math.min(chosen, Math.max(3000, Math.ceil(quantile(recent, 0.6) * 1.05 / 250) * 250));
}

export type ActivitySummary = {
	today: { steps: number; goal: number; left: number; pace: 'reached' | 'ahead' | 'on_track' | 'behind' | null };
	average: number | null; before: number | null; change: number | null; days: number;
	streak: number; best: { day: string; steps: number } | null; suggested_goal: number | null;
	/** Brisk minutes over seven days. Health guidance is 150 moderate, where a vigorous minute counts twice. */
	active_week: number; active_goal: 150; sleep: { average: number; last: number | null; regular: number } | null;
	busiest_hour: number | null; weekday: { day: number; steps: number }[];
};
export function summarizeActivity(days: ActivityDay[], today: string, goal: number, hour = 23): ActivitySummary {
	if (!Number.isFinite(goal) || goal <= 0) goal = 8000;
	const by = new Map<string, ActivityDay>();
	for (const row of days) {
		if (row.day <= today && parseDateStr(row.day)) by.set(row.day, row);
	}
	days = [...by.values()];
	const steps = by.get(today)?.steps ?? 0;
	const week = values(days, 'steps', addDays(today, -7), addDays(today, -1)), earlier = values(days, 'steps', addDays(today, -35), addDays(today, -8));
	const since = addDays(today, -56);
	const past = days.filter((d) => d.day < today && d.day >= since && d.steps != null);
	let streak = steps >= goal ? 1 : 0;
	for (let d = addDays(today, -1); streak < by.size && (by.get(d)?.steps ?? 0) >= goal; d = addDays(d, -1)) streak++;
	// Where someone usually is by this hour, against where they are now.
	const shape = past.filter((d) => d.hours && d.steps).map((d) => d.hours!.slice(0, hour).reduce((sum, n) => sum + n, 0) / d.steps!);
	const typical = shape.length >= 5 ? median(shape) : 0;
	const expected = typical > 0 && typical <= 1 ? goal * typical : null;
	const best = days.reduce((top, d) => (d.steps ?? 0) > (top?.steps ?? 0) ? { day: d.day, steps: d.steps! } : top, null as { day: string; steps: number } | null);
	const sum = (field: 'active_minutes' | 'vigorous_minutes') => values(days, field, addDays(today, -6), today).reduce((total, n) => total + n, 0);
	const nights = values(days, 'sleep_minutes', addDays(today, -13), today);
	const hours = Array.from({ length: 24 }, (_, h) => past.reduce((total, d) => total + (d.hours?.[h] ?? 0), 0));
	const average = week.length >= 3 ? Math.round(mean(week)) : null, before = earlier.length >= 7 ? Math.round(mean(earlier)) : null;
	return {
		today: { steps, goal, left: Math.max(0, goal - steps), pace: steps >= goal ? 'reached' : expected == null ? null : steps >= expected * 1.15 ? 'ahead' : steps >= expected * 0.85 ? 'on_track' : 'behind' },
		average, before, change: average != null && before ? average / before - 1 : null, days: days.filter((d) => d.steps != null).length, streak, best, suggested_goal: nextStepGoal(days, today, goal),
		active_week: sum('active_minutes') + sum('vigorous_minutes'), active_goal: 150,
		sleep: nights.length >= 3 ? { average: Math.round(mean(nights)), last: by.get(today)?.sleep_minutes ?? null, regular: Math.round(spread(nights)) } : null,
		busiest_hour: Math.max(...hours) > 0 ? hours.indexOf(Math.max(...hours)) : null,
		weekday: Array.from({ length: 7 }, (_, d) => { const own = past.filter((row) => parseDateStr(row.day)!.getDay() === d).map((row) => row.steps!); return { day: d, steps: Math.round(mean(own)) }; })
	};
}

/** The same walk can arrive twice: once from the step data, once from an app that recorded it. The recorded one stays. */
export function withoutTwins(sessions: ActivitySession[]): ActivitySession[] {
	// Sweep by actual time, parsing each timestamp once. Check recorded sessions first,
	// including those starting after an inferred walk has already begun.
	const intervals = sessions.map((s) => ({ s, from: Date.parse(s.started_at), to: Date.parse(s.ended_at) }))
		.filter(({ from, to }) => to > from)
		.sort((a, b) => a.from - b.from || a.s.id.localeCompare(b.s.id));
	type Interval = typeof intervals[number];
	const kept: Interval[] = [];
	for (const inferred of [false, true]) {
		const measured = kept.length;
		let cursor = 0, active: Interval[] = [];
		for (const item of intervals) {
			if (item.s.id.startsWith('auto-') !== inferred) continue;
			while (cursor < measured && kept[cursor].from < item.to) active.push(kept[cursor++]);
			active = active.filter((other) => other.to > item.from);
			if (active.some((other) => Math.min(item.to, other.to) - Math.max(item.from, other.from)
				> 0.5 * Math.min(item.to - item.from, other.to - other.from))) continue;
			active.push(item);
			kept.push(item);
		}
	}
	return kept.sort((a, b) => b.from - a.from).map((item) => item.s);
}
/** Days since anything was counted, so a broken connection can be pointed out. */
export const silentFor = (days: ActivityDay[], today: string) => { const last = days.filter((d) => d.steps != null).reduce((max, d) => d.day > max ? d.day : max, ''); return last ? daysBetween(last, today) : null; };
