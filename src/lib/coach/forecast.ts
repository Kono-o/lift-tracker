/** Where a lift or a body weight is heading, whether it is stuck, and why. */
import { addDays, daysBetween } from '$lib/dates';
import type { ExerciseSession } from '$lib/training/analytics';
import { median } from './activity';
import { maxFrom, STANDARD, type Curve } from './strength';
import { heldAfter } from './science';

export type Point = { date: string; value: number; baselineReset?: boolean };
/** The middle of all slopes between pairs of points: one odd day cannot tilt it. Per week. */
export function trend(points: Point[]): { slope: number; at: (date: string) => number; noise: number } | null {
	if (points.length < 3) return null;
	const x = points.map((p) => daysBetween(points[0].date, p.date) / 7), slopes: number[] = [];
	for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) if (x[j] > x[i]) slopes.push((points[j].value - points[i].value) / (x[j] - x[i]));
	if (!slopes.length) return null;
	const slope = median(slopes), base = median(points.map((p, i) => p.value - slope * x[i]));
	return { slope, at: (date) => base + slope * daysBetween(points[0].date, date) / 7, noise: median(points.map((p, i) => Math.abs(p.value - base - slope * x[i]))) * 1.48 };
}
/** Best estimated max of each session, counting reps left in reserve. */
export const maxPoints = (sessions: ExerciseSession[], curve: Curve = STANDARD): Point[] => sessions.map((s) => ({ date: s.date, value: s.assisted ? 0 : Math.max(0, ...s.sets.filter((set) => set.kind !== 'warmup').map((set) => maxFrom(set.kg, set.reps ?? 0, set.rir, curve))) })).filter((p) => p.value > 0);

export type Forecast = { now: number; per_week: number; in: { weeks: number; low: number; likely: number; high: number }[]; target: { value: number; date: string | null; by: string | null; on_time: boolean | null } | null; points: number };
/** Gains slow down as they add up, so half the current pace is assumed to be gone after about 18 weeks. */
const FADE = 26;
const gained = (slope: number, weeks: number) => slope > 0 ? slope * FADE * (1 - Math.exp(-weeks / FADE)) : slope * weeks;
export function forecast(points: Point[], today: string, target: { value: number; by: string | null } | null = null, window = 84): Forecast | null {
	const recent = points.filter((p) => p.date <= today && p.date >= addDays(today, -window)), line = trend(recent);
	if (!line || recent.length < 4 || daysBetween(recent[0].date, recent.at(-1)!.date) < 14) return null;
	const now = line.at(recent.at(-1)!.date), round = (n: number) => Math.round(n * 10) / 10;
	const down = target != null && target.value < now;
	let date: string | null = null;
	if (target) for (let w = 0; w <= 104; w++) { const value = now + gained(line.slope, w); if (down ? value <= target.value : value >= target.value) { date = addDays(today, w * 7); break; } }
	return {
		now: round(now), per_week: Math.round(line.slope * 100) / 100, points: recent.length,
		in: [4, 8, 12].map((weeks) => { const likely = now + gained(line.slope, weeks), wide = line.noise + Math.abs(line.slope) * weeks * 0.35 + now * 0.002 * weeks; return { weeks, low: round(likely - wide), likely: round(likely), high: round(likely + wide) }; }),
		target: target ? { value: target.value, date, by: target.by, on_time: target.by ? date != null && date <= target.by : null } : null
	};
}

