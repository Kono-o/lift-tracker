/**
 * The gyms someone trains in, and what each of them can really load. Progression, warm-ups and the
 * plate calculator go by these, so nobody is told to lift 61.25 kg in a room that jumps from 60 to 65.
 */
import type { Exercise } from '$lib/db';
import { formatLoad, fromDisplayLoad, toDisplayLoad, type LoadUnits } from '$lib/units';
import { identityOf, variationOf, type ExerciseRef } from './library';
import { PLATES, platesPerSide } from './plates';

/** Loads are kept in the unit printed on the equipment. */
export type Place = {
	id: string; name: string; unit: LoadUnits;
	/** What is there, as in the equipment setting. Empty means everything. */
	kit: string[];
	/** Weight of each bar. */
	bars: Record<BarKind, number>;
	/** Plate size and how many pairs there are. Empty means not entered, so any plate goes. */
	plates: [size: number, pairs: number][];
	/** Weight of one dumbbell, lightest first. */
	dumbbells: number[];
	/** Weight stacks, by exercise. Two machines rarely agree. */
	stacks: Record<string, number[]>;
};
export const BAR_KINDS = { barbell: 'Barbell', ezbar: 'EZ bar', trapbar: 'Trap bar', smith: 'Smith machine' } as const;
export type BarKind = keyof typeof BAR_KINDS;
export const USUAL_BARS: Record<LoadUnits, Record<BarKind, number>> = { kg: { barbell: 20, ezbar: 10, trapbar: 25, smith: 15 }, lb: { barbell: 45, ezbar: 20, trapbar: 55, smith: 35 } };
export const MAX_PLACES = 8, MAX_STEPS = 80, MAX_STACKS = 60, MAX_PAIRS = 10;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const weight = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1100;
const tidy = (n: number) => Math.round(n * 100) / 100;
/** Sorted, each once, within limits. */
export const steps = (values: unknown): number[] => Array.isArray(values) ? [...new Set(values.filter(weight).map(tidy))].sort((a, b) => a - b).slice(0, MAX_STEPS) : [];
/** Every weight from one number to another. */
export const range = (from: number, to: number, step: number): number[] => !(step > 0) || !(to >= from) || (to - from) / step >= MAX_STEPS ? [] : steps(Array.from({ length: Math.floor((to - from) / step + 1e-6) + 1 }, (_, i) => from + i * step));
/** What someone types for a stack: "5, 10, 15" or "5-100/5" or "5 to 100 by 5", also mixed. Null when a part makes no sense. */
export function readSteps(text: string): number[] | null {
	const out: number[] = [];
	// "2,5; 5; 7,5" has decimal commas, "5,10,15" does not.
	const plain = (/;|,\s/.test(text) ? text.replace(/(\d),(25|5|75)(?!\d)/g, '$1.$2') : text).toLowerCase().replace(/\s*(?:to|-|–)\s*/g, '-').replace(/\s*(?:by|\/)\s*/g, '/');
	for (const part of plain.split(/[,;\s]+/).filter(Boolean)) {
		const span = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(part);
		if (span) { const list = range(Number(span[1]), Number(span[2]), Number(span[3])); if (!list.length) return null; out.push(...list); }
		else if (/^\d+(?:\.\d+)?$/.test(part) && weight(Number(part))) out.push(Number(part));
		else return null;
	}
	return new Set(out).size > MAX_STEPS ? null : steps(out);
}
/** Written back the short way, where the steps are even. */
export function showSteps(list: number[]): string {
	const out: string[] = [];
	for (let i = 0; i < list.length;) {
		let end = i + 1;
		const step = tidy((list[end] ?? 0) - list[i]);
		while (end + 1 < list.length && tidy(list[end + 1] - list[end]) === step) end++;
		if (end - i >= 3 && end < list.length) { out.push(`${list[i]}-${list[end]}/${step}`); i = end + 1; }
		else out.push(String(list[i++]));
	}
	return out.join(', ');
}

