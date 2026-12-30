import { planNudges } from './nudges';
import { describe, expect, it } from 'vitest';
import type { Exercise, WorkoutHistory } from '$lib/db';
import { addDays } from '$lib/dates';
import { resolve } from '$lib/catalog/engine';
import { emptyDetail } from '$lib/workout/detail';
import { readAthlete, type Goal } from './athlete';
import { buildBlock } from './block';
import { Coach, type Facts } from './coach';
import { asks } from './guide';
import { readMeasures } from './body';
import { isCompound, minutesOf, newLift, variant, type Routine } from './routine';
import type { CheckIn } from './recovery';
import { live, tipFor } from './session';
import { startingLoad } from './starting';

const TODAY = '2027-03-03'; // A Wednesday.
type Set = { kg: number; reps: number; rir?: number | null; at?: number };
type Row = { key: string; sets: Set[]; target?: [number, number, number?]; pain?: { level: number; joint?: string } };
const rows = (key: string, kg: number, reps: number, n: number, rir: number | null = 2, rest = 180): Row => ({ key, sets: Array.from({ length: n }, (_, i) => ({ kg, reps, rir, at: i * rest })), target: [n, reps] });
const log = (date: string, list: Row[], extra: Partial<WorkoutHistory> = {}): WorkoutHistory => ({
	user_id: 'u', workout_date: date, template_id: 'a', template_name_snapshot: 'Day', workout_status: 0, is_skipped: false, duration_seconds: 3600, is_perfect_day: false, performance_snapshot: {}, created_at: `${date}T17:30:00`,
	workout_snapshot: { exercises: list.map((r) => ({ exercise_id: r.key, name: resolve(r.key)!.name, catalog_key: r.key, exercise_type: 'reps', target_sets: r.target?.[0] ?? r.sets.length, target_reps: r.target?.[1] ?? r.sets[0].reps, target_reps_max: r.target?.[2] ?? null, weight_before: r.sets[0].kg, pain: r.pain, sets: r.sets.map((s, i) => ({ set_number: i + 1, reps_completed: s.reps, seconds_completed: null, weight: s.kg, rir: s.rir ?? null, at: s.at, is_pr: false })) })) }, ...extra
} as unknown as WorkoutHistory);
const back = (n: number) => addDays(TODAY, -n);
const slot = (key: string, sets: number, reps: number, kg: number | null) => newLift(resolve(key)!, { id: key, sets, reps, kg });
const routine: Routine = { id: 'r', name: 'R', weekly: true, anchor: null, slots: [null, 'a', null, 'a', null, 'a', null], days: [{ id: 'a', name: 'Main day', lifts: [slot('back-squat', 4, 5, 120), slot('bench-press', 3, 5, 80), slot('pull-up', 3, 5, 20)] }] };
const facts = ({ goals, ...rest }: Partial<Facts> & { goals?: Record<string, unknown> } = {}): Facts => ({ today: TODAY, logs: [], athlete: readAthlete({ goal: 'strength', ...goals }), age: 30, sex: 'male', weekStart: 1, weeklyGoal: 3, gym: [], routine, block: null, days: [], sessions: [], checkIns: [], weights: [{ date: back(60), value: 80 }, { date: back(1), value: 80 }], plans: [], heightCm: 180, now: 600, alarm: null, dayOf: (t) => t.slice(0, 10), minuteOf: (t) => Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16)), load: (kg) => `${Math.round(kg * 10) / 10} kg`, ...rest });
const said = (day: string, change: Partial<CheckIn>): CheckIn => ({ day, sleep_hours: null, sleep_quality: null, energy: null, stress: null, soreness: null, sore: {}, pain: {}, note: null, tags: [], bed: null, wake: null, ...change });
/** Ten weeks, three days a week. Squat and pull-up climb, the bench stands. */
const steady = Array.from({ length: 30 }, (_, i) => log(back(70 - Math.floor(i / 3) * 7 - [0, 2, 4][i % 3]), [rows('back-squat', 100 + Math.floor(i / 3) * 2, 5, 4), rows('bench-press', 80, 5, 3), rows('pull-up', 10 + Math.floor(i / 3), 5, 3)])).sort((a, b) => a.workout_date.localeCompare(b.workout_date));
const lift = (id: string) => routine.days[0].lifts.find((l) => l.id === id)!;
const clean = (value: unknown) => expect(JSON.stringify(value)).not.toMatch(/undefined|NaN|Infinity/);

