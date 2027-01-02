/**
 * Draws the light inside a tile once, as one small picture for every colour, to src/lib/ui/tiles. Run it again after a --t-rim, --t-mid or --t-core changes:
 *   node scripts/build-tiles.mjs
 * A tile is a bright rim with two soft blocks that fall away towards the middle. Drawn live, with blurs or wide shadows, a page of them keeps a phone busy for several frames every time one scrolls into view.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8'), out = new URL('../src/lib/ui/tiles/', import.meta.url).pathname;
// The size of a tile on a phone. Wider ones stretch it, which nobody can see in something this soft.
const W = 196, H = 182, FAMILIES = ['silver', 'ember', 'iris', 'orchid', 'jade', 'cobalt'];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: W, height: H } });
for (const family of FAMILIES) {
	const line = css.split('\n').find((row) => row.includes(`[data-heat='${family}'] { --h1`)), value = (name) => new RegExp(`${name}: ([^;]+);`).exec(line)[1];
	const rim = value('--t-rim'), mid = value('--t-mid'), core = value('--t-core');
	const block = (inset, radius, colour, blur, more = '') => `<i style="position:absolute;inset:${inset};border-radius:${radius}px;background:${colour};filter:blur(${blur}px);${more}"></i>`;
	const looks = { [family]: `<div style="background:${rim}">${block('12%', 36, mid, 18)}${block('26% 22%', 40, core, 20)}</div>`, [`${family}-soft`]: `<div style="background:#141417">${block('34% 20%', 36, mid, 18, 'opacity:.42')}</div>` };
	for (const [name, html] of Object.entries(looks)) {
		await page.setContent(`<style>body{margin:0}div{position:relative;overflow:hidden;width:${W}px;height:${H}px}</style>${html}`);
		const shot = join(tmpdir(), `tile-${process.pid}.png`);
		await page.screenshot({ path: shot });
		execFileSync('convert', [shot, '-define', 'webp:lossless=true', join(out, `${name}.webp`)]);
		rmSync(shot);
	}
}
await browser.close();
