/**
 * Periodization. The routine says which lifts on which days; a block says how each week bends
 * them: how many sets, how many reps, how close to failure, and when to back off. Loads come from the
 * current estimated max, so a good or a bad month moves the plan with it.
 */
import { setLoadFrom, wholeLoad } from './estimate';
import { addDays, daysBetween } from '$lib/dates';
import { RULES, type Athlete, type Goal, type Level } from './athlete';
import { dayOn, isMain, variant, type Day, type Lift, type Routine } from './routine';
import { loadFor, shareFor, snap } from './strength';

export const PHASES = { base: 'Base', build: 'Build', peak: 'Peak', deload: 'Deload', taper: 'Taper', hold: 'Maintain' } as const;
export type Phase = keyof typeof PHASES;
export const MODELS = {
	ramp: { name: 'Ramp', about: 'Your own reps. Each week adds a little volume and effort, then a deload.' },
	linear: { name: 'Linear', about: 'Reps fall and loads climb from week to week.' },
	undulating: { name: 'Undulating', about: 'Heavy and volume sessions of the same lift in one week, both climbing.' },
	block: { name: 'Block', about: 'Weeks of volume, then of heavy work, then a peak.' },
	steady: { name: 'Steady', about: 'Just enough to keep strength while something else has priority.' }
} as const;
export type Model = keyof typeof MODELS;
/** Reps of null keep what the routine says. `share` fixes the load as part of the max, for fast sets. */
export type Aim = { kind: 'heavy' | 'volume' | 'speed' | 'own'; reps: number | null; rir: number; sets: number; share?: number };
export type Week = { n: number; phase: Phase; main: Aim[]; side: { rir: number; sets: number }; why: string };
export type Block = { id?: string; routine_id: string | null; name: string; goal: Goal; model: Model; starts_on: string; weeks: Week[]; settings: { main?: string[]; event?: { name: string; date: string } | null; shifts?: number }; status: 'active' | 'done' | 'stopped' };

const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const half = (n: number) => Math.round(n * 20) / 20;

/** The model that suits a goal and a level best. */
export const modelFor = (goal: Goal, level: Level, weeks: number, event = false): Model =>
	goal === 'maintain' || goal === 'endurance' ? 'steady' : goal === 'muscle' || goal === 'general' ? 'ramp'
		: level === 'beginner' ? 'linear' : (event || level === 'advanced' || level === 'elite') && weeks >= 8 ? 'block' : 'undulating';
/** Weeks of work before an easy one. Stronger and older lifters need it sooner. */
export const workWeeks = (level: Level, age: number | null, goal: Goal) => Math.max(3, { beginner: 7, intermediate: 5, advanced: 4, elite: 3 }[level] - (age && age >= 45 ? 1 : 0) - (goal === 'sport' ? 1 : 0));

type Curve = { heavy: [number, number]; volume: [number, number]; rir: [number, number]; sets: number };
/** Reps from the start to the end of each phase, by goal. */
const CURVES: Partial<Record<Goal, Record<'base' | 'build' | 'peak', Curve>>> = {
	strength: { base: { heavy: [6, 5], volume: [8, 7], rir: [3, 2], sets: 1.1 }, build: { heavy: [4, 3], volume: [6, 5], rir: [2, 1], sets: 1 }, peak: { heavy: [2, 1], volume: [4, 3], rir: [2, 1], sets: 0.7 } },
	power: { base: { heavy: [5, 4], volume: [5, 5], rir: [3, 3], sets: 1 }, build: { heavy: [3, 3], volume: [3, 3], rir: [3, 2], sets: 0.9 }, peak: { heavy: [2, 1], volume: [2, 2], rir: [3, 2], sets: 0.7 } },
	sport: { base: { heavy: [6, 5], volume: [8, 6], rir: [3, 2], sets: 1 }, build: { heavy: [5, 3], volume: [6, 5], rir: [3, 2], sets: 0.8 }, peak: { heavy: [3, 3], volume: [4, 4], rir: [3, 3], sets: 0.6 } }
};
const SPEED = { base: 0.5, build: 0.6, peak: 0.7 };

