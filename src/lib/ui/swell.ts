import { SAMPLES } from './plot';
const ease = (x: number) => x * x * (3 - 2 * x);
/** The ground of a slider: it climbs up to where the finger is, the higher the more, and falls off behind it. Without an answer it lies low and waits. */
export function swell(at: number | null, share = at ?? 0): number[] {
	return Array.from({ length: SAMPLES }, (_, i) => {
		const x = i / (SAMPLES - 1); if (at == null) return .11 + .035 * Math.sin(x * 9 + .6) + .02 * Math.sin(x * 21);
		const top = .2 + .72 * share, foot = .09 + .02 * Math.sin(x * 14);
		return x <= at ? foot + (top - foot) * ease(at > .001 ? x / at : 1) ** 1.25 : foot + (top - foot) * Math.exp(-(((x - at) / .085) ** 2));
	});
}
/** What one to five means for a question, in a word each. */
export const WORDS: Record<string, readonly string[]> = {
	energy: ['Empty', 'Low', 'Okay', 'Good', 'Full'], sleep_quality: ['Bad', 'Poor', 'Okay', 'Good', 'Great'], stress: ['Calm', 'A little', 'Some', 'High', 'A lot'],
	soreness: ['None', 'A little', 'Some', 'Sore', 'Very sore'], enjoyment: ['Not at all', 'Meh', 'Fine', 'Fun', 'Loved it']
};
