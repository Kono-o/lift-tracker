import { describe, expect, it } from 'vitest';
import { resolve } from '$lib/catalog/engine';
import '$lib/training/library';
import { analyze, applyChanges, adaptTo, bestOrder, improve, type Setting } from './analyze';
import { readAthlete } from './athlete';
import { newLift, type Day, type Lift, type Routine } from './routine';

export const lift = (key: string, sets: number, reps: number | [number, number], change: Partial<Lift> = {}): Lift => {
	const v = resolve(key);
	if (!v) throw new Error('unknown ' + key);
	return newLift(v, { id: change.id ?? key, sets, ...(v.timed ? {} : { reps: [reps].flat()[0], repsMax: [reps].flat()[1] ?? null }), kg: v.timed ? null : 50, ...change });
};
const day = (id: string, ...lifts: Lift[]): Day => ({ id, name: id, lifts: lifts.map((l) => ({ ...l, id: `${id}:${l.id}` })) });
const weekly = (slots: (string | null)[], ...days: Day[]): Routine => ({ id: 'r', name: 'Test', weekly: true, anchor: null, slots, days });
const setting = (athlete: Record<string, unknown> = {}, rest: Partial<Setting> = {}): Setting => ({ athlete: readAthlete({ goal: 'muscle', ...athlete }), level: 'intermediate', ...rest });

const bro = weekly([null, 'chest', 'back', 'shoulders', 'arms', 'legs', null],
	day('chest', lift('bench-press', 4, 8), lift('incline-bench-press', 4, 8), lift('chest-fly', 4, 12), lift('dip', 3, 10)),
	day('back', lift('lat-pulldown', 4, 10), lift('seated-cable-row', 4, 10)), day('shoulders', lift('overhead-press', 4, 8), lift('lateral-raise', 4, 12)),
	day('arms', lift('curl', 4, 10), lift('triceps-pushdown', 4, 12)), day('legs', lift('leg-extension', 3, 12), lift('back-squat', 4, 8)));
const solid = weekly([null, 'upperA', 'lowerA', null, 'upperB', 'lowerB', null],
	day('upperA', lift('bench-press', 4, [6, 8], { rest: 150 }), lift('chest-supported-row', 4, [8, 10]), lift('overhead-press', 3, [6, 10], { rest: 150 }), lift('lat-pulldown', 3, [8, 12]), lift('lateral-raise', 4, [12, 20]), lift('overhead-triceps-extension', 3, [10, 15]), lift('incline-curl', 3, [10, 15])),
	day('lowerA', lift('back-squat', 4, [5, 8], { rest: 180 }), lift('romanian-deadlift', 3, [8, 10], { rest: 150 }), lift('leg-extension', 3, [10, 15]), lift('seated-leg-curl', 3, [10, 15]), lift('standing-calf-raise', 4, [8, 15]), lift('hanging-leg-raise', 3, [8, 15])),
	day('upperB', lift('incline-bench-press|equipment=dumbbell', 4, [8, 10], { rest: 120 }), lift('pull-up', 4, [6, 10]), lift('chest-fly|equipment=cable', 3, [10, 15]), lift('seated-cable-row', 3, [8, 12]), lift('lateral-raise', 4, [12, 20]), lift('rear-delt-fly', 3, [12, 20]), lift('curl', 3, [8, 12]), lift('triceps-pushdown', 3, [10, 15])),
	day('lowerB', lift('leg-press', 4, [8, 12], { rest: 150 }), lift('hip-thrust', 3, [8, 12], { rest: 120 }), lift('lying-leg-curl', 3, [10, 15]), lift('bulgarian-split-squat', 2, [8, 12]), lift('seated-calf-raise', 4, [10, 20])));

