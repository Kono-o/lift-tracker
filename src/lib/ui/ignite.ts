import { pulse } from './alive';
import { calm } from './heat';
/** Warmth that leaves from where someone pressed, and a ring through the light on top of the page. For the few moments that deserve it: starting, a record, finishing. */
export function ignite(from: { clientX: number; clientY: number } | Element) {
	if (calm() || !document.body.animate) return;
	const box = from instanceof Element ? from.getBoundingClientRect() : null, x = box ? box.left + box.width / 2 : (from as MouseEvent).clientX, y = box ? box.top + box.height / 2 : (from as MouseEvent).clientY;
	pulse(1.25, { clientX: x, clientY: y });
	const host = document.querySelector('dialog[open]') ?? document.body, R = 170;
	for (const [kind, delay, to] of [['radial-gradient(closest-side, transparent 52%, rgb(255 214 150 / .55) 74%, rgb(255 120 30 / .28) 86%, transparent)', 0, 1.25], ['radial-gradient(closest-side, rgb(255 236 200 / .5), rgb(255 130 40 / .2) 45%, transparent)', 0, .8]] as const) {
		const light = document.createElement('i'); light.setAttribute('aria-hidden', 'true');
		Object.assign(light.style, { position: 'fixed', zIndex: '40', pointerEvents: 'none', left: `${x - R}px`, top: `${y - R}px`, width: `${R * 2}px`, height: `${R * 2}px`, borderRadius: '50%', background: kind });
		host.append(light);
		light.animate([{ transform: 'scale(.12)', opacity: 1 }, { transform: `scale(${to})`, opacity: 0 }], { duration: 720, delay, easing: 'cubic-bezier(.16, .8, .3, 1)', fill: 'both' }).onfinish = () => light.remove();
		setTimeout(() => light.remove(), 1400);
	}
}
