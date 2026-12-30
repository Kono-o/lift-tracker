/**
 * What only this person's own log can tell: how reps and load trade on each lift, how well they judge effort,
 * and what goes with their good and bad days. Every answer needs enough data and says how much it had.
 */
import type { WorkoutHistory } from '$lib/db';
import { addDays, daysBetween } from '$lib/dates';
import { isFinished, muscleSets, restsOf, type ExerciseSession, type LoggedSet } from '$lib/training/analytics';
import type { ExerciseRef } from '$lib/training/library';
import { mean, median, spread, type ActivityDay, type ActivitySession } from './activity';
import { maxPoints } from './forecast';
import { cycleDays, markFor, MARKS, type MarkKey } from './marks';
import { freshness, loadOf, type CheckIn, type RecoveryFacts } from './recovery';
import type { Night } from './sleep';
import { maxFrom, STANDARD, type Curve } from './strength';
import { TAGS } from './tuning';

const hard = (set: LoggedSet) => set.kind === 'failure' || (set.kind === 'working' && set.rir != null && set.rir <= 2);
/**
 * Fits the rep curve of one lift from pairs of hard sets with different reps, done within three weeks of each
 * other. The middle answer wins and is pulled toward the standard until many sessions agree. Null with too few.
 */
export function fitCurve(sessions: ExerciseSession[], shift = 0): { k: number; sessions: number } | null {
	const sets = sessions.filter((s) => !s.assisted && !s.timed).flatMap((s) => s.sets.filter((set) => set.kind !== 'warmup').slice(0, 2).filter((set) => hard(set) && set.kg > 0 && (set.reps ?? 0) >= 1 && set.reps! <= 20).map((set) => ({ date: s.date, kg: set.kg, reps: set.reps! + (set.rir ? Math.max(0, set.rir + shift) : 0) }))).sort((a, b) => a.date.localeCompare(b.date));
	const slopes: number[] = [], used = new Set<string>();
	for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
		const [a, b] = [sets[i], sets[j]];
		if (daysBetween(a.date, b.date) > 21) break;
		if (Math.abs(a.reps - b.reps) < 3 || (a.kg - b.kg) * (b.reps - a.reps) <= 0) continue;
		const slope = (a.kg - b.kg) / (b.kg * b.reps - a.kg * a.reps);
		// Off the scale means one of the two was not a hard set.
		if (slope > 1 / 90 && slope < 1 / 14) { slopes.push(slope); used.add(a.date); used.add(b.date); }
	}
	if (used.size < 5 || slopes.length < 6) return null;
	const n = used.size, own = (median(slopes) * n + 8 / 30) / (n + 8);
	return { k: Math.round(Math.max(18, Math.min(65, 1 / own)) * 10) / 10, sessions: n };
}

/** Reps someone still had when they said they had `rir`. Above zero: more in the tank than they think. */
export function judgeEffort(histories: ExerciseSession[][]): { off: number; n: number } | null {
	const off: number[] = [];
	for (const sessions of histories) {
		const limits = sessions.flatMap((s) => { const set = s.sets.find((x) => x.kind !== 'warmup' && (x.kind === 'failure' || x.rir === 0) && x.kg > 0); return set && s.sets.filter((x) => x.kind !== 'warmup')[0] === set ? [{ date: s.date, kg: set.kg, reps: set.reps ?? 0 }] : []; });
		for (const s of sessions) {
			const set = s.sets.filter((x) => x.kind !== 'warmup')[0];
			if (!set?.rir || set.kind !== 'working') continue;
			const limit = limits.filter((l) => l.kg === set.kg && Math.abs(daysBetween(l.date, s.date)) <= 14 && l.date !== s.date).sort((a, b) => Math.abs(daysBetween(a.date, s.date)) - Math.abs(daysBetween(b.date, s.date)))[0];
			if (limit) off.push(limit.reps - (set.reps ?? 0) - set.rir);
		}
	}
	return off.length >= 6 ? { off: Math.round(median(off) * 10) / 10, n: off.length } : null;
}
export const curveFor = (sessions: ExerciseSession[], how: { personal: boolean; reps: number; shift: number }): Curve => ({ k: (how.personal && fitCurve(sessions, how.shift)?.k) || STANDARD.k, shift: how.shift, reps: how.reps });

