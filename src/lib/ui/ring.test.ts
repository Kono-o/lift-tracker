import { describe, expect, it } from 'vitest';
import { burn, INNER, parts, reach, shares, STEPS } from './ring';

describe('ring', () => {
	it('gives every set the same room and goes once around', () => {
		for (const counts of [[3], [4, 3, 2], [3, 3, 3, 3], [5, 4, 3, 3, 3, 2], Array.from({ length: 14 }, () => 4)]) {
			const ring = parts(counts), unit = (ring[0].to - ring[0].from) / counts[0];
			expect(ring).toHaveLength(counts.length);
			ring.forEach((p, i) => { expect((p.to - p.from) / counts[i]).toBeCloseTo(unit, 6); expect(p.to).toBeGreaterThan(p.from); if (i) expect(p.from).toBeGreaterThan(ring[i - 1].to); });
			expect(ring.at(-1)!.to - ring[0].from).toBeLessThanOrEqual(Math.PI * 2 + 1e-9);
		}
		expect(parts([])).toEqual([]);
	});
	it('turns the names of up to four lifts away from the sides', () => { for (const counts of [[3], [3, 3], [4, 3, 2], [3, 3, 3, 3]]) for (const p of parts(counts)) expect(Math.abs(Math.cos(p.mid))).toBeGreaterThan(.45); });
	it('reaches further for a heavier set, and never disappears', () => { const [[heavy], [light], [none]] = shares([[800], [100], [0]]); expect(reach(heavy)).toBe(STEPS); expect(reach(light)).toBeLessThan(STEPS); expect(reach(none)).toBeGreaterThan(0); });
	it('burns where a set is and nowhere else, and dims the rest for a chosen lift', () => {
		const n = 96, all = burn([{ sets: [1, 1] }, { sets: [1, 1] }], -1, n), one = burn([{ sets: [1, 1] }, { sets: [1, 1] }], 0, n), sum = (a: Uint8Array) => a.reduce((t, v) => t + v, 0);
		expect(all[(n / 2) * n + n / 2]).toBe(0); expect(all[0]).toBe(0); expect(Math.max(...all)).toBeGreaterThan(220); expect(sum(one)).toBeLessThan(sum(all)); expect(INNER).toBeGreaterThan(0);
	});
});
