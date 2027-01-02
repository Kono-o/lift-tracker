import { FAMILIES, type Family } from './heat';
/**
 * Everyone's picture: a small heat pattern folded like a kaleidoscope, worked out from the account alone, so it is the same on every device and in every place.
 * It is drawn with numbers, pixel by pixel, which works in a page, on the server and in a picture for sharing alike.
 */
const NAMES = (Object.keys(FAMILIES) as Family[]).filter((name) => name !== 'silver');
/** The colour that belongs to someone's picture. */
export const familyOf = (id: string, seed: string | null = null): Family => NAMES[[...`${id}${seed ?? ''}`].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % NAMES.length];
/** From the dark around the pattern to its white heart. The neighbour's colour is what makes each of them glow. */
const INKS: Record<Exclude<Family, 'silver'>, readonly string[]> = {
	ember: ['#0d0004', '#5b0410', '#e01a06', '#ff7a14', '#ffc64a', '#fff6dc'],
	iris: ['#050312', '#25107a', '#5a3cf0', '#b06cf6', '#f0a6e0', '#fff1f6'],
	orchid: ['#0e0210', '#5d0748', '#e01368', '#ff6a5c', '#ffb98a', '#fff3e4'],
	jade: ['#000d12', '#013f56', '#00908c', '#2fd08a', '#c0f07a', '#fbffe2'],
	cobalt: ['#00031a', '#0a1d9a', '#0b62ff', '#36b8ff', '#9df0ea', '#f4fffb']
};
const AT = [0, .2, .44, .64, .83, 1];
const parts = (hex: string) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 1.8);
/** Red, green and blue of every pixel, row by row. */
export function face(id: string, seed: string | null, size: number): Uint8Array {
	let hash = 2166136261;
	for (const c of seed ? `${id}:${seed}` : id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
	const next = () => { hash = Math.imul(hash ^ (hash >>> 15), 2246822507) + 0x9e3779b9 | 0; const n = hash ^ (hash >>> 13); return (n >>> 0) / 4294967296; };
	for (let i = 0; i < 4; i++) next();
	const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)], between = (a: number, b: number) => a + (b - a) * next();
	const ramp = INKS[familyOf(id, seed) as keyof typeof INKS].map(parts), out = new Uint8Array(size * size * 3);
	const fold = pick([3, 3, 4, 5, 5, 6, 7]), turn = pick([0, Math.PI]), rings = between(2.3, 4.3), twist = between(.7, 2.3) * pick([1, -1]), wave = between(.4, 1.25), phase = between(0, 6.28), second = between(0, .8), dark = next() < .45, sway = between(-.16, .16);
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const u = (x + .5) / size * 2 - 1, v = (y + .5) / size * 2 - 1, r = Math.hypot(u, v), angle = Math.atan2(u, -v) * fold + turn;
		// How far towards the tip of a petal. Every fold is mirrored, and nothing has a crease. In the very middle there is no direction.
		const near = r * r / (r * r + .05), petal = Math.cos(angle) * near, fine = Math.cos(angle * 2 + Math.PI) * near * second;
		const out1 = r * (1 - .2 * petal) + .07 * Math.sin(petal * 2.6 + phase) * near;
		let heat = .46 + .42 * Math.sin(out1 * rings * 3 + petal * twist + fine * wave + .7 * Math.sin(out1 * 4.1 - phase) + phase);
		heat += .2 * petal * Math.exp(-((r - .55) ** 2) / .06) + (dark ? -.5 : .24) * Math.exp(-r * r / .045);
		// Cooler at the rim, and lit a little from above, so it sits like a stone and not like a print.
		heat = heat * (1.02 - Math.max(0, r - .55) ** 1.5 * 2.1) + .1 * (-v * .8 - u * .5) + sway * u * .3;
		const t = Math.max(0, Math.min(1, heat)); let k = 1; while (k < AT.length - 1 && t > AT[k]) k++;
		const f = (t - AT[k - 1]) / (AT[k] - AT[k - 1]), s = f * f * (3 - 2 * f), i = (y * size + x) * 3;
		const speck = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453, grain = (speck - Math.floor(speck) - .5) * 9;
		for (let c = 0; c < 3; c++) out[i + c] = Math.max(0, Math.min(255, (ramp[k - 1][c] + (ramp[k][c] - ramp[k - 1][c]) * s) ** (1 / 1.8) * 255 + grain));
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
export const facePng = (id: string, seed: string | null = null, size = 112) => png(face(id, seed, size), size);
const made = new Map<string, string>();
/** The same as an address for an image. */
export function faceUrl(id: string, seed: string | null = null, size = 112): string {
	const key = `${id}:${seed ?? ''}:${size}`; let url = made.get(key);
	if (!url) { const bytes = facePng(id, seed, size); let text = ''; for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192)); url = `data:image/png;base64,${btoa(text)}`; if (made.size > 24) made.clear(); made.set(key, url); }
	return url;
}
