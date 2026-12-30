/** Training load, how recovered each muscle is, and whether today is a day to push. */
import type { WorkoutHistory } from '$lib/db';
import { addDays, daysBetween } from '$lib/dates';
import { MUSCLES } from '$lib/catalog/vocab';
import { exerciseSession, isFinished, type LoggedSet } from '$lib/training/analytics';
import { muscleName, musclesFor, variationOf } from '$lib/training/library';
import { mean, median, spread, values, type ActivityDay, type ActivitySession } from './activity';
import { sleepCost } from './science';
import { nightsOf, summarizeSleep } from './sleep';
import { shareOf, type Day } from './routine';
import { readAthlete, type Athlete } from './athlete';
import type { MarkKey } from './marks';

export type CheckIn = { day: string; sleep_hours: number | null; sleep_quality: number | null; energy: number | null; stress: number | null; soreness: number | null; sore: Record<string, number>; pain: Record<string, number>; note: string | null; tags: string[]; /** Minutes from this day's midnight. */ bed: number | null; wake: number | null; /** Small daily numbers, see `marks.ts`. */ marks?: Partial<Record<MarkKey, number>> };

/** How much a set takes out of you next to one stopped two reps short of failure. */
export const effortOf = (set: Pick<LoggedSet, 'kind' | 'rir'>): number =>
	set.kind === 'warmup' ? 0 : set.kind === 'failure' ? 1.3 : set.kind === 'drop' ? 0.7 : set.rir == null ? 1 : [1.3, 1.1, 1, 0.9, 0.8][set.rir] ?? 0.6;

export type DayLoad = { date: string; strain: number; sets: number; muscles: Map<number, number>; /** When it was over, in minutes after that day's midnight. */ end?: number | null };
const loads = new WeakMap<WorkoutHistory, DayLoad>();
/** What a workout took out of someone. Logs never change in place, so each is worked out once. */
export function loadOf(log: WorkoutHistory): DayLoad {
	const held = loads.get(log);
	if (held) return held;
	const out: DayLoad = { date: log.workout_date, strain: 0, sets: 0, muscles: new Map() };
	let rated = 0;
	for (const row of log.workout_snapshot?.exercises ?? []) {
		const session = exerciseSession(row, log.workout_date), ref = { name: row.name ?? '', catalog_key: row.catalog_key };
		const v = variationOf(ref), hard = session.sets.reduce((sum, set) => sum + effortOf(set), 0);
		if (!hard) continue;
		// Cardio counts by the clock: half an hour is about as tiring as four hard sets.
		const amount = v?.record.k === 'cardio' ? session.sets.reduce((sum, set) => sum + (set.seconds ?? 0), 0) / 450 : hard;
		out.strain += amount * (v?.traits.fatigue ?? 4) / 5;
		out.sets += session.sets.filter((set) => set.kind !== 'warmup').length;
		rated += session.sets.filter((set) => set.kind !== 'warmup' && (set.rir != null || set.kind === 'failure')).length;
		for (const [id, share] of musclesFor(ref).share) out.muscles.set(id, (out.muscles.get(id) ?? 0) + amount * share);
	}
	// How hard the whole session felt says something the sets do not, and more so when they were never rated.
	if (log.effort) { const by = 1 + (log.effort - 7) * (rated > out.sets / 2 ? 0.035 : 0.07); out.strain *= by; for (const [id, n] of out.muscles) out.muscles.set(id, n * by); }
	loads.set(log, out);
	return out;
}

