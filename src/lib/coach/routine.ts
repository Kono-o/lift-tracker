/** A routine as the coach sees it: days, lifts and the calendar they fall on. No client imports. */
import type { Exercise, ExerciseOverride } from '$lib/db';
import { daysBetween, parseDateStr } from '$lib/dates';
import { applyExerciseOverride } from '$lib/training/plan';
import { exerciseFrom, musclesFor, variationOf, type Variation } from '$lib/training/library';
import { estimateSeconds } from '$lib/workout/detail';

export type Lift = {
	id: string; name: string; catalog_key: string | null; setup_label: string | null; muscle_ids: number[]; timed: boolean;
	sets: number; reps: number; repsMax: number | null; seconds: number; kg: number | null; rest: number; increment: number;
	/** Goes straight into the next one. */
	linked: boolean;
};
export type Day = { id: string; name: string; lifts: Lift[] };
/** `slots` is the calendar: one entry per weekday from Sunday, or per day of a cycle. */
export type Routine = { id: string; name: string; weekly: boolean; anchor: string | null; slots: (string | null)[]; days: Day[]; /** A cycle that waits last moved on this day. What it held before can only be read from the logs. */ moved?: string };

type Rows = { routines: any[]; templates: any[]; week: any[]; exercises: Exercise[] };
/** From the rows the app and the API already load. */
export function readRoutine(rows: Rows, id?: string): Routine | null {
	const row = rows.routines.find((item) => id ? item.id === id : item.active);
	if (!row) return null;
	const library = new Map(rows.exercises.map((ex) => [ex.id, ex]));
	const days = rows.templates.filter((t) => t.routine_id === row.id).map((t): Day => ({
		id: t.id, name: t.name, lifts: (t.exercise_ids ?? []).flatMap((key: string) => {
			const ex = library.get(key);
			return ex ? [liftOf(applyExerciseOverride(ex, (t.exercise_overrides as Record<string, ExerciseOverride>)?.[key]), (t.superset_with_next ?? []).includes(key))] : [];
		})
	}));
	const weekly = row.schedule_mode !== 'cycle';
	const known = new Set(days.map((d) => d.id));
	const slots = (weekly ? Array.from({ length: 7 }, (_, d) => rows.week.find((w) => w.routine_id === row.id && w.day_of_week === d)?.template_id ?? null)
		: Array.from({ length: Math.max(1, row.cycle_length ?? 7) }, (_, i) => row.cycle_slots?.[i] ?? null)).map((slot) => slot && known.has(slot) ? slot : null);
	return { id: row.id, name: row.name, weekly, anchor: row.cycle_anchor_date ?? null, slots, days, ...(!weekly && row.moved_on ? { moved: row.moved_on } : {}) };
}
export const liftOf = (ex: Exercise, linked = false): Lift => ({
	id: ex.id, name: ex.name, catalog_key: ex.catalog_key ?? variationOf(ex)?.key ?? null, setup_label: ex.setup_label ?? null, muscle_ids: ex.catalog_muscle_ids ?? [], timed: ex.exercise_type === 'time',
	sets: ex.target_sets, reps: ex.target_reps ?? 0, repsMax: ex.target_reps_max && ex.target_reps_max > ex.target_reps ? ex.target_reps_max : null,
	seconds: (ex.target_minutes || 0) * 60 + (ex.target_seconds || 0), kg: ex.current_weight ?? null, rest: (ex.rest_minutes || 0) * 60 + (ex.rest_seconds || 0), increment: ex.increment || 0, linked
});
/** A catalog exercise with sensible targets, ready to be put in a routine. */
export function newLift(v: Variation, change: Partial<Lift> = {}): Lift {
	const base = exerciseFrom(v);
	return {
		id: `new:${v.key}`, name: base.name, catalog_key: v.key, setup_label: null, muscle_ids: base.catalog_muscle_ids, timed: base.exercise_type === 'time', sets: base.target_sets, reps: base.target_reps ?? 0, repsMax: null,
		seconds: (base.target_minutes ?? 0) * 60 + (base.target_seconds ?? 0), kg: base.current_weight, rest: base.rest_minutes * 60 + base.rest_seconds, increment: base.increment, linked: false, ...change
	};
}

const COMPOUND = new Set(['squat', 'hinge', 'lunge', 'hpush', 'vpush', 'hpull', 'vpull', 'olympic']);
export const variant = (lift: Pick<Lift, 'name' | 'catalog_key'>): Variation | null => variationOf(lift);
export const isCompound = (v: Variation | null) => !!v && COMPOUND.has(v.record.p);
/** The lifts a program is built around: heavy, many-joint and loaded. */
export const isMain = (lift: Lift): boolean => { const v = variant(lift); return !!v && !lift.timed && isCompound(v) && v.traits.fatigue >= 5 && v.traits.stability <= 7 && v.counts !== 'none' && v.counts !== 'assist'; };
export const shareOf = (lift: Lift) => musclesFor({ name: lift.name, catalog_key: lift.catalog_key, catalog_muscle_ids: lift.muscle_ids }).share;

/** Minutes for a day, counted as the rest of the app does. */
export const minutesOf = (day: Day): number => Math.round(day.lifts.reduce((sum, lift) => sum + estimateSeconds({
	exercise_type: lift.timed ? 'time' : 'reps', target_sets: lift.sets, target_reps: lift.repsMax ?? lift.reps, target_minutes: Math.floor(lift.seconds / 60), target_seconds: lift.seconds % 60,
	// Linked lifts share one rest.
	rest_minutes: 0, rest_seconds: lift.linked ? 10 : lift.rest
} as Exercise), 0) / 60);

/** Weekday from Sunday, or the place in the cycle. */
export const slotOn = (routine: Routine, date: string): number => routine.weekly ? parseDateStr(date)?.getDay() ?? 0 : routine.anchor ? ((daysBetween(routine.anchor, date) % routine.slots.length) + routine.slots.length) % routine.slots.length : 0;
export const dayOn = (routine: Routine, date: string): Day | null => routine.days.find((d) => d.id === routine.slots[slotOn(routine, date)]) ?? null;
/** How often each day comes round in a week. */
export const perWeek = (routine: Routine): Map<string, number> => {
	const out = new Map<string, number>();
	for (const slot of routine.slots) if (slot) out.set(slot, (out.get(slot) ?? 0) + 7 / routine.slots.length);
	return out;
};
