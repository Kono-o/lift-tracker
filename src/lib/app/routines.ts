/** Everything that writes a routine. Screens describe what they want; the rules about shared exercises and schedules live here. */
import { db, formatDbError, isPersistedExerciseId, type Exercise, type ExerciseOverride, type Routine as RoutineRow, type Template } from '$lib/db';
import { applyExerciseOverride } from '$lib/training/plan';
import { normalizeDraftExercise } from '$lib/exerciseSanitize';
import { exerciseFrom, type Variation } from '$lib/training/library';
import { liftOf, type Day, type Lift, type Routine } from '$lib/coach/routine';
import { readProgram, type Program } from '$lib/workout/program';
import { isRetryable } from '$lib/workout/outbox';
import type { AppStore } from './app.svelte';
import { kit } from '$lib/training/kit.svelte';

export const problem = (cause: unknown) => isRetryable(cause) ? 'No connection. Routines can be changed when you are back online.' : formatDbError(cause);

/** An exercise in a workout being edited. `own` keeps its targets for this workout only; `linked` goes straight into the next one. */
export type Row = Exercise & { own: boolean; linked: boolean };
export const rowsOf = (template: Template): Row[] => template.exercises.map((ex) => ({ ...ex, own: !!ex.override, linked: !!ex.superset_with_next || !!template.superset_with_next?.includes(ex.id) }));
let made = 0;
export const newRow = (v: Variation, label = ''): Row => {
	const base = exerciseFrom(v);
	return { ...base, id: `temp-${Date.now()}-${made++}`, user_id: '', target_reps: base.target_reps ?? 0, target_reps_max: null, target_minutes: base.target_minutes ?? 0, target_seconds: base.target_seconds ?? 0, setup_label: label || null, notes: null, own: false, linked: false };
};
export const ownRow = (name: string): Row => ({ id: `temp-${Date.now()}-${made++}`, user_id: '', name: name.slice(0, 40), exercise_type: 'reps', target_sets: 3, target_reps: 8, target_reps_max: 12, target_minutes: 0, target_seconds: 30, rest_minutes: 1, rest_seconds: 30, increment: 2.5, current_weight: null, catalog_key: null, setup_label: null, catalog_muscle_ids: [], notes: null, own: false, linked: false });

const VALUES = ['target_sets', 'target_reps', 'target_reps_max', 'target_minutes', 'target_seconds', 'rest_minutes', 'rest_seconds', 'increment', 'current_weight'] as const;
const values = (row: Exercise): ExerciseOverride => Object.fromEntries(VALUES.map((key) => [key, key === 'target_reps_max' ? row[key] ?? 0 : row[key]])) as ExerciseOverride;

/** Save one workout. Exercises are shared between workouts, so targets marked as own go to the workout and leave the exercise alone. */
export async function saveRows(app: AppStore, templateId: string, rows: Row[]): Promise<Exercise[]> {
	const list = rows.map((row) => { const copy = { ...row }; normalizeDraftExercise(copy); return copy; });
	const base = list.map((row) => { const held = row.own ? app.exerciseLibrary.find((ex) => ex.id === row.id) : null; return held ? { ...row, ...Object.fromEntries(VALUES.map((key) => [key, held[key]])) } : row; });
	const saved = await db.saveTemplateExercises(templateId, base as Parameters<typeof db.saveTemplateExercises>[1]);
	const overrides: Record<string, ExerciseOverride> = {}, chain: string[] = [];
	saved.forEach((ex, i) => { if (list[i]?.own && isPersistedExerciseId(list[i].id)) overrides[ex.id] = values(list[i]); if (list[i]?.linked && i < saved.length - 1) chain.push(ex.id); });
	await db.saveTemplateOverrides(templateId, overrides, chain);
	const byId = new Map(saved.map((ex) => [ex.id, ex]));
	const shown = saved.map((ex) => ({ ...(overrides[ex.id] ? applyExerciseOverride(ex, overrides[ex.id]) : ex), superset_with_next: chain.includes(ex.id) }));
	app.setTemplates(app.templates.map((t) => t.id === templateId ? { ...t, exercises: shown, exercise_ids: saved.map((ex) => ex.id), exercise_overrides: overrides, superset_with_next: chain }
		// Another workout may use the same exercise and shows its new targets too.
		: t.exercises.some((ex) => byId.has(ex.id)) ? { ...t, exercises: t.exercises.map((ex) => { const now = byId.get(ex.id); return now ? { ...(ex.override ? applyExerciseOverride(now, ex.override) : now), superset_with_next: ex.superset_with_next } : ex; }) } : t));
	app.setLibrary([...app.exerciseLibrary.filter((ex) => !byId.has(ex.id)), ...saved]);
	return shown;
}