/** Half an hour of something, in hard sets for each muscle, and how tiring it is as a whole. */
const MOVES: Record<string, [strain: number, muscles: Record<number, number>]> = {
	walking: [0.6, { 7: 0.3, 15: 0.4 }], hiking: [2, { 10: 1, 8: 1, 7: 1.2, 15: 1.2 }], running: [3.5, { 10: 1.8, 11: 1.6, 8: 1.4, 7: 2.4, 15: 2.8, 24: 1 }], cycling: [2.6, { 10: 2.4, 8: 1.2, 7: 0.8 }], swimming: [2.8, { 12: 1.8, 2: 1, 5: 0.8, 9: 0.8 }], rowing: [3.2, { 12: 1.8, 9: 1.8, 10: 1.4, 8: 1.4, 21: 1.2 }],
	elliptical: [2, { 10: 1.2, 8: 1 }], stairs: [3, { 10: 2.2, 8: 2.2, 7: 1.6 }], intervals: [4, { 10: 1.8, 8: 1.6, 11: 1, 7: 1.4 }], climbing: [3.2, { 19: 3, 12: 2.6, 1: 1.8, 13: 1.8, 9: 1 }], martial_arts: [3.4, { 2: 1.2, 7: 1.4, 14: 1.4, 10: 1.2 }], boxing: [3.4, { 2: 2, 7: 1.6, 14: 1.4, 5: 1 }],
	football: [3.4, { 7: 2, 10: 1.8, 11: 2, 20: 1.4 }], basketball: [3.4, { 7: 2.4, 10: 2, 11: 1.4 }], tennis: [2.8, { 7: 1.6, 10: 1.4, 19: 1.4, 18: 1 }], table_tennis: [1, { 19: 0.4 }], yoga: [0.8, { 25: 0.6 }], strength: [4, { 4: 1.2, 12: 1.2, 10: 1.2, 8: 1.2, 9: 1, 5: 0.8, 1: 0.8 }], other: [1.6, {}]
};
const ALIAS: Record<string, string> = { bike: 'cycling', biking: 'cycling', ride: 'cycling', hiit: 'intervals', soccer: 'football', weights: 'strength', gym: 'strength' };
const moveKind = (kind: string) => { const plain = ALIAS[kind.toLowerCase()] ?? kind.toLowerCase(); return Object.keys(MOVES).find((key) => plain === key || (plain.length >= 3 && key.startsWith(plain.slice(0, 3)))) ?? 'other'; };
/** Load from outside the gym: runs, rides and games, and days with far more walking than usual. What the log already holds is left out. */
export function otherLoads(input: { logs: WorkoutHistory[]; sessions: ActivitySession[]; days: ActivityDay[]; dayOf: (time: string) => string; minuteOf: (time: string) => number; startOf: (log: WorkoutHistory) => number | null }): DayLoad[] {
	const out: DayLoad[] = [], walked = new Map<string, number>(), done = new Map<string, WorkoutHistory[]>();
	for (const log of input.logs) if (isFinished(log)) done.set(log.workout_date, [...(done.get(log.workout_date) ?? []), log]);
	for (const s of input.sessions) {
		const date = input.dayOf(s.started_at), from = input.minuteOf(s.started_at), minutes = (Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60_000, kind = moveKind(s.kind), end = from + minutes;
		if (!(minutes >= 5 && minutes <= 720)) continue;
		if (kind === 'walking' || kind === 'running' || kind === 'hiking') walked.set(date, (walked.get(date) ?? 0) + (s.steps ?? minutes * (kind === 'running' ? 160 : 110)));
		const twin = (done.get(date) ?? []).some((log) => { const at = input.startOf(log); return at == null ? kind === 'strength' : from < at + (log.duration_seconds ?? 3600) / 60 && end > at; });
		if (twin) continue;
		const [strain, muscles] = MOVES[kind], halves = minutes / 30;
		out.push({ date, sets: 0, end, strain: strain * halves, muscles: new Map(Object.entries(muscles).map(([id, n]) => [Number(id), n * halves])) });
	}
	const known = input.days.filter((d) => d.steps != null).map((d) => d.steps!), usual = known.length >= 10 ? median(known) : null;
	if (usual) for (const d of input.days) { const more = (d.steps ?? 0) - (walked.get(d.day) ?? 0) - Math.max(usual * 1.6, usual + 4000); if (more > 0) { const n = Math.min(4, more / 4000); out.push({ date: d.day, sets: 0, end: 21 * 60, strain: n, muscles: new Map([[7, n], [15, n], [10, n * 0.4], [8, n * 0.4]]) }); } }
	return out;
}

export type LoadPoint = {
	date: string; strain: number; acute: number; chronic: number; /** This week next to the last four. */ ratio: number | null;
	/** How unusual this week is for you: 0 is normal, 2 is a week you hardly ever have. */
	unusual: number | null;
	/** Foster's monotony: daily average over daily spread. Above 2, every day is the same and nothing is easy. */
	monotony: number | null;
};
/**
 * Daily strain with its average over the last 7 and the last 28 days. Whole weeks, so a rest day in an
 * ordinary week changes nothing. The ratio needs three weeks to mean anything, and it only describes: it is
 * known not to predict injury. `unusual` compares with the person's own weeks and is what the advice uses.
 */
export function loadSeries(logs: WorkoutHistory[], today: string, days = 90, others: DayLoad[] = []): LoadPoint[] {
	const by = new Map<string, number>();
	for (const log of logs) if (isFinished(log) && log.workout_date <= today) by.set(log.workout_date, (by.get(log.workout_date) ?? 0) + loadOf(log).strain);
	if (!by.size) return [];
	// Runs and long walks add to days, but the series starts with the first workout.
	const begin = [...by.keys()].sort()[0];
	for (const o of others) if (o.date >= begin && o.date <= today) by.set(o.date, (by.get(o.date) ?? 0) + o.strain);
	const first = [...by.keys()].sort()[0], from = first > addDays(today, -days + 1) ? first : addDays(today, -days + 1), out: LoadPoint[] = [];
	const over = (date: string, span: number) => { let sum = 0; for (let i = 0; i < span; i++) sum += by.get(addDays(date, -i)) ?? 0; return sum / span; };
	const habit = (end: string, known: number, now: number) => {
		const week = Array.from({ length: 7 }, (_, i) => by.get(addDays(end, -i)) ?? 0), flat = spread(week);
		// The weeks before this one, up to three months of them.
		const past = Array.from({ length: Math.min(12, Math.floor((known - 7) / 7)) }, (_, i) => over(addDays(end, -7 * (i + 1)), 7)).filter((n) => n > 0);
		return { unusual: past.length >= 4 ? Math.round((now - mean(past)) / Math.max(spread(past), mean(past) * 0.12) * 10) / 10 : null, monotony: mean(week) > 0.3 && flat > 0 ? Math.round(mean(week) / flat * 10) / 10 : null };
	};
	for (let date = from; date <= today; date = addDays(date, 1)) {
		// Today only counts once it has a workout. Until then it would look like a missed one.
		const end = date === today && !by.has(date) ? addDays(date, -1) : date, known = daysBetween(first, end) + 1;
		const a = over(end, 7), c = known > 0 ? over(end, Math.min(28, Math.max(7, known))) : 0;
		out.push({ date, strain: Math.round((by.get(date) ?? 0) * 10) / 10, acute: Math.round(a * 100) / 100, chronic: Math.round(c * 100) / 100, ratio: known >= 21 && c > 0.3 ? Math.round(a / c * 100) / 100 : null, ...habit(end, known, a) });
	}
	return out;
}

/** Hours for half the fatigue to fade. Large muscles, and those a hinge punishes, take longest. */
const HALF: Record<number, number> = { 10: 30, 11: 34, 8: 30, 21: 36, 4: 28, 12: 26, 9: 24, 20: 28 };
export type Freshness = { muscle: number; fresh: number; ready_in_days: number; ready_in_hours: number; last: string | null; sets_7d: number };
/** What makes the answer exact: the time it is asked for, when workouts ended, and what else happened. */
export type RecoveryFacts = { now?: number; startOf?: (log: WorkoutHistory) => number | null; /** Own speed for single muscles. */ speeds?: Map<number, number>; others?: DayLoad[] };
/**
 * 100 is fully recovered. From about 75 a muscle is ready for hard work again. Counts hours, not days, when the times
 * are known. Work a muscle is not used to costs more: the first session after a pause, or far more sets than usual.
 */
export function freshness(logs: WorkoutHistory[], today: string, checkIn: CheckIn | null = null, speed = 1, readyFrom = 75, facts: RecoveryFacts = {}): Freshness[] {
	const { now, startOf, speeds, others = [] } = facts, left = new Map<number, number>(), last = new Map<number, string>(), week = new Map<number, number>(), usual = new Map<number, number[]>(), pace = (id: number) => (HALF[id] ?? 20) / (speeds?.get(id) ?? speed);
	const near: DayLoad[] = others.filter((o) => { const age = daysBetween(o.date, today); return age >= 0 && age <= 10; });
	let older = 0;
	for (const log of logs) {
		const age = daysBetween(log.workout_date, today);
		if (!isFinished(log) || age < 0 || age > 56) continue;
		const load = loadOf(log);
		if (age > 10) { older++; for (const [id, n] of load.muscles) if (n >= 1) usual.set(id, [...(usual.get(id) ?? []), n]); continue; }
		const start = startOf?.(log) ?? null;
		near.push({ ...load, end: start == null ? null : start + Math.min(240, (log.duration_seconds ?? 3600) / 60) });
	}
	const strange = (id: number, amount: number) => { if (older < 8 || amount < 2) return 1; const own = usual.get(id); if (!own) return 1.5; return 1 + Math.min(0.5, Math.max(0, amount / mean(own) - 1.5) * 0.25); };
	const seen = new Set<number>();
	for (const load of near.sort((a, b) => a.date.localeCompare(b.date))) {
		const age = daysBetween(load.date, today), hours = Math.max(0, age * 24 + (now != null && load.end != null ? (now - load.end) / 60 : 0));
		for (const [id, amount] of load.muscles) {
			// Only the first time in a while is a shock. A second session days later is protected.
			const by = seen.has(id) ? 1 : strange(id, amount); if (amount >= 2) seen.add(id);
			left.set(id, (left.get(id) ?? 0) + amount * by * 0.5 ** (hours / pace(id)));
			if (load.sets && age < 7) week.set(id, (week.get(id) ?? 0) + amount);
			if (load.sets && amount >= 1 && load.date > (last.get(id) ?? '')) last.set(id, load.date);
		}
	}
	return Object.keys(MUSCLES).map(Number).map((id) => {
		// What someone feels counts for more than what the model guesses, in both directions.
		const felt = checkIn?.sore[id], model = left.get(id) ?? 0, load = felt == null ? model : felt <= 1 ? model * 0.7 : Math.max(model, [0, 0, 2, 4.5, 8][felt - 1] ?? 0);
		const fresh = Math.round(100 * Math.exp(-load / 9)), enough = -9 * Math.log(readyFrom / 100), hours = load <= enough ? 0 : Math.log2(load / enough) * pace(id);
		return { muscle: id, fresh, ready_in_days: Math.ceil(hours / 24), ready_in_hours: Math.ceil(hours), last: last.get(id) ?? null, sets_7d: Math.round((week.get(id) ?? 0) * 10) / 10 };
	});
}

export type ReadinessKey = 'load' | 'muscles' | 'sleep' | 'feeling' | 'heart' | 'variability' | 'health';
export type ReadinessPart = { key: ReadinessKey; score: number; weight: number; why: string };
export type Readiness = { score: number; state: 'push' | 'normal' | 'ease' | 'rest'; certain: boolean; parts: ReadinessPart[]; title: string; advice: string; /** Bends today's plan. */ sets: number; rir: number; avoid: number[]; /** Strength to expect today against normal, as a share. */ expect: { change: number; why: string } | null };
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
/**
 * Whether to push, hold or back off today. Only uses what there is: each signal is compared with the
 * person's own normal, and one without data is left out instead of guessed.
 */
export function readiness(input: { logs: WorkoutHistory[]; days: ActivityDay[]; checkIn: CheckIn | null; athlete?: Athlete; today: string; planned?: Day | null; speed?: number; /** All of them, for the nights typed in before today. */ checkIns?: CheckIn[]; recovery?: RecoveryFacts; /** How much each signal has said about this person's own good and bad days. 1 is as usual. */ trust?: Partial<Record<ReadinessKey, number>>; /** A change in strength this person's own data predicts for today. */ own?: { change: number; why: string; sleep: boolean } | null }): Readiness {
	const { logs, days, checkIn, today, planned, speed = 1, recovery = {} } = input, athlete = input.athlete ?? readAthlete({}), { tuning } = athlete, parts: ReadinessPart[] = [];
	const load = loadSeries(logs.filter((log) => log.workout_date < today), addDays(today, -1), 1, recovery.others)[0];
	if (load?.unusual != null) parts.push({ key: 'load', weight: tuning.r_load, score: clamp(88 - Math.max(0, load.unusual) * 18 + Math.min(12, Math.max(0, -load.unusual) * 6)), why: load.unusual >= 1.5 ? 'The last seven days were harder than most of your weeks.' : load.unusual <= -1.2 ? 'You have trained less than usual lately, so you are rested.' : 'Your recent training matches what you are used to.' });
	const fresh = freshness(logs.filter((log) => log.workout_date < today), today, checkIn, speed, tuning.ready_from, { ...recovery, others: recovery.others?.filter((o) => o.date < today) }), by = new Map(fresh.map((f) => [f.muscle, f.fresh]));
	const used = new Map<number, number>();
	for (const lift of planned?.lifts ?? []) for (const [id, share] of shareOf(lift)) if (share >= 0.5) used.set(id, (used.get(id) ?? 0) + lift.sets * share);
	const avoid = [...used].filter(([id, n]) => n >= 2 && (by.get(id) ?? 100) < tuning.ready_from - 20).map(([id]) => id);
	if (used.size) {
		const total = [...used.values()].reduce((sum, n) => sum + n, 0), score = [...used].reduce((sum, [id, n]) => sum + n * (by.get(id) ?? 100), 0) / total;
		parts.push({ key: 'muscles', weight: tuning.r_muscles, score: clamp((score - 30) * 1.45), why: avoid.length ? `${avoid.map((id) => muscleName(id)).slice(0, 3).join(', ')} ${avoid.length > 1 ? 'have' : 'has'} not recovered yet.` : 'The muscles in today’s workout have recovered.' });
	}
	const nights = nightsOf(days, input.checkIns ?? (checkIn ? [checkIn] : []), athlete), sleep = summarizeSleep(nights, athlete, today), night = nights.find((n) => n.day === today) ?? null, slept = night?.minutes ?? null, goal = sleep.need;
	if (slept != null || checkIn?.sleep_quality) {
		// One short night costs a little, a row of them more. A guessed night counts less than a known one.
		const length = slept != null ? clamp(100 - Math.max(0, goal - 15 - slept) * 0.4 - Math.min(25, sleep.debt / 24)) : null, quality = checkIn?.sleep_quality ? checkIn.sleep_quality * 22 - 10 : null;
		const score = length != null && quality != null ? length * 0.65 + quality * 0.35 : length ?? quality!;
		parts.push({ key: 'sleep', weight: Math.round(tuning.r_sleep * (night?.sure ?? 1)), score: clamp(score), why: slept != null ? `${Math.floor(slept / 60)} h ${Math.round(slept % 60)} min of sleep${slept < goal - 45 ? ', less than you need' : sleep.debt > 300 ? ', but short nights are still adding up' : ''}${night?.kind === 'guess' ? ' (worked out from your phone)' : ''}.` : score >= 60 ? 'You slept well.' : 'You slept badly.' });
	}
	else if (sleep.debt > 120 && nights.filter((n) => n.day < today && daysBetween(n.day, today) <= 5).length >= 3) {
		// Nothing known about last night, but a row of short ones does not vanish because of that.
		parts.push({ key: 'sleep', weight: Math.round(tuning.r_sleep * 0.7), score: clamp(100 - sleep.debt / 7), why: `Last night is not known, but you are about ${Math.round(sleep.debt / 60)} hours short from the nights before.` });
	}
	const felt = [checkIn?.energy, checkIn?.stress && 6 - checkIn.stress, checkIn?.soreness && 6 - checkIn.soreness, checkIn?.marks?.motivation, checkIn?.marks?.mood].filter((n): n is number => !!n);
	if (felt.length) parts.push({ key: 'feeling', weight: tuning.r_feeling, score: clamp((mean(felt) - 1) * 25), why: mean(felt) >= 3.5 ? 'You feel good.' : mean(felt) >= 2.5 ? 'You feel average.' : 'You feel run down.' });
	// Today counts double next to the two mornings before it: one reading can be off by several beats.
	const mornings = [0, 0, 1, 2].flatMap((i) => { const n = days.find((d) => d.day === addDays(today, -i))?.resting_hr; return n != null ? [n] : []; }), pulse = days.some((d) => d.day === today && d.resting_hr != null) ? mean(mornings) : null, usual = values(days, 'resting_hr', addDays(today, -42), addDays(today, -1));
	const heart = pulse != null && usual.length >= 10 ? { now: pulse, base: mean(usual), off: (pulse - mean(usual)) / Math.max(spread(usual), mean(usual) * 0.03) } : null;
	// One morning says little: the last week on a log scale against the weeks before it.
	const recent = values(days, 'hrv_ms', addDays(today, -6), today).map(Math.log), normal = values(days, 'hrv_ms', addDays(today, -48), addDays(today, -7)).map(Math.log);
	const vary = recent.length >= 3 && normal.length >= 10 ? { off: (mean(recent) - mean(normal)) / Math.max(spread(normal), 0.05) * 1.6 } : null;
	if (heart) parts.push({ key: 'heart', weight: tuning.r_heart, score: clamp(85 - Math.max(-0.5, heart.off) * 22), why: heart.off > 1.2 ? `Resting pulse is ${Math.round(heart.now - heart.base)} above your normal.` : 'Resting pulse is normal.' });
	if (vary) parts.push({ key: 'variability', weight: tuning.r_variability, score: clamp(85 + Math.min(0.5, vary.off) * 22), why: vary.off < -1 ? 'Heart rate variability has been below your normal this week.' : 'Heart rate variability is normal.' });
	for (let i = parts.length - 1; i >= 0; i--) if (!parts[i].weight) parts.splice(i, 1);
	const weight = parts.reduce((sum, p) => sum + p.weight, 0), ill = !!checkIn?.tags.includes('ill');
	// Signals that have told this person's good days from bad ones before count for more.
	if (input.trust) for (const p of parts) p.weight = Math.round(p.weight * (input.trust[p.key] ?? 1) * 10) / 10;
	const total = parts.reduce((sum, p) => sum + p.weight, 0);
	if (ill) parts.unshift({ key: 'health', weight: 100, score: 15, why: 'You marked yourself as ill.' });
	let score = total ? parts.reduce((sum, p) => sum + (p.key === 'health' ? 0 : p.score * p.weight), 0) / total : 75;
	// One very bad signal should not be averaged away.
	const worst = Math.min(100, ...parts.map((p) => p.score)); if (worst < 30) score = Math.min(score, worst + 30);
	const hurts = Object.values(checkIn?.pain ?? {}).some((n) => n >= 4);
	score = Math.round(ill ? Math.min(score, tuning.rest_below - 1) : hurts ? Math.min(score, 45) : score);
	const state = score >= tuning.push_from ? 'push' : score >= tuning.ease_below ? 'normal' : score >= tuning.rest_below ? 'ease' : 'rest';
	const text = {
		push: ['Good day to push', 'Go for a record or an extra set if the warm-up feels light.'], normal: ['Train as planned', 'Nothing speaks against the plan.'],
		ease: ['Take it a bit easier', 'Drop about a third of the sets and stop a rep or two earlier. You keep the habit and most of the effect.'], rest: ['Rest or keep it light', 'A walk or easy technique work will do more for you today than hard sets.']
	}[state];
	const { own = null } = input, cost = slept != null && !own?.sleep ? sleepCost(slept, goal) : 0, expect = own ? { change: Math.max(-0.08, Math.min(0.05, own.change + cost)), why: own.why } : cost < 0 ? { change: cost, why: `After ${Math.floor(slept! / 60)} h ${Math.round(slept! % 60)} min, most people lift about ${Math.max(1, Math.round(-cost * 100))}% less.` } : null;
	return { expect, score, state, certain: ill || weight >= 50, parts, title: text[0], advice: ill ? 'Rest until you feel well. A few days off cost no strength, and training through it drags it out.' : hurts ? 'Something hurts. Leave out lifts that load it, and see a professional if it stays.' : text[1], sets: state === 'ease' ? 0.67 : state === 'rest' ? 0.4 : 1, rir: state === 'ease' ? 1 : state === 'rest' ? 3 : 0, avoid };
}
