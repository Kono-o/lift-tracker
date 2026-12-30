/** Numbers for looking back: one lift in depth, one stretch of time against another, a whole year, and the habits behind it. */
import { addDays, daysBetween, parseDateStr } from '$lib/dates';
import { isFinished, muscleSets, weekStreaks, type ExerciseSession } from '$lib/training/analytics';
import { muscleName, musclesFor, variationOf } from '$lib/training/library';
import { mean, median, values } from './activity';
import type { Coach } from './coach';
import { forecast, maxPoints } from './forecast';
import { bodyShare, setLoadFrom, wholeLoad } from './estimate';
import { fitCurve } from './learn';
import { maxFrom, shareFor } from './strength';

const r1 = (n: number) => Math.round(n * 10) / 10;
const work = (s: ExerciseSession) => s.sets.filter((set) => set.kind !== 'warmup');

export type LiftProfile = {
	name: string; catalog_key: string | null; first: string; last: string; sessions: number; sets: number; reps: number; volume: number; per_week: number;
	max: { now: number; best: number; best_on: string | null; per_week: number | null; /** 8 in 10 chance the truth is between these. */ low: number; high: number; /** The part of it that is the body, for pull-ups and the like. */ body: number } | null;
	/** Heaviest load for each number of reps, and what the current max says should be possible. */
	records: { reps: number; kg: number; date: string; expected: number | null }[];
	curve: { k: number; own: boolean; sessions: number; at_80: number } | null;
	rest_days: number | null; best_rest_days: string | null; top_share: number | null; effort: number | null;
	time_of_day: { part: string; sessions: number; form: number | null }[]; muscles: { muscle: number; name: string; share: number }[]; notes: { date: string; note: string }[];
};
const PARTS_OF_DAY = [['Morning', 0, 720], ['Afternoon', 720, 1020], ['Evening', 1020, 1441]] as const;
export function liftProfile(coach: Coach, ref: string): LiftProfile | null {
	const sessions = coach.sessionsOf(ref), last = sessions.at(-1);
	if (!last) return null;
	const { today } = coach.facts, first = sessions[0].date, curve = coach.curveOf(sessions), points = coach.pointsOf(sessions), strength = coach.strengthOf(sessions), now = strength?.total ?? 0, base = strength?.base ?? 0, top = points.reduce((best, p) => p.value > (best?.value ?? 0) ? p : best, null as (typeof points)[number] | null);
	const records = new Map<number, { kg: number; date: string }>(), v = variationOf(last), whole = (kg: number) => wholeLoad(kg, base, last.assisted);
	for (const s of sessions) if (!s.timed) for (const set of work(s)) if (set.reps && (set.kg > 0 || (set.kg === 0 && bodyShare(v) > 0))) { const held = records.get(set.reps); if (!held || (s.assisted ? set.kg < held.kg : set.kg > held.kg)) records.set(set.reps, { kg: set.kg, date: s.date }); }
	const gaps = sessions.slice(1).map((s, i) => daysBetween(sessions[i].date, s.date)).filter((n) => n > 0), form = new Map(coach.form), starts = coach.startByDate;
	const bins = ([[1, 2, '1 to 2 days'], [3, 4, '3 to 4 days'], [5, 7, '5 to 7 days'], [8, 14, 'over a week']] as const).map(([from, to, label]) => { const list = points.flatMap((p, i) => { const gap = i ? daysBetween(points[i - 1].date, p.date) : 0; return gap >= from && gap <= to && i >= 2 ? [p.value / mean(points.slice(Math.max(0, i - 3), i).map((q) => q.value)) - 1] : []; }); return { label, n: list.length, gain: list.length ? mean(list) : 0 }; }).filter((b) => b.n >= 5).sort((a, b) => b.gain - a.gain);
	const cutoff = addDays(today, -56), recent = sessions.filter((s) => s.date > cutoff), rirs = recent.flatMap((s) => work(s).flatMap((set) => set.rir != null ? [set.rir] : []));
	return {
		name: last.name, catalog_key: last.catalog_key, first, last: last.date, sessions: sessions.length, sets: sessions.reduce((n, s) => n + work(s).length, 0), reps: sessions.reduce((n, s) => n + work(s).reduce((m, set) => m + (set.reps ?? 0), 0), 0), volume: Math.round(sessions.reduce((n, s) => n + s.volume, 0)),
		per_week: r1(recent.length / Math.max(1, Math.min(8, (daysBetween(first, today) + 1) / 7))), max: top ? { now: r1(now), best: r1(top.value), best_on: top.date, per_week: forecast(points, today)?.per_week ?? null, low: r1(strength?.low ?? now), high: r1(strength?.high ?? now), body: r1(base) } : null,
		records: [...records].sort((a, b) => a[0] - b[0]).filter(([reps]) => reps <= 30).map(([reps, r]) => ({ reps, ...r, expected: now > 0 && reps <= curve.reps ? r1(setLoadFrom(now * shareFor(reps, 0, curve.k), base, last.assisted)) : null })),
		curve: top ? { k: curve.k, own: curve.k !== 30, sessions: fitCurve(coach.loaded(sessions), curve.shift)?.sessions ?? 0, at_80: Math.round(curve.k * 0.25) } : null,
		rest_days: gaps.length >= 3 ? median(gaps) : null, best_rest_days: bins.length >= 2 && bins[0].gain - bins.at(-1)!.gain >= 0.008 ? bins[0].label : null,
		top_share: now > 0 && recent.length ? Math.round(100 * mean(recent.map((s) => whole(s.topKg) / now))) : null, effort: rirs.length >= 4 ? r1(mean(rirs)) : null,
		time_of_day: PARTS_OF_DAY.map(([part, from, to]) => { const own = sessions.filter((s) => { const at = s.log ? coach.startOf(s.log) : starts.get(s.date); return at != null && at >= from && at < to; }), f = own.flatMap((s) => form.has(s.date) ? [form.get(s.date)!] : []); return { part, sessions: own.length, form: f.length >= 5 ? Math.round(mean(f) * 1000) / 1000 : null }; }).filter((t) => t.sessions),
		muscles: v ? [...musclesFor(last).share].sort((a, b) => b[1] - a[1]).map(([muscle, share]) => ({ muscle, name: muscleName(muscle), share: Math.round(share * 100) / 100 })) : [], notes: sessions.filter((s) => s.note).slice(-10).reverse().map((s) => ({ date: s.date, note: s.note }))
	};
}

