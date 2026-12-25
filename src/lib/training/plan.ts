/** What a routine asks for on a given day. Shared by the app and the API, so no client imports. */
import type { Exercise, ExerciseOverride, Routine } from '$lib/db';
import { daysBetween, parseDateStr } from '$lib/dates';
import { sanitizeBaseKg, sanitizeSets } from '$lib/exerciseSanitize';

/** Merge a template's per-day override into an exercise row (non-destructive). */
export function applyExerciseOverride(
	exercise: Exercise,
	override: ExerciseOverride | null | undefined,
): Exercise {
	if (!override) return exercise;
	const merged: Exercise = { ...exercise, override };
	const numberKeys = [
		"target_sets",
		"target_reps",
		"target_reps_max",
		"target_minutes",
		"target_seconds",
		"rest_minutes",
		"rest_seconds",
		"increment",
	] as const;
	for (const key of numberKeys) {
		const value = override[key];
		if (typeof value === "number" && Number.isFinite(value)) {
			(merged as unknown as Record<string, number>)[key] = value;
		}
	}
	merged.target_sets = sanitizeSets(merged.target_sets);
	if (!merged.target_reps_max || merged.target_reps_max <= merged.target_reps) merged.target_reps_max = null;
	if (override.current_weight !== undefined) {
		merged.current_weight = override.current_weight == null ? null : sanitizeBaseKg(override.current_weight);
	}
	return merged;
}

/**
 * Resolve which template a routine assigns to a calendar date.
 * Weekly routines return null here — callers use the materialized weekday schedule.
 */
export function resolveRoutineTemplateForDate(
	routine: Pick<
		Routine,
		"schedule_mode" | "cycle_length" | "cycle_anchor_date" | "cycle_slots"
	> | null,
	dateStr: string,
): string | null {
	if (!routine || routine.schedule_mode !== "cycle") return null;
	const slots = Array.isArray(routine.cycle_slots) ? routine.cycle_slots : [];
	const length = Math.max(1, Math.min(28, routine.cycle_length ?? (slots.length || 1)));
	if (slots.length === 0) return null;
	const anchorStr = routine.cycle_anchor_date;
	if (!anchorStr) return null;
	if (!parseDateStr(anchorStr) || !parseDateStr(dateStr)) return null;
	const diffDays = daysBetween(anchorStr, dateStr);
	const idx = ((diffDays % length) + length) % length;
	return slots[idx] ?? null;
}
