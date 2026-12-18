import type { Exercise } from '$lib/db';

/** Follow template order, alternating linked exercises by round. Manual entries can be out of order. */
export function* pendingSets(exercises: Exercise[], links: string[], reps: Record<string, number>, times: Record<string, unknown>) {
	const linked = new Set(links);
	for (let start = 0; start < exercises.length;) {
		let end = start;
		while (end + 1 < exercises.length && linked.has(exercises[end].id)) end++;
		const group = exercises.slice(start, end + 1);
		const rounds = Math.max(...group.map(ex => ex.target_sets));
		for (let index = 0; index < rounds; index++) {
			for (const exercise of group) {
				if (index >= exercise.target_sets) continue;
				const key = exercise.id + '-' + index;
				if (exercise.exercise_type === 'time' ? !times[key] : !reps[key]) yield { exercise, index };
			}
		}
		start = end + 1;
	}
}

export function nextSet(...args: Parameters<typeof pendingSets>) {
	return pendingSets(...args).next().value ?? null;
}