export function readPlace(raw: unknown): Place | null {
	if (!isRecord(raw) || typeof raw.id !== 'string' || !/^[\w-]{1,40}$/.test(raw.id)) return null;
	const unit: LoadUnits = raw.unit === 'lb' ? 'lb' : 'kg', bars = isRecord(raw.bars) ? raw.bars : {};
	return {
		id: raw.id, name: (typeof raw.name === 'string' ? raw.name.trim().slice(0, 30) : '') || 'Gym', unit,
		kit: Array.isArray(raw.kit) ? [...new Set(raw.kit.filter((k): k is string => typeof k === 'string' && k.length <= 20))].slice(0, 60) : [],
		bars: Object.fromEntries(Object.keys(BAR_KINDS).map((kind) => { const own = bars[kind]; return [kind, typeof own === 'number' && own >= 0 && own <= 150 ? tidy(own) : USUAL_BARS[unit][kind as BarKind]]; })) as Place['bars'],
		plates: Array.isArray(raw.plates) ? [...new Map(raw.plates.flatMap((row): [number, number][] => Array.isArray(row) && weight(row[0]) && row[0] <= 100 && Number.isInteger(row[1]) && row[1] > 0 ? [[tidy(row[0]), Math.min(MAX_PAIRS, row[1])]] : []))].sort((a, b) => b[0] - a[0]).slice(0, 16) : [],
		dumbbells: steps(raw.dumbbells),
		stacks: isRecord(raw.stacks) ? Object.fromEntries(Object.entries(raw.stacks).filter(([key]) => key.length <= 200).map(([key, list]): [string, number[]] => [key, steps(list)]).filter(([, list]) => list.length > 1).slice(0, MAX_STACKS)) : {}
	};
}
export const newPlace = (id: string, name: string, unit: LoadUnits, kit: string[] = []): Place => ({ id, name, unit, kit, bars: { ...USUAL_BARS[unit] }, plates: [], dumbbells: [], stacks: {} });
/** A rack with what most gyms have, to change from there. */
export const usualPlates = (unit: LoadUnits): Place['plates'] => PLATES[unit].map((size, i) => [size, i === 0 ? 6 : 2]);

export const barOf = (ref: ExerciseRef): BarKind | null => { const v = variationOf(ref); return v && v.counts === 'total' && v.equipment in BAR_KINDS ? v.equipment as BarKind : null; };
/** Whether this lift runs on a stack someone could enter. */
export const hasStack = (ref: ExerciseRef) => { const v = variationOf(ref); return !v || v.equipment === 'cable' || v.equipment === 'machine'; };

const sums = new WeakMap<Place, Map<BarKind, number[]>>();
/** Every total a bar can take with the plates that are there. */
function barLoads(place: Place, kind: BarKind): number[] {
	let held = sums.get(place);
	if (!held) sums.set(place, held = new Map());
	const known = held.get(kind);
	if (known) return known;
	const bar = Math.round(place.bars[kind] * 100), most = place.unit === 'lb' ? 110_000 : 50_000;
	let reach = new Set([bar]);
	for (const [size, pairs] of place.plates) {
		const next = new Set(reach), both = Math.round(size * 200);
		for (const total of reach) for (let n = 1; n <= pairs && total + both * n <= most; n++) next.add(total + both * n);
		reach = next;
	}
	const list = [...reach].filter((n) => n > 0).sort((a, b) => a - b).map((n) => n / 100);
	held.set(kind, list);
	return list;
}
const inKg = new WeakMap<number[], number[]>();
/** The loads this lift can have here, in kg, lightest first. Null when nothing is known, so anything goes. */
export function loadsFor(ref: ExerciseRef, place: Place | null): number[] | null {
	if (!place) return null;
	const v = variationOf(ref), bar = barOf(ref);
	const list = place.stacks[identityOf(ref)] ?? (bar ? (place.plates.length ? barLoads(place, bar) : null) : v?.equipment === 'dumbbell' && place.dumbbells.length ? place.dumbbells : null);
	if (!list?.length) return null;
	let kg = inKg.get(list);
	if (!kg) inKg.set(list, kg = place.unit === 'lb' ? [...new Set(list.map((n) => fromDisplayLoad(n, 'lb')))] : list);
	return kg;
}

const SAME = 0.051;
/** The closest load there is, the lighter of two equally close. */
export const nearest = (list: number[], kg: number): number => list.reduce((best, n) => Math.abs(n - kg) < Math.abs(best - kg) - 1e-6 ? n : best, list[0]);
export const above = (list: number[], kg: number): number | null => list.find((n) => n > kg + SAME) ?? null;
export const below = (list: number[], kg: number): number | null => list.findLast((n) => n < kg - SAME) ?? null;

