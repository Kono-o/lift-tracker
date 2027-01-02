/**
 * Draws the seven fields of heat as small pictures: `node scripts/build-fields.mjs` (needs ImageMagick).
 * They are what the living light (src/lib/ui/alive.ts) looks like before it moves, from the same sums and the same colours, so nobody sees it take over.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { FIELDS, FOOT, restingHeat, strip } from '../src/lib/ui/heat.ts';
const W = 160, H = 320;
mkdirSync('src/lib/ui/fields', { recursive: true });
let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const name of Object.keys(FIELDS)) {
	const out = Buffer.alloc(W * H * 3), inks = strip(name);
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const at = restingHeat((x + .5) / W, (y + .5) / H, FOOT[name] ?? FOOT.other) * 255, low = Math.min(254, Math.floor(at)), part = at - low;
		// Half a step of noise hides the edges between two neighbouring tones.
		const grain = at > 3 ? random() - random() : 0;
		for (let c = 0; c < 3; c++) out[(y * W + x) * 3 + c] = Math.max(0, Math.min(255, Math.round(inks[low * 3 + c] * (1 - part) + inks[low * 3 + 3 + c] * part + grain)));
	}
	execFileSync('convert', ['-size', `${W}x${H}`, '-depth', '8', 'rgb:-', '-quality', '92', '-define', 'webp:method=6', `src/lib/ui/fields/${name}.webp`], { input: out });
}
