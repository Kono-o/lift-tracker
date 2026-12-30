/** Strength arithmetic: effort, loads, attempts and comparable scores. Kilograms throughout. */
import type { ExerciseSession, LoggedSet } from '$lib/training/analytics';
import { warmupSets } from '$lib/training/plates';

/**
 * How reps and load trade for one person on one lift. `k` is 30 in the usual Epley formula; a leg press needs
 * more, a deadlift often less. `shift` corrects how someone judges reps in reserve. `reps` is the longest set that says something.
 */
export type Curve = { k: number; shift: number; reps: number };
export const STANDARD: Curve = { k: 30, shift: 0, reps: 12 };
/**
 * Estimated max from a set, counting the reps left over. With the standard curve it is the same number as
 * everywhere else in the app. Past 12 total reps it is a guess, so none is made.
 */
export function maxFrom(kg: number, reps: number, rir: number | null = null, curve: Curve = STANDARD): number {
	const total = reps + (rir ? Math.max(0, Math.min(rir + curve.shift, 6)) : 0);
	if (!(kg > 0) || !(reps > 0) || total > curve.reps) return 0;
	return total === 1 ? kg : kg * (1 + total / curve.k);
}
// Use the forward model. Its one-rep exception and floating point rounding
// make inverting the formula unreliable at exactly the previous best.
export function repsToBeat(best: number, kg: number, curve: Curve): number {
	if (!(best > 0 && kg > 0)) return 0;
	for (let reps = 1; reps <= curve.reps; reps++) {
		if (maxFrom(kg, reps, 0, curve) > best + 1e-8) return reps;
	}
	return 0;
}

/** Share of the max that leaves `rir` reps after `reps`. */
export const shareFor = (reps: number, rir = 0, k = 30): number => { const total = Math.max(1, reps + rir); return total === 1 ? 1 : 1 / (1 + total / k); };
export const loadFor = (max: number, reps: number, rir = 0, k = 30): number => max * shareFor(reps, rir, k);
/** Reps left at a load, or null when the max is unknown. Negative means out of reach. */
export const rirAt = (max: number, kg: number, reps: number, k = 30): number | null => max > 0 && kg > 0 ? Math.round((k * (max / kg - 1) - reps) * 10) / 10 : null;
export const rpeOf = (rir: number) => 10 - rir;
/** To the nearest step you can load. Never up when `down` is set. */
export function snap(kg: number, step: number, down = false): number {
	const size = step > 0 ? step : 2.5;
	return Math.max(0, Math.round((down ? Math.floor(kg / size + 1e-6) : Math.round(kg / size)) * size * 100) / 100);
}

/**
 * Best estimate of today's max from recent sessions. Effort counts. Strength holds for about three weeks without
 * the lift and then fades slowly, so after a longer break the last known sessions still say something.
 */
export function currentMax(sessions: ExerciseSession[], today: string, dayGap: (from: string, to: string) => number, window = 56, how: { curve?: Curve; after?: number; rate?: number } = {}): number {
	const { curve = STANDARD, after = 21, rate = 1.5 } = how;
	const last = sessions.filter((s) => s.date <= today && s.sets.some((set) => set.kind !== 'warmup')).at(-1), quiet = last ? dayGap(last.date, today) : 0;
	// The window moves back with a break, up to a year.
	window += Math.min(365, Math.max(0, quiet - 14));
	let best = 0;
	for (const session of sessions) {
		if (session.assisted || session.date > today) continue;
		const age = dayGap(session.date, today);
		if (age > window) continue;
		// Old sessions of a lift still being trained say a little less than new ones. A break costs more.
		const fade = Math.max(0.7, 1 - Math.max(0, age - quiet - 14) / 7 * 0.01 - Math.max(0, quiet - after) / 7 * rate / 100);
		for (const set of session.sets) if (set.kind !== 'warmup') best = Math.max(best, maxFrom(set.kg, set.reps ?? 0, set.rir, curve) * fade);
	}
	return best;
}

/** What to do with the next set after seeing this one. For live use between sets. */
export function nextSet(done: Pick<LoggedSet, 'kg' | 'reps' | 'rir'>, want: { reps: number; repsMax?: number | null; rir: number }, step = 2.5, k = 30): { kg: number; change: 'up' | 'down' | 'same'; why: string } {
	const reps = done.reps ?? 0;
	const same = { kg: done.kg, change: 'same' as const, why: 'On target. Keep the load.' };
	if (!(done.kg > 0) || !reps) return same;
	const spare = done.rir ?? (reps >= (want.repsMax ?? want.reps) ? want.rir : Math.max(0, want.rir - (want.reps - reps)));
	const off = reps + spare - (want.reps + want.rir);
	const max = done.kg * (1 + Math.min(20, reps + spare) / k);
	if (reps < want.reps - 1 || (done.rir != null && off <= -2)) {
		const kg = Math.min(done.kg - step, snap(max * 0.98 * shareFor(want.reps, want.rir, k), step));
		return kg > 0 ? { kg, change: 'down', why: `That was about ${Math.abs(off) === 1 ? 'a rep' : `${Math.abs(off)} reps`} short of the plan. Take a little off to keep the next sets useful.` } : same;
	}
	if (done.rir != null && off >= 2 && reps >= want.reps) {
		const kg = Math.max(done.kg + step, snap(max * shareFor(want.reps, want.rir, k), step, true));
		return { kg: Math.min(kg, snap(done.kg * 1.1, step) || kg), change: 'up', why: `You had about ${off} reps more than planned.` };
	}
	return same;
}

export type WarmUp = { kg: number; reps: number };
/** Ramp to a working weight. Heavier work gets more steps and a single close to it. */
export function warmUp(kg: number, reps: number, bar = 20, smallest = 1.25): WarmUp[] {
	const rows = warmupSets(kg, Math.min(bar, kg), smallest).map((row) => ({ kg: row.load, reps: row.reps }));
	if (reps <= 3 && kg >= bar * 4) rows.push({ kg: snap(kg * 0.93, smallest * 2), reps: 1 });
	return rows.filter((row, i) => row.kg < kg && (!i || row.kg > rows[i - 1].kg));
}

/** Three meet attempts: one you would hit on a bad day, one that sets up the last, and the goal. */
export function attempts(max: number, goal: number | null = null, step = 2.5): { opener: number; second: number; third: number; safe_third: number } {
	const top = goal && goal > max * 0.97 && goal < max * 1.06 ? goal : max * 1.01;
	return { opener: snap(max * 0.91, step), second: snap(max * 0.965, step), third: snap(top, step), safe_third: snap(max * 0.985, step) };
}

const DOTS = {
	male: [-0.000001093, 0.0007391293, -0.1918759221, 24.0900756, -307.75076],
	female: [-0.0000010706, 0.0005158568, -0.1126655495, 13.6175032, -57.96288]
};
/** DOTS points for a total: strength compared across body weights. Null outside the formula's range. */
export function dots(total: number, bodyKg: number, sex: string | null | undefined): number | null {
	if (!(total > 0) || !(bodyKg >= 40 && bodyKg <= 210) || (sex !== 'male' && sex !== 'female')) return null;
	const c = DOTS[sex], w = Math.min(bodyKg, sex === 'female' ? 150 : 210);
	return Math.round(total * 500 / (((c[0] * w + c[1]) * w + c[2]) * w * w + c[3] * w + c[4]) * 10) / 10;
}
