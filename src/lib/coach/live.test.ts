import { expect, it } from 'vitest';
import { resolve } from '$lib/catalog/engine';
import { liveSet, type LiveInput } from './live';
import { newLift } from './routine';
import { STANDARD } from './strength';

function input(n: number, kg = 60): LiveInput {
	return {
		lift: newLift(resolve('bench-press')!, { reps: 5, sets: 3, kg }),
		done: Array.from({ length: n }, (_, index) => ({ kg, reps: 5, rir: 6, seconds: null, distance: 0, kind: 'working', index, prs: [] })),
		rir: 2, strength: null, curve: STANDARD, drop: { per_set: 0, n: 0, short: null, long: null, enough: null, rests: 0 },
		base: 0, assisted: false, step: 2.5, goal: 'strength', expect: 0, best: 0, rested: null, push: true
	};
}
it('offers at most one extra set, and only after all planned work', () => {
	expect(liveSet(input(3))).toMatchObject({ extra: true, stop: false });
	expect(liveSet(input(4))).toMatchObject({ extra: false, stop: true });
	const missed = input(3);
	missed.done[1].reps = 2;
	expect(liveSet(missed).stop).toBe(true);
	expect(liveSet(input(3, 0)).stop).toBe(true);
});
it('never rounds up beyond the available ten percent jump', () => {
	for (const kg of [5, 10, 15, 20, 25, 30]) {
		const advice = liveSet(input(1, kg));
		expect(advice.kg!).toBeLessThanOrEqual(kg * 1.1);
		if (advice.change === 'up') expect(advice.kg!).toBeGreaterThan(kg);
	}
});

it('withholds load changes for unmeasured assistance, drop sets and high repetitions', () => {
	const assisted = { ...input(1, 20), assisted:true, base:20 };
	expect(liveSet(assisted)).toMatchObject({kg:null, record:null, change:'same'});
	const drop = input(1);
	drop.done[0].kind = 'drop';
	drop.done[0].kg = 25;
	expect(liveSet(drop)).toMatchObject({kg:60, record:null, change:'same'});
	const endurance = input(3);
	endurance.done[2].reps = 30;
	expect(liveSet(endurance)).toMatchObject({extra:false, stop:true, today:null});
});

it('requires a genuine improvement before calling a set a record', async () => {
	const { maxFrom, repsToBeat } = await import('./strength');
	for (let reps = 1; reps <= STANDARD.reps; reps++) {
		expect(repsToBeat(maxFrom(60, reps), 60, STANDARD)).toBe(reps === STANDARD.reps ? 0 : reps + 1);
	}
});