/** Where a straight line through the sessions around it puts a day, so steady progress does not pass for a good day after a longer rest. */
function expected(near: { date: string; value: number }[], date: string): number {
	const x = near.map((q) => daysBetween(date, q.date)), y = near.map((q) => q.value), mx = mean(x), my = mean(y), dx = x.reduce((sum, n) => sum + (n - mx) ** 2, 0);
	return dx ? my - mx * x.reduce((sum, n, i) => sum + (n - mx) * (y[i] - my), 0) / dx : my;
}
/** How strong each training day was next to the days around it, across all lifts done. 0.02 is two percent better than usual. */
export function formByDay(histories: ExerciseSession[][], curveOf: (sessions: ExerciseSession[]) => Curve = () => STANDARD): Map<string, number> {
	const by = new Map<string, number[]>();
	for (const sessions of histories) {
		const points = maxPoints(sessions, curveOf(sessions));
		points.forEach((p, i) => { const near = points.slice(Math.max(0, i - 3), i + 4).filter((q) => q !== p); if (near.length >= 4) by.set(p.date, [...(by.get(p.date) ?? []), Math.max(-0.2, Math.min(0.2, p.value / expected(near, p.date) - 1))]); });
	}
	return new Map([...by].map(([date, list]) => [date, mean(list)]));
}

const ranks = (list: number[]) => { const order = list.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]), out = new Array<number>(list.length); for (let i = 0; i < order.length;) { let j = i; while (j < order.length && order[j][0] === order[i][0]) j++; for (let k = i; k < j; k++) out[order[k][1]] = (i + j - 1) / 2; i = j; } return out; };
/** Rank correlation: only asks whether more of one goes with more of the other, so odd values cannot carry it. */
export function spearman(a: number[], b: number[]): number {
	const x = ranks(a), y = ranks(b), mx = mean(x), my = mean(y); let top = 0, dx = 0, dy = 0;
	for (let i = 0; i < x.length; i++) { top += (x[i] - mx) * (y[i] - my); dx += (x[i] - mx) ** 2; dy += (y[i] - my) ** 2; }
	return dx && dy ? top / Math.sqrt(dx * dy) : 0;
}
/** Chance of a value this far out if there were nothing to find. */
const chance = (z: number) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2); return Math.min(1, 2 * d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))))); };