describe('routine analysis', () => {
	it('tells a balanced split from a body-part split', () => {
		const a = analyze(bro, setting())!, b = analyze(solid, setting())!;
		expect(b.score).toBeGreaterThan(a.score + 12);
		expect(b.grade).toMatch(/excellent|good/);
		expect(a.findings.map((f) => f.id)).toEqual(expect.arrayContaining(['volume.low.11', 'balance.basic.hinge', 'frequency.muscle.4']));
		expect(a.findings.find((f) => f.id === 'selection.order.legs.legs:back-squat')?.changes).toEqual([{ op: 'move', day: 'legs', lift: 'legs:back-squat', to: 0 }]);
		expect(b.strengths.length).toBeGreaterThan(2);
	});
	it('improves a weak routine step by step, never making it worse', () => {
		const out = improve(bro, setting())!;
		expect(out.after).toBeGreaterThan(out.before + 10);
		expect(out.steps.every((s) => s.gain > 0)).toBe(true);
		expect(analyze(out.routine, setting())!.score).toBe(out.after);
	});
	it('judges the same routine by the goal', () => {
		const strength = analyze(solid, setting({ goal: 'strength', sport: 'pl' }))!, muscle = analyze(solid, setting())!;
		expect(strength.findings.map((f) => f.id)).toContain('selection.sport.deadlift');
		expect(muscle.findings.map((f) => f.id)).not.toContain('selection.sport.deadlift');
		expect(analyze(solid, setting({ goal: 'power' }))!.findings.map((f) => f.id)).toContain('selection.fast');
	});
	it('asks for more of a focus muscle', () => {
		const low = (s: Setting) => analyze(solid, s)!.muscles.find((m) => m.muscle === 16)!.span.low;
		expect(low(setting({ focus: [16] }))).toBeGreaterThan(low(setting()));
	});
	it('spares a sore joint and respects the gym', () => {
		const knee = analyze(solid, setting({ protect: ['kne'] }))!.findings.filter((f) => f.id.startsWith('selection.protect'));
		expect(knee.length).toBeGreaterThan(1);
		for (const f of knee) for (const c of f.changes) if (c.op === 'swap') expect(resolve(c.new.catalog_key!)!.stress.kne ?? 0).toBeLessThan(4);
		const home = improve(solid, setting({}, { gym: ['dumbbell', 'bench', 'incline'] }), 40)!;
		for (const d of home.routine.days) for (const l of d.lifts) if (l.id.startsWith('new:')) expect(['dumbbell', 'bodyweight']).toContain(resolve(l.catalog_key!)!.equipment);
	});
	it('reorders a week that trains the same muscles on consecutive days', () => {
		const clash = weekly([null, 'upperA', 'upperB', null, 'lowerA', 'lowerB', null], ...solid.days);
		const order = bestOrder(clash)!;
		expect(analyze(clash, setting())!.findings.some((f) => f.id === 'recovery.back-to-back')).toBe(true);
		expect(analyze({ ...clash, slots: order }, setting())!.findings.some((f) => f.id === 'recovery.back-to-back')).toBe(false);
		expect(order.filter(Boolean).sort()).toEqual(clash.slots.filter(Boolean).sort());
		expect(bestOrder(solid)).toBeNull();
	});
	it('uses known strength to spot loads that are too light or too heavy', () => {
		const find = (max: number) => analyze(solid, setting({}, { maxes: new Map([['upperA:bench-press', max]]) }))!.findings.filter((f) => f.lift === 'upperA:bench-press').map((f) => f.id.split('.')[1]);
		expect(find(100)).toContain('easy');
		expect(find(52)).toContain('hard');
		expect(find(68)).not.toContain('easy');
	});
	it('fits the time available by pairing before cutting', () => {
		const f = analyze(solid, setting({ minutes: 45 }))!.findings.find((x) => x.id === 'time.long.upperA')!;
		expect(f.changes.some((c) => c.op === 'link')).toBe(true);
		const before = analyze(solid, setting())!.days.find((d) => d.id === 'upperA')!.minutes;
		expect(analyze(applyChanges(solid, f.changes), setting())!.days.find((d) => d.id === 'upperA')!.minutes).toBeLessThan(before);
	});
	it('moves a routine to a hotel room', () => {
		const out = adaptTo(solid, []);
		expect(out.swapped.length).toBeGreaterThan(8);
		for (const d of out.routine.days) for (const l of d.lifts) expect(resolve(l.catalog_key!)!.equipment).toBe('bodyweight');
	});
	it('returns nothing for an empty routine and copes with unknown exercises', () => {
		expect(analyze(weekly([null, null, null, null, null, null, null]), setting())).toBeNull();
		const odd = weekly([null, 'a', null, null, null, null, null], { id: 'a', name: 'a', lifts: [{ ...lift('curl', 3, 10), id: 'x', name: 'Zorbing', catalog_key: null, muscle_ids: [] }] });
		expect(analyze(odd, setting())!.findings.map((f) => f.id)).toContain('selection.unknown.x');
	});
});
