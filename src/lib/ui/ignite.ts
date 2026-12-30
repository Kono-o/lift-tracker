import { calm } from './heat';
/** A flash of heat that spreads from where someone pressed. For the few moments that deserve it: starting, a record, finishing. */
export function ignite(from: { clientX: number; clientY: number } | Element) {
	if (calm() || !document.body.animate) return;
	const box = from instanceof Element ? from.getBoundingClientRect() : null, x = box ? box.left + box.width / 2 : (from as MouseEvent).clientX, y = box ? box.top + box.height / 2 : (from as MouseEvent).clientY;
	const el = document.createElement('div'), far = Math.min(145, innerWidth / 3);
	el.setAttribute('aria-hidden', 'true');
	Object.assign(el.style, { position: 'fixed', zIndex: '40', pointerEvents: 'none', left: `${x - far}px`, top: `${y - far}px`, width: `${far * 2}px`, height: `${far * 2}px`, borderRadius: '50%', background: 'radial-gradient(circle, #c0edff66, #3cafff20 45%, transparent 70%)', willChange: 'transform, opacity' });
	document.body.append(el);
	el.animate([{ transform: 'scale(.05)', opacity: 1 }, { transform: 'scale(.75)', opacity: .85, offset: .45 }, { transform: 'scale(1.1)', opacity: 0 }], { duration: 380, easing: 'cubic-bezier(.2, .7, .2, 1)' }).onfinish = () => el.remove();
	setTimeout(() => el.remove(), 900);
}
