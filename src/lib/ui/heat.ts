/**
 * Colour means one thing here: what a number is about (the family) and how much of it there is (how far up the ramp).
 * Everything else on screen is black, white and grey.
 */
type Rgb = readonly [number, number, number];
export const FAMILIES = {
	/** Training and effort. */
	ember: ['#140203', '#5c0509', '#d0210a', '#ff6a14', '#ffb02e', '#ffe9b8'],
	/** The plan and the coach. */
	iris: ['#07061c', '#1f1b6b', '#4d48c8', '#8480f4', '#b9b8ff', '#eeedff'],
	/** The body itself. */
	orchid: ['#17020f', '#660736', '#cf2070', '#f2639f', '#ecaacb', '#f9e1ed'],
	/** Recovery, sleep and everything that heals. */
	jade: ['#01120f', '#064a3f', '#0f8f7c', '#3fcaa8', '#a6ecc6', '#ebfbe8'],
	/** Strength and where it is heading. */
	cobalt: ['#01081d', '#072f8e', '#1160e6', '#4497ff', '#a4d3ff', '#e8f5ff'],
	/** No subject: you, settings, accounts. */
	silver: ['#060607', '#26262b', '#5d5d66', '#9a9aa4', '#cfcfd6', '#f7f7f9']
} as const;
export type Family = keyof typeof FAMILIES;
/** The light on top of a page, from nothing to white hot. Every ramp passes through a neighbour's colour while it is still cold, which is what makes its edge glow. */
export const FIELDS: Record<Family | 'done', readonly string[]> = {
	ember: ['#000000', '#090322', '#2c0860', '#8c0a40', '#e01505', '#ff6c0e', '#ffc63a', '#fffdf0'],
	iris: ['#000000', '#03051f', '#0a1264', '#2b1fb4', '#5b3cf4', '#a070ff', '#f0a8e4', '#fff4fb'],
	orchid: ['#000000', '#0a0322', '#34086a', '#8d0a78', '#d80f63', '#ff4f6a', '#ffae86', '#fff3e6'],
	jade: ['#000000', '#01061f', '#04215c', '#015a86', '#008f96', '#14c493', '#b6f27c', '#fcffe6'],
	cobalt: ['#000000', '#05021f', '#170a66', '#1426c0', '#0a55ff', '#1fa2ff', '#92f0ec', '#f4fffd'],
	silver: ['#000000', '#06060c', '#191a26', '#363845', '#5d606e', '#8f92a0', '#cfd0d8', '#ffffff'],
	done: ['#000000', '#0d0322', '#420850', '#a81020', '#f43a06', '#ff8a12', '#ffcb48', '#fffdf0']
};
/** How hot each colour of a field is. */
export const HEATS = [0, .07, .17, .29, .43, .62, .8, 1] as const;
/** How hot a field gets at its foot. What is written there is white, except on the finished workout. */
export const FOOT = { done: .66, other: .47 } as const;
/** A field as a strip of 256 colours, mixed in light and not in numbers, so the middle of two colours is not muddy. */
export function strip(name: Family | 'done'): Uint8Array {
	const out = new Uint8Array(256 * 3), stops = FIELDS[name].map((hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 1.8));
	for (let n = 0, k = 1; n < 256; n++) { while (k < HEATS.length - 1 && n / 255 > HEATS[k]) k++; const x = (n / 255 - HEATS[k - 1]) / (HEATS[k] - HEATS[k - 1]), t = .5 * x + .5 * x * x * (3 - 2 * x); for (let c = 0; c < 3; c++) out[n * 3 + c] = Math.round((stops[k - 1][c] + (stops[k][c] - stops[k - 1][c]) * t) ** (1 / 1.8) * 255); }
	return out;
}
/** How hot a field is at a place, as shares of its width and height, while nothing moves. The same sum is in the shader of alive.ts. */
export function restingHeat(x: number, y: number, foot: number): number {
	const bend = .06 * Math.sin(x * 3.4 + .8) + .03 * Math.sin(x * 6.1 - y * 4 + 2);
	return Math.min(1, foot * Math.exp(-((Math.max(0, 1.02 - y - bend) / .45) ** 1.7)) * (1 + .17 * Math.sin(x * 2.3 - y * 5 + 1)));
}
const PARTS: Record<string, Rgb[]> = Object.fromEntries(Object.entries(FAMILIES).map(([name, list]) => [name, list.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb)]));
const AT = [0, .2, .46, .66, .84, 1];
export const clamp = (v: number, low = 0, high = 1) => Math.max(low, Math.min(high, v || 0));
export function heatRgb(v: number, family: Family = 'ember'): Rgb {
	const x = clamp(v), stops = PARTS[family];
	for (let i = 1; i < AT.length; i++) if (x <= AT[i]) {
		const t = (x - AT[i - 1]) / (AT[i] - AT[i - 1]), a = stops[i - 1], b = stops[i];
		return [0, 1, 2].map((c) => Math.round(a[c] + (b[c] - a[c]) * t)) as unknown as Rgb;
	}
	return stops[AT.length - 1];
}
/** A share from 0 to 1 as a CSS colour. */
export const heat = (v: number, family: Family = 'ember', alpha = 1) => { const [r, g, b] = heatRgb(v, family); return alpha === 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha})`; };
/** Colours for things that are different, not more or less. Each is the clearest step of its family. */
export const SERIES = ['#4497ff', '#ff8a2a', '#3fcaa8', '#f2639f', '#a39fff'];
/** The light of each workout of a routine, in order: its picture in looks/day-*.webp, and the clearest colour of it. */
export const LIGHTS = [['hot', '#ff3b2e'], ['pink', '#c935f2'], ['gold', '#ffa82e'], ['sea', '#12a6e6']] as const;
/** What each chart of the coach is about. */
export const FAMILY_OF: Record<string, Family> = { strength: 'cobalt', records: 'cobalt', dose: 'cobalt', intensity: 'ember', volume: 'ember', muscles: 'ember', load: 'ember', effort: 'ember', reps: 'ember', rest: 'ember', monotony: 'ember', sessions: 'ember', plan: 'iris', calendar: 'ember', times: 'ember', adherence: 'iris', discipline: 'iris', punctuality: 'iris', steps: 'ember', active: 'ember', sleep: 'jade', bedtimes: 'jade', sleep_debt: 'jade', heart: 'orchid', readiness: 'jade', feeling: 'jade', mark: 'jade', weight: 'orchid', body: 'orchid', phone: 'iris' };
export const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
