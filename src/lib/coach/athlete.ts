/** Who is training and what for. Everything else in `coach/` reads its rules from here. No client imports. */
import type { WorkoutHistory } from '$lib/db';
import { daysBetween, parseDateStr } from '$lib/dates';
import { JOINTS, MUSCLES, SPORTS } from '$lib/catalog/vocab';
import { isFinished } from '$lib/training/analytics';
import { packTuning, readTuning, type Tuning } from './tuning';

export const GOALS = {
	muscle: 'Build muscle', strength: 'Get stronger', power: 'Get more explosive', general: 'Stay fit and healthy', endurance: 'Support endurance training', sport: 'Perform better at a sport', maintain: 'Keep what I have'
} as const;
export type Goal = keyof typeof GOALS;
export const LEVELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', elite: 'Elite' } as const;
export type Level = keyof typeof LEVELS;
export type LiftTarget = { name: string; catalog_key: string | null; kg: number; reps: number; by: string | null };

export const NUDGES = {
	session: 'Before a planned workout', late: 'When a session has not started on time', bedtime: 'When it is time to wind down', missed: 'After a missed workout', block: 'When a new training week or deload starts', review: 'Weekly review', streak: 'When the week’s goal is at risk',
	comeback: 'After a longer break', check_in: 'Morning check-in on training days', weigh: 'Weigh-ins at your usual interval', metric: 'When a regular measurement is due', target: 'Before a target date', steps: 'Step goal reached, or nearly', move: 'After hours of sitting'
} as const;
export type NudgeKind = keyof typeof NUDGES;
/** Off unless asked for: the ones that could arrive most days. */
const QUIET_BY_DEFAULT = new Set<NudgeKind>(['check_in', 'move', 'session', 'bedtime', 'metric']);
export type NudgeChoices = { on: boolean; kinds: Record<NudgeKind, boolean>; from: string; to: string };

export type Pause = { from: string; to: string; why: string | null };
export type Athlete = {
	goal: Goal; sport: string | null;
	/** Null until chosen. `levelOf` then judges from the log. */
	level: Level | null;
	days_per_week: number | null; minutes: number | null;
	/** Muscles that get more work, and joints that get less stress. */
	focus: number[]; protect: string[];
	step_goal: number; sleep_goal: number;
	targets: LiftTarget[]; weight_target: { kg: number; by: string | null } | null; event: { name: string; date: string } | null;
	nudges: NudgeChoices;
	/** Holidays, injuries and other breaks. Nothing inside one is missed, late or a broken streak. */
	pauses: Pause[];
	/** Own weekly set ranges by muscle: [low, high, most]. They replace the ones worked out from goal and level. */
	volume: Record<number, [number, number, number]>;
	tuning: Tuning;
};

const has = <T extends object>(set: T, key: unknown): key is keyof T => typeof key === 'string' && Object.hasOwn(set, key);
const within = (value: unknown, min: number, max: number): number | null => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;
const words = (value: unknown, max: number) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
const day = (value: unknown) => typeof value === 'string' && parseDateStr(value) ? value : null;
const clock = (value: unknown, usual: string) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : usual;
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** Saved goals come from other versions and from the API. Keep what makes sense, default the rest. */
export function readAthlete(raw: unknown): Athlete {
	const r = isObject(raw) ? raw : {};
	const nudges = isObject(r.nudges) ? r.nudges : {};
	const kinds = isObject(nudges.kinds) ? nudges.kinds : {};
	const target = isObject(r.weight_target) ? r.weight_target : null;
	const event = isObject(r.event) ? r.event : null;
	const kg = within(target?.kg, 20, 400);
	const eventName = words(event?.name, 60), eventDay = day(event?.date);
	return {
		goal: has(GOALS, r.goal) ? r.goal : 'general', sport: has(SPORTS, r.sport) ? r.sport : null, level: has(LEVELS, r.level) ? r.level : null,
		days_per_week: within(r.days_per_week, 1, 7) && Math.round(r.days_per_week as number), minutes: within(r.minutes, 10, 240) && Math.round(r.minutes as number),
		focus: Array.isArray(r.focus) ? [...new Set(r.focus.map(Number).filter((id) => MUSCLES[id]))].slice(0, 6) : [],
		protect: Array.isArray(r.protect) ? [...new Set(r.protect.filter((code): code is string => has(JOINTS, code)))] : [],
		step_goal: Math.round(within(r.step_goal, 500, 100000) ?? 8000), sleep_goal: within(r.sleep_goal, 4, 12) ?? 8,
		targets: (Array.isArray(r.targets) ? r.targets : []).flatMap((row): LiftTarget[] => {
			const name = isObject(row) ? words(row.name, 60) : null, load = isObject(row) ? within(row.kg, 0.5, 600) : null;
			return name && load ? [{ name, catalog_key: words(row.catalog_key, 200), kg: load, reps: Math.round(within(row.reps, 1, 50) ?? 1), by: day(row.by) }] : [];
		}).slice(0, 20),
		weight_target: kg ? { kg, by: day(target?.by) } : null, event: eventName && eventDay ? { name: eventName, date: eventDay } : null,
		pauses: (Array.isArray(r.pauses) ? r.pauses : []).flatMap((row): Pause[] => {
			const from = isObject(row) ? day(row.from) : null, to = isObject(row) ? day(row.to) : null;
			return from && to && to >= from ? [{ from, to, why: words((row as Record<string, unknown>).why, 60) }] : [];
		}).sort((a, b) => a.from.localeCompare(b.from)).slice(-40),
		volume: Object.fromEntries(Object.entries(isObject(r.volume) ? r.volume : {}).flatMap(([id, span]) => {
			const own = Array.isArray(span) ? span.map((n) => within(n, 0, 60)) : [];
			return MUSCLES[Number(id)] && own.length === 3 && own.every((n) => n != null) && own[0]! <= own[1]! && own[1]! <= own[2]! ? [[id, own as [number, number, number]]] : [];
		})),
		tuning: readTuning(r.tuning),
		nudges: {
			on: nudges.on !== false, from: clock(nudges.from, '08:00'), to: clock(nudges.to, '21:30'),
			kinds: Object.fromEntries((Object.keys(NUDGES) as NudgeKind[]).map((kind) => [kind, typeof kinds[kind] === 'boolean' ? kinds[kind] : !QUIET_BY_DEFAULT.has(kind)])) as Record<NudgeKind, boolean>
		}
	};
}

