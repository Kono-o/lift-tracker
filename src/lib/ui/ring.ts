import type { Figure } from './alive';
import { clamp } from './heat';
/**
 * A workout as a ring: every set is one bar, the sets of a lift stand together, and the more a set moves the further its bar reaches and the hotter it burns.
 * Here are its sums. `Ring.svelte` writes names and numbers on it, and the light of the page (alive.ts) makes it burn.
 */
export type Lift = { id: string; name: string; /** In fewer words, for the ring itself. */ short: string; /** What stands next to it. */ load: string; goal: string; /** How much each set moves, 0 to 1. */ sets: number[]; /** In a running workout: which of them are done. The others only glow. */ done?: boolean[] };
export type Part = { /** In turns of a circle, clockwise from the top, in radians. */ from: number; to: number; mid: number };
/** Where the bars begin and end, as shares of the radius, and how many steps one has. */
export const INNER = .45, OUTER = .97, STEPS = 6;
const TAU = Math.PI * 2, GAP = .2, CUT = .036, GRID = 192;
/** Where each lift stands. The ring is turned so that no name has to stand right beside it, where a phone has no room. */
export function parts(counts: number[]): Part[] {
	const total = counts.reduce((sum, n) => sum + n, 0); if (!total) return [];
	const gap = counts.length > 1 ? Math.min(GAP, TAU * .3 / counts.length) : 0, unit = (TAU - gap * counts.length) / total;
	let at = gap / 2; const plain = counts.map((n) => { const from = at, to = at + unit * n; at = to + gap; return { from, to, mid: (from + to) / 2 }; });
	if (counts.length > 4) return plain;
	let best = 0, room = -1;
	for (let turn = 0; turn < 72; turn++) { const by = turn / 72 * TAU, tightest = Math.min(...plain.map((p) => Math.abs(Math.cos(p.mid + by)))) + (turn ? 0 : .04); if (tightest > room + 1e-6) { room = tightest; best = by; } }
	return plain.map((p) => ({ from: p.from + best, to: p.to + best, mid: (p.mid + best) % TAU }));
}
/** How far a set reaches, in steps. */
export const reach = (share: number) => Math.max(1, Math.round(clamp(share) * STEPS));
/** The ring as a grey picture. Lifts other than the chosen one go down to an ember, and so do sets that are still to come. */
export function burn(lifts: Pick<Lift, 'sets' | 'done'>[], chosen = -1, n = GRID): Uint8Array {
	const out = new Uint8Array(n * n), bars: { at: number; half: number; lit: number; dim: number }[] = [];
	parts(lifts.map((l) => l.sets.length)).forEach((p, i) => { const unit = (p.to - p.from) / lifts[i].sets.length; lifts[i].sets.forEach((share, k) => bars.push({ at: p.from + unit * (k + .5), half: Math.max(unit * .3, unit / 2 - CUT), lit: reach(share), dim: lifts[i].done ? lifts[i].done![k] ? 1 : chosen === i ? .6 : .36 : chosen < 0 || chosen === i ? 1 : .42 })); });
	const high = (OUTER - INNER) / STEPS, tall = high / 2 - .015, round = .02, leak = .16;
	for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
		const u = (x + .5) / n * 2 - 1, v = (y + .5) / n * 2 - 1, r = Math.hypot(u, v); if (r < INNER - .12 || r > 1) continue;
		const angle = Math.atan2(u, -v), step = Math.floor((r - INNER) / high); let cold = 1;
		for (const bar of bars) {
			const off = Math.abs(((angle - bar.at) % TAU + TAU + Math.PI) % TAU - Math.PI), wide = (off - bar.half) * r; if (wide > .12) continue;
			for (let k = Math.max(0, step - 1); k <= Math.min(STEPS - 1, step + 1); k++) {
				const a = wide + round, b = Math.abs(r - INNER - high * (k + .5)) - tall + round, far = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - round;
				const on = k < bar.lit, hot = (on ? .5 + .5 * ((k + 1) / STEPS) ** 1.2 : .13) * bar.dim;
				cold *= 1 - hot / (1 + Math.exp((far + .004) / .0085)); if (on && far > 0) cold *= 1 - leak * hot * Math.exp(-far / .045);
			}
		}
		out[y * n + x] = Math.round(255 * (1 - cold));
	}
	return out;
}
/** Shares for sets that move very different weights: the heaviest reaches the edge, and a light one still shows. */
export const shares = (moved: number[][]) => { const most = Math.max(...moved.flat(), 0); return moved.map((sets) => sets.map((n) => n > 0 && most ? .3 + .7 * Math.sqrt(n / most) : .34)); };
const made = new Map<string, Uint8Array>();
/** The ring for the light of a page. */
export function ringOf(lifts: Lift[], at: Figure['at'], chosen = -1): Figure | null {
	if (!lifts.length) return null;
	const key = `${lifts.map((l) => l.sets.map((share, i) => `${reach(share)}${l.done?.[i] === false ? '-' : ''}`).join('')).join('.')}~${chosen}`; let grid = made.get(key);
	if (!grid) { grid = burn(lifts, chosen); made.set(key, grid); if (made.size > 24) made.delete(made.keys().next().value!); }
	return { key, grid, at };
}