describe('strength', () => {
	it('counts the body in pull-ups and knows nothing without a weigh-in', () => {
		const c = new Coach(facts({ logs: steady })), own = c.strengthOf(c.sessionsOf('pull-up'))!; expect(own.total).toBeGreaterThan(108); expect(own.total).toBeLessThan(130);
		const blind = new Coach(facts({ logs: steady, weights: [] })); expect(blind.strengthOf(blind.sessionsOf('pull-up'))).toBeNull(); expect(blind.strengthOf(blind.sessionsOf('back-squat'))).not.toBeNull();
	});
	it('plans the belt, not the body', () => {
		const block = buildBlock({ athlete: readAthlete({ goal: 'strength' }), level: 'intermediate', weeks: 8, starts_on: '2027-03-01', routine_id: 'r' }), c = new Coach(facts({ logs: steady, block })), kg = c.planOn(TODAY)!.targets.find((t) => t.lift.id === 'pull-up')!.lift.kg!;
		expect(kg).toBeGreaterThan(0); expect(kg).toBeLessThan(35);
	});
	it('shrugs off one mistyped set', () => {
		const typo = log(back(1), [{ key: 'bench-press', sets: [{ kg: 800, reps: 5, rir: 2 }] }]), c = new Coach(facts({ logs: [...steady, typo] })), calm = new Coach(facts({ logs: steady }));
		expect(c.maxOf('bench-press') / calm.maxOf('bench-press')).toBeLessThan(1.1);
	});
});

describe('between sets', () => {
	const c = new Coach(facts({ logs: steady })), done = (...sets: [number, number, number | null][]) => sets.map(([kg, reps, rir], index) => ({ index, kind: 'working' as const, kg, reps, rir, seconds: null, distance: 0, prs: [], at: index * 200 }));
	const next = (...sets: [number, number, number | null][]) => live(c, lift('bench-press'), done(...sets), { rir: 2 })!;
	it('follows how the day goes', () => {
		expect(next([80, 5, 2])).toMatchObject({ change: 'same', set: 2, of: 3, stop: false });
		const up = next([80, 5, 6]); expect(up.change).toBe('up'); expect(up.kg).toBeGreaterThan(80); expect(up.kg).toBeLessThanOrEqual(88);
		expect(next([80, 3, 0])).toMatchObject({ change: 'down' }); expect(next([80, 5, 2], [80, 5, 2], [80, 5, 1]).stop).toBe(true); expect(next([80, 5, 1], [80, 1, 0]).stop).toBe(true);
	});
	it('rests longer when a set cost more than usual', () => expect(next([80, 5, 1], [80, 4, 0]).rest_seconds).toBeGreaterThan(next([80, 5, 2]).rest_seconds));
	it('leaves the load alone after a set that went as planned', () => {
		for (const rir of [1, 2, 3]) expect(next([80, 5, rir]).change, `${rir} left`).toBe('same');
		// More than the record would have suggested, but the reps were made with one left.
		expect(next([85, 5, 1]).change).not.toBe('down'); expect(next([87.5, 5, 1]).change).not.toBe('down'); expect(next([82.5, 5, 2]).change).not.toBe('down'); expect(next([80, 5, 4])).toMatchObject({ why: expect.not.stringContaining('On target') });
	});
	it('is silent when switched off', () => expect(live(new Coach(facts({ logs: steady, goals: { tuning: { live: false } } })), lift('bench-press'), done([80, 5, 2]))).toBeNull());
	it('turns a running session into one line', () => {
		const ex = { id: 'x', name: 'Bench press', catalog_key: 'bench-press', exercise_type: 'reps', target_sets: 3, target_reps: 5, target_reps_max: null, current_weight: 80, increment: 2.5, rest_minutes: 2, rest_seconds: 0 } as unknown as Exercise, detail = { ...emptyDetail(), sets: { 'x-0': { rir: 6, at: 10 } } };
		expect(tipFor(c, ex, detail, { 'x-0': 5 }, true)).toMatchObject({ kg: expect.any(Number), title: expect.stringMatching(/^Go up/) }); expect(tipFor(c, ex, emptyDetail(), {}, true).title).toBeTruthy(); clean(tipFor(c, ex, detail, { 'x-0': 5 }, false));
	});
});

