/**
 * A first routine from what someone wants, how much time they have, what their gym holds and which joints to
 * spare. A sound skeleton first; then the same check that judges every routine improves it step by step.
 */
import { easyStart, learnable, resolve, search } from '$lib/catalog/engine';
import { identityOf, type Variation } from '$lib/training/library';
import { analyze, improve, type Improvement } from './analyze';
import { RULES } from './athlete';
import type { Coach } from './coach';
import { isCompound, minutesOf, newLift, type Day, type Lift, type Routine } from './routine';
import { setLoadFrom } from './estimate';
import { startingLoad } from './starting';
import { loadFor, snap } from './strength';

const D = '|equipment=dumbbell';
/** For each job in a workout, the lifts that do it best, first choice first. `p` and `m` find another where none of them fits. */
const JOBS = {
	squat: { main: true, p: 'squat', m: 10, of: ['back-squat', 'leg-press', 'front-squat', 'hack-squat', 'goblet-squat', 'bodyweight-squat'] }, hinge: { main: true, p: 'hinge', m: 11, of: ['romanian-deadlift', 'trap-bar-deadlift', `romanian-deadlift${D}`, 'hip-thrust', 'back-extension', 'glute-bridge'] }, pull_floor: { main: true, p: 'hinge', m: 8, of: ['deadlift', 'trap-bar-deadlift', `romanian-deadlift${D}`, 'hip-thrust', 'glute-bridge'] },
	press: { main: true, p: 'hpush', m: 4, of: ['bench-press', `bench-press${D}`, 'chest-press', 'push-up', 'knee-push-up'] }, incline: { main: true, p: 'hpush', m: 4, of: [`incline-bench-press${D}`, 'incline-bench-press', 'chest-press', 'push-up', 'incline-push-up'] }, overhead: { main: true, p: 'vpush', m: 2, of: ['overhead-press', `overhead-press${D}`, 'machine-shoulder-press', 'pike-push-up'] },
	row: { main: true, p: 'hpull', m: 9, of: ['seated-cable-row', 'chest-supported-row', 'bent-over-row', 'one-arm-dumbbell-row', 'machine-row', 'inverted-row'] }, pulldown: { main: true, p: 'vpull', m: 12, of: ['pull-up', 'lat-pulldown', 'chin-up'] },
	lunge: { main: false, p: 'lunge', m: 10, of: ['bulgarian-split-squat', 'reverse-lunge', 'step-up', 'split-squat'] }, leg_curl: { main: false, p: 'leg', m: 11, of: ['seated-leg-curl', 'lying-leg-curl', 'sliding-leg-curl', 'nordic-curl'] }, leg_extension: { main: false, p: 'leg', m: 10, of: ['leg-extension', 'reverse-nordic-curl'] }, calf: { main: false, p: 'calf', m: 7, of: ['standing-calf-raise', 'seated-calf-raise'] },
	side_delt: { main: false, p: 'shoulder', m: 16, of: ['lateral-raise', 'lateral-raise|equipment=cable'] }, rear_delt: { main: false, p: 'shoulder', m: 17, of: ['face-pull', 'rear-delt-fly'] }, fly: { main: false, p: 'chest', m: 4, of: ['chest-fly|equipment=cable', 'chest-fly'] }, curl: { main: false, p: 'arm', m: 1, of: ['curl', 'hammer-curl', 'curl|equipment=cable'] },
	triceps: { main: false, p: 'arm', m: 5, of: ['overhead-triceps-extension', 'triceps-pushdown', `overhead-triceps-extension${D}`, 'diamond-push-up'] }, core: { main: false, p: 'flex', m: 6, of: ['hanging-leg-raise', 'reverse-crunch', 'dead-bug', 'plank'] }
} as const;
type Job = keyof typeof JOBS;
/** Most important first: what does not fit the time comes off the end. */
const FULL: [string, Job[]][] = [['Full body A', ['squat', 'press', 'row', 'leg_curl', 'side_delt', 'core', 'curl']], ['Full body B', ['hinge', 'overhead', 'pulldown', 'lunge', 'triceps', 'calf', 'rear_delt']], ['Full body C', ['squat', 'incline', 'row', 'hinge', 'curl', 'triceps', 'core']]];
const HALVES: [string, Job[]][] = [['Upper A', ['press', 'row', 'overhead', 'pulldown', 'side_delt', 'triceps', 'curl']], ['Lower A', ['squat', 'hinge', 'leg_curl', 'calf', 'core', 'leg_extension']], ['Upper B', ['pulldown', 'incline', 'row', 'side_delt', 'curl', 'triceps', 'rear_delt']], ['Lower B', ['pull_floor', 'squat', 'lunge', 'leg_curl', 'calf', 'core']]];
const THIRDS: [string, Job[]][] = [['Push', ['press', 'overhead', 'incline', 'side_delt', 'triceps']], ['Pull', ['pulldown', 'row', 'rear_delt', 'curl', 'core']], ['Legs', ['squat', 'hinge', 'leg_curl', 'lunge', 'calf']]];
/** Weekdays from Sunday, spread so the same muscles get a day between. */
const WEEKS: Record<number, number[]> = { 1: [3], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 4, 5, 6], 6: [1, 2, 3, 4, 5, 6] };