export type Order = { athlete: Athlete; level: Level; age?: number | null; weeks: number; starts_on: string; routine_id: string | null; name?: string; model?: Model; event?: { name: string; date: string } | null; main?: string[] };
export function buildBlock(order: Order): Block {
	const { athlete, level } = order, goal = athlete.goal;
	const event = order.event ?? null;
	// With a date to peak for, the last week is the week of the event.
	const count = event ? Math.max(1, Math.min(52, Math.floor(daysBetween(order.starts_on, event.date) / 7) + 1)) : Math.max(2, Math.min(52, order.weeks));
	const model = order.model ?? modelFor(goal, level, count, !!event);
	const run = workWeeks(level, order.age ?? null, goal);
	const phases: Phase[] = [];
	for (let i = 0, since = 0; i < count; i++) {
		const left = count - i;
		if (model === 'steady') phases.push(since === run + 1 ? 'deload' : 'hold');
		else if (event && left === 1) phases.push('taper');
		else if (event && left <= 3 && count >= 5) phases.push('peak');
		// Never deload right before a taper, and never leave one odd week after a deload.
		else if (!event && left === 1 && count >= 4) phases.push('deload');
		else if (since >= run && left > (event ? 4 : 2)) phases.push('deload');
		else phases.push('base');
		since = phases[i] === 'deload' ? 0 : since + 1;
	}
	// Spread base, build and peak over the working weeks.
	const work = phases.flatMap((phase, i) => phase === 'base' ? [i] : []);
	const curve = CURVES[goal] ?? CURVES.strength!;
	if (model !== 'ramp' && model !== 'steady') work.forEach((at, i) => { const p = work.length > 1 ? i / (work.length - 1) : 0; phases[at] = event ? p <= 0.55 ? 'base' : 'build' : p < 0.45 ? 'base' : p < 0.85 || goal !== 'strength' || work.length < 6 ? 'build' : 'peak'; });
	const weeks = phases.map((phase, i): Week => {
		const n = i + 1;
		if (phase === 'deload') return { n, phase, main: [{ kind: 'own', reps: null, rir: 5, sets: 0.5 }], side: { rir: 4, sets: 0.5 }, why: 'Half the sets, lighter loads. Fatigue fades in days, strength in weeks, so you come back stronger.' };
		if (phase === 'taper') return { n, phase, main: [{ kind: 'heavy', reps: 2, rir: 4, sets: 0.4 }], side: { rir: 5, sets: 0.3 }, why: `${event!.name} is this week. A few crisp heavy sets keep you sharp without costing anything.` };
		if (phase === 'hold') return { n, phase, main: [{ kind: 'heavy', reps: goal === 'maintain' ? null : 5, rir: 2, sets: goal === 'maintain' ? 0.6 : 0.8 }], side: { rir: 3, sets: goal === 'maintain' ? 0.6 : 0.8 }, why: 'Strength holds on far less work than it took to build, as long as the load stays heavy.' };
		// Position between two deloads for effort, and inside the phase for reps.
		let from = i, to = i;
		while (from > 0 && !['deload'].includes(phases[from - 1])) from--;
		while (to < count - 1 && !['deload', 'taper'].includes(phases[to + 1])) to++;
		const p = to > from ? (i - from) / (to - from) : 0.5;
		if (model === 'ramp') {
			const sets = goal === 'general' ? lerp(0.9, 1.1, p) : lerp(0.85, 1.2, p), rir = Math.round(lerp(3, 1, p));
			return { n, phase, main: [{ kind: 'own', reps: null, rir: Math.max(1, rir), sets: half(sets) }], side: { rir: p === 1 && level !== 'beginner' && goal === 'muscle' ? 0 : rir, sets: half(sets) },
				why: p === 0 ? 'Starts easy on purpose: room to add sets and effort for the weeks ahead.' : p === 1 ? 'The hardest week. Take small lifts to the limit, keep a rep in reserve on the big ones.' : 'A little more work than last week, a little closer to failure.' };
		}
		let a = i, b = i;
		while (a > 0 && phases[a - 1] === phase) a--;
		while (b < count - 1 && phases[b + 1] === phase) b++;
		const q = b > a ? (i - a) / (b - a) : 1, c = curve[phase as 'base' | 'build' | 'peak'];
		const heavy: Aim = { kind: 'heavy', reps: Math.round(lerp(...c.heavy, q)), rir: Math.round(lerp(...c.rir, q)), sets: c.sets };
		const volume: Aim = goal === 'power' ? { kind: 'speed', reps: Math.round(lerp(...c.volume, q)), rir: 5, sets: 1.2, share: SPEED[phase as 'base'] } : { kind: 'volume', reps: Math.round(lerp(...c.volume, q)), rir: Math.min(3, heavy.rir + 1), sets: c.sets };
		const main = model === 'linear' ? [{ ...volume, kind: 'volume' as const, reps: Math.round(lerp(curve.base.volume[0], phase === 'peak' ? c.heavy[1] : curve.build.heavy[1] + 1, work.length > 1 ? work.indexOf(i) / (work.length - 1) : 0)), rir: heavy.rir + (level === 'beginner' ? 1 : 0), share: undefined }] : [heavy, volume];
		return { n, phase, main: main.map(({ share, ...aim }) => share == null ? aim : { ...aim, share }), side: { rir: Math.max(1, heavy.rir), sets: phase === 'peak' ? 0.6 : phase === 'build' ? 0.9 : 1 },
			why: phase === 'base' ? 'More reps and sets build the muscle and technique the heavy weeks draw on.' : phase === 'build' ? 'Fewer reps, heavier loads. The work moves toward what you want to be strong at.' : 'Little volume, near-top loads. This turns the last weeks into something you can show.' };
	});
	return { routine_id: order.routine_id, name: order.name ?? `${count}-week ${MODELS[model].name.toLowerCase()} block`, goal, model, starts_on: order.starts_on, weeks, settings: { ...(order.main?.length ? { main: order.main } : {}), ...(event ? { event } : {}) }, status: 'active' };
}