export type Driver = { key: string; label: string; /** Difference in strength between the better and the worse side, as a share. */ effect: number; better: string; n: number; p: number; sure: boolean; /** Where the lower and the upper third of this person's own values begin, and whether more is better. Null for yes-or-no things. */ cuts: [number, number] | null; up: boolean };
export type DriverFacts = { sessions?: ActivitySession[]; dayOf?: (time: string) => string; histories: ExerciseSession[][]; logs: WorkoutHistory[]; days: ActivityDay[]; checkIns: CheckIn[]; nights: Night[]; startOf: (log: WorkoutHistory) => number | null; curveOf?: (sessions: ExerciseSession[]) => Curve; sleepGoal: number; /** The day being asked about, and when training is planned on it. */ today?: string; start?: number | null };
const LABELS: Record<string, [string, string, string]> = {
	sleep: ['Sleep the night before', 'more sleep', 'less sleep'], debt: ['Sleep over the last three nights', 'rested', 'short nights'], bed: ['Bedtime', 'later nights', 'earlier nights'], late: ['Screen time before bed', 'more screen time', 'less screen time'], steps: ['Steps the day before', 'more steps', 'fewer steps'],
	energy: ['Energy', 'more energy', 'less energy'], stress: ['Stress', 'more stress', 'less stress'], soreness: ['Soreness', 'more soreness', 'less soreness'], gap: ['Days since the last workout', 'more rest days', 'fewer rest days'], hour: ['Time of day', 'later in the day', 'earlier in the day'],
	pulse: ['Resting pulse', 'a higher pulse in the morning', 'a lower pulse in the morning'], hrv: ['Heart rate variability', 'higher variability', 'lower variability'], load: ['Training in the three days before', 'more training just before', 'less training just before'], cardio: ['Cardio the day before', 'cardio the day before', 'no cardio the day before'],
	wakings: ['Wakings at night', 'more wakings', 'fewer wakings'], screen: ['Screen time the day before', 'more screen time', 'less screen time'], floors: ['Stairs the day before', 'more stairs', 'fewer stairs']
};
const PHASES_OF_CYCLE = [['cycle:early', 'First week of the cycle', 1, 7], ['cycle:middle', 'Second week of the cycle', 8, 14], ['cycle:late', 'After the middle of the cycle', 15, 42]] as const;
type Reader = (date: string) => number | null | undefined;
/** Everything that could matter for a day, by name. The same readers find what matters and look at today. */
export function signalsOf(facts: DriverFacts): { read: Record<string, Reader>; has: Record<string, { label: string; known: (date: string) => boolean; is: (date: string) => boolean }> } {
	const { days, checkIns, nights, startOf, sleepGoal } = facts;
	const day = new Map(days.map((d) => [d.day, d])), said = new Map(checkIns.map((c) => [c.day, c])), night = new Map(nights.map((n) => [n.day, n])), starts = new Map([...facts.logs].reverse().filter(isFinished).map((log) => [log.workout_date, startOf(log)]));
	const strain = new Map<string, number>(); for (const log of facts.logs) if (isFinished(log)) strain.set(log.workout_date, (strain.get(log.workout_date) ?? 0) + loadOf(log).strain);
	const moved = new Map<string, number>(); for (const s of facts.sessions ?? []) if (!/^(walk|strength|yoga)/.test(s.kind)) { const d = facts.dayOf?.(s.started_at) ?? s.started_at.slice(0, 10); moved.set(d, (moved.get(d) ?? 0) + (Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60_000); }
	const trained = [...new Set(facts.logs.filter(isFinished).map((log) => log.workout_date))].sort();
	const read: Record<string, Reader> = {
		sleep: (d) => night.get(d)?.minutes, debt: (d) => { const own = [0, 1, 2].flatMap((i) => { const n = night.get(addDays(d, -i)); return n ? [n.minutes - sleepGoal * 60] : []; }); return own.length === 3 ? mean(own) : null; }, bed: (d) => night.get(d)?.from, late: (d) => day.get(d)?.phone?.late, steps: (d) => day.get(addDays(d, -1))?.steps,
		energy: (d) => said.get(d)?.energy, stress: (d) => said.get(d)?.stress, soreness: (d) => said.get(d)?.soreness, gap: (d) => { const last = trained.filter((t) => t < d).at(-1), g = last ? daysBetween(last, d) : null; return g != null && g <= 7 ? g : null; }, hour: (d) => starts.get(d) ?? (d === facts.today ? facts.start : null),
		pulse: (d) => day.get(d)?.resting_hr, hrv: (d) => day.get(d)?.hrv_ms, wakings: (d) => { const n = night.get(d); return n && n.kind !== 'typed' ? n.wakings : null; }, screen: (d) => day.get(addDays(d, -1))?.phone?.screen, floors: (d) => day.get(addDays(d, -1))?.floors,
		load: (d) => { let sum = 0; for (let i = 1; i <= 3; i++) sum += strain.get(addDays(d, -i)) ?? 0; return sum; }, cardio: moved.size >= 5 ? (d) => moved.get(addDays(d, -1)) ?? 0 : () => null
	};
	for (const key of Object.keys(MARKS) as MarkKey[]) read[`mark:${key}`] = (d) => markFor(said, key, d);
	const cycle = cycleDays(checkIns);
	return { read, has: Object.fromEntries([
		...Object.entries(TAGS).filter(([tag]) => tag !== 'period').map(([tag, label]) => [`tag:${tag}`, { label, known: (d: string) => said.has(d), is: (d: string) => !!said.get(d)?.tags.includes(tag) }]),
		// Only ever this person's own pattern. Studies find too little that holds for everyone.
		...PHASES_OF_CYCLE.map(([key, label, from, to]) => [key, { label, known: (d: string) => cycle(d) != null, is: (d: string) => { const n = cycle(d); return n != null && n >= from && n <= to; } }])
	]) };
}
/**
 * What goes with strong and weak days. Many things are tried at once, so each one has to beat a bar that
 * rises with the number tried. It shows what goes together, which is not proof of what causes it.
 */
export function findDrivers(facts: DriverFacts): Driver[] {
	const form = formByDay(facts.histories, facts.curveOf), dates = [...form.keys()].sort();
	if (dates.length < 14) return [];
	const { read, has } = signalsOf(facts);
	const out: Driver[] = [];
	for (const [key, get] of Object.entries(read)) {
		const rows = dates.flatMap((d) => { const x = get(d); return x == null ? [] : [{ x, y: form.get(d)! }]; });
		if (rows.length < 14 || new Set(rows.map((r) => r.x)).size < 2) continue;
		const rho = spearman(rows.map((r) => r.x), rows.map((r) => r.y)), sorted = [...rows].sort((a, b) => a.x - b.x), third = Math.floor(rows.length / 3), effect = mean(sorted.slice(-third).map((r) => r.y)) - mean(sorted.slice(0, third).map((r) => r.y));
		if (!effect) continue;
		const mark = key.startsWith('mark:') ? MARKS[key.slice(5) as MarkKey] : null, words = mark ? [mark.label, mark.more, mark.less] : LABELS[key];
		out.push({ key, label: words[0], effect: Math.round(Math.abs(effect) * 1000) / 1000, better: words[effect > 0 ? 1 : 2], up: effect > 0, cuts: [sorted[third - 1].x, sorted[sorted.length - third].x], n: rows.length, p: chance(rho * Math.sqrt((rows.length - 2) / Math.max(0.01, 1 - rho * rho))), sure: false });
	}
	const groups: [string, string, string[], (date: string) => boolean][] = Object.entries(has).map(([key, h]) => [key, h.label, dates.filter(h.known), h.is]);
	for (const [key, label, seen, is] of groups) {
		const yes = seen.filter(is).map((d) => form.get(d)!), no = seen.filter((d) => !is(d)).map((d) => form.get(d)!);
		if (yes.length < 5 || no.length < 8) continue;
		const effect = mean(yes) - mean(no), error = Math.sqrt(spread(yes) ** 2 / yes.length + spread(no) ** 2 / no.length) || 0.001;
		out.push({ key, label, effect: Math.round(Math.abs(effect) * 1000) / 1000, better: key.startsWith('cycle') ? effect > 0 ? 'then' : 'at other times' : effect > 0 ? 'with it' : 'without it', up: effect > 0, cuts: null, n: yes.length + no.length, p: chance(effect / error), sure: false });
	}
	// Benjamini-Hochberg: at most about one in ten of the ones marked sure is a fluke.
	out.sort((a, b) => a.p - b.p); let last = -1; out.forEach((d, i) => { if (d.p <= 0.1 * (i + 1) / out.length) last = i; });
	return out.map((d, i) => ({ ...d, p: Math.round(d.p * 1000) / 1000, sure: i <= last && d.effect >= 0.01 })).sort((a, b) => Number(b.sure) - Number(a.sure) || a.p - b.p);
}

/**
 * What today's values say about today's strength, from what has gone with strong and weak days before. Few days
 * count for less, and things that come together (a short night and low energy) are not added up twice.
 */
export function driverEffect(drivers: Driver[], today: (key: string) => number | boolean | null | undefined): { change: number; why: string; keys: string[] } | null {
	const said = drivers.filter((d) => d.sure).flatMap((d) => {
		const now = today(d.key); if (now == null) return [];
		const side = typeof now === 'boolean' ? (now ? 1 : 0) : d.cuts && d.cuts[0] < d.cuts[1] ? (now >= d.cuts[1] ? 1 : now <= d.cuts[0] ? -1 : 0) : 0;
		return side ? [{ d, change: side * (d.up ? 1 : -1) * d.effect / (typeof now === 'boolean' ? 1 : 2) * d.n / (d.n + 25) }] : [];
	}).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
	if (!said.length) return null;
	const change = said.reduce((sum, x, i) => sum + x.change * 0.4 ** i, 0), top = said[0];
	return Math.abs(change) < 0.005 ? null : { change: Math.round(change * 1000) / 1000, keys: said.map((x) => x.d.key), why: `${top.d.label}: on days like today you lift about ${Math.max(1, Math.round(Math.abs(top.change) * 100))}% ${top.change > 0 ? 'more' : 'less'}.` };
}

export type DropOff = {
	/** Share of strength lost from one hard set to the next. */ per_set: number; n: number;
	/** The same after short and long rests. Null until there are enough of both. */ short: number | null; long: number | null; /** Seconds from which more rest changed little. */ enough: number | null; rests: number;
};
/** How fast someone fades from set to set, and what resting longer does about it. */
export function dropOff(histories: ExerciseSession[][], curveOf: (sessions: ExerciseSession[]) => Curve = () => STANDARD): DropOff {
	const pairs: { drop: number; rest: number | null }[] = [];
	for (const sessions of histories) {
		const curve = curveOf(sessions);
		for (const s of sessions.slice(-40)) {
			if (s.timed || s.assisted) continue;
			const sets = s.sets.filter((set) => set.kind !== 'warmup'), rests = restsOf(s);
			for (let i = 1; i < sets.length; i++) {
				const [a, b] = [sets[i - 1], sets[i]], hard = (x: LoggedSet) => x.kind === 'failure' || (x.kind === 'working' && x.rir != null && x.rir <= 4);
				if (!hard(a) || !hard(b)) continue;
				const from = maxFrom(a.kg, a.reps ?? 0, a.kind === 'failure' ? 0 : a.rir, curve), to = maxFrom(b.kg, b.reps ?? 0, b.kind === 'failure' ? 0 : b.rir, curve);
				if (from > 0 && to > 0) pairs.push({ drop: Math.max(-0.05, Math.min(0.2, 1 - to / from)), rest: rests[i] });
			}
		}
	}
	const own = pairs.map((p) => p.drop), timed = pairs.filter((p) => p.rest != null) as { drop: number; rest: number }[], usual = 0.025, near = (from: number, to: number) => { const list = timed.filter((p) => p.rest >= from && p.rest < to).map((p) => p.drop); return list.length >= 8 ? mean(list) : null; };
	const bins = [60, 90, 120, 150, 180, 240].map((from, i, all) => ({ from, drop: near(from, all[i + 1] ?? 901) })).filter((b) => b.drop != null), best = Math.min(...bins.map((b) => b.drop!));
	return {
		per_set: Math.round((mean(own) * own.length + usual * 20) / (own.length + 20) * 1000) / 1000, n: own.length, rests: timed.length, short: near(15, 90), long: near(150, 901),
		// The shortest rest that is within half a percent of the best one.
		enough: bins.length >= 3 ? bins.find((b) => b.drop! <= best + 0.005)!.from : null
	};
}
/** Reps usually left in reserve, for the sets nobody rated. Zero until enough were. */
export function usualReserve(histories: ExerciseSession[][]): number {
	const own = histories.flatMap((h) => h.slice(-20).flatMap((s) => s.sets.filter((set) => set.kind === 'working' && set.rir != null).map((set) => set.rir!)));
	return own.length >= 20 ? Math.min(3, median(own)) : 0;
}

/** Weights for the readiness signals: more for those that told this person's good days from bad ones, less for those that did not. */
export function trustIn(days: { form: number; parts: { key: string; score: number }[] }[]): Record<string, number> {
	const out: Record<string, number> = {};
	for (const key of new Set(days.flatMap((d) => d.parts.map((p) => p.key)))) {
		const rows = days.flatMap((d) => { const p = d.parts.find((x) => x.key === key); return p ? [[p.score, d.form]] : []; });
		if (rows.length < 20 || new Set(rows.map((r) => r[0])).size < 4) continue;
		const rho = spearman(rows.map((r) => r[0]), rows.map((r) => r[1]));
		// Typical agreement is about 0.1. With thirty days, half of what was seen is believed.
		out[key] = Math.round(Math.max(0.5, Math.min(1.8, 1 + (rho - 0.1) * 2.5 * rows.length / (rows.length + 30))) * 100) / 100;
	}
	return out;
}

export type Response = { muscle: number; months: { sets: number; gain: number }[]; best: { low: number; high: number } | null; n: number };
/** Four-week stretches of training: weekly sets for a muscle against what its lifts gained. Needs half a year. */
export function volumeResponse(muscle: number, histories: ExerciseSession[][], logs: WorkoutHistory[], today: string, saved: (id: string) => Partial<ExerciseRef> | null | undefined, main: (sessions: ExerciseSession[]) => number | null, curveOf: (sessions: ExerciseSession[]) => Curve = () => STANDARD): Response {
	const own = histories.filter((h) => main(h) === muscle).map((h) => maxPoints(h, curveOf(h))), months: Response['months'] = [];
	for (let i = 0; i < 26; i++) {
		const to = addDays(today, -28 * i), from = addDays(to, -27), after = addDays(to, 28);
		const gains = own.flatMap((p) => { const a = p.filter((x) => x.date >= from && x.date <= to), b = p.filter((x) => x.date > to && x.date <= after); return a.length >= 2 && b.length >= 2 ? [median(b.map((x) => x.value)) / median(a.map((x) => x.value)) - 1] : []; });
		if (gains.length) months.push({ sets: Math.round((muscleSets(logs, from, to, saved).get(muscle) ?? 0) / 4 * 10) / 10, gain: Math.round(mean(gains) * 1000) / 1000 });
	}
	months.reverse();
	let best: Response['best'] = null;
	if (months.length >= 6) { const top = [...months].sort((a, b) => b.gain - a.gain).slice(0, Math.ceil(months.length / 3)).map((m) => m.sets), rest = months.map((m) => m.sets); if (Math.abs(spearman(rest, months.map((m) => m.gain))) >= 0.45 && Math.max(...rest) - Math.min(...rest) >= 3) best = { low: Math.floor(Math.min(...top)), high: Math.ceil(Math.max(...top)) }; }
	return { muscle, months, best, n: months.length };
}

/** How fast this body gets over training, from sore muscles named in check-ins against what the model expected. 1 is normal. */
export function recoverySpeed(logs: WorkoutHistory[], checkIns: CheckIn[], today: string, facts: RecoveryFacts = {}): { speed: number; n: number; /** Single muscles that differ from the rest, next to the overall speed. */ muscles: Map<number, number> } {
	let slow = 0, fast = 0, n = 0;
	const each = new Map<number, [slow: number, fast: number, n: number]>();
	for (const c of checkIns.filter((x) => x.day <= today && x.day > addDays(today, -120) && Object.keys(x.sore).length)) {
		const model = new Map(freshness(logs.filter((log) => log.workout_date < c.day && log.workout_date >= addDays(c.day, -56)), c.day, null, 1, 75, { others: facts.others?.filter((o) => o.date < c.day), startOf: facts.startOf, now: 8 * 60 }).map((f) => [f.muscle, f]));
		for (const [id, felt] of Object.entries(c.sore)) { const m = model.get(Number(id)); if (!m || m.sets_7d < 2) continue; n++; const own = each.get(Number(id)) ?? [0, 0, 0]; own[2]++; if (felt >= 3 && m.fresh >= 80) { slow++; own[0]++; } else if (felt <= 1 && m.fresh < 65) { fast++; own[1]++; } each.set(Number(id), own); }
	}
	const all = n >= 6 ? Math.round(Math.max(0.7, Math.min(1.4, 1 + 0.6 * (fast - slow) / (n + 6))) * 100) / 100 : 1, lean = n ? (fast - slow) / n : 0;
	const muscles = new Map([...each].filter(([, [, , k]]) => k >= 5).map(([id, [s, f, k]]) => [id, Math.round(Math.max(0.75, Math.min(1.3, 1 + 0.5 * ((f - s) / k - lean) * k / (k + 6))) * 100) / 100]));
	return { speed: all, n, muscles };
}