export type Period = {
	from: string; to: string; days: number; sessions: number; per_week: number; minutes: number; sets: number; reps: number; volume: number; records: number; effort: number | null; muscles: { muscle: number; name: string; sets: number }[];
	steps: number | null; sleep_hours: number | null; weight: number | null; discipline: number | null; on_time: number | null; cardio_minutes: number; distance_m: number;
};
export function periodOf(coach: Coach, from: string, to: string): Period {
	const { logs, days, sessions, weights, today, dayOf } = coach.facts, end = to > today ? today : to, span = Math.max(1, daysBetween(from, end) + 1), own = logs.filter((log) => isFinished(log) && log.workout_date >= from && log.workout_date <= end);
	const lifts = coach.histories.flatMap((h) => h.filter((s) => s.date >= from && s.date <= end)), sets = lifts.flatMap(work), rirs = sets.flatMap((s) => s.rir != null ? [s.rir] : []), steps = values(days, 'steps', from, end), nights = coach.nights.filter((n) => n.day >= from && n.day <= end), kg = weights.filter((w) => w.date >= from && w.date <= end), done = coach.agenda.range(from > coach.agenda.since ? from : coach.agenda.since, end).flatMap((d) => d.items).filter((i) => i.punctual);
	const moved = sessions.filter((s) => { const d = dayOf(s.started_at); return d >= from && d <= end; }), cardio = lifts.filter((s) => variationOf(s)?.record.k === 'cardio');
	return {
		from, to: end, days: span, sessions: own.length, per_week: r1(own.length / span * 7), minutes: Math.round(own.reduce((n, log) => n + (log.duration_seconds ?? 0), 0) / 60), sets: sets.length, reps: sets.reduce((n, s) => n + (s.reps ?? 0), 0), volume: Math.round(lifts.reduce((n, s) => n + s.volume, 0)),
		records: lifts.filter((s) => s.sets.some((set) => set.prs.some((p) => p !== 'reps'))).length, effort: rirs.length >= 6 ? r1(mean(rirs)) : null, muscles: [...muscleSets(logs, from, end, coach.savedRef)].map(([muscle, n]) => ({ muscle, name: muscleName(muscle), sets: r1(n / span * 7) })).sort((a, b) => b.sets - a.sets),
		steps: steps.length ? Math.round(mean(steps)) : null, sleep_hours: nights.length ? r1(mean(nights.map((n) => n.minutes)) / 60) : null, weight: kg.length ? r1(mean(kg.map((w) => w.value))) : null, discipline: end >= coach.agenda.since ? coach.disciplineOn(end).score : null,
		on_time: done.length >= 3 ? Math.round(100 * done.filter((i) => i.punctual !== 'late').length / done.length) : null, cardio_minutes: Math.round(moved.reduce((n, s) => n + (Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60_000, 0) + cardio.reduce((n, s) => n + work(s).reduce((m, set) => m + (set.seconds ?? 0), 0), 0) / 60), distance_m: Math.round(moved.reduce((n, s) => n + (s.distance_m ?? 0), 0) + cardio.reduce((n, s) => n + work(s).reduce((m, set) => m + set.distance, 0), 0))
	};
}
export type Comparison = { now: Period; before: Period; changes: { key: string; label: string; now: number; before: number; change: number | null }[]; lifts: { name: string; now: number; before: number; change: number }[] };
export function compare(coach: Coach, from: string, to: string, beforeFrom?: string, beforeTo?: string): Comparison {
	const now = periodOf(coach, from, to), start = beforeFrom ?? addDays(from, -now.days), before = periodOf(coach, start, beforeTo ?? addDays(start, now.days - 1));
	const rows: [keyof Period, string][] = [['per_week', 'Workouts a week'], ['minutes', 'Minutes trained'], ['sets', 'Sets'], ['reps', 'Reps'], ['volume', 'Volume'], ['records', 'New bests'], ['steps', 'Steps a day'], ['sleep_hours', 'Hours of sleep'], ['weight', 'Body weight'], ['discipline', 'Discipline'], ['on_time', 'Started on time, %'], ['cardio_minutes', 'Cardio minutes']];
	const best = (sessions: ExerciseSession[], p: Period) => { const curve = coach.curveOf(sessions); return Math.max(0, ...coach.loaded(sessions).filter((s) => s.date >= p.from && s.date <= p.to).flatMap((s) => work(s).map((set) => maxFrom(set.kg, set.reps ?? 0, set.rir, curve)))); };
	return {
		now, before, changes: rows.flatMap(([key, label]) => { const a = now[key] as number | null, b = before[key] as number | null; return a == null || b == null ? [] : [{ key, label, now: a, before: b, change: b ? Math.round((a / b - 1) * 1000) / 1000 : null }]; }),
		lifts: coach.histories.flatMap((h) => { const a = best(h, now), b = best(h, before); return a && b ? [{ name: h.at(-1)!.name, now: r1(a), before: r1(b), change: Math.round((a / b - 1) * 1000) / 1000 }] : []; }).sort((a, b) => b.change - a.change)
	};
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export type Habits = {
	sessions: number; per_week: number; week_streak: number; best_week_streak: number; longest_gap: number; usual_start: number | null; usual_minutes: number | null; start_spread: number | null;
	/** Workouts by weekday, Sunday first, and by hour. */ weekdays: { day: number; name: string; sessions: number; planned: number; kept: number | null }[]; hours: { hour: number; sessions: number }[]; two_a_day: number; density: number | null;
};
export function habitsOf(coach: Coach, days = 182): Habits {
	const { logs, today, weekStart, weeklyGoal } = coach.facts, from = addDays(today, -days + 1), own = logs.filter((log) => isFinished(log) && log.workout_date >= from && log.workout_date <= today), first = own[0]?.workout_date ?? today, starts = own.flatMap((log) => { const at = coach.startOf(log); return at != null ? [at] : []; }), long = own.flatMap((log) => log.duration_seconds ? [log.duration_seconds / 60] : []);
	const dates = [...new Set(own.map((log) => log.workout_date))].sort(), planned = coach.agenda.range(from > coach.agenda.since ? from : coach.agenda.since, today).flatMap((d) => d.items).filter((i) => i.planned && ['done', 'moved', 'missed', 'skipped'].includes(i.state));
	const streaks = weekStreaks(logs, today, weekStart, weeklyGoal);
	const sets = coach.histories.flatMap((h) => h.filter((s) => s.date >= from && s.date <= today)).reduce((n, s) => n + work(s).length, 0), minutes = long.reduce((a, b) => a + b, 0), middle = median(starts);
	return {
		sessions: own.length, per_week: r1(own.length / Math.max(1, (daysBetween(first, today) + 1) / 7)), week_streak: streaks.current, best_week_streak: streaks.best, longest_gap: Math.max(0, ...dates.slice(1).map((d, i) => daysBetween(dates[i], d))),
		usual_start: starts.length >= 4 ? Math.round(middle) : null, usual_minutes: long.length >= 3 ? Math.round(median(long)) : null, start_spread: starts.length >= 4 ? Math.round(median(starts.map((s) => Math.abs(s - middle)))) : null,
		weekdays: DAYS.map((name, day) => { const want = planned.filter((i) => parseDateStr(i.date)!.getDay() === day); return { day, name, sessions: own.filter((log) => parseDateStr(log.workout_date)!.getDay() === day).length, planned: want.length, kept: want.length >= 3 ? Math.round(100 * want.filter((i) => i.state === 'done').length / want.length) : null }; }),
		hours: Array.from({ length: 24 }, (_, hour) => ({ hour, sessions: starts.filter((s) => Math.floor(s / 60) === hour).length })), two_a_day: own.length - dates.length, density: minutes > 60 && sets ? r1(sets / minutes * 60) : null
	};
}

export type YearReview = { year: number; period: Period; best_month: { month: string; sessions: number } | null; months: { month: string; sessions: number; sets: number; volume: number }[]; top_lifts: { name: string; sessions: number; gain: number | null }[]; heaviest: { name: string; kg: number; reps: number; date: string } | null; longest_streak: number; early_birds: number; lines: string[] };
export function yearReview(coach: Coach, year: number): YearReview {
	const { today, logs } = coach.facts, from = `${year}-01-01`, to = `${year}-12-31` < today ? `${year}-12-31` : today, period = periodOf(coach, from, to), own = logs.filter((log) => isFinished(log) && log.workout_date >= from && log.workout_date <= to), inYear = coach.histories.map((h) => h.filter((s) => s.date >= from && s.date <= to)).filter((h) => h.length);
	const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((m) => m <= to.slice(0, 7)).map((month) => { const lifts = inYear.flatMap((h) => h.filter((s) => s.date.startsWith(month))); return { month, sessions: own.filter((log) => log.workout_date.startsWith(month)).length, sets: lifts.reduce((n, s) => n + work(s).length, 0), volume: Math.round(lifts.reduce((n, s) => n + s.volume, 0)) }; });
	const best = [...months].sort((a, b) => b.sessions - a.sessions)[0], tops = inYear.map((h) => { const p = maxPoints(coach.loaded(h), coach.curveOf(h)), q = Math.max(1, Math.floor(p.length / 4)); return { name: h.at(-1)!.name, sessions: h.length, gain: p.length >= 6 ? Math.round((median(p.slice(-q).map((x) => x.value)) / median(p.slice(0, q).map((x) => x.value)) - 1) * 1000) / 1000 : null }; }).sort((a, b) => b.sessions - a.sessions).slice(0, 8);
	const heaviest = inYear.flatMap((h) => h.filter((s) => !s.assisted && s.topKg > 0)).sort((a, b) => b.topKg - a.topKg)[0], dates = [...new Set(own.map((log) => log.workout_date))].sort(); let streak = 0, run = 0; dates.forEach((d, i) => { run = i && daysBetween(dates[i - 1], d) <= 3 ? run + 1 : 1; streak = Math.max(streak, run); });
	const gained = [...tops].filter((t) => t.gain != null).sort((a, b) => b.gain! - a.gain!)[0], early = own.filter((log) => (coach.startOf(log) ?? 999) < 480).length;
	return { year, period, best_month: best?.sessions ? { month: best.month, sessions: best.sessions } : null, months, top_lifts: tops, heaviest: heaviest ? { name: heaviest.name, kg: heaviest.topKg, reps: heaviest.topReps, date: heaviest.date } : null, longest_streak: streak, early_birds: early,
		lines: !own.length ? [] : [`${own.length} workouts and ${period.sets.toLocaleString('en')} sets in ${Math.round(period.minutes / 60)} hours.`, ...(gained && gained.gain! > 0 ? [`${gained.name} went up the most: ${Math.round(gained.gain! * 100)}%.`] : []), ...(streak >= 4 ? [`${streak} training days in a row without more than two days off.`] : []), ...(early >= 10 ? [`${early} workouts before eight in the morning.`] : [])] };
}
