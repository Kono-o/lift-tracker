/**
 * Between sets: how strong today really is, what to load next, how long to rest, and when a lift is done.
 * It starts from what is known about the lift and lets every set of the day correct it.
 */
import type { LoggedSet } from '$lib/training/analytics';
import type { Goal } from './athlete';
import { setLoadFrom, wholeLoad, type Strength } from './estimate';
import type { DropOff } from './learn';
import type { Lift } from './routine';
import { maxFrom, repsToBeat, rirAt, shareFor, snap, type Curve } from './strength';

export type LiveInput = {
	lift: Lift; /** Sets done so far today, warm-ups included. */ done: LoggedSet[]; rir: number | null; strength: Strength | null; curve: Curve; drop: DropOff; base: number; assisted: boolean; step: number; goal: Goal;
	/** Change in strength expected today, as a share. */ expect: number; /** Best whole max ever seen, for records. */ best: number; /** Seconds rested before the last set. */ rested: number | null; push: boolean; /** Writes a load in the reader's unit. */ load?: (kg: number) => string;
};
export type LiveAdvice = {
	/** Null when there is nothing to go on yet. */ kg: number | null; reps: number; rir: number | null; rest_seconds: number; change: 'up' | 'down' | 'same'; set: number; of: number;
	/** This lift has given what it can today. */ stop: boolean; /** Another set would still pay. */ extra: boolean; title: string; why: string;
	/** Today against normal, as a share. */ today: number | null; /** What would make the next set a best. */ record: { kg: number; reps: number } | null;
};
export function liveSet(input: LiveInput): LiveAdvice {
	const { lift, strength, curve, drop, base, assisted, step, goal, expect, best, load = (kg) => `${kg} kg` } = input, work = input.done.filter((s) => s.kind !== 'warmup' && (s.reps || s.seconds)), last = work.at(-1), aim = lift.repsMax ?? lift.reps, rir = input.rir ?? 2;
	const whole = (kg: number) => wholeLoad(kg, base, assisted), fade = -Math.log(1 - Math.max(0, drop.per_set)), k = curve.k;
	// Rest first: it is the same question whatever the load is.
	const heavy = lift.reps <= 6 && !lift.timed, floor = goal === 'strength' || goal === 'power' ? (heavy ? 180 : 120) : heavy ? 150 : 90, learned = drop.enough && drop.rests >= 40 ? Math.max(60, drop.enough) : null;
	let rest = lift.rest || learned || floor;
	const out = (change: LiveAdvice['change'], kg: number | null, reps: number, title: string, why: string, more: Partial<LiveAdvice> = {}): LiveAdvice => ({ kg, reps, rir: lift.timed ? null : rir, rest_seconds: Math.round(rest / 15) * 15, change, set: work.length + 1, of: lift.sets, stop: false, extra: false, title, why, today: null, record: null, ...more });
	if (lift.timed || !lift.reps) return out('same', lift.kg, 0, work.length >= lift.sets ? 'Done with this one' : 'Same again', 'Match the last set, or hold a little longer.', { stop: work.length >= lift.sets });

	const planned = last ? last.kg : lift.kg;
	if (assisted && (!(base > 0) || (planned != null && planned >= base))) {
		return out('same', null, lift.reps, 'Check assistance', 'Check body weight and the machine setting before changing assistance.', { stop: work.length >= lift.sets });
	}
	if (last?.kind === 'drop' || lift.reps > curve.reps || (last?.reps ?? 0) > curve.reps) {
		return out('same', last?.kind === 'drop' ? lift.kg : planned, lift.reps, work.length >= lift.sets ? 'Done with this one' : 'Follow the plan',
			'Keep the planned target. This set cannot reliably predict a new working load.', { stop: work.length >= lift.sets });
	}

	// What the day looks like: known strength, bent by sleep and the like, then corrected by each set.
	let level = strength ? Math.log(strength.total * (1 + expect)) : null, unsure = strength ? strength.sd ** 2 + 0.025 ** 2 : 1, first: number | null = null, now = 0;
	work.forEach((set, i) => {
		if (set.kind === 'drop' || (set.reps ?? 0) > curve.reps) return;
		const short = (set.reps ?? 0) < lift.reps, spare = set.kind === 'failure' || (set.rir == null && short) ? 0 : set.rir, seen = maxFrom(whole(set.kg), Math.min(set.reps ?? 0, curve.reps), spare == null ? 0 : Math.min(spare, Math.max(0, curve.reps - (set.reps ?? 0))), curve);
		if (!seen) return;
		const fresh = Math.log(seen) + i * fade;
		first ??= fresh; now = seen;
		if (level == null) { level = fresh; unsure = 0.04 ** 2; return; }
		// Nobody said how hard it was and the reps were made: that proves a minimum, nothing more.
		if (spare == null && fresh < level) return;
		const sd = spare == null ? 0.05 : 0.025 + 0.004 * spare, gain = unsure / (unsure + sd * sd);
		level += gain * (fresh - level); unsure *= 1 - gain;
	});
	const today = level != null && strength ? Math.exp(level) / strength.total - 1 : null, change = today == null ? null : Math.round(today * 1000) / 1000;
	if (work.length >= lift.sets && (level == null || planned == null))
		return out('same', planned, lift.reps, 'Done with this one', 'All sets done.', { stop: true });
	if (level == null || planned == null) return out('same', planned, lift.reps, planned == null ? 'Find your load' : 'Start here', planned == null ? 'Work up in small steps until a set leaves two or three reps.' : 'After the first set the app knows how today feels.');
	const cap = Math.exp(level) * Math.exp(-fade * work.length), spare = rirAt(cap, whole(planned), lift.reps, k) ?? rir;

	// Rest longer when the last set cost more than sets usually cost you.
	const lost = first != null && last ? 1 - Math.exp(Math.log(now) - first) : 0, before = work.length >= 2 && first != null ? lost / (work.length - 1) : 0;
	let hint = '';
	if (last && (last.kind === 'failure' || last.rir === 0)) rest += 30;
	if (last && work.length >= 2 && before > drop.per_set + 0.025) { rest += 45; hint = input.rested != null && input.rested < 120 ? ` You rested ${input.rested} seconds before the last set. Take longer.` : ' Rest a little longer.'; }

	const limit = goal === 'strength' || goal === 'power' || goal === 'sport' ? 0.12 : 0.18, known = last && (last.rir != null || last.kind === 'failure' || (last.reps ?? 0) < lift.reps), tired = work.length >= Math.max(2, Math.ceil(lift.sets / 2)) && !!known && lost > limit;
	if (work.length >= lift.sets) {
		const loose = work.filter((s) => s.rir != null).map((s) => s.rir!), easy = loose.length === work.length && loose.reduce((a, b) => a + b, 0) / loose.length >= rir + 1.5;
		const extra = work.length === lift.sets && input.push && easy && lost < 0.06
			&& work.every((s) => s.kind === 'working' && (s.reps ?? 0) >= aim && (s.reps ?? 0) <= curve.reps && s.rir! > rir);
		return out('same', planned, lift.reps, extra ? 'One more is worth it' : 'Done with this one', extra ? 'Every set left more than planned and you are well rested today.' : easy ? 'All sets done, with reps to spare. Next time goes up.' : 'All sets done.', { stop: !extra, extra, today: change });
	}
	if (tired) return out('same', planned, lift.reps, 'Enough for today', `You have lost about ${Math.round(lost * 100)}% since the first set. More sets now add tiredness and little else.`, { stop: true, today: change });

	const want = cap * shareFor(lift.reps, rir, k), body = !assisted && want < base;
	if (body) { const fit = Math.max(1, Math.floor(k * (cap / base - 1)) - rir); return out(planned > 0 ? 'down' : 'same', 0, Math.min(Math.max(fit, 1), aim), planned > 0 ? 'Take the weight off' : 'Body weight is enough', `About ${fit} ${fit === 1 ? 'rep leaves' : 'reps leave'} ${rir} in reserve.${hint}`, { today: change }); }
	const kg = snap(setLoadFrom(want, base, assisted), step), at = whole(planned) || 1, off = whole(kg) / at - 1, enough = Math.max(0.02, step / at * 0.75);
	// Never a jump of more than a tenth from one set to the next, however good it felt.
	const capped = Math.abs(off) > 0.1 ? snap(setLoadFrom(whole(planned) * (off > 0 ? 1.1 : 0.9), base, assisted), step, !assisted && off > 0) : kg;
	// Far more left than planned: one small step is cheap to try, even where the long record says the load is right.
	const small = snap(setLoadFrom(at, base, assisted) + (assisted ? -step : step), step), loose = last?.rir != null && last.rir >= rir + 3 && small >= 0 && (rirAt(cap, whole(small), lift.reps, k) ?? -1) >= 0;
	// A set that went as planned is not answered with less weight, unless the next one would miss its reps.
	const made = last != null && (last.reps ?? 0) >= lift.reps, held = made && last.rir != null && last.rir >= rir - 1;
	const direction = (off > enough && spare > rir + 1) || loose ? 'up' : off < -enough && (spare < (held ? 0 : rir - 1) || (last != null && !made)) ? 'down' : 'same';
	// Rounding a machine setting (or trying one extra plate) can exceed the cap or reverse the direction.
	const candidate = direction === 'up' && loose && off <= enough ? small : capped;
	const delta = whole(candidate) / at - 1;
	const go = last?.kind !== 'failure' && last?.rir !== 0 && direction === 'up' && delta > 0 && delta <= 0.100001 ? 'up'
		: direction === 'down' && delta < 0 && delta >= -0.100001 ? 'down' : 'same';
	const next = go === 'same' ? planned : candidate, moved = whole(next);
	// Reps that would beat every estimate so far, if they are within reach.
	const need = repsToBeat(best, moved, curve), reach = Math.floor(k * (cap / moved - 1)), record = need >= 1 && need <= Math.min(curve.reps, reach + 1) && need <= aim + 2 ? { kg: next, reps: need } : null;
	const feel = change != null && Math.abs(change) >= 0.025 && work.length ? ` You are about ${Math.round(Math.abs(change) * 100)}% ${change > 0 ? 'stronger' : 'weaker'} than usual today.` : '';
	return go === 'up' ? out('up', next, lift.reps, assisted ? `Take less help: ${load(next)}` : `Go up to ${load(next)}`, `At this load you would have about ${Math.max(0, Math.round(loose ? Math.max(spare, last!.rir! - 1) : spare))} reps left instead of ${rir}.${feel}`, { today: change, record })
		: go === 'down' ? out('down', next, lift.reps, assisted ? `Take more help: ${load(next)}` : `Down to ${load(next)}`, `The next set would come up short of ${lift.reps} reps with ${rir} left.${feel}${hint}`, { today: change, record })
			: out('same', next, lift.reps, 'Same again', `${!last ? 'This matches your recent strength.' : !made ? 'A little short of the reps. Take the full rest and try it again.' : last.rir == null ? 'You made the reps.' : last.rir >= rir + 2 ? 'That left more than planned. Do it once more. If it stays this easy, add weight.' : last.rir < rir ? 'A little harder than planned, and still fine.' : 'On target.'}${feel}${hint}`, { today: change, record });
}
