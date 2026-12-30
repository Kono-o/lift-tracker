/** Which numbers a set of this exercise can hold. */
import type { Exercise } from '$lib/db';
import { takesDistance, takesWeight, variationOf } from '$lib/training/library';

export function fieldsOf(exercise: Exercise, timedLoads: boolean, seen: { topKg: number; distance: number } = { topKg: 0, distance: 0 }) {
	const v = variationOf(exercise), timed = exercise.exercise_type === 'time';
	return {
		v, timed,
		loads: !timed || (timedLoads && (takesWeight(v) || !!exercise.current_weight || seen.topKg > 0)),
		covers: timed && timedLoads && (takesDistance(v) || seen.distance > 0),
		/** Cardio reads in km or miles, carries and sleds in metres or yards. */
		long: v?.record.k === 'cardio'
	};
}
export const TAG_NAMES: Record<string, string> = { '': 'Work', warmup: 'Warm-up', drop: 'Drop', failure: 'Failure' };
export const RECORD_NAMES: Record<string, string> = { weight: 'Heaviest', reps: 'Most reps', e1rm: 'Best est. max', time: 'Longest', distance: 'Furthest' };
