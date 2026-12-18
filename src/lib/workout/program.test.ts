import { it, expect } from 'vitest';
import { addDays } from '../dates';
import { changeOrder, convertSchedule, dayAt, exampleProgram, preview, programError, readProgram, serializeProgram } from './program';

it('round trips schedules across every weekday, leap day and year boundary',()=>{
	for (const anchor of ['2028-02-29','2026-12-31','2026-03-08','2026-11-01']) {
		for (let i=0;i<7;i++) {
			const plan=exampleProgram(addDays(anchor,i));
			const original=preview(plan,anchor,28);
			convertSchedule(plan,'cycle');
			expect(preview(readProgram(serializeProgram(plan)),anchor,28)).toEqual(original);
			convertSchedule(plan,'weekly');
			expect(preview(readProgram(serializeProgram(plan)),anchor,28)).toEqual(original);
		}
	}
});
it('handles every cycle length, including dates before the anchor',()=>{
	for (let n=1;n<=28;n++) {
		const plan=exampleProgram('2026-04-06');
		plan.mode='cycle';
		plan.days=Array.from({length:n},(_,i)=>i===0?'a':null);
		expect(dayAt(plan,addDays(plan.anchor,-n))).toBe('a');
		expect(dayAt(plan,addDays(plan.anchor,n))).toBe('a');
		expect(readProgram(serializeProgram(plan)).days).toEqual(plan.days);
	}
});
it('never transfers a superset link to a new neighbour',()=>{
	const ex=exampleProgram('2026-04-06').templates[0].exercises;
	ex[0].supersetWithNext=true;
	changeOrder(ex,1,2);
	expect(ex[0].supersetWithNext).toBe(false);
	ex[1].supersetWithNext=true;
	changeOrder(ex,2,null);
	expect(ex[1].supersetWithNext).toBe(false);
});
it('previews working volume and checks invalid plans before publishing',()=>{
	const plan=exampleProgram('2026-04-06');
	plan.templates[0].exercises[0].loadKg=62.5;
	expect(preview(plan,plan.anchor)[0]).toMatchObject({sets:9,volume:1500});
	plan.templates[0].exercises[0].sets=13;
	expect(()=>serializeProgram(plan)).toThrow(/sets/);
	plan.days[1]='missing';
	expect(programError(plan)).toMatch(/assignments/);
});