describe('before and after', () => {
	it('briefs with warm-ups, last time and a best in reach', () => {
		const b = new Coach(facts({ logs: steady })).brief()!; clean(b); expect(b).toMatchObject({ name: 'Main day', workout_id: 'a' }); expect(b.lifts).toHaveLength(3); expect(b.lifts[0].warm_up.length).toBeGreaterThan(2); expect(b.lifts[0].last!.sets).toHaveLength(4);
	});
	it('never promises a best on a lift it takes weight off', () => {
		const hurt = (n: number) => log(back(n), [{ ...rows('bench-press', 80, 5, 3), pain: { level: 3, joint: 'sho' } }]);
		for (const logs of [steady, [...steady.slice(0, 20), hurt(4), hurt(2)]]) for (const l of new Coach(facts({ logs })).brief()!.lifts) if (l.advice.kind === 'ease' || l.advice.kind === 'deload') expect(l.beat, l.lift.name).toBeNull();
	});
	it('does not push someone with a week of short nights, even with last night unknown', () => {
		const short = [1, 2, 3, 4, 5, 6].map((n) => said(back(n), { sleep_hours: 5.5 })), c = new Coach(facts({ logs: steady, checkIns: short })), fine = new Coach(facts({ logs: steady, checkIns: short.map((x) => ({ ...x, sleep_hours: 8 })) }));
		expect(c.readiness!.parts.find((p) => p.key === 'sleep')?.score).toBeLessThan(60); expect(c.readiness!.state).not.toBe('push'); expect(fine.readiness!.parts.some((p) => p.key === 'sleep')).toBe(false);
	});
	it('says a new best once', () => {
		const best = log(TODAY, [rows('back-squat', 130, 5, 4)]), d = new Coach(facts({ logs: [...steady, best], now: 1200 })).debrief(best); expect(d.title).toBe('New best on Back squat'); expect(d.lines.join(' ')).not.toContain('New best');
	});
	it('offers another lift where a joint hurt twice', () => {
		const hurt = (n: number) => log(back(n), [{ ...rows('bench-press', 80, 5, 3), pain: { level: 3, joint: 'sho' } }]), b = new Coach(facts({ logs: [...steady.slice(0, 20), hurt(4), hurt(2)] })).brief()!, bench = b.lifts.find((l) => l.lift.id === 'bench-press')!;
		expect(bench.advice.kind).toBe('ease'); expect(bench.advice.instead).not.toBeNull(); expect((resolve(bench.advice.instead!.catalog_key)!.stress.sho ?? 0)).toBeLessThan(resolve('bench-press')!.stress.sho ?? 9);
	});
	it('says what a workout was worth', () => {
		const best = log(TODAY, [rows('back-squat', 130, 5, 4), { ...rows('bench-press', 80, 3, 3, 0, 60), target: [3, 5] }]), c = new Coach(facts({ logs: [...steady, best], now: 1200 })), d = c.debrief(best); clean(d);
		expect(d.lifts[0]).toMatchObject({ verdict: 'best' }); expect(d.lifts[1].next!.kg).toBeLessThan(80); expect(d.ask).toEqual(expect.arrayContaining(['effort', 'enjoyment'])); expect(d.muscles.some((m) => m.ready_in_hours > 0)).toBe(true); expect(c.next).toMatchObject({ step: 'review' });
	});
	it('debriefs a first workout ever', () => { const one = log(TODAY, [rows('back-squat', 60, 8, 3, null)]); const d = new Coach(facts({ logs: [one] })).debrief(one); clean(d); expect(d.lifts[0].verdict).toBe('first'); });
});

