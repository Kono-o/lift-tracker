import { describe, expect, it } from 'vitest';
import { ridge, SAMPLES } from './plot';
import { swell, WORDS } from './swell';

describe('a line as a ridge', () => {
	it('goes through its points and stays between them', () => {
		const list = ridge([{ x: 0, y: .2 }, { x: .5, y: .8 }, { x: 1, y: .4 }], 101);
		expect(list[0]).toBeCloseTo(.2); expect(list[50]).toBeCloseTo(.8); expect(list[100]).toBeCloseTo(.4);
		expect(Math.min(...list.slice(0, 51) as number[])).toBeGreaterThanOrEqual(.2); expect(Math.max(...list as number[])).toBeLessThanOrEqual(.8 + 1e-9);
	});
	it('is nowhere before its first and after its last point', () => { const list = ridge([{ x: .4, y: 1 }, { x: .6, y: 1 }], 11); expect(list.map((v) => v == null)).toEqual([true, true, true, true, false, false, false, true, true, true, true]); });
	it('copes with one point and with none', () => { expect(ridge([{ x: .5, y: .3 }], 3)).toEqual([null, .3, null]); expect(ridge([], 2)).toEqual([null, null]); });
});
describe('the ground of a question', () => {
	it('is highest at the answer, and higher for more', () => { const low = swell(.1, .1), high = swell(.9, 1), top = (list: number[]) => list.indexOf(Math.max(...list)) / (SAMPLES - 1); expect(top(low)).toBeCloseTo(.1, 1); expect(top(high)).toBeCloseTo(.9, 1); expect(Math.max(...high)).toBeGreaterThan(Math.max(...low)); });
	it('lies low without one, and never leaves its room', () => { for (const list of [swell(null), swell(0, 0), swell(1, 1)]) { expect(list).toHaveLength(SAMPLES); expect(Math.min(...list)).toBeGreaterThan(0); expect(Math.max(...list)).toBeLessThan(1); } expect(Math.max(...swell(null))).toBeLessThan(.2); });
	it('has a word for each of five steps', () => { for (const words of Object.values(WORDS)) expect(new Set(words).size).toBe(5); });
});