/** As it is saved. Settings left alone stay out, so they follow the defaults. */
export const packAthlete = (athlete: Athlete) => ({ ...athlete, tuning: packTuning(athlete.tuning) });
export const pausedOn = (athlete: Athlete, date: string): Pause | null => athlete.pauses.find((p) => p.from <= date && p.to >= date) ?? null;

/** The chosen level, or a guess from how long and how often someone has trained. */
export function levelOf(athlete: Athlete, logs: WorkoutHistory[], today: string): Level {
	if (athlete.level) return athlete.level;
	const done = logs.filter((log) => isFinished(log) && log.workout_date <= today);
	if (!done.length) return 'beginner';
	const first = done.reduce((min, log) => log.workout_date < min ? log.workout_date : min, today);
	const months = daysBetween(first, today) / 30.4;
	if (done.length >= 350 && months >= 36) return 'advanced';
	return done.length >= 60 && months >= 6 ? 'intermediate' : 'beginner';
}

/**
 * What a goal asks of each part of a program. Reps are the useful span for main and for smaller lifts.
 * Tuned on the reviews in `science.ts`: for size, weekly sets matter most and spreading them hardly at all;
 * for strength it is the other way round, with heavy loads done often and little gained past five sets.
 */
export type GoalRules = {
	volume: number; main: [number, number]; side: [number, number]; restMain: number; restSide: number; frequency: number;
	/** Share of weekly sets at 6 reps or fewer that suits the goal. */
	heavy: [number, number]; rir: [number, number];
	/** What each part of the analysis counts for. */
	weights: Record<Part, number>;
};
export const PARTS = { volume: 'Weekly volume', balance: 'Balance', frequency: 'Frequency', intensity: 'Loads and reps', recovery: 'Recovery', selection: 'Exercise choice', progress: 'Progression', time: 'Time and rest' } as const;
export type Part = keyof typeof PARTS;
const w = (volume: number, balance: number, frequency: number, intensity: number, recovery: number, selection: number, progress: number, time: number) => ({ volume, balance, frequency, intensity, recovery, selection, progress, time });
export const RULES: Record<Goal, GoalRules> = {
	muscle: { volume: 1, main: [5, 12], side: [8, 20], restMain: 150, restSide: 90, frequency: 2, heavy: [0, 0.4], rir: [0, 3], weights: w(32, 12, 8, 10, 12, 12, 9, 5) },
	strength: { volume: 0.6, main: [1, 6], side: [5, 12], restMain: 180, restSide: 90, frequency: 2, heavy: [0.3, 0.8], rir: [1, 4], weights: w(10, 10, 16, 24, 14, 14, 8, 4) },
	power: { volume: 0.5, main: [1, 5], side: [5, 12], restMain: 180, restSide: 90, frequency: 2, heavy: [0.4, 0.95], rir: [2, 5], weights: w(10, 10, 12, 22, 16, 20, 6, 4) },
	general: { volume: 0.6, main: [5, 12], side: [8, 15], restMain: 120, restSide: 60, frequency: 2, heavy: [0, 0.5], rir: [1, 4], weights: w(20, 22, 12, 8, 12, 10, 8, 8) },
	endurance: { volume: 0.45, main: [4, 10], side: [8, 20], restMain: 120, restSide: 60, frequency: 1.5, heavy: [0, 0.6], rir: [1, 4], weights: w(14, 18, 10, 10, 20, 14, 6, 8) },
	sport: { volume: 0.55, main: [3, 8], side: [6, 15], restMain: 150, restSide: 60, frequency: 1.5, heavy: [0.15, 0.7], rir: [2, 4], weights: w(14, 18, 10, 12, 18, 16, 6, 6) },
	maintain: { volume: 0.35, main: [4, 10], side: [6, 15], restMain: 120, restSide: 60, frequency: 1, heavy: [0, 0.6], rir: [1, 4], weights: w(24, 20, 8, 10, 10, 10, 4, 14) }
};