/** Which week a day falls in. Null before the start and after the end. */
export const weekAt = (block: Pick<Block, 'starts_on' | 'weeks'>, date: string): Week | null => date < block.starts_on ? null : block.weeks[Math.floor(daysBetween(block.starts_on, date) / 7)] ?? null;
export const blockEnd = (block: Pick<Block, 'starts_on' | 'weeks'>) => addDays(block.starts_on, block.weeks.length * 7 - 1);

export type Target = { lift: Lift; rir: number | null; share: number | null; hold: boolean; why: string };
/** One lift on one day of the block. `max` is the current estimated max; without it the routine's own load and reps stay. `base` is the part of the body the lift moves, for pull-ups, dips and machines that help. */
export function targetFor(lift: Lift, week: Week, max: number, exposure: number, main: boolean, k = 30, base = 0): Target {
	const v = variant(lift), assisted = v?.counts === 'assist';
	const easy = week.phase === 'deload' || week.phase === 'taper';
	const scale = (by: number) => Math.max(1, Math.min(12, by < 1 && easy ? Math.ceil(lift.sets * by) : Math.round(lift.sets * by)));
	const step = v?.jump || lift.increment || 2.5;
	if (!main) {
		const next = { ...lift, sets: scale(week.side.sets) };
		if (easy && !lift.timed && lift.kg) next.kg = assisted ? snap(Math.max(lift.kg + step, lift.kg * 1.1), step) : snap(lift.kg * 0.9, step, true);
		return { lift: next, rir: lift.timed ? null : week.side.rir, share: null, hold: easy, why: easy ? week.why : `Stop with ${week.side.rir === 0 ? 'nothing' : `about ${week.side.rir}`} in reserve.` };
	}
	const aim = week.main[exposure % week.main.length];
	const next = { ...lift, sets: scale(aim.sets) };
	const known = max > 0 && !lift.timed && (base > 0 || (!assisted && v?.counts !== 'none'));
	const whole = (kg: number) => wholeLoad(kg, base, assisted), onBar = (load: number, down = false) => snap(setLoadFrom(load, base, assisted), step, down && !assisted);
	/** Reps to do when body weight alone is already more than the plan asks for. */
	const bare = (rir: number) => Math.max(1, Math.min(30, Math.floor(k * (max / base - 1)) - rir));
	if (week.phase === 'deload') {
		if (known && base) { const load = Math.min(whole(lift.kg ?? 0) * 0.9, loadFor(max, lift.reps, aim.rir, k)); next.kg = onBar(load, true); if (!assisted && load < base) next.reps = Math.min(lift.reps, bare(aim.rir)); }
		else if (lift.kg) next.kg = assisted ? snap(Math.max(lift.kg + step, lift.kg * 1.1), step) : snap(known ? Math.min(lift.kg * 0.9, loadFor(max, lift.reps, aim.rir, k)) : lift.kg * 0.85, step, true);
		return { lift: next, rir: aim.rir, share: known && next.kg != null ? whole(next.kg) / max : null, hold: true, why: week.why };
	}
	if (aim.reps == null || !known) return { lift: next, rir: aim.rir, share: null, hold: false, why: aim.reps != null && !known ? `Log a hard set of 12 reps or fewer and the block can set the load. Until then stop with about ${aim.rir} in reserve.` : `Stop with about ${aim.rir} in reserve. The load goes up once every set reaches the top of the range.` };
	const share = aim.share ?? shareFor(aim.reps, aim.rir, k);
	next.reps = aim.reps; next.repsMax = null; next.kg = Math.min(500, onBar(max * share));
	if (base && !assisted && max * share < base) { next.reps = bare(aim.rir); return { lift: next, rir: aim.rir, share: base / max, hold: true, why: `Your body is already ${Math.round(base / max * 100)}% of your max here. ${next.reps} ${next.reps === 1 ? 'rep leaves' : 'reps leave'} about ${aim.rir} in reserve.` }; }
	if (aim.kind === 'heavy') next.rest = Math.max(next.rest, 180);
	return { lift: next, rir: aim.kind === 'speed' ? null : aim.rir, share, hold: true, why: aim.kind === 'speed' ? `${Math.round(share * 100)}% of your max, moved as fast as you can.` : `${aim.reps} ${aim.reps === 1 ? 'rep' : 'reps'} at ${Math.round(share * 100)}% of your current max leaves about ${aim.rir} in reserve.` };
}