export type Stall = { weeks: number; best: number; causes: { cause: string; fix: string }[] };
export type StallFacts = {
	/** Weekly sets for the lift's main muscle over the last month, and the useful range. */
	sets: number; low: number; high: number; muscle: string;
	perWeek: number; sleep: number | null; sleepGoal: number; weightPerWeek: number | null; bodyKg: number | null; deload: boolean;
};
/** No new best for three weeks and five sessions counts as stuck. The causes come in the order worth trying. */
export function stall(sessions: ExerciseSession[], today: string, facts: StallFacts | null = null, after = 3, curve: Curve = STANDARD): Stall | null {
	const points = maxPoints(sessions, curve).filter((p) => p.date <= today && p.date >= addDays(today, -120));
	if (points.length < 5 || daysBetween(points.at(-1)!.date, today) > 21) return null;
	const top = points.reduce((best, p) => p.value > best.value * 1.005 ? p : best);
	const since = points.filter((p) => p.date > top.date).length, weeks = Math.floor(daysBetween(top.date, today) / 7);
	const line = trend(points.slice(-6));
	if (since < 4 || weeks < after || !line || line.slope > top.value * 0.0025) return null;
	const causes: Stall['causes'] = [], recent = sessions.filter((s) => s.date > top.date), hard = recent.flatMap((s) => s.sets.filter((set) => set.kind !== 'warmup'));
	const rirs = hard.flatMap((set) => set.rir != null ? [set.rir] : []), reps = new Set(recent.map((s) => s.topReps));
	if (facts?.deload) causes.push({ cause: 'You are in or just after a deload.', fix: 'Give it two more weeks before changing anything.' });
	if (facts?.sleep != null && facts.sleep < facts.sleepGoal - 1) causes.push({ cause: `You sleep about ${Math.round(facts.sleep * 10) / 10} hours.`, fix: 'Sleeping longer may help more here than another set.' });
	if (facts?.weightPerWeek != null && facts.bodyKg && facts.weightPerWeek < -facts.bodyKg * 0.004) causes.push({ cause: 'You are losing weight.', fix: 'Holding your strength while getting lighter is progress. Keep the loads and be patient.' });
	if (facts && facts.sets < facts.low) causes.push({ cause: `About ${Math.round(facts.sets)} sets a week for your ${facts.muscle.toLowerCase()}.`, fix: `Build up to ${facts.low} over the next few weeks.` });
	if (facts && facts.sets > facts.high) causes.push({ cause: `About ${Math.round(facts.sets)} sets a week for your ${facts.muscle.toLowerCase()}, more than most people recover from.`, fix: 'Take a deload week, then come back with a third less.' });
	if (rirs.length >= 6 && rirs.reduce((sum, n) => sum + n, 0) / rirs.length > 3.2) causes.push({ cause: 'Most sets end with more than three reps left.', fix: 'Take the last set of each session to one or two reps in reserve.' });
	if (rirs.length >= 6 && rirs.filter((n) => n === 0).length / rirs.length > 0.6) causes.push({ cause: 'Almost every set goes to failure.', fix: 'Stop a rep or two short for three weeks. You will manage more good sets.' });
	if (facts && facts.perWeek < 0.8) causes.push({ cause: 'You do this lift less than once a week.', fix: 'Do it, or a close variation, twice a week.' });
	if (reps.size <= 1 && recent.length >= 4) causes.push({ cause: `Every session uses ${[...reps][0] ?? 'the same number of'} reps.`, fix: 'Alternate a heavier and a lighter day for a month.' });
	if (!causes.length) causes.push({ cause: 'Nothing obvious is missing.', fix: 'Take an easy week, then work with a close variation for four to six weeks.' });
	return { weeks, best: Math.round(top.value * 10) / 10, causes: causes.slice(0, 3) };
}

export type Comeback = { days_off: number; week: number; weeks: number; /** Share of the usual load and sets this week. */ load: number; sets: number; held: number; why: string };
/**
 * Back after a break. Regaining takes about half as long as was lost, and the first sessions make the most sore,
 * so sets come back slower than loads. Counts a break that ended a few weeks ago too.
 */
export function comeback(dates: string[], today: string, from = 21, rate = 1.5): Comeback | null {
	const days = [...new Set(dates.filter((d) => d <= today))].sort();
	if (!days.length) return null;
	let off = daysBetween(days.at(-1)!, today), back = today;
	if (off < 10) for (let i = days.length - 1; i > 0; i--) {
		if (daysBetween(days[i], today) > 56) return null;
		const gap = daysBetween(days[i - 1], days[i]);
		if (gap >= 10) { off = gap; back = days[i]; break; }
	}
	if (off < 10) return null;
	const weeks = Math.max(1, Math.min(8, Math.round(off / 14))), week = Math.floor(daysBetween(back, today) / 7) + 1;
	if (week > weeks) return null;
	const held = heldAfter(off, from, rate), p = (week - 1) / weeks, load = Math.round((Math.max(0.55, held - (off >= 21 ? 0.07 : 0.03)) * (1 - p) + p) * 20) / 20, sets = Math.round((Math.max(0.5, 0.85 - off / 200) * (1 - p) + p) * 20) / 20;
	return { days_off: off, week, weeks, load, sets, held: Math.round(held * 100) / 100, why: `${off} days off. ${held > 0.985 ? 'Almost nothing is lost, but the first sessions will make you sore.' : `Expect about ${Math.round((1 - held) * 100)}% less strength.`} ${weeks > 1 ? `About ${weeks} weeks bring it back.` : 'One lighter session is enough.'}` };
}

/** Body weight without the daily noise: water and food move it by a kilo either way. */
export function smoothWeight(points: Point[], alpha = 0.2): Point[] {
	let held: number | null = null, last = '';
	return points.map((p) => { const gap = last ? Math.max(1, daysBetween(last, p.date)) : 1; held = held == null || p.baselineReset || gap > 28 ? p.value : held + (p.value - held) * (1 - (1 - alpha) ** gap); last = p.date; return { date: p.date, value: Math.round(held * 100) / 100 }; });
}
