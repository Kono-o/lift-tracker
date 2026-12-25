import { expect, test } from 'vitest';
import type { Exercise, Template } from '$lib/db';
import { applySession, clearLift, emptyDetail, estimateSeconds, finishFields, forget, meetsTarget, patchSet, plannedIdFor, readDetail, removeExtra, setLoad, setTotal, trimToFit } from './detail';

const ex = (id: string, over: Partial<Exercise> = {}): Exercise => ({ id, user_id: 'u', name: id, exercise_type: 'reps', target_sets: 3, target_reps: 5,
	target_minutes: 0, target_seconds: 0, rest_minutes: 2, rest_seconds: 0, increment: 2.5, current_weight: 100, ...over });
const day = (...exercises: Exercise[]): Template => ({ id: 't', routine_id: 'r', name: 'A', exercises, superset_with_next: ['a'] });

test('stored detail is cleaned, not trusted', () => {
	expect(readDetail(null)).toEqual(emptyDetail());
	expect(readDetail({ sets: { 'a-0': { weight: 900, type: 'x', rir: 3 }, 'a-1': { rir: 99 } }, extra: { a: 99, b: 2 }, trim: { a: -1, b: 0 }, notes: { a: 4 }, swaps: { a: 'a', b: 'c' }, note: 5 }))
		.toEqual({ ...emptyDetail(), sets: { 'a-0': { rir: 3 } }, extra: { b: 2 }, trim: { b: 0 }, swaps: { b: 'c' } });
	const saved = patchSet(emptyDetail(), 'a-0', { weight: 80, rir: 1 });
	expect(readDetail(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
	expect(patchSet(saved, 'a-0', { weight: null, rir: null }).sets).toEqual({});
});

test('a changed load carries to later sets, warm-ups and drops do not', () => {
	let detail = patchSet(emptyDetail(), 'a-1', { weight: 95 });
	detail = { ...patchSet(detail, 'a-3', { weight: 60, type: 'drop' }), extra: { a: 2 } };
	expect([0, 1, 2, 3, 4].map((i) => setLoad(detail, ex('a'), i))).toEqual([100, 95, 95, 60, 95]);
	expect(meetsTarget(detail, ex('a'), 0, 5)).toBe(true);
	expect(meetsTarget(detail, ex('a'), 1, 8)).toBe(false);
	expect(meetsTarget(patchSet(emptyDetail(), 'a-0', { type: 'warmup' }), ex('a'), 0, 5)).toBe(false);
	expect(finishFields(detail, ex('a'), { 'a-0': 5, 'a-1': 5, 'a-2': 5 }).set_details).toEqual({ 1: { weight: 95 }, 2: { weight: 95 }, 3: { type: 'drop' } });
});

test('swaps and trims change today only', () => {
	const template = day(ex('a'), ex('b'), ex('c'));
	const detail = { ...emptyDetail(), swaps: { a: 'x', b: 'c' }, trim: { b: 2, c: 0 } };
	const today = applySession(template, [ex('x', { current_weight: 40, target_sets: 5, target_reps: 12 }), ex('c')], detail, { x: 42.5 });
	expect(today.exercises.map((e) => [e.id, e.target_sets, e.target_reps, e.current_weight, e.increment])).toEqual([['x', 3, 12, 42.5, 2.5], ['b', 2, 5, 100, 0]]);
	expect(today.superset_with_next).toEqual(['x']);
	expect(template.exercises).toHaveLength(3);
	const more = applySession(template, [ex('y')], { ...emptyDetail(), added: ['y', 'gone', 'a'], trim: { c: 0 } }, { y: 30 });
	expect(more.exercises.map((e) => [e.id, e.current_weight])).toEqual([['a', 100], ['b', 100], ['y', 30]]);
	expect(plannedIdFor(detail, 'x')).toBe('a');
	expect(applySession(template, [], { ...emptyDetail(), swaps: { a: 'gone' } }).exercises[0].id).toBe('a');
});

test('removing an extra set closes the gap', () => {
	const detail = { ...patchSet(emptyDetail(), 'a-4', { rir: 1 }), extra: { a: 2 } };
	expect(setTotal(detail, ex('a'))).toBe(5);
	const result = removeExtra(detail, ex('a'), 3, { 'a-2': 5, 'a-3': 6, 'a-4': 7 });
	expect(result.logged).toEqual({ 'a-2': 5, 'a-3': 7 });
	expect(result.detail.sets).toEqual({ 'a-3': { rir: 1 } });
	expect(result.detail.extra).toEqual({ a: 1 });
	expect(removeExtra(detail, ex('a'), 1, { 'a-1': 5 }).logged).toEqual({ 'a-1': 5 });
	expect(forget('a', { 'a-1': 1, 'ab-1': 2 })).toEqual({ 'ab-1': 2 });
});

test('a short session keeps the first lift and started work', () => {
	const list = [ex('a'), ex('b'), ex('c'), ex('d')];
	const full = list.reduce((sum, item) => sum + estimateSeconds(item), 0) / 60;
	expect(trimToFit(list, full + 1)).toEqual({});
	const short = trimToFit(list, 15);
	expect(short.a).toBeUndefined();
	expect(short.d).toBe(0);
	expect(trimToFit(list, 1).a).toBe(1);
	expect(trimToFit(list, 1, new Set(['d'])).d).toBeUndefined();
	const fits = list.reduce((sum, item) => { const sets = short[item.id] ?? item.target_sets; return sum + (sets ? estimateSeconds({ ...item, target_sets: sets }) : 0); }, 0);
	expect(fits).toBeLessThanOrEqual(15 * 60);
});

test('added exercises can be trimmed, and leaving the session clears what was entered', () => {
	const detail = { ...emptyDetail(), added: ['x', 'y'], trim: { x: 1, y: 0 } };
	expect(applySession(day(ex('a')), [ex('x'), ex('y')], detail).exercises.map((e) => [e.id, e.target_sets, e.increment])).toEqual([['a', 3, 2.5], ['x', 1, 0]]);
	const entered = { ...patchSet(patchSet(emptyDetail(), 'a-1', { rir: 2 }), 'b-0', { rir: 1 }), extra: { a: 1 }, notes: { a: 'n', b: 'm' } };
	expect(clearLift(entered, 'a')).toEqual({ ...emptyDetail(), sets: { 'b-0': { rir: 1 } }, notes: { b: 'm' } });
});
