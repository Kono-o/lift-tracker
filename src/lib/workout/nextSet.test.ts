import { expect, it } from 'vitest';
import { nextSet } from './nextSet';
import type { Exercise } from '$lib/db';
import { starterRoutine } from './starter';

const exercises = [{id:'a',exercise_type:'reps',target_sets:2},{id:'b',exercise_type:'time',target_sets:1}] as Exercise[];
it('works through consecutive sets without links', () => {
	expect(nextSet(exercises,[],{'a-0':8},{})).toEqual({exercise:exercises[0],index:1});
});
it('alternates a superset and handles uneven rounds and corrections', () => {
	expect(nextSet(exercises,['a'],{'a-0':8},{})).toEqual({exercise:exercises[1],index:0});
	expect(nextSet(exercises,['a'],{'a-0':8},{'b-0':{}})?.index).toBe(1);
	expect(nextSet(exercises,['a'],{'a-1':8},{'b-0':{}})?.index).toBe(0);
	expect(nextSet(exercises,['a'],{'a-0':8,'a-1':8},{'b-0':{}})).toBeNull();
});
it('starts on the chosen weekday, including across the end of the week', () => {
	for (let day = 0; day < 7; day++) {
		const { week, templates } = JSON.parse(starterRoutine(day));
		expect(Object.keys(week)).toHaveLength(3);
		expect(week[day]).toBe(templates[0].name);
		expect(week[(day+1)%7]).toBeUndefined();
	}
});
