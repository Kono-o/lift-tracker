// Run node scripts/build-icons.mjs, then fish scripts/generate-android-icons.fish.
import { writeFileSync } from 'node:fs';
import { mark, tilt } from '../src/lib/ui/logo.ts';

/** @param {string} file @param {number} size @param {number} share @param {number|null} radius */
function icon(file, size, share, radius = 0) {
  const back = radius === null ? '' : `<rect width="32" height="32" rx="${radius}" fill="#080809"/>`;
  const face = share ? `<path fill="#f5f5f5" d="${mark}" transform="translate(${16*(1-share)} ${16*(1-share)}) scale(${share}) ${tilt}"/>` : '';
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">${back}${face}</svg>\n`);
}
icon('static/icon.svg', 512, .82, 7);
icon('static/icon-maskable.svg', 512, .64);
icon('assets/icon-foreground.svg', 1024, .54, null);
icon('assets/icon-background.svg', 1024, 0);
icon('assets/splash.svg', 2732, .16);
