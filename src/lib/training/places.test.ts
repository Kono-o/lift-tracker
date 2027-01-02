import { expect, test } from 'vitest';
import type { Exercise } from '$lib/db';
import { above, fitLift, fitTip, loadsFor, nearest, newPlace, plateSide, range, readPlace, readSteps, showSteps, steps, usualPlates, type Place } from './places';
import { identityOf } from './library';

const ex = (name: string, kg: number | null, over: Partial<Exercise> = {}) => ({ id: name, name, exercise_type: 'reps', target_sets: 3, target_reps: 8, current_weight: kg, increment: 2.5, ...over }) as Exercise;
const gym = (over: Partial<Place> = {}): Place => ({ ...newPlace('a', 'Home', 'kg'), ...over });
const bench = (kg: number | null, over = {}) => ex('Barbell bench press', kg, over), press = (kg: number, over = {}) => ex('Dumbbell bench press', kg, over), pulldown = (kg: number, over = {}) => ex('Lat pulldown', kg, over);

test('reads stacks the way people write them', () => {
	expect(readSteps('5, 10, 15')).toEqual([5, 10, 15]);
	expect(readSteps('5,10,15,20,25')).toEqual([5, 10, 15, 20, 25]);
	expect(readSteps('2,5; 5; 7,5')).toEqual([2.5, 5, 7.5]);
	expect(readSteps('5 to 20 by 5, 26')).toEqual([5, 10, 15, 20, 26]);
	expect(readSteps('10 5 5')).toEqual([5, 10]);
	for (const bad of ['5-x', 'abc', '0', '10-5/5', '1-900/1', '5--6']) expect(readSteps(bad), bad).toBeNull();
	expect(readSteps('')).toEqual([]);
	expect(showSteps([5, 10, 15, 20, 26])).toBe('5-20/5, 26');
	for (const list of [[2, 4, 6, 8, 10, 12.5, 15, 17.5, 20, 30], [5], [], [1, 2, 4]]) expect(readSteps(showSteps(list))).toEqual(list);
	expect(range(2.5, 10, 2.5)).toEqual([2.5, 5, 7.5, 10]);
	expect(range(1, 5, 0)).toEqual([]);
	expect(steps([5, -1, NaN, '7', 5, 3])).toEqual([3, 5]);
});

test('a bar takes only what the plates add up to', () => {
	const home = gym({ plates: [[20, 1], [10, 1], [5, 1]] }), list = loadsFor(bench(60), home)!;
	expect(list).toEqual([20, 30, 40, 50, 60, 70, 80, 90]);
	expect(nearest(list, 62.5)).toBe(60); expect(nearest(list, 65)).toBe(60); expect(above(list, 90)).toBeNull();
	expect(plateSide(70, home, 'barbell')).toEqual({ plates: [20, 5], off: 0, belowBar: false });
	expect(plateSide(62.5, home, 'barbell')).toEqual({ plates: [20], off: 2.5, belowBar: false });
	expect(plateSide(15, home, 'barbell').belowBar).toBe(true);
	// Largest first would stop at 15 and fail here.
	expect(plateSide(60, gym({ plates: [[15, 1], [10, 2]] }), 'barbell')).toEqual({ plates: [10, 10], off: 0, belowBar: false });
	expect(loadsFor(bench(60), gym())).toBeNull(); expect(loadsFor(bench(60), null)).toBeNull();
	const big = gym({ plates: usualPlates('kg') });
	expect(loadsFor(bench(60), big)!.length).toBeLessThan(1000);
});

test('progress goes to the next load there is', () => {
	const place = gym({ plates: [[20, 2], [10, 1], [5, 1]], dumbbells: [10, 12, 14, 16, 20, 24] });
	expect(fitLift(bench(61.25), place, true)).toMatchObject({ current_weight: 60, increment: 10 });
	expect(fitLift(bench(61.25), place, false)).toMatchObject({ current_weight: 61.25, increment: 8.75 });
	expect(fitLift(press(16), place, true)).toMatchObject({ current_weight: 16, increment: 4 });
	// Too small a step still moves on instead of rounding back to the same dumbbell.
	expect(fitLift(press(10, { increment: 0.5 }), place, true)).toMatchObject({ current_weight: 10, increment: 2 });
	expect(fitLift(press(24), place, true)).toMatchObject({ current_weight: 24, increment: 0 });
	expect(fitLift(press(24), place, true)).not.toHaveProperty('hold');
	expect(fitLift(press(16, { increment: 0 }), place, true).increment).toBe(0);
	const same = bench(null); expect(fitLift(same, place, true)).toBe(same);
});

