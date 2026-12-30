import { expect, it } from 'vitest';
import { rangeStart, trendDelta } from './bodyHistory';
import { deriveReading } from './bodyComp';
import { toBodyReading } from './bodySanitize';

it('avoids changes across methods or stale baselines',()=>{
	const a = {id:'a',at:new Date(2026,1,1,9).getTime(),value:18,tier:'estimate' as const};
	const b = {...a,id:'b',at:new Date(2026,1,8,9).getTime(),value:20};
	expect(trendDelta([a,b],7)).toBe(2);
	expect(trendDelta([a,{...b,tier:'bia'}],7)).toBeNull();
	expect(trendDelta([a,{...b,at:new Date(2026,4,1,9).getTime()}],7)).toBeNull();
});

it('rejects invalid historical weight, timestamps and untrustworthy optional signals',()=>{
	const row = {id:'a',source:'scale',weight_kg:73,measured_at:'2026-05-01T11:00:00Z',heart_rate:400,impedance_ohms:70,captured_version:2};
	expect(toBodyReading(row)).toMatchObject({heart_rate:null,impedance_ohms:null});
	expect(toBodyReading({...row,weight_kg:-1})).toBeNull();
	expect(toBodyReading({...row,measured_at:'unknown'})).toBeNull();
});

it('keeps BMI but withholds unsupported adult composition predictions',()=>{
	const row = {weightKg:80,heightCm:180,ageYears:32,sex:'female' as const};
	expect(deriveReading({...row,ageYears:12})).toMatchObject({bodyFatPct:null,bmi:24.7,bmiClass:null});
	expect(deriveReading({...row,sex:'other'}).bodyFatPct).toBeNull();
	expect(deriveReading({...row,weightKg:200}).bodyFatPct).toBeNull();
});

it('uses local days when the next weigh-in happens earlier in the morning', () => {
	const points = [
		{ id:'a', at:new Date(2026,2,5,10).getTime(), value:80 },
		{ id:'b', at:new Date(2026,2,12,7).getTime(), value:79 }
	];
	expect(trendDelta(points,7)).toBe(-1);
});

it('clamps calendar months to February and includes exactly 21 calendar dates', () => {
	expect(rangeStart('3m', new Date(2024,4,31))).toBe(new Date(2024,1,29).getTime());
	expect(rangeStart('6m', new Date(2025,7,31))).toBe(new Date(2025,1,28).getTime());
	expect(rangeStart('3weeks', new Date(2026,2,21,17))).toBe(new Date(2026,2,1).getTime());
});
