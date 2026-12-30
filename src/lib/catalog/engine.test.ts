import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';
import '$lib/training/library';
import data from './data.json';
import { allRecords, carryOver, findByName, impossible, keyOf, optionsOf, readKey, resolve, search, settle, swaps, topicsIn, trackKey } from './engine';
import { OPTIONS, TRAITS } from './vocab';

test('the shipped files match the catalog sources', () => {
	expect(() => execFileSync('node', ['scripts/build-catalog.ts', '--check'], { stdio: 'pipe' })).not.toThrow();
});

test('every reachable variation makes sense', () => {
	const names = new Map<string, string>();
	let count = 0;
	for (const row of allRecords()) {
		const options = optionsOf(row);
		for (const [name, values] of Object.entries(options)) for (const value of values) {
			expect(OPTIONS[name].values[value], `${row.id} ${name}=${value}`).toBeTruthy();
			const key = settle(row.id, { [name]: value });
			expect(key, `${row.id} ${name}=${value} can never be chosen`).toBeTruthy();
			const v = resolve(key!)!;
			count++;
			expect(v.choice[name]).toBe(value);
			expect(v.key, 'a key is stable').toBe(keyOf(v.id, readKey(v.key).choice));
			expect(resolve(v.key)?.key).toBe(v.key);
			for (const trait of TRAITS) expect(v.traits[trait] >= 0 && v.traits[trait] <= 10).toBe(true);
			const other = names.get(v.name.toLowerCase());
			expect(!other || other === v.key, `${v.name}: ${other} and ${v.key}`).toBe(true);
			names.set(v.name.toLowerCase(), v.key);
		}
	}
	expect(count).toBeGreaterThan(1500);
});

test.each([
	['Bench Press (Barbell)', 'bench-press'], ['Bench Press (Dumbbell)', 'bench-press|equipment=dumbbell'], ['Squat (Barbell)', 'back-squat'], ['Squat', 'back-squat'], ['Pull Up', 'pull-up'],
	['Lat Pulldown (Cable)', 'lat-pulldown'], ['Bicep Curl (Dumbbell)', 'curl'], ['Tricep Pushdown', 'triceps-pushdown'], ['Deadlift (Barbell)', 'deadlift'], ['Romanian Deadlift (Barbell)', 'romanian-deadlift'],
	['Overhead Press (Barbell)', 'overhead-press'], ['Bench Press - Close Grip (Barbell)', 'close-grip-bench-press'], ['Leg Press (Machine)', 'leg-press'], ['Face Pull (Cable)', 'face-pull'],
	['Hip Thrust (Barbell)', 'hip-thrust'], ['Chin Up', 'chin-up'], ['CRUNCHES', 'crunch'], ['machine preacher curl', 'preacher-curl|equipment=machine']
])('%s from another app is %s', (name, key) => {
	const found = findByName(name);
	expect(found?.id).toBe(key.split('|')[0]);
	if (key.includes('|')) expect(found?.key).toBe(key);
});

test('an unsure name stays unknown', () => {
	for (const name of ['Mystery machine', 'Barbell', 'back', 'abs', '', 'zzz']) expect(findByName(name), name).toBeNull();
});

test.each([
	['rdl', 'Romanian deadlift'], ['skullcrusher', 'Skull crusher'], ['benchpress', 'Bench press'], ['bulgarian', 'Bulgarian split squat'], ['deadlfit', 'Deadlift'],
	['military press', 'Overhead press'], ['press up', 'Push-up'], ['preacher', 'Preacher curl'], ['nordic', 'Nordic curl'], ['c&j', 'Clean and jerk']
])('searching %s finds %s', (query, name) => {
	expect(search({ query }).slice(0, 3).map((v) => v.record.n)).toContain(name);
});

test('filters combine, and topic words work as filters', () => {
	expect(topicsIn('dumbbell back')).toMatchObject({ equipment: 'dumbbell', area: 'Back' });
	expect(topicsIn('bench press')).toBeNull();
	const back = search({ query: 'dumbbell back' });
	expect(back.length).toBeGreaterThan(5);
	expect(back.every((v) => v.equipment === 'dumbbell')).toBe(true);
	const home = search({ kit: new Set(['dumbbell']), area: 'Chest', beginner: true });
	expect(home.length).toBeGreaterThan(2);
	expect(home.every((v) => ['dumbbell', 'bodyweight'].includes(v.equipment) && v.traits.skill <= 3 && !v.needs.includes('bench'))).toBe(true);
	expect(search({ sport: 'pl' }).slice(0, 12).map((v) => v.id)).toEqual(expect.arrayContaining(['back-squat', 'bench-press', 'deadlift']));
	expect(search({ area: 'Legs', easyOn: 'kne' }).every((v) => (v.stress.kne ?? 0) <= 2)).toBe(true);
});

test('grip width shares a history, equipment does not', () => {
	expect(trackKey('lat-pulldown|width=wide')).toBe('lat-pulldown');
	expect(trackKey('preacher-curl|equipment=machine')).toBe('preacher-curl|equipment=machine');
});

test('unknown options and impossible combinations are handled', () => {
	expect(resolve('bench-press|equipment=hoverboard')?.key).toBe('bench-press');
	expect(resolve('no-such-lift')).toBeNull();
	expect(resolve('chest-fly|equipment=machine')?.name).toBe('Pec deck');
	const curl = allRecords().find((row) => row.id === 'curl')!;
	expect(impossible(curl, { equipment: 'barbell', sides: 'one' })).toBeTruthy();
	const one = resolve(settle('curl', { sides: 'one' })!)!;
	expect(one.choice.sides).toBe('one');
});

test('swaps train the same muscles and say why', () => {
	const from = resolve('bench-press')!;
	const list = swaps(from, 8);
	expect(list).toHaveLength(8);
	expect(list.every((swap) => swap.to.key !== from.key && swap.why && swap.to.timed === from.timed)).toBe(true);
	expect(list.some((swap) => swap.to.id === 'bench-press')).toBe(true);
	expect(swaps(from, 8, new Set(['band'])).every((swap) => ['band', 'bodyweight'].includes(swap.to.equipment))).toBe(true);
	expect(carryOver(from, resolve('bench-press|equipment=dumbbell')!, 100)).toBeGreaterThan(20);
	expect(carryOver(from, resolve('deadlift')!, 100)).toBeNull();
});

test('every id from the older catalog leads somewhere real', () => {
	expect(Object.keys(data.wger).length).toBeGreaterThan(900);
	for (const [id, key] of Object.entries(data.wger)) expect(resolve(key), `${id} ${key}`).not.toBeNull();
	for (const ladder of data.ladders) for (const key of ladder) expect(resolve(key), key).not.toBeNull();
});

test('proper names keep their capital inside a longer name', () => {
	expect(['romanian-deadlift|equipment=dumbbell', 'bulgarian-split-squat|equipment=barbell', 'bench-press|equipment=dumbbell', 'back-squat|equipment=smith|style=paused'].map((key) => resolve(key)?.name))
		.toEqual(['Dumbbell Romanian deadlift', 'Barbell Bulgarian split squat', 'Dumbbell bench press', 'Paused Smith squat']);
});
