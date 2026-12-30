import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { allRecords } from '$lib/catalog/engine';
import { MAX_EXERCISE_NAME_LEN } from '$lib/exerciseSanitize';
import { drawn, exerciseFrom, fitName, howTo, identityOf, isLoaded, MUSCLES, musclesFor, sameLift, takesDistance, takesWeight, variation, variationOf } from './library';

test('drawn muscles exist in the diagrams', () => {
	const svg = readFileSync('static/svg/front.svg', 'utf8') + readFileSync('static/svg/back.svg', 'utf8');
	for (const { name, diagram } of Object.values(MUSCLES)) if (diagram) expect(svg, name).toContain(`id="muscle-${diagram}"`);
	expect([...drawn([[2, 0.4], [16, 1], [18, 1]])]).toEqual([[2, 1]]);
});

test('a saved key wins over the older id, which wins over the name', () => {
	expect(variationOf({ name: 'My curl', catalog_key: 'preacher-curl|equipment=machine', catalog_exercise_id: 12 })?.name).toBe('Machine preacher curl');
	expect(variationOf({ name: 'My curl', catalog_exercise_id: 12 })?.id).toBe('hip-adduction');
	expect(variationOf({ name: 'DB bench' })?.key).toBe('bench-press|equipment=dumbbell');
	expect(variationOf({ name: 'Left ear wiggle' })).toBeNull();
});

test('history follows the variation and the setup, not notes such as grip width', () => {
	const machine = { name: 'Curl', catalog_key: 'preacher-curl|equipment=machine' };
	expect(sameLift(machine, { name: 'Other name', catalog_key: 'preacher-curl|equipment=machine' })).toBe(true);
	expect(sameLift(machine, { name: 'Curl', catalog_key: 'preacher-curl' })).toBe(false);
	expect(sameLift(machine, { ...machine, setup_label: 'Hotel' })).toBe(false);
	expect(identityOf({ name: '', catalog_key: 'lat-pulldown|width=wide' })).toBe(identityOf({ name: '', catalog_key: 'lat-pulldown' }));
	// Logs from before keys existed join by name, but only a sure one.
	expect(sameLift({ name: 'MACHINE PREACHER CURL' }, machine)).toBe(true);
	expect(sameLift({ name: 'Bench press' }, { name: 'Bench press heavy' })).toBe(false);
});

test('muscles come with their share of a set', () => {
	const bench = musclesFor({ name: 'Bench press' });
	expect(bench.primary).toEqual([4]);
	expect(bench.share.get(4)).toBe(1);
	expect(bench.share.get(5)).toBeGreaterThan(0.3);
	expect(bench.share.get(5)).toBeLessThan(1);
	expect(musclesFor({ name: 'Zercher thing of mine', catalog_muscle_ids: [10, 99] })).toEqual({ primary: [10], secondary: [], share: new Map([[10, 1]]) });
});

test('every exercise starts with targets the editor accepts', () => {
	for (const row of allRecords()) {
		const v = variation(row.id)!;
		const made = exerciseFrom(v);
		expect(made.name.length, row.id).toBeLessThanOrEqual(MAX_EXERCISE_NAME_LEN);
		expect(made.exercise_type === 'time' ? made.target_minutes! * 60 + made.target_seconds! : made.target_reps, row.id).toBeGreaterThan(0);
		expect(made.catalog_muscle_ids.length || ['cardio', 'breathing'].includes(row.k), row.id).toBeTruthy();
		expect(made.catalog_key).toBe(v.key);
	}
	expect(exerciseFrom(variation('bench-press')!)).toMatchObject({ exercise_type: 'reps', target_reps: 10, current_weight: null, increment: 2.5 });
	expect(exerciseFrom(variation('pull-up')!)).toMatchObject({ current_weight: 0, increment: 0 });
	expect([isLoaded(variation('pull-up')!), isLoaded(variation('pull-up', { equipment: 'machine' })!)]).toEqual([false, true]);
	expect([takesWeight(variation('farmer-carry')), takesDistance(variation('farmer-carry')), takesDistance(variation('run')), takesWeight(variation('run'))]).toEqual([true, true, true, false]);
	expect(fitName('Paused deficit one-arm chest-supported dumbbell row')).toBe('Paused deficit one-arm chest-supported');
});

test('steps load on demand', async () => {
	const steps = await howTo('bench-press');
	expect(steps?.[0].length).toBeGreaterThan(20);
	expect(await howTo('nothing')).toBeNull();
});
