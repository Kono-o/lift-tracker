/**
 * How strong someone is on a lift right now, and how sure that is.
 *
 * A best set says "at least this much" and is noisy: people stop early, have bad days, mistype. So strength is
 * followed as a level that moves a little every week (a Kalman filter on the logarithm of the estimated max).
 * Sets close to failure move it most. A set below what was expected moves it less than one above, and hardly at
 * all when nobody said how hard it was. One wild value is set aside until a second one confirms it.
 */
import { addDays, daysBetween } from '$lib/dates';
import type { ExerciseSession, LoggedSet } from '$lib/training/analytics';
import { musclesFor, variationOf, type Variation } from '$lib/training/library';
import type { Point } from './forecast';
import { heldAfter } from './science';
import { maxFrom, STANDARD, type Curve } from './strength';

/** Share of the body a lift moves on top of, or instead of, a weight. Zero where the weight is everything. */
export const bodyShare = (v: Variation | null): number => v && !v.timed && v.counts !== 'total' && v.counts !== 'hand' ? (v.record.b ?? 0) / 100 : 0;
/** The bar, belt or machine setting to the whole load that is moved, and back. `base` is the part of the body in it. */
export const wholeLoad = (kg: number, base: number, assisted: boolean) => assisted ? Math.max(0, base - kg) : kg + base;
export const setLoadFrom = (whole: number, base: number, assisted: boolean) => Math.max(0, assisted ? base - whole : whole - base);

/** The same sessions with the body counted in, so a pull-up has a strength like any other lift. */
export function withBody(sessions: ExerciseSession[], bodyAt: (date: string) => number | null): ExerciseSession[] {
	const share = bodyShare(variationOf(sessions.at(-1) ?? { name: '' }));
	if (!share) return sessions;
	return sessions.map((s) => {
		const body = bodyAt(s.date);
		if (!body) return s;
		const base = share * body, next = { ...s, assisted: false, sets: s.sets.map((set) => ({ ...set, kg: wholeLoad(set.kg, base, s.assisted) })) };
		if (s.log) Object.defineProperty(next, 'log', { value: s.log, enumerable: false });
		return next;
	});
}

export type Strength = {
	/** Everything moved for one rep, body included. */ total: number; /** The part of that which is the body. */ base: number;
	/** 8 in 10 chance the truth is between these. */ low: number; high: number; /** As a share: 0.03 is three percent. */ sd: number;
	per_week: number; sessions: number; seen_on: string; /** The level after each session. */ points: Point[];
	/** Sessions that did not fit anything around them and were not believed. */ odd: string[];
};
export type EstimateRules = { curve?: Curve; after?: number; rate?: number; /** Hard sets for the same muscles before this lift that day. */ before?: (session: ExerciseSession) => number; /** Reps this person usually leaves, for sets nobody rated. */ usual?: number };

const DAY_NOISE = 0.0028 ** 2, SLOPE_NOISE = 0.00016 ** 2, SLOPE_HALF = 60, ODD = 0.3;
/** What the best set of a session says about the max, and how far it can be off. */
export function sessionMax(s: ExerciseSession, curve: Curve = STANDARD, usual = 0): { value: number; sd: number; known: boolean; set: LoggedSet } | null {
	let best: ReturnType<typeof sessionMax> = null;
	for (const set of s.sets) {
		if (set.kind === 'warmup' || !set.reps) continue;
		const rir = set.kind === 'failure' ? 0 : set.rir, known = rir != null, value = maxFrom(set.kg, set.reps, rir ?? usual, curve);
		if (value > 0 && (!best || value > best.value || (value === best.value && known && !best.known))) best = { value, known, set, sd: 0.02 + 0.0025 * (set.reps - 1) + (known ? 0.006 * Math.min(5, rir!) : 0.025) };
	}
	return best;
}
/** Hard sets the same muscles had already done that day when this lift began. Squats after leg presses look weaker than they are. */
export function setsBefore(s: ExerciseSession): number {
	const rows = s.log?.workout_snapshot?.exercises ?? [], at = rows.findIndex((row) => row.exercise_id === s.id && row.name === s.name);
	if (at < 1) return 0;
	const own = musclesFor(s).share, top = [...own].sort((a, b) => b[1] - a[1]).slice(0, 2);
	return rows.slice(0, at).reduce((sum, row) => { const share = musclesFor({ name: row.name ?? '', catalog_key: row.catalog_key }).share, sets = (row.sets ?? []).filter((set) => set.type !== 'warmup' && (set.reps_completed ?? 0) > 0).length; return sum + sets * Math.max(0, ...top.map(([id]) => share.get(id) ?? 0)); }, 0);
}
const easy = (s: ExerciseSession) => ['deload', 'taper'].includes(String((s.log?.workout_snapshot as { block?: { phase?: string } } | undefined)?.block?.phase));

