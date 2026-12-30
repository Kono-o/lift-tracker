/**
 * Squat, bench press and deadlift next to other lifters. From 809,986 results of drug-tested meets
 * (van den Hoek 2024), as multiples of body weight at the 10th, 50th and 90th percentile. These are people
 * who compete, so the middle of this table is far above the middle of a gym.
 */
export type BigLift = 'squat' | 'bench' | 'deadlift';
type Row = [upTo: number, squat: [number, number, number], bench: [number, number, number], deadlift: [number, number, number]];
const NORMS: Record<'male' | 'female', Row[]> = {
	male: [
		[59, [1.46, 2.18, 2.95], [1.03, 1.54, 2.29], [1.9, 2.71, 3.49]], [66, [1.59, 2.3, 2.95], [1.09, 1.56, 2.06], [2.03, 2.8, 3.47]], [74, [1.69, 2.33, 2.91], [1.15, 1.58, 2.01], [2.1, 2.77, 3.38]], [83, [1.71, 2.29, 2.83], [1.16, 1.56, 1.96], [2.08, 2.68, 3.24]],
		[93, [1.66, 2.2, 2.72], [1.14, 1.52, 1.89], [1.99, 2.54, 3.06]], [105, [1.58, 2.1, 2.59], [1.09, 1.46, 1.83], [1.86, 2.38, 2.87]], [120, [1.47, 1.98, 2.45], [1.02, 1.4, 1.75], [1.69, 2.18, 2.64]], [Infinity, [1.25, 1.78, 2.24], [0.87, 1.26, 1.59], [1.38, 1.89, 2.33]]
	],
	female: [
		[47, [1.22, 1.79, 2.4], [0.74, 1.07, 1.58], [1.64, 2.29, 2.96]], [52, [1.27, 1.8, 2.39], [0.74, 1.04, 1.45], [1.66, 2.25, 2.88]], [57, [1.26, 1.78, 2.32], [0.72, 1.02, 1.4], [1.64, 2.2, 2.77]], [63, [1.22, 1.73, 2.24], [0.7, 0.98, 1.33], [1.59, 2.1, 2.65]],
		[69, [1.18, 1.67, 2.16], [0.67, 0.93, 1.27], [1.52, 2.01, 2.52]], [76, [1.15, 1.62, 2.1], [0.64, 0.9, 1.24], [1.46, 1.93, 2.42]], [84, [1.06, 1.51, 1.97], [0.6, 0.84, 1.15], [1.36, 1.78, 2.23]], [Infinity, [0.85, 1.28, 1.73], [0.5, 0.7, 0.98], [1.07, 1.48, 1.9]]
	]
};
/** Middle of each age group against ages 18 to 35, from the same data. */
const AGE: Record<'male' | 'female', { squat: [number, number][]; bench: [number, number][] }> = {
	male: { squat: [[18, 0.84], [36, 1], [60, 0.89], [80, 0.71], [200, 0.49]], bench: [[36, 1], [60, 0.97], [200, 0.79]] },
	female: { squat: [[18, 0.84], [36, 1], [60, 0.88], [80, 0.68], [200, 0.39]], bench: [[36, 1], [60, 0.94], [200, 0.75]] }
};
const PLACE = { squat: 1, bench: 2, deadlift: 3 } as const;
/** Normal curve, split at the middle because the upper half of these results is wider than the lower. */
const share = (z: number) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
export type Standing = { lift: BigLift; kg: number; ratio: number; /** 1 to 99, among people of the same sex, age group and weight class who compete. */ percentile: number; middle_kg: number; next: { percentile: number; kg: number } | null };
export function standingOf(lift: BigLift, kg: number, bodyKg: number, sex: string | null, age: number | null): Standing | null {
	if (!(kg > 0) || !(bodyKg >= 35 && bodyKg <= 250) || (sex !== 'male' && sex !== 'female')) return null;
	const [low, mid, high] = NORMS[sex].find(([to]) => bodyKg <= to)![PLACE[lift]], fade = age ? AGE[sex][lift === 'bench' ? 'bench' : 'squat'].find(([to]) => age < to)?.[1] ?? 1 : 1;
	const ratio = kg / bodyKg, at = ratio / fade, z = at >= mid ? (at - mid) / ((high - mid) / 1.2816) : (at - mid) / ((mid - low) / 1.2816);
	const percentile = Math.max(1, Math.min(99, Math.round(100 * share(z)))), goal = [10, 25, 50, 75, 90].find((p) => p > percentile), zs: Record<number, number> = { 10: -1.2816, 25: -0.6745, 50: 0, 75: 0.6745, 90: 1.2816 };
	const kgAt = (p: number) => Math.round((mid + (zs[p] >= 0 ? (high - mid) : (mid - low)) / 1.2816 * zs[p]) * fade * bodyKg * 2) / 2;
	return { lift, kg: Math.round(kg * 10) / 10, ratio: Math.round(ratio * 100) / 100, percentile, middle_kg: kgAt(50), next: goal ? { percentile: goal, kg: kgAt(goal) } : null };
}
/** The lift that trails the others by the most, if the gap is worth talking about. */
export function lagging(list: Standing[]): { lift: BigLift; behind: number } | null {
	if (list.length < 3) return null;
	const sorted = [...list].sort((a, b) => a.percentile - b.percentile), behind = Math.round((sorted[1].percentile + sorted[2].percentile) / 2 - sorted[0].percentile);
	return behind >= 18 ? { lift: sorted[0].lift, behind } : null;
}