export type PlannedDay = { date: string; week: Week; day: Day; targets: Target[] };
export type PlanInput = { block: Block; routine: Routine; maxes: Map<string, number>; /** Own rep curves, by lift id. */ curves?: Map<string, number>; /** Body weight inside a lift, by its id. */ bases?: Map<string, number> };
/** What a block asks for on a day, or null for rest, another routine and days outside the block. */
export function planDay({ block, routine, maxes, curves, bases }: PlanInput, date: string, onDay: Day | null = dayOn(routine, date)): PlannedDay | null {
	const week = weekAt(block, date);
	if (!week || !onDay || (block.routine_id && block.routine_id !== routine.id)) return null;
	const start = addDays(block.starts_on, (week.n - 1) * 7);
	const same = (a: Lift, b: Lift) => a.id === b.id || (!!a.catalog_key && a.catalog_key === b.catalog_key);
	const mains = (day: Day) => day.lifts.filter((l) => block.settings.main ? block.settings.main.includes(l.id) : isMain(l)).slice(0, block.settings.main ? 12 : 3);
	const own = mains(onDay);
	const targets = onDay.lifts.map((lift) => {
		if (!own.includes(lift)) return targetFor(lift, week, maxes.get(lift.id) ?? 0, 0, false, 30, bases?.get(lift.id));
		let before = 0, all = 0;
		for (let i = 0; i < 7; i++) { const d = addDays(start, i); if (dayOn(routine, d)?.lifts.some((l) => same(l, lift))) { all++; if (d < date) before++; } }
		// A lift done once a week alternates between heavy and volume from week to week instead.
		return targetFor(lift, week, maxes.get(lift.id) ?? 0, all > 1 ? before : week.n - 1, true, curves?.get(lift.id), bases?.get(lift.id));
	});
	return { date, week, day: { ...onDay, lifts: targets.map((t) => t.lift) }, targets };
}
/** Every training day between two dates. */
export function previewBlock(input: PlanInput, from: string, days: number): PlannedDay[] {
	return Array.from({ length: days }, (_, i) => planDay(input, addDays(from, i))).filter((d): d is PlannedDay => !!d);
}

