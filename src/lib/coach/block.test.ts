import { describe, expect, it } from 'vitest';
import '$lib/training/library';
import { resolve } from '$lib/catalog/engine';
import { adjustBlock, blockEnd, buildBlock, planDay, previewBlock, readBlock, weekAt } from './block';
import { readAthlete, type Goal, type Level } from './athlete';
import { newLift, type Routine } from './routine';
import { addDays } from '$lib/dates';

const lift = (key: string, id: string, sets: number, reps: number, kg: number | null) => newLift(resolve(key)!, { id, sets, reps, kg });
const routine: Routine = { id: 'r', name: 'R', weekly: true, anchor: null, slots: [null, 'a', null, 'b', null, 'c', null], days: [
	{ id: 'a', name: 'A', lifts: [lift('back-squat', 'sq', 4, 5, 100), lift('curl', 'cu', 3, 12, 15)] },
	{ id: 'b', name: 'B', lifts: [lift('bench-press', 'bp', 4, 5, 80), lift('dip|equipment=machine', 'dip', 3, 8, 20)] },
	{ id: 'c', name: 'C', lifts: [lift('back-squat', 'sq', 4, 5, 100), lift('plank', 'pl', 3, 0, null)] }
] };
const MONDAY = '2027-01-04';
const make = (goal: Goal, level: Level, weeks: number, more = {}) => buildBlock({ athlete: readAthlete({ goal }), level, weeks, starts_on: MONDAY, routine_id: 'r', ...more });
const phases = (b: { weeks: { phase: string }[] }) => b.weeks.map((w) => w.phase).join(' ');
const maxes = new Map([['sq', 130], ['bp', 100]]);

describe('training blocks', () => {
	it('picks a model and places deloads by goal and level', () => {
		expect(make('muscle', 'intermediate', 6).model).toBe('ramp');
		expect(phases(make('muscle', 'intermediate', 6))).toBe('base base base base base deload');
		expect(make('strength', 'beginner', 8).model).toBe('linear');
		expect(make('strength', 'intermediate', 8).model).toBe('undulating');
		expect(phases(make('strength', 'advanced', 12))).toMatch(/^base base .*deload.*build.*deload$/);
		expect(make('endurance', 'advanced', 8).model).toBe('steady');
		for (const goal of ['muscle', 'strength', 'power', 'general', 'endurance', 'sport', 'maintain'] as Goal[]) for (const level of ['beginner', 'intermediate', 'advanced', 'elite'] as Level[]) for (const weeks of [2, 3, 4, 7, 12, 20, 52]) {
			const b = make(goal, level, weeks);
			expect(b.weeks).toHaveLength(weeks);
			expect(b.weeks.map((w) => w.n)).toEqual(b.weeks.map((_, i) => i + 1));
			expect(phases(b)).not.toMatch(/deload deload/);
			for (const w of b.weeks) for (const aim of w.main) { expect(aim.rir).toBeGreaterThanOrEqual(1); expect(aim.sets).toBeGreaterThan(0.2); }
			expect(readBlock(JSON.parse(JSON.stringify(b)))!.weeks).toEqual(b.weeks);
		}
	});
	it('climbs in load while reps fall, from the current max', () => {
		const b = make('strength', 'intermediate', 6);
		const squats = previewBlock({ block: b, routine, maxes }, MONDAY, 42).filter((d) => d.day.id === 'a').map((d) => d.targets[0]);
		const heavy = squats.filter((_, i) => b.weeks[i].phase !== 'deload');
		for (let i = 1; i < heavy.length; i++) { expect(heavy[i].lift.kg!).toBeGreaterThanOrEqual(heavy[i - 1].lift.kg!); expect(heavy[i].lift.reps).toBeLessThanOrEqual(heavy[i - 1].lift.reps); }
		expect(squats.at(-1)!.lift).toMatchObject({ sets: 2 });
		expect(squats.at(-1)!.lift.kg!).toBeLessThan(100);
		expect(squats.every((t) => t.hold)).toBe(true);
	});
	it('gives a lift trained twice a week a heavy and a volume day', () => {
		const b = make('strength', 'intermediate', 8);
		const [first, second] = [planDay({ block: b, routine, maxes }, MONDAY)!, planDay({ block: b, routine, maxes }, addDays(MONDAY, 4))!].map((d) => d.targets[0].lift);
		expect(first.reps).toBeLessThan(second.reps);
		expect(first.kg!).toBeGreaterThan(second.kg!);
	});
	it('leaves small lifts to their own progression, except in a deload', () => {
		const b = make('muscle', 'intermediate', 6);
		const curl = (week: number) => planDay({ block: b, routine, maxes }, addDays(MONDAY, week * 7))!.targets[1];
		expect(curl(0)).toMatchObject({ hold: false, rir: 3, lift: { kg: 15, reps: 12 } });
		expect(curl(4)).toMatchObject({ hold: false, rir: 0, lift: { sets: 4 } });
		expect(curl(5)).toMatchObject({ hold: true, lift: { sets: 2 } });
		expect(curl(5).lift.kg!).toBeLessThan(15);
		// Less load means more help on an assisted lift.
		expect(planDay({ block: b, routine, maxes }, addDays(MONDAY, 37))!.targets[1].lift.kg!).toBeGreaterThan(20);
	});
	it('asks for a hard set when the max is unknown', () => {
		const t = planDay({ block: make('strength', 'intermediate', 6), routine, maxes: new Map() }, MONDAY)!.targets[0];
		expect(t).toMatchObject({ hold: false, lift: { kg: 100, reps: 5 } });
		expect(t.why).toContain('Log a hard set');
	});
	it('peaks on the day of an event', () => {
		const b = make('strength', 'advanced', 0, { event: { name: 'Nationals', date: '2027-03-27' } });
		expect(b.weeks).toHaveLength(12);
		expect(phases(b)).toMatch(/peak peak taper$/);
		expect(blockEnd(b) >= '2027-03-27').toBe(true);
		const taper = planDay({ block: b, routine, maxes }, '2027-03-22')!;
		expect(taper.targets[0].lift.sets).toBeLessThanOrEqual(2);
	});
	it('bends without losing the plan', () => {
		const b = make('muscle', 'intermediate', 6), today = addDays(MONDAY, 15);
		expect(phases(adjustBlock(b, 'repeat_week', today))).toBe('base base base base base base deload');
		expect(phases(adjustBlock(b, 'deload_now', today))).toBe('base base deload base base base deload');
		expect(phases(adjustBlock(b, 'skip_deload', addDays(MONDAY, 30)))).toBe('base base base base base base');
		const event = make('strength', 'advanced', 0, { event: { name: 'Meet', date: '2027-03-27' } });
		const moved = adjustBlock(event, 'deload_now', today);
		expect(moved.weeks).toHaveLength(12);
		expect(moved.weeks.at(-1)!.phase).toBe('taper');
		expect(weekAt(moved, today)!.phase).toBe('deload');
	});
	it('stays out of days it does not cover', () => {
		const b = make('muscle', 'intermediate', 6);
		expect(planDay({ block: b, routine, maxes }, addDays(MONDAY, -7))).toBeNull();
		expect(planDay({ block: b, routine, maxes }, addDays(MONDAY, 1))).toBeNull();
		expect(planDay({ block: b, routine: { ...routine, id: 'other' }, maxes }, MONDAY)).toBeNull();
		expect(readBlock({ goal: 'x' })).toBeNull();
	});
});