describe('hand in hand', () => {
	it('leads from nothing to a plan', () => {
		expect(new Coach(facts({ routine: null })).next.step).toBe('goal');
		const c = new Coach(facts({ routine: null, goals: { days_per_week: 3, minutes: 60 } })); expect(c.next.step).toBe('routine'); clean(c.next); expect(new Coach(facts({ logs: steady, now: 1000 })).next.step).toBe('start');
	});
	it('asks little, never twice, and only what is unknown', () => {
		const c = new Coach(facts({ logs: steady })); expect(asks(c)).toHaveLength(3); clean(asks(c, 12)); expect(asks(c, 12).map((a) => a.id)).toContain('energy');
		const after = new Coach(facts({ logs: steady, checkIns: [said(TODAY, { energy: 4, stress: 2, sleep_hours: 8 })] })); expect(asks(after, 12).map((a) => a.id)).not.toEqual(expect.arrayContaining(['energy'])); expect(asks(after, 12).map((a) => a.id)).not.toContain('stress');
	});
	it.each([['muscle', 3, [], 'beginner'], ['strength', 4, [], 'intermediate'], ['general', 2, ['dumbbell', 'bench'], 'beginner'], ['muscle', 6, [], 'advanced'], ['general', 3, ['bodyweight'], null], ['strength', 5, ['barbell', 'rack', 'bench', 'plates'], 'intermediate']] as [Goal, number, string[], string | null][])('designs a sound routine: %s, %i days, %j, %s', (goal, days, gym, level) => {
		const c = new Coach(facts({ routine: null, gym, goals: { goal, days_per_week: days, minutes: 60, ...(level ? { level } : {}) } })), d = c.design(); clean(d); expect(d.routine.days).toHaveLength(days); expect(d.score).toBeGreaterThan(55); expect(d.routine.days.every((x) => x.lifts.length >= 2)).toBe(true);
		if (gym.length) for (const l of d.routine.days.flatMap((x) => x.lifts)) { const v = resolve(l.catalog_key!)!; expect(v.equipment === 'bodyweight' || gym.includes(v.equipment), l.name).toBe(true); }
	});
	it.each([[30, 'beginner', []], [45, 'beginner', ['dumbbell', 'bench']], [60, 'beginner', []], [75, 'intermediate', []], [45, 'advanced', []]] as [number, string, string[]][])('keeps a routine within %i minutes, in a sensible order: %s, %j', (minutes, level, gym) => {
		for (const goal of ['muscle', 'strength', 'general', 'power'] as Goal[]) for (const days of [2, 3, 4]) {
			const { routine: made } = new Coach(facts({ routine: null, gym, goals: { goal, level, days_per_week: days, minutes } })).design();
			for (const day of made.days) {
				expect(minutesOf(day), `${goal} ${days} ${day.name}`).toBeLessThanOrEqual(minutes * 1.1 + 1);
				const small = day.lifts.findIndex((l) => !isCompound(variant(l)) && variant(l)!.record.k === 'strength'); if (small >= 0) expect(day.lifts.slice(small).filter((l) => isCompound(variant(l)) && !l.linked).length, day.lifts.map((l) => l.name).join()).toBe(0);
				for (const l of day.lifts) { const v = variant(l)!; if (l.repsMax) expect(l.repsMax - l.reps, l.name).toBeLessThanOrEqual(8); if (level === 'beginner') expect(v.id, l.name).not.toBe('bench-dip'); if (v.equipment !== 'barbell' && v.record.k === 'strength' && !l.timed) expect(l.reps, l.name).toBeGreaterThanOrEqual(5); }
			}
		}
	});
	it('gives a beginner the bench press, with whatever is there', () => {
		const names = (gym: string[]) => new Coach(facts({ routine: null, gym, goals: { goal: 'muscle', level: 'beginner', days_per_week: 3, minutes: 60 } })).design().routine.days.flatMap((d) => d.lifts.map((l) => l.name));
		expect(names([])).toContain('Bench press'); expect(names(['dumbbell', 'bench'])).toContain('Dumbbell bench press');
	});
	it('guesses a first load carefully, or not at all', () => {
		const c = new Coach(facts({ logs: steady })), s = startingLoad(c, { name: 'Incline bench press', catalog_key: 'incline-bench-press' }, 8)!; expect(s.kg).toBeGreaterThan(30); expect(s.kg).toBeLessThan(70); expect(startingLoad(new Coach(facts()), { name: 'Bench press', catalog_key: 'bench-press' })).toBeNull();
	});
	it('reads weight and waist together', () => {
		const weights = Array.from({ length: 12 }, (_, i) => ({ date: back(55 - i * 5), value: 80 })), measures = readMeasures([{ name: 'WAIST', unit: 'cm', values: { [back(56)]: 88, [back(28)]: 86.5, [back(1)]: 85 } }, { name: 'Mood', unit: '', values: { [TODAY]: 3 } }]);
		expect(measures).toHaveLength(1); expect(new Coach(facts({ logs: steady, weights, measures })).body.verdict).toBe('recomposition'); expect(new Coach(facts({ weights: [] })).body.verdict).toBeNull();
	});
	it('stays quick with years of data', () => {
		const long = Array.from({ length: 700 }, (_, i) => log(back(1400 - i * 2), [rows('back-squat', 80 + i / 20, 5, 4), rows('bench-press', 60 + i / 40, 5, 4), rows('pull-up', 5, 6, 3), rows('romanian-deadlift', 90, 8, 3), rows('lateral-raise', 10, 12, 3)])), checkIns = Array.from({ length: 300 }, (_, i) => said(back(i), { energy: 1 + i % 5, stress: 1 + (i * 3) % 5, soreness: 2, sleep_hours: 6 + i % 3, sore: { 10: 1 + i % 4 } }));
		const at = performance.now(), c = new Coach(facts({ logs: long, checkIns })); void [c.next, c.asks, c.insights, c.audit, c.brief(), c.readiness]; const took = performance.now() - at; console.log(`coach over 700 workouts: ${Math.round(took)} ms`); expect(took).toBeLessThan(4000);
	});
});

