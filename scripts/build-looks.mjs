/**
 * Draws the other lights a page can stand in, as small still pictures in src/lib/ui/looks: `node scripts/build-looks.mjs` (needs ImageMagick).
 *   rim   a screen lit from its edges, black in the middle, for dials and charts
 *   orb   a lamp low in the dark, for pages that open with nothing but their name
 *   day   a horizon that glows from below, for the cards of a week
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 1.7);
/** Every colour comes up over the ones before it, and is still coming when the next one starts. Steps with edges of their own look like a target. */
const ramp = (soft, stops) => { const list = stops.map(([at, hex]) => [at, rgb(hex)]); return (v) => list.reduce((c, [at, to], n) => { if (!n) return [...to]; const share = 1 / (1 + Math.exp((at - v) / soft)); return c.map((old, i) => old + (to[i] - old) * share); }, null); };
const out = 'src/lib/ui/looks'; mkdirSync(out, { recursive: true });
let seed = 11; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function draw(name, W, H, colour) {
	const data = Buffer.alloc(W * H * 3);
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = colour((x + .5) / W, (y + .5) / H), grain = random() - random(); for (let i = 0; i < 3; i++) data[(y * W + x) * 3 + i] = Math.max(0, Math.min(255, Math.round(Math.max(0, c[i]) ** (1 / 1.7) * 255 + grain))); }
	execFileSync('convert', ['-size', `${W}x${H}`, '-depth', '8', 'rgb:-', '-define', 'webp:lossless=true', '-define', 'webp:method=6', `${out}/${name}.webp`], { input: data });
}
/** Middle, deep, full, bright, pale at the corners. */
const RIM = { ember: ['#000000', '#3a0300', '#d61a00', '#ff5a12', '#ffa467'], iris: ['#000000', '#120a4e', '#3b2bd0', '#7d68f2', '#c4a2dc'], orchid: ['#000000', '#3d0424', '#cf0f5c', '#ee4f97', '#d9a0cd'], jade: ['#000000', '#03263a', '#067a86', '#35b097', '#a3dcbc'], cobalt: ['#000000', '#021257', '#0634d6', '#2a7bff', '#b3b6f4'], silver: ['#000000', '#101116', '#373a46', '#6a6e7c', '#a6a9b6'] };
for (const [family, [core, deep, full, bright, pale]] of Object.entries(RIM)) {
	const at = ramp(.055, [[0, core], [.6, deep], [.76, full], [.95, bright], [1.14, pale]]);
	draw(`rim-${family}`, 180, 270, (u, v) => { const x = Math.abs(u * 2 - 1), y = Math.abs(v * 2 - 1); return at((x ** 2.7 + y ** 3.1) ** (1 / 2.9) + .035 * Math.sin(u * 5 + v * 4 + 1) - .03 * (1 - v)); });
}
/** Lamp, its edge, its glow, the dark around it. */
const ORB = { ember: ['#fff6df', '#ffc53d', '#ff3d08', '#5a0700'], iris: ['#ffffff', '#d9c8ff', '#6a4dff', '#1a0c78'], orchid: ['#fff4f4', '#ffb3c8', '#ec1f74', '#4b0536'], jade: ['#fbffe6', '#b8f58c', '#0aa79c', '#032f52'], cobalt: ['#ffffff', '#a9dcff', '#0f5cff', '#04127a'], silver: ['#ffffff', '#dfe1ea', '#767b8d', '#23252e'] };
for (const [family, [lamp, edge, glow, dark]] of Object.entries(ORB)) {
	const at = ramp(.09, [[0, lamp], [.24, edge], [.46, glow], [.78, dark], [1.08, '#000000']]);
	draw(`orb-${family}`, 260, 120, (u, v) => { const x = (u - .775) * 260, y = (v - .5) * 120; return at(Math.hypot(x * (x < 0 ? .9 : 1), y) / 41 + .03 * Math.sin(x * .05 + 2) * Math.cos(y * .06)); });
}
const DAY = { hot: ['#22108a', '#a8216f', '#ff3b2e', '#ff8a52', '#ffc183'], gold: ['#1d1aa6', '#6a3fd0', '#f0803c', '#ffb52e', '#ffe08a'], pink: ['#2b08c9', '#7a12ff', '#dd35f2', '#ff8ae0', '#ffe6fa'], sea: ['#0d18b8', '#1362ff', '#12b6e6', '#7fe3c0', '#d8f58a'], rest: ['#1b1250', '#13605f', '#1f9e74', '#6fd39a', '#bdf0d8'] };
for (const [name, [edge, low, full, bright, foot]] of Object.entries(DAY)) {
	const at = ramp(.052, [[0, '#000000'], [.1, edge], [.27, low], [.44, full], [.68, bright], [.98, foot]]);
	draw(`day-${name}`, 120, 190, (u, v) => at((v - .36 - .11 * Math.cos((u - .42) * 3.1) * -1 - .11 + .02 * Math.sin(u * 7)) / .64));
}
/** Film grain that lies over every light: dark specks only, so black stays black and light gets a tooth. Shown at two pixels for one. */
{
	const S = 160, data = Buffer.alloc(S * S * 2), bell = () => (random() + random() + random() + random()) / 2 - 1;
	for (let i = 0; i < S * S; i++) { const n = bell(); data[i * 2] = 0; data[i * 2 + 1] = Math.min(255, Math.max(0, n) * 135); }
	execFileSync('convert', ['-size', `${S}x${S}`, '-depth', '8', 'graya:-', '-define', 'webp:lossless=true', '-define', 'webp:method=6', `${out}/grain.webp`], { input: data });
}