/**
 * A lift the way this gym can load it. `snap` also moves the working weight; without it only the step to the
 * next one is set, so a weight somebody chose stays. `planned` is the load it has elsewhere: when nothing here is
 * that heavy, today's lighter load must not replace it.
 */
export function fitLift(ex: Exercise, place: Place | null, snap: boolean, planned = ex.current_weight): Exercise {
	const list = loadsFor(ex, place);
	if (!list || ex.exercise_type !== 'reps' || !ex.current_weight) return ex;
	// Lighter than anything here, such as a technique bar nobody entered.
	const kg = snap && ex.current_weight >= list[0] * 0.8 ? nearest(list, ex.current_weight) : ex.current_weight;
	const less = variationOf(ex)?.counts === 'assist', top = list[list.length - 1], short = !less && planned != null && planned > top + SAME && kg <= top + SAME;
	let increment = ex.increment;
	if (increment > 0) {
		const want = nearest(list, less ? kg - increment : kg + increment), next = less ? (want < kg - SAME ? want : below(list, kg)) : want > kg + SAME ? want : above(list, kg);
		increment = next == null ? 0 : tidy(Math.abs(next - kg));
	}
	return kg === ex.current_weight && increment === ex.increment && !short ? ex : { ...ex, current_weight: kg, increment, ...(short ? { hold: true } : {}) };
}

/** Advice with a load that exists here. When the better load is a big jump away, it says to earn it with reps first. */
export function fitTip<T extends { kg: number | null; title: string; why: string }>(tip: T, ex: Exercise, place: Place | null, units: LoadUnits): T {
	const list = loadsFor(ex, place), now = ex.current_weight;
	if (!list || tip.kg == null || tip.kg < list[0] * 0.8) return tip;
	const kg = nearest(list, tip.kg), say = (n: number) => formatLoad(n, units);
	if (Math.abs(kg - tip.kg) <= SAME) return tip;
	if (now != null && Math.abs(kg - now) <= SAME && Math.abs(tip.kg - now) > SAME) {
		const next = tip.kg > now ? above(list, now) : below(list, now);
		return { ...tip, kg: now, title: `Stay at ${say(now)}`, why: next == null ? `That is the ${tip.kg > now ? 'heaviest' : 'lightest'} here.` : tip.kg > now ? `The next load here is ${say(next)}. Add reps until that is no longer a leap.` : `The next lighter load here is ${say(next)}. Stop the set early if it gets heavy.` };
	}
	const swap = (text: string) => text.replaceAll(say(tip.kg!), say(kg));
	return { ...tip, kg, title: swap(tip.title), why: swap(tip.why) };
}

/** Plates for one side with the pairs that are there. `off` is what cannot be loaded. */
export function plateSide(totalKg: number, place: Place, kind: BarKind) {
	const list = barLoads(place, kind), want = toDisplayLoad(totalKg, place.unit), total = nearest(list, want), out: number[] = [];
	if (want < place.bars[kind]) return { plates: out, off: 0, belowBar: true };
	// Largest first can miss with few plates, so try fewer of the larger ones too.
	const fill = (left: number, at: number): boolean => {
		if (left === 0) return true;
		if (at >= place.plates.length) return false;
		const [size, pairs] = place.plates[at], each = Math.round(size * 100);
		for (let n = Math.min(pairs, Math.floor(left / each)); n >= 0; n--) { for (let i = 0; i < n; i++) out.push(size); if (fill(left - each * n, at + 1)) return true; out.length -= n; }
		return false;
	};
	fill(Math.round((total - place.bars[kind]) * 50), 0);
	return { plates: out, off: tidy(want - total), belowBar: false };
}

/** Plates for one side of a bar lift, here or with a usual set of plates. Null for anything without a bar. */
export function sideOf(ref: ExerciseRef, kg: number | null | undefined, place: Place | null, usualBar: number, units: LoadUnits) {
	const kind = barOf(ref);
	if (!kind || !kg) return null;
	if (place?.plates.length) return { ...plateSide(kg, place, kind), unit: place.unit };
	const unit = place?.unit ?? units, bar = place ? place.bars[kind] : kind === 'barbell' ? usualBar : USUAL_BARS[unit][kind];
	return bar ? { ...platesPerSide(toDisplayLoad(kg, unit), bar, PLATES[unit]), unit } : null;
}