/**
 * Useful weekly sets per muscle for an intermediate lifter building muscle: the least that
 * works, the range to live in, and the most that still pays. Sets are counted by share, as
 * everywhere in the app, so a bench press is a full set of chest and part of one for triceps.
 * The spans follow the dose-response reviews listed in `science.ts`: growth starts at about four sets, pays best up
 * to about ten and keeps rising more slowly after. They are starting points, not limits, and anyone can set their own.
 */
const SPANS: Record<number, [number, number, number, number]> = {
	4: [6, 10, 18, 24], 2: [0, 4, 14, 20], 16: [5, 9, 20, 26], 17: [4, 7, 16, 22], 18: [0, 0, 10, 16], 12: [6, 10, 18, 24], 9: [6, 10, 22, 28], 26: [0, 4, 16, 24], 21: [0, 3, 12, 18],
	1: [5, 8, 18, 24], 13: [0, 4, 16, 22], 5: [5, 8, 18, 24], 19: [0, 2, 16, 24], 10: [6, 10, 18, 24], 11: [5, 8, 16, 21], 8: [4, 8, 20, 26], 23: [0, 3, 14, 20], 20: [0, 3, 14, 20], 22: [0, 0, 10, 16],
	7: [5, 8, 16, 22], 15: [0, 3, 16, 22], 24: [0, 0, 10, 14], 6: [3, 6, 16, 22], 14: [0, 3, 14, 20], 25: [0, 3, 14, 20], 3: [0, 2, 12, 18], 27: [0, 0, 10, 16]
};
const LEVEL_SCALE: Record<Level, number> = { beginner: 0.65, intermediate: 1, advanced: 1.15, elite: 1.25 };
/** Muscles a sport leans on, which a program for it should not leave short. */
const SPORT_MUSCLES: Record<string, number[]> = {
	bb: [16, 17, 7, 11], pl: [10, 8, 4, 5, 21], wl: [10, 8, 26, 21], sm: [8, 21, 9, 19], ca: [12, 6, 4, 5], gy: [12, 6, 25, 5], ff: [10, 8, 12, 25], ks: [8, 11, 25, 19],
	ru: [7, 15, 8, 23, 11], cy: [10, 8, 25], sw: [12, 5, 17, 18], cl: [12, 19, 13, 25], cb: [27, 14, 25, 9], fs: [11, 8, 20, 23, 10]
};
export type Span = { min: number; low: number; high: number; max: number; key: boolean };
export function spanFor(muscle: number, athlete: Athlete, level: Level): Span {
	const own = athlete.volume[muscle];
	if (own) return { min: Math.min(own[0], 4), low: own[0], high: own[1], max: own[2], key: own[0] > 0 };
	const [min, low, high, max] = SPANS[muscle] ?? [0, 0, 12, 18];
	const lean = athlete.sport && SPORT_MUSCLES[athlete.sport]?.includes(muscle);
	const focus = athlete.focus.includes(muscle);
	const scale = RULES[athlete.goal].volume * LEVEL_SCALE[level] * (focus ? 1.3 : lean && athlete.goal !== 'muscle' ? 1.2 : 1);
	// Keeping or complementing takes less than building. How much you can recover from hardly depends on the goal.
	const reach = LEVEL_SCALE[level] * (focus ? 1.2 : 1) * Math.sqrt(RULES[athlete.goal].volume);
	const roof = Math.max(0.9, LEVEL_SCALE[level]) * (focus ? 1.15 : 1);
	const tidy = (n: number) => Math.round(n * 2) / 2;
	const floor = lean || focus ? Math.max(low, 6) : low;
	return { min: tidy(Math.max(min, focus ? 4 : 0) * scale), low: tidy(floor * scale), high: tidy(Math.max(high * reach, floor * scale + 2)), max: tidy(max * roof), key: low >= 7 || !!lean || focus };
}
