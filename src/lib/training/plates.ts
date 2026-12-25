/** Plate loading and warm-up ramps. All loads are kilograms unless a unit is given. */
export const PLATES = {
	kg: [25, 20, 15, 10, 5, 2.5, 1.25],
	lb: [45, 35, 25, 10, 5, 2.5]
} as const;
export const BARS = { kg: [20, 15, 10, 0], lb: [45, 35, 15, 0] } as const;
export type LoadUnit = keyof typeof PLATES;

/** Plates for one side, in the same unit as `total`. `off` is what cannot be loaded. */
export function platesPerSide(total: number, bar: number, plates: readonly number[]) {
	let left = Math.round(((total - bar) / 2) * 1000);
	const out: number[] = [];
	if (!Number.isFinite(left) || left < 0) return { plates: out, off: 0, belowBar: total < bar };
	for (const plate of [...plates].sort((a, b) => b - a)) {
		const size = Math.round(plate * 1000);
		while (size > 0 && left >= size && out.length < 40) {
			out.push(plate);
			left -= size;
		}
	}
	return { plates: out, off: (left * 2) / 1000, belowBar: false };
}

export type WarmupSet = { load: number; reps: number };
/** A short ramp: bar, half, about 70%, about 85%. Light lifts need fewer steps. */
export function warmupSets(working: number, bar: number, smallest: number): WarmupSet[] {
	if (!(working > 0)) return [];
	const step = smallest > 0 ? smallest * 2 : 2.5;
	const round = (load: number) => Math.max(bar, bar + Math.round((load - bar) / step) * step);
	const plan: WarmupSet[] = [
		...(bar > 0 ? [{ load: bar, reps: 10 }] : []),
		{ load: round(working * 0.5), reps: 5 },
		{ load: round(working * 0.7), reps: 3 },
		{ load: round(working * 0.85), reps: 1 }
	];
	const out: WarmupSet[] = [];
	for (const set of plan) {
		const load = Math.round(set.load * 100) / 100;
		if (load <= 0 || load >= working * 0.92) continue;
		if (out.length && load <= out[out.length - 1].load) continue;
		out.push({ load, reps: set.reps });
	}
	return out;
}