describe('same-day data integrity', () => {
	it('keeps morning and evening lifts separate, including unweighted records', () => {
		const c = new Coach(facts({ logs: [
			log(TODAY, [rows('bench-press', 80, 5, 2)], { started_minute: 450 }),
			log(TODAY, [rows('pull-up', 0, 6, 3)], { started_minute: 1100, session_no: 2 })
		] }));
		expect(c.profile('pull-up')).toMatchObject({ records: [{ kg: 0, reps: 6 }], time_of_day: [{ part: 'Evening', sessions: 1 }] });
	});
	it('an outlier cannot erase an earlier valid lift on the same day or reset its age', () => {
		const good = log(back(7), [rows('bench-press', 80, 5, 2)]);
		for (const date of [back(7), TODAY]) {
			const c = new Coach(facts({ logs: [good, log(date, [rows('bench-press', 800, 5, 1)], { session_no: 2 })] }));
			const strength = c.strengthOf(c.sessionsOf('bench-press'))!;
			expect(strength).toMatchObject({ seen_on: back(7), sessions: 1, odd: [date] });
			expect(strength.total).toBeGreaterThan(80);
		}
	});
	it('keeps short workouts on requested weekdays', () => {
		const c = new Coach(facts({ routine: null }));
		for (const minutes of [15, 20, 30]) {
			const result = c.design({ weekdays: [0, 2, 6], minutes }).routine;
			expect(result.slots.flatMap((id, i) => id ? [i] : [])).toEqual([0, 2, 6]);
			expect(result.days.every((d) => d.lifts.length > 0 && minutesOf(d) <= minutes)).toBe(true);
		}
	});
});

