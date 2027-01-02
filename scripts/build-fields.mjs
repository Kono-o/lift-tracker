/**
 * Draws the seven fields of heat as small pictures: `node scripts/build-fields.mjs` (needs ImageMagick).
 * Nine soft ellipses over near black, each a step warmer, like light through thick glass. They are laid out on a page of 412 by 668,
 * with 210 spare above it, so a field that is less warm is the same picture a little lower. See `Glow.svelte`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
const source = readFileSync('src/lib/ui/heat.ts', 'utf8').split('export const FIELDS')[1];
const FIELDS = Object.fromEntries([...source.split('};')[0].matchAll(/(\w+): \[((?:'#\w+',? ?)+)\]/g)].map(([, name, list]) => [name, [...list.matchAll(/#(\w+)/g)].map(([, hex]) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255))]));
const W = 206, H = 439, UP = 210, T = 30;
/** Middle, radii, turn, softness, ink. */
const BLOBS = [[-15, 280, 115, 210, 0, 44, 0], [230, 385, 210, 95, -.42, 46, 1], [285, 335, 165, 85, .49, 44, 2], [70, 480, 190, 100, -.31, 42, 2], [400, 475, 130, 115, .26, 46, 2], [315, 455, 165, 65, -.66, 42, 3], [105, 595, 165, 75, -.24, 44, 3], [315, 615, 165, 95, -.14, 44, 4], [240, 670, 180, 60, -.09, 42, 5]];
mkdirSync('src/lib/ui/fields', { recursive: true });
let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const [name, ramp] of Object.entries(FIELDS)) {
	const out = Buffer.alloc(W * H * 3);
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const px = (x + .5) / W * 412, py = (y + .5) / H * (668 + UP) - UP, c = ramp[0].map((v) => v * .035);
		BLOBS.forEach(([ax, ay, rx, ry, turn, soft, ink], n) => {
			const a = turn + Math.sin(T * .11 + n) * .07, qx = px - ax - Math.sin(T * .19 + n * 1.9) * 20, qy = py - ay - Math.cos(T * .15 + n * 2.7) * 15;
			const u = Math.cos(a) * qx + Math.sin(a) * qy, v = Math.cos(a) * qy - Math.sin(a) * qx, k = Math.hypot(u / rx, v / ry);
			const d = k < .001 ? -Math.min(rx, ry) : Math.max(-Math.min(rx, ry), k * (k - 1) / Math.hypot(u / rx ** 2, v / ry ** 2)), share = 1 / (1 + Math.exp(1.702 * d / soft));
			for (let i = 0; i < 3; i++) c[i] += (ramp[ink][i] - c[i]) * share;
		});
		// Half a step of noise hides the edges between two neighbouring tones.
		const grain = random() - random();
		for (let i = 0; i < 3; i++) out[(y * W + x) * 3 + i] = Math.max(0, Math.min(255, Math.round(c[i] * 255 + grain)));
	}
	execFileSync('convert', ['-size', `${W}x${H}`, '-depth', '8', 'rgb:-', '-define', 'webp:lossless=true', '-define', 'webp:method=6', `src/lib/ui/fields/${name}.webp`], { input: out });
}
