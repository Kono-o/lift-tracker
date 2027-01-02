import type { Exercise } from '$lib/db';
import { nice, shortLift, timer } from '$lib/app/fmt';
import { targetText } from '$lib/app/routines';
import type { Brief } from '$lib/coach/session';
import { fitLift } from '$lib/training/places';
import { formatLoad } from '$lib/units';
import { shares, type Lift } from '$lib/ui/ring';
type Place = Parameters<typeof fitLift>[1];
/** What the coach asks of every lift of a workout. */
export const asked = (brief: Brief | null) => new Map(brief?.lifts.map((row) => [row.lift.id, row]));
const lift = (ex: Exercise, brief: ReturnType<typeof asked>) => brief.get(ex.id)?.lift;
/** How often, or how long. */
export const goalOf = (ex: Exercise, brief: ReturnType<typeof asked>) => { const l = lift(ex, brief); return l ? `${l.sets} × ${l.timed ? timer(l.seconds) : `${l.reps}${l.repsMax ? `–${l.repsMax}` : ''}`}` : targetText(ex); };
/** How much, as far as the gym has it. In kilograms. */
export const kgOf = (ex: Exercise, brief: ReturnType<typeof asked>, place: Place) => { const l = lift(ex, brief); return fitLift({ ...ex, current_weight: l ? l.kg : ex.current_weight }, place, true).current_weight; };
/** A workout for its ring. */
export function ringLifts(exercises: Exercise[], brief: ReturnType<typeof asked>, place: Place, units: Parameters<typeof formatLoad>[1]): Lift[] {
	const rows = exercises.filter((ex) => ex.target_sets > 0), kg = rows.map((ex) => kgOf(ex, brief, place) ?? 0), moved = shares(rows.map((ex, i) => { const l = lift(ex, brief); return Array.from({ length: Math.min(12, l?.sets ?? ex.target_sets) }, () => ex.exercise_type === 'time' ? 0 : kg[i] * (l?.reps ?? ex.target_reps)); }));
	return rows.map((ex, i) => ({ id: ex.id, name: nice(ex.name), short: shortLift(ex.name), load: kg[i] ? formatLoad(kg[i], units) : '', goal: goalOf(ex, brief), sets: moved[i] }));
}