/** When a routine's workouts happen. Seven slots from Sunday, or one for each day of a cycle. */
export type Slots = { weekly: boolean; anchor: string; slots: (string | null)[] };
export async function readSlots(app: AppStore, routine: RoutineRow): Promise<Slots> {
	if (routine.schedule_mode === 'cycle') return { weekly: false, anchor: kit.waiting[routine.id]?.anchor ?? routine.cycle_anchor_date ?? app.REAL_TODAY_STR, slots: Array.from({ length: Math.max(1, routine.cycle_length ?? 1) }, (_, i) => routine.cycle_slots?.[i] ?? null) };
	const rows = routine.id === app.activeRoutineId ? app.schedule : await db.getRoutineSchedule(routine.id);
	return { weekly: true, anchor: app.REAL_TODAY_STR, slots: Array.from({ length: 7 }, (_, day) => rows.find((row) => row.day_of_week === day)?.template_id ?? null) };
}
export async function saveSlots(app: AppStore, routine: RoutineRow, next: Slots) {
	if (next.weekly) {
		if (routine.schedule_mode === 'cycle') await db.resetRoutineToWeekly(routine.id);
		await db.saveRoutineSchedule(routine.id, next.slots.map((template_id, day_of_week) => ({ day_of_week, template_id })));
	} else await db.saveRoutineCycle(routine.id, next.slots.length, next.anchor, next.slots);
	// A cycle that waits counts from the day somebody just set.
	const today = app.REAL_TODAY_STR, held = kit.waiting[routine.id];
	if (held && (next.weekly || held.anchor !== next.anchor)) kit.setWaiting(routine.id, next.weekly ? null : { anchor: next.anchor, sent: next.anchor, from: today, moved: today });
	await app.refresh();
}