export type Design = { routine: Routine; about: string; score: number; steps: Improvement['steps'] };
export function designRoutine(coach: Coach, want: { weekdays?: number[]; days?: number; minutes?: number; name?: string } = {}): Design {
	const { athlete, gym, weeklyGoal } = coach.facts, { level } = coach, rules = RULES[athlete.goal], days = Math.max(1, Math.min(6, Math.round(want.weekdays?.length ?? want.days ?? athlete.days_per_week ?? weeklyGoal ?? 3))), minutes = Math.max(15, want.minutes ?? athlete.minutes ?? 60), kit = gym.length ? new Set(gym) : null, beginner = level === 'beginner';
	const fits = (v: Variation) => (!kit || ((v.equipment === 'bodyweight' || kit.has(v.equipment)) && v.needs.every((need) => need === 'wall' || kit.has(need)))) && !athlete.protect.some((code) => (v.stress[code] ?? 0) >= 4);
	// The lifts named above are the ones worth learning, so a beginner gets them unless they are truly hard. Anything found by search has to be easy, and easy on the joints.
	const ready = (v: Variation) => !beginner || learnable(v), simple = (v: Variation) => !beginner || easyStart(v);
	const known = new Set(coach.histories.filter((h) => h.length >= 3).map((h) => identityOf(h.at(-1)!)));
	// Heavy goals keep the competition lifts; a lift someone already does well beats a new one.
	const pick = (job: Job, taken: Set<string>, turn: number): Variation | null => {
		const { of, p, m, main } = JOBS[job], own = of.flatMap((key, place) => { const v = resolve(key); return v && fits(v) && ready(v) && !taken.has(v.id) ? [{ v, place }] : []; });
		const ranked = own.map(({ v, place }, i) => ({ v, at: place + (beginner && v.traits.skill > 3 ? 1.5 : 0) - (known.has(identityOf({ name: v.name, catalog_key: v.key })) ? 2.5 : 0) + (athlete.goal === 'strength' || athlete.goal === 'power' ? 0 : turn && i === 0 && own.length > 1 && main ? 1.5 : 0) })).sort((a, b) => a.at - b.at)[0]?.v;
		return ranked ?? search({ muscle: m, ...(kit ? { kit } : {}) }).find((v) => v.record.p === p && fits(v) && simple(v) && !taken.has(v.id) && v.record.k === 'strength') ?? null;
	};
	const plan = days <= 3 ? FULL.slice(0, days) : days === 4 ? HALVES : days === 5 ? [...HALVES.slice(0, 2), ...THIRDS] : [...THIRDS, ...THIRDS.map(([name, jobs]) => [`${name} 2`, [jobs[1], jobs[0], ...jobs.slice(2)]] as [string, Job[]])];
	const seen = new Map<Job, number>();
	const make = ([name, jobs]: [string, Job[]], i: number): Day => {
		const taken = new Set<string>(), lifts: Lift[] = [];
		for (const job of jobs) {
			const turn = seen.get(job) ?? 0, v = pick(job, taken, turn); if (!v) continue;
			seen.set(job, turn + 1); taken.add(v.id);
			const main = JOBS[job].main && v.counts !== 'none', [low, high] = main ? rules.main : rules.side, heavy = main && lifts.length < 2, reps = heavy ? Math.max(3, Math.round(low + (high - low) * (athlete.goal === 'strength' || athlete.goal === 'power' ? 0.6 : beginner ? 0.45 : turn % 2 ? 0.6 : 0.15))) : Math.round(low + (high - low) * 0.25), body = v.equipment === 'bodyweight';
			const lift = newLift(v, { sets: beginner ? 2 + Number(heavy) : 3, rest: main ? rules.restMain : rules.restSide }); if (!lift.timed) { lift.reps = body ? Math.max(5, reps) : reps; lift.repsMax = Math.min(30, lift.reps + (body ? 8 : heavy ? 3 : 5)); }
			lifts.push(lift);
			if (minutesOf({ id: '', name, lifts }) > minutes && lifts.length > 2) { lifts.pop(); break; }
		}
		return fitDay({ id: `day:${i}`, name, lifts }, minutes);
	};
	const made = plan.map(make).filter((d) => d.lifts.length), at = want.weekdays ?? WEEKS[made.length] ?? WEEKS[3], slots = Array.from({ length: 7 }, (_, d) => at.includes(d) ? made[at.indexOf(d)]?.id ?? null : null);
	const first: Routine = { id: 'new', name: (want.name ?? { muscle: 'Build', strength: 'Strong', power: 'Power', general: 'All round', endurance: 'Support', sport: 'Athlete', maintain: 'Hold' }[athlete.goal] ?? 'Routine').slice(0, 40), weekly: true, anchor: null, slots, days: made };
	const setting = { ...coach.setting, maxes: undefined, bases: undefined, athlete: { ...athlete, minutes: want.minutes ?? athlete.minutes ?? minutes, days_per_week: made.length } }, better = improve(first, setting, 10, { fixedDays: !!want.weekdays, minutes }), best = better && better.after > better.before ? better : null, routine = best?.routine ?? first;
	const done = { ...routine, days: routine.days.map((d) => fitDay({ ...d, lifts: tidy(d.lifts).map((l) => ({ ...l, ...loadOf(coach, l, resolve(l.catalog_key ?? '')) })) }, minutes)) }, result = analyze(done, setting), longest = Math.max(0, ...done.days.map(minutesOf));
	return { routine: done, score: Math.round(result?.score ?? 0), steps: best?.steps ?? [], about: `${made.length} ${made.length === 1 ? 'day' : 'days'} a week, ${made.length <= 3 ? 'the whole body each time' : made.length === 4 ? 'upper and lower body in turn' : 'split by muscle groups, each trained about twice'}. A session takes up to about ${longest} minutes${beginner ? ', with lifts that are worth learning early' : ''}.` };
}
// Short sessions keep both main movement patterns where possible. Preserve programmed rest.
function fitDay(day: Day, minutes: number): Day {
	const lifts = day.lifts;
	while (lifts.length && minutesOf(day) > minutes) {
		const largest = lifts.reduce((a, b) => a.sets > b.sets ? a : b);
		if (largest.sets > 1) largest.sets--;
		else {
			lifts.pop();
			if (lifts.length) lifts[lifts.length - 1].linked = false;
		}
	}
	return day;
}
/** Explosive work first, then the big lifts, then the small ones, then the trunk. Pairs stay together. Rep ranges the check changed are kept sensible. */
function tidy(lifts: Lift[]): Lift[] {
	const groups: Lift[][] = []; lifts.forEach((l, i) => { if (i && lifts[i - 1].linked) groups.at(-1)!.push(l); else groups.push([l]); });
	const rank = (l: Lift) => { const v = resolve(l.catalog_key ?? ''); return !v ? 2 : v.record.k === 'power' || v.choice.style === 'explosive' ? 0 : isCompound(v) ? 1 : v.record.p === 'flex' ? 3 : 2; };
	return groups.map((g, i) => ({ g, i, at: Math.min(...g.map(rank)) })).sort((a, b) => a.at - b.at || a.i - b.i).flatMap(({ g }) => g).map((l) => {
		const v = resolve(l.catalog_key ?? ''); if (!v || l.timed || v.record.k === 'power' || v.choice.style === 'explosive') return l;
		// Only lifts on a bar are worth doing for very few reps, and not those that load a deep stretch.
		const reps = Math.max(l.reps, v.equipment === 'barbell' && isCompound(v) && v.traits.stretch < 9 ? 1 : 5), width = v.equipment === 'bodyweight' ? 8 : reps <= 6 ? 3 : 5;
		return { ...l, reps, repsMax: l.repsMax == null ? null : Math.max(reps, Math.min(l.repsMax, reps + width)) };
	});
}
/** What someone can already do on it, else a careful guess from other lifts, else left open for the first session. */
function loadOf(coach: Coach, lift: Lift, v: Variation | null): Partial<Lift> {
	if (!v || lift.timed) return {};
	const own = coach.strengthOf(coach.sessionsOf(lift)), base = coach.baseFor(v), helped = v.counts === 'assist';
	if (own && (base || !helped)) return { kg: Math.min(500, snap(setLoadFrom(loadFor(own.total, lift.repsMax ?? lift.reps, 1, coach.curveOf(coach.sessionsOf(lift)).k), base, helped), v.jump || 2.5, !helped)) };
	const guess = v.counts === 'total' || v.counts === 'hand' ? startingLoad(coach, lift, lift.reps) : null;
	return guess ? { kg: Math.min(500, guess.kg) } : {};
}
