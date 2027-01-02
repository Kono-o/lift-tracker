import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import sans from '@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2?inline';
import field from '$lib/ui/fields/ember.webp?inline';
import grain from '$lib/ui/looks/grain.webp?inline';
import { facePng } from '$lib/ui/identicon';
import { publicProfile } from '$lib/server/data';
import type { RequestHandler } from './$types';

// Everything it needs comes along, so it looks the same on a host without a single font.
const NAME = 'Lift Sans', bytes = (url: string) => Buffer.from(url.split(',')[1], 'base64');
if (!GlobalFonts.has(NAME)) GlobalFonts.register(bytes(sans), NAME);
const W = 1200, H = 630;

/** A profile as a picture for links: the field of heat, the emblem, the name and three figures. */
export const GET: RequestHandler = async ({ params }) => {
	const profile = await publicProfile(params.handle), canvas = createCanvas(W, H), pen = canvas.getContext('2d');
	const [heat, specks, face] = await Promise.all([loadImage(bytes(field)), loadImage(bytes(grain)), loadImage(Buffer.from(facePng(profile.username, null, 200)))]);
	pen.fillStyle = '#000'; pen.fillRect(0, 0, W, H);
	pen.imageSmoothingQuality = 'high'; pen.drawImage(heat, 0, -H * .3, W, H * 1.3);
	pen.globalAlpha = .8; for (let x = 0; x < W; x += 160) for (let y = 0; y < H; y += 160) pen.drawImage(specks, x, y); pen.globalAlpha = 1;
	const write = (text: string, x: number, y: number, size: number, weight = 380, wide = 125) => { pen.font = `400 ${size}px "${NAME}"`; pen.fontVariationSettings = `"wdth" ${wide}, "wght" ${weight}`; pen.fillText(text, x, y); return pen.measureText(text).width; };
	const fit = (text: string, size: number, room: number) => { const wide = write(text, 0, -400, size); return Math.min(size, size * room / wide); };
	pen.save(); pen.beginPath(); pen.arc(146, 146, 74, 0, Math.PI * 2); pen.clip(); pen.drawImage(face, 72, 72, 148, 148); pen.restore();
	pen.fillStyle = '#fff'; const name = `@${profile.username}`;
	write(name, 252, 166, fit(name, 76, 870), 420);
	write('Lift Tracker', 254, 214, 28, 500, 104);
	const figures: [number, string][] = [[profile.sessions, profile.sessions === 1 ? 'workout' : 'workouts'], [profile.sets, 'sets'], [profile.minutes, 'minutes']];
	figures.forEach(([n, label], i) => { const x = i ? 640 + (i - 1) * 270 : 72, text = n.toLocaleString('en-US'); write(text, x, 520, fit(text, i ? 76 : 190, i ? 236 : 520), i ? 360 : 330); write(label, x, 570, 30, 500, 104); });
	return new Response(new Uint8Array(await canvas.encode('png')), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store' } });
};