it('applies body weight only once when a learning engine reuses loaded history', () => {
	const c = new Coach(facts({ logs: steady }));
	const loaded = c.loaded(c.sessionsOf('pull-up'));
	expect(loaded[0].sets[0].kg).toBeCloseTo(10 + c.baseFor(resolve('pull-up')));
	expect(c.loaded(loaded)).toBe(loaded);
});

it('replans due weigh-ins and tracked measurements after each entry', () => {
	const now = new Date(TODAY + 'T08:00:00');
	for (const kind of ['weigh','metric'] as const) {
		const plan = (dates: string[]) => {
			const coach = new Coach(facts({
				goals: { nudges: { on: true, kinds: { weigh: kind === 'weigh', metric: kind === 'metric' }, from: '09:00', to: '19:00' } },
				weights: dates.map(date=>({date,value:80})), trackedDays: [dates], routine:null
			}));
			return planNudges(coach,now).filter(n=>n.kind===kind && n.at.startsWith(TODAY));
		};
		const days = [4,3,2,1].map(back);
		expect(plan(days)).toHaveLength(1);
		expect(plan([...days,TODAY])).toHaveLength(0);
	}
});

it('does not present stale values as current strength or a fresh weight trend',()=>{
	const c = new Coach(facts({logs:steady,weights:[60,53,46,39].map(i=>({date:back(i),value:80}))}));
	expect(c.bodyAt(TODAY)).toBeNull();
	expect(c.bodyAt(back(61))).toBeNull();
	expect(c.body.rate).toBeNull();
	expect(c.strengthOf(c.sessionsOf('pull-up'))).toBeNull();
});

it('never recommends removing all assistance when effective load is unknown', () => {
	const session = log(TODAY, [rows('dip|equipment=machine', 25, 8, 3)]);
	for (const weights of [[], [{ date: TODAY, value: 24 }]]) {
		const d = new Coach(facts({ logs: [session], weights })).debrief(session);
		expect(d.lifts[0]).toMatchObject({ max: null, expected: null, next: { kg: null } });
	}
	const known = new Coach(facts({ logs: [session] })).debrief(session);
	expect(known.lifts[0].next?.kg).toBeGreaterThan(0);
	expect(known.lifts[0].next?.kg).toBeLessThan(25);
});

it('counts back-off blocks once even when the debrief log is a separate copy', () => {
	const session = log(TODAY, [rows('bench-press', 100, 3, 1), rows('bench-press', 80, 8, 3)]);
	const coach = new Coach(facts({ logs:[session] }));
	for (const value of [session, structuredClone(session)]) {
		const recap = coach.debrief(value);
		expect(recap.sets).toBe(4);
		expect(recap.lifts).toHaveLength(1);
		expect(recap.lifts[0].next).toBeNull();
	}
});

it('keeps identically named lifts with different machine settings separate', () => {
	const session = log(TODAY, [rows('bench-press', 100, 3, 1)]);
	const coach = new Coach(facts({ logs:[session] }));
	const row = session.workout_snapshot.exercises![0];
	expect(coach.sessionsOf({ ...row, setup_label:'another bench' })).toEqual([]);
});

it('retains the catalog identity of a renamed legacy lift in the debrief', () => {
	const session = log(TODAY, [rows('hip-adduction', 30, 8, 3)]);
	Object.assign(session.workout_snapshot.exercises![0], { name:'My lift', catalog_key:null, catalog_exercise_id:12 });
	const coach = new Coach(facts({ logs:[session] }));
	expect(coach.sessionsOf({ name:'Hip adduction', catalog_key:'hip-adduction' })).toHaveLength(1);
	expect(coach.debrief(session).sets).toBe(3);
});
