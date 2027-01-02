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
/** What the field on top of a page is made of, from its cold edge to its pale foot. */
export const FIELDS: Record<Family | 'done', readonly string[]> = {
	ember: ['#520000', '#c40c00', '#ff1c00', '#ff7600', '#ff9c12', '#ffc06a'],
	iris: ['#1c0a4a', '#3a1f9c', '#5b48e0', '#8f7cf0', '#b892e6', '#e9c3d6'],
	orchid: ['#2b0430', '#7a0b52', '#d3125f', '#f5476f', '#ff8a86', '#ffc4a8'],
	jade: ['#00243a', '#00506e', '#008a8f', '#12b59a', '#3fc39a', '#a9e8b4'],
	cobalt: ['#0a0a5a', '#0a22b0', '#0a4dff', '#1f8bff', '#4fb4ff', '#a8dcff'],
	silver: ['#0c0d14', '#252833', '#474c5c', '#6d7385', '#969cab', '#c9c9cf'],
	done: ['#520000', '#d31a00', '#ff5a00', '#ff9a10', '#ffc04a', '#fff0cf']
};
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
