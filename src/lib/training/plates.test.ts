import { expect, test } from 'vitest';
import { BARS, PLATES, platesPerSide, warmupSets } from './plates';
import { formatLoad, fromDisplayLoad, toDisplayLoad } from '$lib/units';

test('loads a bar without floating point drift', () => {
	expect(platesPerSide(100, 20, PLATES.kg)).toEqual({ plates: [25, 15], off: 0, belowBar: false });
	expect(platesPerSide(62.5, 20, PLATES.kg).plates).toEqual([20, 1.25]);
	expect(platesPerSide(225, 45, PLATES.lb).plates).toEqual([45, 45]);
	expect(platesPerSide(101, 20, PLATES.kg).off).toBe(1);
	expect(platesPerSide(15, 20, PLATES.kg).belowBar).toBe(true);
	expect(platesPerSide(20, 20, PLATES.kg)).toEqual({ plates: [], off: 0, belowBar: false });
	expect(platesPerSide(NaN, 20, PLATES.kg).plates).toEqual([]);
});

test('warm-ups climb and stay under the working load', () => {
	for (const working of [5, 20, 25, 40, 60, 82.5, 140, 300]) {
		const sets = warmupSets(working, 20, 1.25);
		expect(sets.every((set) => set.load < working)).toBe(true);
		expect(sets.every((set, i) => !i || set.load > sets[i - 1].load)).toBe(true);
	}
	expect(warmupSets(100, 20, 1.25)).toEqual([{ load: 20, reps: 10 }, { load: 50, reps: 5 }, { load: 70, reps: 3 }, { load: 85, reps: 1 }]);
	expect(warmupSets(20, 20, 1.25)).toEqual([]);
	expect(warmupSets(0, 0, 1)).toEqual([]);
});

test('pounds survive the kilogram round trip', () => {
	for (let lb = 0.5; lb <= 1000; lb += 0.5) expect(toDisplayLoad(fromDisplayLoad(lb, 'lb'), 'lb')).toBe(lb);
	expect(formatLoad(102.1, 'lb')).toBe('225 lb');
	expect(formatLoad(62.5, 'kg')).toBe('62.5 kg');
	expect(formatLoad(100, 'kg')).toBe('100 kg');
	expect(formatLoad(null, 'kg')).toBe('—');
	expect(BARS.kg[0]).toBe(20);
});