export type Adjustment = 'repeat_week' | 'deload_now' | 'skip_deload';
/** Bend the calendar when life or fatigue disagrees with it. Weeks already done stay as they were. */
export function adjustBlock(block: Block, change: Adjustment, today: string): Block {
	const now = weekAt(block, today);
	if (!now) return block;
	const at = now.n - 1, weeks = block.weeks.map((w) => ({ ...w }));
	const deload: Week = weeks.find((w) => w.phase === 'deload') ?? { n: 0, phase: 'deload', main: [{ kind: 'own', reps: null, rir: 5, sets: 0.5 }], side: { rir: 4, sets: 0.5 }, why: 'Half the sets, lighter loads. Fatigue fades in days, strength in weeks, so you come back stronger.' };
	const fixed = !!block.settings.event;
	if (change === 'repeat_week') weeks.splice(at, 0, at ? { ...weeks[at - 1] } : { ...weeks[0] });
	else if (change === 'deload_now') {
		if (now.phase === 'deload') return block;
		weeks.splice(at, 0, { ...deload });
		// The next planned deload is no longer needed so soon.
		const next = weeks.findIndex((w, i) => i > at && w.phase === 'deload');
		if (next > 0 && next - at <= 3 && next < weeks.length - 1) weeks.splice(next, 1);
	} else {
		const next = weeks.findIndex((w, i) => i >= at && w.phase === 'deload');
		if (next < 0 || next - at > 1 || weeks.slice(Math.max(0, next - 7), next).every((w) => w.phase !== 'deload') && next >= 7) return block;
		weeks[next] = { ...weeks[Math.max(0, next - 1)], why: 'You are recovering well, so this is another working week.' };
	}
	// An event does not move. Drop a working week to land on it again.
	while (fixed && weeks.length > block.weeks.length) { const cut = weeks.findIndex((w, i) => i > at && (w.phase === 'base' || w.phase === 'build')); if (cut < 0) { weeks.splice(at + 1, 1); break; } weeks.splice(cut, 1); }
	return { ...block, weeks: weeks.slice(0, 52).map((w, i) => ({ ...w, n: i + 1 })), settings: { ...block.settings, shifts: (block.settings.shifts ?? 0) + 1 } };
}
/** Saved blocks may come from the API. Refuse shapes the rest of the code cannot follow. */
export function readBlock(row: any): Block | null {
	if (!row || typeof row !== 'object' || !Array.isArray(row.weeks) || !(row.goal in RULES) || !(row.model in MODELS)) return null;
	const num = (n: unknown, min: number, max: number, usual: number) => typeof n === 'number' && n >= min && n <= max ? n : usual;
	const weeks = row.weeks.map((w: any, i: number): Week => ({
		n: i + 1, phase: w?.phase in PHASES ? w.phase : 'base', why: typeof w?.why === 'string' ? w.why.slice(0, 300) : '',
		main: (Array.isArray(w?.main) && w.main.length ? w.main.slice(0, 7) : [{}]).map((a: any): Aim => ({ kind: ['heavy', 'volume', 'speed', 'own'].includes(a?.kind) ? a.kind : 'own', reps: a?.reps == null ? null : Math.round(num(a.reps, 1, 30, 5)), rir: Math.round(num(a?.rir, 0, 10, 2)), sets: num(a?.sets, 0.2, 2, 1), ...(typeof a?.share === 'number' ? { share: num(a.share, 0.2, 1.05, 0.6) } : {}) })),
		side: { rir: Math.round(num(w?.side?.rir, 0, 10, 2)), sets: num(w?.side?.sets, 0.2, 2, 1) }
	}));
	return { id: row.id, routine_id: row.routine_id ?? null, name: String(row.name), goal: row.goal, model: row.model, starts_on: row.starts_on, weeks, settings: row.settings && typeof row.settings === 'object' ? row.settings : {}, status: row.status ?? 'active' };
}