const names = (days: Day[]) => { const seen = new Set<string>(); return days.map((d) => { let name = d.name.slice(0, 18).trim(), n = 2; while (seen.has(name.toUpperCase())) name = `${d.name.slice(0, 15).trim()} ${n++}`; seen.add(name.toUpperCase()); return name; }); };
/** A routine the coach wrote, saved as a new one. */
export async function saveDesign(routine: Routine, name: string, today: string) {
	const title = names(routine.days);
	return db.importRoutineFromText(JSON.stringify({
		format: 'lift-tracker-routine', schemaVersion: 3, meta: { name: name.trim().slice(0, 18) || 'My routine' },
		schedule: { mode: routine.weekly ? 'weekly' : 'cycle', anchorDate: routine.anchor ?? today, cycleLength: routine.slots.length, slots: routine.weekly ? null : routine.slots },
		weekKeys: routine.weekly ? Object.fromEntries(routine.slots.map((slot, i) => [['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][i], slot])) : {},
		templates: routine.days.map((day, i) => ({ key: day.id, name: title[i], exercises: day.lifts.map((l) => ({
			name: l.name.slice(0, 40).trim(), type: l.timed ? 'time' : 'reps', sets: l.sets, reps: l.reps, repsMax: l.repsMax, durationSec: l.seconds, loadKg: l.kg, restSec: l.rest,
			progressKg: l.timed ? undefined : l.increment, progressSec: l.timed ? l.increment : undefined, supersetWithNext: l.linked, catalogKey: l.catalog_key, setup: l.setup_label, muscleIds: l.muscle_ids
		})) }))
	}));
}

const apply = (row: Row, l: Lift): Row => ({ ...row, target_sets: l.sets, target_reps: l.reps, target_reps_max: l.repsMax, target_minutes: Math.floor(l.seconds / 60), target_seconds: l.seconds % 60, rest_minutes: Math.floor(l.rest / 60), rest_seconds: l.rest % 60, increment: l.increment, current_weight: l.kg, linked: l.linked });
const fresh = (l: Lift): Row => apply({ ...ownRow(l.name), exercise_type: l.timed ? 'time' : 'reps', catalog_key: l.catalog_key, setup_label: l.setup_label, catalog_muscle_ids: l.muscle_ids }, l);
/** Write the coach's changes into a routine that belongs to this person. */
export async function saveChanges(app: AppStore, routine: RoutineRow, before: Routine, after: Routine) {
	for (const day of after.days) {
		const old = before.days.find((d) => d.id === day.id), template = app.templates.find((t) => t.id === day.id);
		if (!old || !template || JSON.stringify(old.lifts) === JSON.stringify(day.lifts)) continue;
		const held = new Map(rowsOf(template).map((row) => [row.id, row]));
		await saveRows(app, day.id, day.lifts.map((l) => { const row = held.get(l.id); return row ? apply(row, l) : fresh(l); }));
	}
	if (JSON.stringify(before.slots) !== JSON.stringify(after.slots)) await saveSlots(app, routine, { weekly: after.weekly, anchor: after.anchor ?? app.REAL_TODAY_STR, slots: after.slots });
	else await app.refresh();
}
/** A name nobody uses yet, so two new workouts are never mixed up. */
export const freeName = (base: string, taken: string[]) => { const used = new Set(taken.map((n) => n.toUpperCase())); let name = base, n = 2; while (used.has(name.toUpperCase())) name = `${base.slice(0, 15)} ${n++}`; return name; };
/** "3 × 8–12 · 60 kg · rest 1:30" */
export const targetText = (ex: Pick<Exercise, 'exercise_type' | 'target_sets' | 'target_reps' | 'target_reps_max' | 'target_minutes' | 'target_seconds'>) => {
	const secs = (ex.target_minutes ?? 0) * 60 + (ex.target_seconds ?? 0);
	return ex.exercise_type === 'time' ? `${ex.target_sets} × ${secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} min` : `${secs} s`}` : `${ex.target_sets} × ${ex.target_reps}${ex.target_reps_max ? `–${ex.target_reps_max}` : ''}`;
};

/** Any routine of this person the way the coach reads it, active or not. */
export const asRoutine = (app: AppStore, row: Pick<RoutineRow, 'id' | 'name'>, { weekly, anchor, slots }: Slots): Routine => {
	const days = app.templates.filter((t) => t.routine_id === row.id && t.exercises.length).map((t): Day => ({ id: t.id, name: t.name, lifts: t.exercises.map((ex) => liftOf(ex, !!ex.superset_with_next || !!t.superset_with_next?.includes(ex.id))) }));
	return { id: row.id, name: row.name, weekly, anchor, slots: slots.map((id) => days.some((d) => d.id === id) ? id : null), days };
};
/** The same for a file, or for a routine of someone else. */
export const fromProgram = (plan: Program, id = 'file'): Routine => ({ id, name: plan.name, weekly: plan.mode === 'weekly', anchor: plan.anchor || null, slots: plan.days, days: plan.templates.map((t) => ({ id: t.key, name: t.name, lifts: t.exercises.map((m, i): Lift => ({
	id: `${t.key}/${i}`, name: m.name, catalog_key: m.catalogKey ?? null, setup_label: m.setup ?? null, muscle_ids: m.muscleIds ?? [], timed: m.type === 'time', sets: m.sets, reps: m.reps, repsMax: m.repsMax ?? null, seconds: m.durationSec, kg: m.loadKg || null, rest: m.restSec, increment: m.type === 'time' ? m.progressSec : m.progressKg, linked: m.supersetWithNext
})) })) });
export const readShared = async (id: string): Promise<Routine> => fromProgram(readProgram((await db.exportRoutineToJson(id)).json), id);

export type RoutineItem = AppStore['preloadedRoutineList'][number];
/** Followed routines are only taken off the list. Own ones are gone for good, and another one takes over if it was the active one. */
export async function dropRoutine(app: AppStore, item: RoutineItem) {
	if (item.source === 'bookmarked') await db.removeBookmarkFromList(item.id);
	else {
		if (app.activeRoutineId === item.id) await db.setActiveRoutine(app.preloadedRoutineList.find((r) => r.id !== item.id)?.id ?? null);
		await db.deleteRoutine(item.id);
	}
	await app.refresh();
}
/** An own copy that can be changed. It replaces the followed one in the list. */
export async function takeCopy(app: AppStore, id: string): Promise<string> {
	const made = await db.copyRoutine(id), followed = app.preloadedRoutineList.some((r) => r.id === id && r.source === 'bookmarked'), active = app.activeRoutineId === id;
	if (followed) await db.removeBookmarkFromList(id).catch((cause) => console.warn('bookmark not removed', cause));
	if (active) await app.activateRoutine(made.id); else await app.refresh();
	return made.id;
}
