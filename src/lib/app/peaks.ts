import type { Exercise } from '$lib/db';
/** What each lift asks for, next to the biggest one in the list, as numbers from 0 to 1. The ridges of a workout's field and the bars beside its lifts come from here. */
export function peaksOf(exercises: readonly Pick<Exercise, 'target_sets' | 'target_reps' | 'current_weight' | 'exercise_type' | 'target_minutes' | 'target_seconds'>[]): number[] {
	return shares(exercises.map((ex) => ex.target_sets * (ex.exercise_type === 'time' ? (ex.target_minutes * 60 + ex.target_seconds) * 6 : Math.max(1, ex.target_reps) * Math.max(10, ex.current_weight ?? 0))));
}
/** Square roots, so a plank does not vanish next to a deadlift. */
export function shares(amounts: readonly number[]): number[] {
	const top = Math.max(1, ...amounts);
	return amounts.map((n) => .22 + .78 * Math.sqrt(Math.max(0, n) / top));
}
