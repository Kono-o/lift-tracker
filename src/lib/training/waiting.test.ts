import { expect, test } from 'vitest';
import { addDays } from '$lib/dates';
import { catchUp, readWaiting, type Waiting } from './waiting';
import { resolveRoutineTemplateForDate } from './plan';

const slots = ['a', 'b', null, 'a', 'c', null], start = '2027-01-01', held: Waiting = { anchor: start, from: start, sent: start, moved: start };
const day = (n: number) => addDays(start, n);
const on = (w: Waiting, n: number) => resolveRoutineTemplateForDate({ schedule_mode: 'cycle', cycle_length: slots.length, cycle_slots: slots, cycle_anchor_date: w.anchor } as never, day(n));
const run = (done: Record<number, string>, today: number, from = held) => catchUp(slots, from, (date) => Object.entries(done).filter(([n]) => day(+n) === date).map(([, t]) => t), day(today));

test('a missed workout stays next', () => {
	expect(on(run({ 0: 'a', 1: 'b' }, 3), 3)).toBe('a');
	const late = run({ 0: 'a' }, 4);
	expect([4, 5, 6, 7].map((n) => on(late, n))).toEqual(['b', null, 'a', 'c']);
	expect(on(run({}, 30), 30)).toBe('a');
	expect(late.moved).toBe(day(4)); expect(run({ 0: 'a', 1: 'b' }, 3).moved).toBe(start);
	// Looking day by day, or only once after a while, gives the same answer.
	let daily = held; for (let n = 1; n <= 9; n++) daily = run({ 0: 'a', 3: 'b' }, n, daily);
	expect(daily).toEqual(run({ 0: 'a', 3: 'b' }, 9));
});
test('training on a rest day moves the rest up', () => {
	const early = run({ 0: 'a', 1: 'b', 2: 'a' }, 3);
	expect([3, 4, 5].map((n) => on(early, n))).toEqual(['c', null, 'a']);
	expect(on(run({ 0: 'a', 1: 'b', 2: 'c' }, 3), 3)).toBe('a');
});
test('looking twice changes nothing', () => {
	const once = run({ 0: 'a' }, 5); expect(run({ 0: 'a' }, 5, once)).toBe(once);
	expect(catchUp([null, null], held, () => [], day(5))).toBe(held);
	expect(on(run({}, 900), 900)).toBe('a');
	expect(readWaiting({ anchor: 'x', from: start })).toBeNull(); expect(readWaiting({ anchor: start, from: start })).toEqual(held);
});
