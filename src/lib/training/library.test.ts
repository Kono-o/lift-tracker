import { expect, test } from 'vitest';
import { alternatives, CATEGORIES, EQUIPMENT, findMovement, LIBRARY, MUSCLES, musclesFor, searchLibrary } from './library';
import { readFileSync } from 'node:fs';

test('every movement is complete, unique and fits the name field', () => {
	expect(LIBRARY.length).toBeGreaterThan(120);
	expect(new Set(LIBRARY.map((m) => m.name)).size).toBe(LIBRARY.length);
	for (const m of LIBRARY) {
		expect(m.name.length, m.name).toBeLessThanOrEqual(24);
		expect(CATEGORIES[m.category], m.name).toBeTruthy();
		expect(m.primary.length, m.name).toBeGreaterThan(0);
		expect([...m.primary, ...m.secondary].every((id) => MUSCLES[id]), m.name).toBe(true);
		expect(m.primary.some((id) => m.secondary.includes(id)), m.name).toBe(false);
		expect(m.equipment.every((id) => EQUIPMENT[id]), m.name).toBe(true);
		expect(m.cue, m.name).toMatch(/\.$/);
		expect(findMovement(m.name)?.name).toBe(m.name);
	}
});

test('muscle ids exist in the diagrams', () => {
	const svg = readFileSync('static/svg/front.svg', 'utf8') + readFileSync('static/svg/back.svg', 'utf8');
	for (const id of Object.keys(MUSCLES)) expect(svg).toContain(`id="muscle-${id}"`);
});

test.each([
	['Bench Press (Barbell)', 'Barbell bench press'], ['Bench Press (Dumbbell)', 'Dumbbell bench press'],
	['BENCH PRESS', 'Barbell bench press'], ['Squat (Barbell)', 'Back squat'], ['Pull Up', 'Pull-up'],
	['Lat Pulldown (Cable)', 'Lat pulldown'], ['Bicep Curl (Dumbbell)', 'Dumbbell curl'], ['Tricep Pushdown', 'Triceps pushdown'],
	['Lateral Raise (Dumbbell)', 'Lateral raise'], ['Deadlift (Barbell)', 'Deadlift'], ['BARBELL SQUAT', 'Back squat'],
	['Romanian Deadlift (Barbell)', 'Romanian deadlift'], ['Overhead Press (Barbell)', 'Overhead press'], ['DB ROW', 'Dumbbell row'],
	['Seated Cable Row', 'Seated cable row'], ['Incline Bench Press (Dumbbell)', 'Incline dumbbell press'],
	['Squat', 'Back squat'], ['Bench Press - Close Grip (Barbell)', 'Close-grip bench press'], ['Bent Over Row (Barbell)', 'Barbell row'],
	['Leg Press (Machine)', 'Leg press'], ['Seated Leg Curl (Machine)', 'Seated leg curl'], ['Face Pull (Cable)', 'Face pull'],
	['Hammer Curl (Dumbbell)', 'Hammer curl'], ['Hip Thrust (Barbell)', 'Hip thrust'], ['Chin Up', 'Chin-up'], ['CRUNCHES', 'Crunch']
])('matches %s from other apps', (name, expected) => {
	expect(findMovement(name)?.name).toBe(expected);
});

test('unknown names stay unknown and fall back to saved muscles', () => {
	expect(findMovement('Mystery machine')).toBeNull();
	expect(findMovement('Barbell')).toBeNull();
	expect(musclesFor({ name: 'Zercher thing', catalog_muscle_ids: [10, 99] })).toEqual({ primary: [10], secondary: [] });
});

test('alternatives share the main muscle and search filters combine', () => {
	const swaps = alternatives('Barbell bench press');
	expect(swaps.length).toBeGreaterThan(3);
	expect(swaps.every((m) => m.primary.includes(4))).toBe(true);
	expect(swaps.map((m) => m.name)).not.toContain('Barbell bench press');
	const found = searchLibrary({ query: 'press', equipmentId: 3 });
	expect(found.total).toBe(found.rows.length);
	expect(found.rows.map((m) => m.name)).toContain('Arnold press');
});