export function estimate(sessions: ExerciseSession[], today: string, rules: EstimateRules = {}, base = 0): Strength | null {
	const { curve = STANDARD, after = 21, rate = 1.5, usual = 0 } = rules;
	const cutoff = addDays(today, -730);
	const rows = sessions.filter((s) => !s.assisted && !s.timed && s.date <= today && s.date > cutoff).flatMap((s) => { const m = sessionMax(s, curve, usual); return m ? [{ s, date: s.date, ...m }] : []; });
	if (!rows.length || daysBetween(rows.at(-1)!.date, today) > 400) return null;
	// The state: strength on a log scale and its daily change, with their uncertainty.
	let level = Math.log(rows[0].value), slope = 0, a = 0.06 ** 2, b = 0, c = 0.0016 ** 2, last = rows[0].date, doubt: { value: number; date: string } | null = null, since = '';
	const points: Point[] = [{ date: last, value: rows[0].value }], rejected = new Set<number>();
	/** The latest sessions, as long as every one of them was clearly below what was expected. */
	let low: { seen: number; known: boolean }[] = [];
	const pass = (days: number) => {
		if (days <= 0) return;
		// Without the lift nobody keeps improving at it, and after a few weeks strength fades.
		const run = Math.min(days, 14), keep = 0.5 ** (days / SLOPE_HALF), lost = -Math.log(heldAfter(days, after, rate));
		level += slope * run - lost; slope *= lost ? 0 : keep;
		a += 2 * run * b + run * run * c + DAY_NOISE * days + (lost * 0.6) ** 2; b = (b + run * c) * keep; c = c * keep * keep + SLOPE_NOISE * days;
	};
	const learn = (seen: number, sd: number) => {
		const off = seen - level, s = a + sd * sd, k = a / s, q = b / s;
		level += k * off; slope = Math.max(-0.003, Math.min(0.006, slope + q * off)); c -= q * b; b *= 1 - k; a *= 1 - k;
	};
	rows.forEach((row, i) => {
		if (!i) return;
		const prior = [level, slope, a, b, c];
		pass(daysBetween(last, row.date));
		const seen = Math.log(row.value), off = seen - level;
		if (Math.abs(off) > Math.max(ODD, 4 * Math.sqrt(a + row.sd ** 2)) || (Math.abs(off) > ODD && doubt)) {
			// Believed once a second session agrees. Until then it is a typo, a borrowed phone or a different machine.
			if (doubt && Math.abs(doubt.value - seen) < 0.12) { level = (doubt.value + seen) / 2; since = doubt.date; slope = 0; a = 0.05 ** 2; b = 0; doubt = null; rejected.delete(i - 1); last = row.date; low = []; points.push({ date: row.date, value: Math.exp(level) }); }
			else { doubt = { value: seen, date: row.date }; rejected.add(i); [level, slope, a, b, c] = prior; }
			return;
		}
		doubt = null; last = row.date;
		if (off < 0 && !row.known && easy(row.s)) return;
		low = off < -0.07 ? [...low.slice(-4), { seen, known: row.known }] : [];
		const run = low.slice(-(low.every((r) => r.known) ? 3 : 5)), values = run.map((r) => r.seen);
		// Several in a row that agree with each other are no longer bad days: an illness, a diet, another machine.
		if (run.length >= (low.every((r) => r.known) ? 3 : 5) && Math.max(...values) - Math.min(...values) < 0.1) { level = values.reduce((sum, n) => sum + n, 0) / values.length; slope = 0; a = 0.03 ** 2; b = 0; low = []; since = row.date; points.push({ date: row.date, value: Math.exp(level) }); return; }
		const late = Math.min(0.03, 0.004 * (rules.before?.(row.s) ?? 0));
		learn(seen, off >= 0 ? row.sd : row.sd + late + Math.abs(off) * (row.known ? 0.25 : 0.9) + (row.known ? 0 : 0.02));
		points.push({ date: row.date, value: Math.exp(level) });
	});
	const quiet = daysBetween(last, today), fair = rows.filter((_, i) => !rejected.has(i));
	if (quiet > 400) return null;
	pass(quiet);
	const held = heldAfter(quiet, after, rate), recent = fair.filter((r) => daysBetween(r.date, last) <= 42 && r.date >= since);
	// Whatever was really on the bar lately is a floor. And nobody is much stronger than anything they have shown.
	const floor = Math.max(0, ...recent.map((r) => r.set.kg)) * held, roof = Math.max(floor, ...fair.filter((r) => daysBetween(r.date, last) <= 70 && r.date >= since).map((r) => r.value)) * 1.05 * held;
	const total = Math.min(roof, Math.max(floor, Math.exp(level))), sd = Math.sqrt(a + 0.012 ** 2);
	return { total, base, low: Math.max(floor, total * Math.exp(-1.28 * sd)), high: total * Math.exp(1.28 * sd), sd: Math.round(sd * 1000) / 1000, per_week: total * slope * 7, sessions: fair.length, seen_on: last, points, odd: [...rejected].map((i) => rows[i].date) };
}
