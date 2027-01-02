import { FAMILIES, type Family } from './heat';
/**
 * Everyone's picture: a weight plate of their own, turned and cut from the account alone, so it is the same on every device and in every place.
 * The holes, the marks on the rim and the colour differ. Heat falls on it from one side and breaks up into dots on the other, as it does on the pages.
 * It is drawn with numbers, pixel by pixel, which works in a page, on the server and in a picture for sharing alike.
 */
const NAMES = (Object.keys(FAMILIES) as Family[]).filter((name) => name !== 'silver');
/** The colour that belongs to someone's picture. */
export const familyOf = (id: string, seed: string | null = null): Family => NAMES[[...`${id}${seed ?? ''}`].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % NAMES.length];
/** From the cold side of a plate to the lit one. */
const INKS: Record<Exclude<Family, 'silver'>, readonly string[]> = {
	ember: ['#050103', '#2a0530', '#a30a1c', '#ff3d0a', '#ffae2c', '#fff6dc'],
	iris: ['#03020c', '#1b0a5e', '#4b2cf0', '#a35cff', '#f29fe6', '#fff3fb'],
	orchid: ['#060108', '#3a0650', '#c20a6a', '#ff3f6a', '#ffa57e', '#fff2e2'],
	jade: ['#000507', '#032a5a', '#007f9c', '#17cf97', '#bdf77c', '#fcffe4'],
	cobalt: ['#00020c', '#12086e', '#0a3cff', '#18a4ff', '#8ef0ea', '#f3fffc']
};
const AT = [0, .2, .44, .64, .83, 1], TAU = Math.PI * 2;
const parts = (hex: string) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 1.8), clamp = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v;
/** How far a place is from a slot that follows the circle, and from a block that does. Below zero is inside. Places are given as a radius and an angle from the middle of the shape. */
const slot = (r: number, a: number, half: number, at: number, thick: number) => Math.abs(a) < half ? Math.abs(r - at) - thick : Math.hypot(r * Math.cos(Math.abs(a) - half) - at, r * Math.sin(Math.abs(a) - half)) - thick;
const block = (r: number, a: number, half: number, at: number, thick: number, round: number) => { const x = (Math.abs(a) - half) * Math.max(r, .05) + round, y = Math.abs(r - at) - thick + round; return Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - round; };
const hole = (r: number, a: number, at: number, radius: number) => Math.hypot(r * Math.sin(a), r * Math.cos(a) - at) - radius;
/** The angle to the nearest of `n` things around a circle, and which one that is. */
const near = (a: number, n: number, off: number): [number, number] => { const s = TAU / n, m = ((a - off * s) % s + s) % s; return [m > s / 2 ? m - s : m, Math.floor(((a - off * s) % TAU + TAU) % TAU / s + .5) % n]; };
/** Red, green and blue of every pixel, row by row. */
export function face(id: string, seed: string | null, size: number): Uint8Array {
	let hash = 2166136261;
	for (const c of seed ? `${id}:${seed}` : id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
	const next = () => { hash = Math.imul(hash ^ (hash >>> 15), 2246822507) + 0x9e3779b9 | 0; const n = hash ^ (hash >>> 13); return (n >>> 0) / 4294967296; };
	for (let i = 0; i < 4; i++) next();
	const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)], ramp = INKS[familyOf(id, seed) as keyof typeof INKS].map(parts), out = new Uint8Array(size * size * 3);
	// How it is cut. Three wedges would be the sign for radiation, so wedges come in fives and more, and round holes would make it a reel of film.
	const cut = pick(['slots', 'slots', 'spokes', 'pairs', 'bolts'] as const), n = cut === 'spokes' ? pick([5, 6, 8]) : pick([3, 3, 4, 5, 6]), turn = pick([0, .5]), thick = pick([.085, .11, .13]), fill = pick([.5, .62, .74]);
	const rim = pick(['ticks', 'code', 'code', 'groove'] as const), bits = pick([16, 20, 24]), code = Array.from({ length: bits }, () => next() < .56), start = next() * TAU, length = .25 + next() * .45;
	if (next() < .6) for (let i = 0; i < bits / 2; i++) code[bits - 1 - i] = code[i];
	const light = next() * TAU, phase = next() * TAU, grid = size > 120 ? 22 : size > 80 ? 15 : 12, share = TAU / n, edge = 2 / size * 1.15, long = 48 / (n === 5 ? 6 : n * 2);
	const inside = (far: number) => clamp(.5 - far / edge), line = (far: number, wide: number) => Math.exp(-(far * far) / (wide * wide));
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const u = (x + .5) / size * 2 - 1, v = (y + .5) / size * 2 - 1, r = Math.hypot(u, v), a = Math.atan2(u, -v), [w] = near(a, n, turn);
		if (r > 1) continue;
		const open = cut === 'slots' ? slot(r, w, share * fill / 2 - thick / 1.2, .58, thick) : cut === 'spokes' ? block(r, w, share / 2 * fill, .54, .17, .05)
			: cut === 'pairs' ? Math.min(slot(r, w, share * fill / 2 - .1, .68, .045), slot(r, w, share * fill / 2 - .16, .5, .06)) : Math.min(slot(r, w, share * fill / 2 - .16, .57, .1), hole(r, near(a, n, turn + .5)[0], .57, .05));
		let mark = 9;
		if (rim === 'code') { const [b, i] = near(a, bits, .5); if (code[i % bits]) mark = block(r, b, TAU / bits * .34, .865, .045, .012); }
		else if (rim === 'ticks') { const [b, i] = near(a, 48, 0), big = i % long === 0; mark = block(r, b, big ? .022 : .012, big ? .86 : .87, big ? .06 : .035, .004); }
		else mark = slot(r, ((a - start + Math.PI) % TAU + TAU) % TAU - Math.PI, length * Math.PI, .87, .035);
		// Heat from one side, with a slow wave in it, over the steps the plate was turned in.
		const su = u * Math.sin(light) - v * Math.cos(light), sw = u * Math.cos(light) + v * Math.sin(light);
		const t = .6 + .4 * su + .13 * Math.sin(sw * 3.1 + phase + 1.3 * Math.sin(su * 2.4 + phase)) - .05 * v + (r > .78 ? .05 : r < .34 ? .04 : -.03);
		const gx = (x + .5) / size * grid * .7071, gy = (y + .5) / size * grid * .7071, dot = .5 + .25 * (Math.cos((gx - gy) * TAU) + Math.cos((gx + gy) * TAU)), cold = clamp((.56 - t) / .2), zone = cold * cold * (3 - 2 * cold), on = clamp(.5 + (t - .1 - .42 * (1 - dot)) / (.05 + 9 / size));
		let q = t * (1 - zone) + zone * (on * (t + .12) + (1 - on) * t * .22);
		q += .16 * line(r - .955, .014) * (.9 + .5 * su) - .3 * line(r - .79, .012) + .12 * line(r - .772, .01) - .28 * line(r - .33, .012) + .1 * line(r - .348, .01);
		const gone = inside(open); q = (q + .2 * line(open - .022, .014) * (1 - gone)) * (1 - gone); if (mark < 5) q = q * (1 - inside(mark)) + inside(mark) * .02;
		q = clamp(q); let k = 1; while (k < AT.length - 1 && q > AT[k]) k++;
		const f = clamp((q - AT[k - 1]) / (AT[k] - AT[k - 1])), s = f * f * (3 - 2 * f), i = (y * size + x) * 3;
		// The sleeve in the middle is steel, and the bar goes through it.
		const bore = inside(r - .125), steel = inside(r - .235) * (1 - bore), turned = .5 + .5 * Math.cos(2 * (a - light)), shine = clamp(.22 + .72 * turned * turned + (r < .15 || r > .21 ? .15 : 0));
		const speck = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453, grain = (speck - Math.floor(speck) - .5) * 12, disc = inside(r - .985);
		for (let c = 0; c < 3; c++) { const ink = ((ramp[k - 1][c] + (ramp[k][c] - ramp[k - 1][c]) * s) ** (1 / 1.8) * (1 - steel) + steel * shine * (.93 + .02 * c)) * (1 - bore); out[i + c] = Math.max(0, Math.min(255, (ink * 255 + (ink > .03 ? grain : 0)) * disc)); }
	}
	return out;
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
/** The pixels as a PNG, unpacked: a browser shows it, and so does everything else. */
function png(pixels: Uint8Array, size: number): Uint8Array {
	const row = size * 3 + 1, raw = new Uint8Array(row * size);
	for (let y = 0; y < size; y++) raw.set(pixels.subarray(y * size * 3, (y + 1) * size * 3), y * row + 1);
	const word = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
	const chunk = (name: string, data: number[] | Uint8Array) => {
		const body = new Uint8Array(4 + data.length); body.set([...name].map((c) => c.charCodeAt(0))); body.set(data, 4);
		let crc = 0xffffffff; for (const b of body) crc = TABLE[(crc ^ b) & 255] ^ (crc >>> 8);
		return [word(data.length), body, word((crc ^ 0xffffffff) >>> 0)];
	};
	// Blocks of a zlib stream that are stored as they are, 65535 bytes at most in each.
	const blocks: (number[] | Uint8Array)[] = [[0x78, 1]]; let a = 1, b = 0;
	for (let at = 0; at < raw.length; at += 65535) { const part = raw.subarray(at, at + 65535), n = part.length; blocks.push([+(at + n >= raw.length), n & 255, n >>> 8, ~n & 255, (~n >>> 8) & 255], part); }
	for (const byte of raw) { a = (a + byte) % 65521; b = (b + a) % 65521; }
	blocks.push(word(((b << 16) | a) >>> 0));
	return join([[137, 80, 78, 71, 13, 10, 26, 10], ...chunk('IHDR', [...word(size), ...word(size), 8, 2, 0, 0, 0]), ...chunk('IDAT', join(blocks)), ...chunk('IEND', [])]);
}
function join(list: (number[] | Uint8Array)[]) { const all = new Uint8Array(list.reduce((n, part) => n + part.length, 0)); let at = 0; for (const part of list) { all.set(part, at); at += part.length; } return all; }
export const facePng = (id: string, seed: string | null = null, size = 160) => png(face(id, seed, size), size);
const made = new Map<string, string>();
/** The same as an address for an image. */
export function faceUrl(id: string, seed: string | null = null, size = 160): string {
	const key = `${id}:${seed ?? ''}:${size}`; let url = made.get(key);
	if (!url) { const bytes = facePng(id, seed, size); let text = ''; for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192)); url = `data:image/png;base64,${btoa(text)}`; if (made.size > 24) made.clear(); made.set(key, url); }
	return url;
}