test('a smaller gym does not lower the working weight', () => {
	const hotel = gym({ dumbbells: [5, 10, 15, 20] });
	expect(fitLift(press(40), hotel, true)).toMatchObject({ current_weight: 20, increment: 0, hold: true });
	// Still held after a restart, when the lighter load counts as chosen.
	expect(fitLift(press(20), hotel, false, 40)).toMatchObject({ current_weight: 20, hold: true });
	// Far below the lightest: leave it, the list is incomplete.
	expect(fitLift(press(2), hotel, true).current_weight).toBe(2);
});

test('a stack belongs to one exercise, and help goes down', () => {
	const stacks = { [identityOf(pulldown(0))]: [5, 12, 19, 26, 33] }, place = gym({ stacks });
	expect(fitLift(pulldown(25), place, true)).toMatchObject({ current_weight: 26, increment: 7 });
	expect(loadsFor(ex('Leg press', 100), place)).toBeNull();
	const dip = ex('Machine-assisted pull-up', 26);
	if (loadsFor(dip, gym({ stacks: { [identityOf(dip)]: [5, 12, 19, 26] } }))) expect(fitLift(dip, gym({ stacks: { [identityOf(dip)]: [5, 12, 19, 26] } }), true).current_weight).toBe(26);
});

test('pounds stay whole through storage', () => {
	const place = gym({ unit: 'lb', bars: { barbell: 45, ezbar: 20, trapbar: 55, smith: 35 }, plates: [[45, 2], [25, 1], [10, 1], [5, 1]] });
	const fitted = fitLift(bench(61.2), place, true);
	expect(plateSide(fitted.current_weight!, place, 'barbell')).toEqual({ plates: [45], off: 0, belowBar: false });
	expect(plateSide(fitted.current_weight! + fitted.increment, place, 'barbell')).toEqual({ plates: [45, 5], off: 0, belowBar: false });
});

test('advice names a load that exists', () => {
	const place = gym({ dumbbells: [10, 12, 14, 20] }), tip = (kg: number | null, title = '') => ({ kg, title: title || `Ready for ${kg} kg`, why: `Use ${kg} kg.` });
	expect(fitTip(tip(13.5), press(10), place, 'kg')).toEqual({ kg: 14, title: 'Ready for 14 kg', why: 'Use 14 kg.' });
	expect(fitTip(tip(15), press(14), place, 'kg')).toMatchObject({ kg: 14, title: 'Stay at 14 kg', why: expect.stringContaining('20 kg') });
	expect(fitTip(tip(22), press(20), place, 'kg').why).toContain('heaviest');
	expect(fitTip(tip(14), press(10), place, 'kg')).toEqual(tip(14));
	expect(fitTip(tip(null, 'Hold'), press(10), place, 'kg').title).toBe('Hold');
	expect(fitTip(tip(13.5), press(10), null, 'kg').kg).toBe(13.5);
});

test('a saved gym survives a round trip and bad data does not', () => {
	const place = gym({ kit: ['barbell'], plates: [[20, 2]], dumbbells: [5, 10], stacks: { x: [5, 10] } });
	expect(readPlace(JSON.parse(JSON.stringify(place)))).toEqual(place);
	expect(readPlace({ id: 'b', name: ' ', plates: [[20, 99], [-1, 2], 'x', [20, 1.5]], bars: { barbell: -4 }, stacks: { a: [1] } })).toMatchObject({ name: 'Gym', unit: 'kg', plates: [[20, 10]], bars: { barbell: 20 }, stacks: {} });
	for (const bad of [null, {}, { id: '' }, { id: 'a b' }, []]) expect(readPlace(bad)).toBeNull();
});
