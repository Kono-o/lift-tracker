import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import mono from '@fontsource/space-mono/files/space-mono-latin-700-normal.woff?inline';
import { publicProfile } from '$lib/server/data';
import type { RequestHandler } from './$types';

// Bundle the same font on every server, including hosts with no system fonts.
const family = 'Lift Mono';
if (!GlobalFonts.has(family)) {
	GlobalFonts.register(Buffer.from(mono.split(',')[1], 'base64'), family);
}

export const GET: RequestHandler = async ({ params }) => {
	const profile = await publicProfile(params.handle);
	const canvas = createCanvas(1200, 630);
	const ctx = canvas.getContext('2d');
	ctx.fillStyle = '#0a0a0a';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	const label = (text: string, x: number, y: number, size: number, color = '#f4f4f5') => {
		ctx.fillStyle = color;
		ctx.font = 'bold ' + size + 'px "' + family + '"';
		ctx.fillText(text, x, y);
	};
	const mint = '#65e6ac';
	label('LIFT TRACKER   /   TRAINING RECORD', 72, 100, 28, mint);
	const username = '@' + profile.username;
	label(username, 72, 284, Math.min(96, Math.floor(1680 / username.length)));
	ctx.fillStyle = '#2a2a2a';
	ctx.fillRect(72, 365, 1056, 2);
	const counts = [profile.sessions, profile.sets, profile.minutes];
	['WORKOUTS', 'SETS', 'MINUTES'].forEach((title, index) => {
		const x = 72 + 360 * index;
		const value = String(counts[index]);
		label(value, x, 488, Math.min(68, Math.floor(520 / value.length)));
		label(title, x, 548, 26, '#a1a1aa');
	});
	return new Response(new Uint8Array(await canvas.encode('png')), {
		headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store' }
	});
};
