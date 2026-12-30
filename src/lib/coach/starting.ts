/**
 * A first load for a lift someone has never done, from the ones they have. The ratios are rules of thumb between
 * trained lifters' maxes, not research; the person's own lifts pull them into place and the answer stays cautious.
 */
import { daysBetween } from '$lib/dates';
import { isLoaded, variationOf, type Variation } from '$lib/training/library';
import type { Coach } from './coach';
import { bodyShare, setLoadFrom } from './estimate';
import { newLift, type Lift } from './routine';
import { loadFor, snap } from './strength';

type Family = 'push' | 'pull' | 'squat' | 'hinge';
/** Max next to a bench press, on the usual equipment. Dumbbells count one hand; pull-ups and dips count the body. */
const TYPICAL: Record<string, [Family, number]> = {
	'bench-press': ['push', 1], 'incline-bench-press': ['push', 0.8], 'decline-bench-press': ['push', 1.02], 'close-grip-bench-press': ['push', 0.9], 'floor-press': ['push', 0.93], 'larsen-press': ['push', 0.93], 'overhead-press': ['push', 0.62], 'push-press': ['push', 0.76], 'chest-press': ['push', 0.95], 'machine-shoulder-press': ['push', 0.65],
	dip: ['push', 1.12], 'chest-fly': ['push', 0.2], 'lateral-raise': ['push', 0.1], 'front-raise': ['push', 0.11], 'arnold-press': ['push', 0.22], 'triceps-pushdown': ['push', 0.4], 'skull-crusher': ['push', 0.38], 'overhead-triceps-extension': ['push', 0.34], 'push-up': ['push', 0.95],
	'bent-over-row': ['pull', 0.88], 'pendlay-row': ['pull', 0.85], 't-bar-row': ['pull', 0.8], 'seated-cable-row': ['pull', 0.82], 'machine-row': ['pull', 0.85], 'chest-supported-row': ['pull', 0.34], 'one-arm-dumbbell-row': ['pull', 0.4], 'pull-up': ['pull', 1.08], 'chin-up': ['pull', 1.12], 'lat-pulldown': ['pull', 0.82],
	curl: ['pull', 0.18], 'hammer-curl': ['pull', 0.2], 'incline-curl': ['pull', 0.15], 'preacher-curl': ['pull', 0.35], 'face-pull': ['pull', 0.3], 'rear-delt-fly': ['pull', 0.09], shrug: ['pull', 1.4], 'upright-row': ['pull', 0.5], 'straight-arm-pulldown': ['pull', 0.35],
	'back-squat': ['squat', 1.3], 'front-squat': ['squat', 1.06], 'box-squat': ['squat', 1.22], 'goblet-squat': ['squat', 0.5], 'hack-squat': ['squat', 1.4], 'leg-press': ['squat', 2.4], 'belt-squat': ['squat', 1.2], 'leg-extension': ['squat', 0.65], 'bulgarian-split-squat': ['squat', 0.3], lunge: ['squat', 0.28], 'reverse-lunge': ['squat', 0.28], 'split-squat': ['squat', 0.32], 'step-up': ['squat', 0.25], 'standing-calf-raise': ['squat', 1.1], 'seated-calf-raise': ['squat', 0.7], 'zercher-squat': ['squat', 0.95],
	deadlift: ['hinge', 1.55], 'sumo-deadlift': ['hinge', 1.55], 'trap-bar-deadlift': ['hinge', 1.65], 'romanian-deadlift': ['hinge', 1.15], 'stiff-leg-deadlift': ['hinge', 1.1], 'good-morning': ['hinge', 0.65], 'hip-thrust': ['hinge', 1.45], 'glute-bridge': ['hinge', 1.4], 'lying-leg-curl': ['hinge', 0.48], 'seated-leg-curl': ['hinge', 0.55], 'back-extension': ['hinge', 0.4]
};
const place = (v: Variation | null) => { const own = v && TYPICAL[v.id]; return own && v.ratio ? { family: own[0], ratio: own[1] * v.ratio } : null; };

export type Start = { kg: number; reps: number; /** Estimated max for the whole load. */ max: number; from: string[]; sure: 'fair' | 'rough'; why: string };
/** Null when nothing known is close enough; the advice is then to work up from the lightest load. */
export function startingLoad(coach: Coach, ref: { name: string; catalog_key?: string | null }, reps = 8): Start | null {
	const v = variationOf(ref), at = place(v);
	if (!v || !at || v.timed) return null;
	const base = coach.baseFor(v), helped = v.counts === 'assist', known = coach.histories.flatMap((h) => {
		const last = h.at(-1)!, own = place(variationOf(last)), s = own && coach.strengthOf(h);
		if (!s || s.sessions < 2 || daysBetween(s.seen_on, coach.facts.today) > 200) return [];
		const near = own!.family === at.family ? variationOf(last)!.id === v.id ? 3 : 1 : 0.25;
		return [{ name: last.name, guess: Math.log(s.total / own!.ratio * at.ratio), weight: near }];
	}).sort((a, b) => b.weight - a.weight).slice(0, 6), weight = known.reduce((sum, k) => sum + k.weight, 0);
	if (!known.length) return null;
	const close = known.filter((k) => k.weight >= 1), max = Math.exp(known.reduce((sum, k) => sum + k.guess * k.weight, 0) / weight), safe = max * (close.length >= 2 ? 0.88 : close.length ? 0.82 : 0.72), want = loadFor(safe, reps, 3), kg = snap(setLoadFrom(want, base, helped), v.jump || 2.5, !helped);
	// Without a weigh-in nobody can say how much of a pull-up is the pull-up.
	if (bodyShare(v) && !base) return null;
	const bare = base && !helped && want < base ? Math.floor(30 * (safe / base - 1)) - 2 : reps;
	if (bare < 1) return null;
	const from = (close.length ? close : known).slice(0, 3).map((k) => k.name);
	return { kg, reps: Math.min(reps, bare), max: Math.round(max * 10) / 10, from, sure: close.length ? 'fair' : 'rough', why: `A careful guess from your ${from.join(', ')}. It should feel like three or four reps are left. If it does not, change it after the first set.` };
}
/** What to do with a lift nobody can guess for. */
export function firstTime(v: Variation | null): string {
	if (!v || !isLoaded(v)) return 'Stop with two or three good reps left. That becomes your baseline.';
	const start = v.equipment === 'barbell' ? 'the empty bar' : v.equipment === 'dumbbell' || v.equipment === 'kettlebell' ? 'a light pair' : 'the lightest setting';
	return `Start with ${start} for ten easy reps and add weight set by set. The load that leaves two or three good reps is your baseline.`;
}
export const asNewLift = (ref: { name: string; catalog_key?: string | null }): Lift | null => { const v = variationOf(ref); return v && newLift(v); };
