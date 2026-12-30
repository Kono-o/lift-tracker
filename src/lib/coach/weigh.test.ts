import { expect, it } from 'vitest';
import { smoothWeight } from './forecast';
import { dailyWeights, nextLog, weightWindow } from './weigh';
const today = '2026-12-29';
const kg = (d:number, weight_kg:number) => ({ measured_at: `2026-12-${d}T09:00:00Z`, weight_kg });
const day = (iso:string)=>iso.slice(0,10);
it('gives each observed day one vote, rejects a unit mistake and keeps missed days blank',()=>{
	const result = dailyWeights([kg(22,80),kg(22,81),kg(24,180),kg(27,79),kg(30,88),kg(28,NaN)],today,day);
	expect(result.weights.map(p=>p.value)).toEqual([80.5,79]);
	expect(result.review).toEqual(['2026-12-24']);
});
it('allows a new baseline after independent confirmation',()=>{
	const rows = [80,80,81,80,80,71,71,72].map((v,i)=>kg(i+10,v));
	expect(dailyWeights(rows,today,day).weights).toHaveLength(rows.length);
});
it('learns usual daily and weekly logging intervals without nagging after a long lapse',()=>{
	const days = (ds:number[])=>ds.map(d=>day(kg(d,70).measured_at));
	expect(nextLog(days([25,26,27,28]),today)).toBe(today);
	expect(nextLog(['2026-12-01','2026-12-08','2026-12-15','2026-12-22'],today)).toBe(today);
	expect(nextLog(days([10,11,12,13]),today)).toBeNull();
	expect(nextLog(days([27,28]),today)).toBeNull();
});


it('keeps coverage but restarts smoothing and slope evidence after a confirmed jump', () => {
	const rows = [kg(10, 170), kg(13, 171), kg(18, 170), kg(27, 77), kg(28, 78)];
	const { weights } = dailyWeights(rows.reverse(), today, day);
	expect(smoothWeight(weights).at(-1)?.value).toBe(77.2);
	const window = weightWindow(weights, today);
	expect(window.observed).toHaveLength(5);
	expect(window.series).toHaveLength(2);
	expect(window.status).toBe('sparse');
	expect(window.span).toBe(1);
});

it('does not infer a weekly rate across a month without readings', () => {
	const rows = [kg(27, 79), kg(28, 80), kg(29, 80),
		{ measured_at: '2026-11-23T09:00:00Z', weight_kg: 76 }];
	const { weights } = dailyWeights(rows, today, day);
	expect(weightWindow(weights, today).status).toBe('sparse');
});
