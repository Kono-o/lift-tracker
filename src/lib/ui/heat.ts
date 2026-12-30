// Continuous effort ramp, from deep navy through sky blue to ice.
const STOPS: [number, [number, number, number]][] = [
 [0,[8,19,34]], [.25,[22,67,116]], [.5,[41,127,222]], [.72,[90,190,255]], [1,[221,247,255]]
];
const mix = (v: number): [number, number, number] => {
	const x = Math.max(0, Math.min(1, v));
	for (let i = 1; i < STOPS.length; i++) if (x <= STOPS[i][0]) {
		const [a, from] = STOPS[i - 1], [b, to] = STOPS[i], t = (x - a) / (b - a);
		return [0, 1, 2].map((c) => Math.round(from[c] + (to[c] - from[c]) * t)) as [number, number, number];
	}
	return STOPS[STOPS.length - 1][1];
};
const TABLE = Array.from({ length: 65 }, (_, i) => mix(i / 64));
export const heatRgb = (v: number) => TABLE[Math.round(Math.max(0, Math.min(1, v || 0)) * 64)];
/** A share from 0 to 1 as a CSS colour. */
export const heat = (v: number, alpha = 1) => { const [r, g, b] = heatRgb(v); return alpha === 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha})`; };
/** Colours for things that are different, not more or less: chart series and body areas. */
export const SERIES = ['#63c5ff', '#ef8acb', '#8793ff', '#42c9b0', '#c6a4ff'];
export const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
