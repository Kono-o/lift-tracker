import { calm } from './heat';
/** Dots that leave from where someone pressed. For the few moments that deserve it: starting, a record, finishing. */
export function ignite(from: { clientX: number; clientY: number } | Element) {
	if (calm() || !document.body.animate) return;
	const box = from instanceof Element ? from.getBoundingClientRect() : null, x = box ? box.left + box.width / 2 : (from as MouseEvent).clientX, y = box ? box.top + box.height / 2 : (from as MouseEvent).clientY;
	const canvas = document.createElement('canvas'), R = 190, k = Math.min(2, devicePixelRatio || 1), pen = canvas.getContext('2d');
	if (!pen) return;
	canvas.width = canvas.height = R * 2 * k; canvas.setAttribute('aria-hidden', 'true');
	Object.assign(canvas.style, { position: 'fixed', zIndex: '40', pointerEvents: 'none', left: `${x - R}px`, top: `${y - R}px`, width: `${R * 2}px`, height: `${R * 2}px` });
	(document.querySelector('dialog[open]') ?? document.body).append(canvas);
	const begun = performance.now(), gap = 13;
	const run = (now: number) => {
		const t = Math.min(1, (now - begun) / 620), ring = (1 - (1 - t) ** 3) * R;
		pen.setTransform(k, 0, 0, k, 0, 0); pen.clearRect(0, 0, R * 2, R * 2); pen.fillStyle = '#fff';
		for (let i = gap / 2; i < R * 2; i += gap) for (let j = gap / 2; j < R * 2; j += gap) {
			const d = Math.hypot(i - R, j - R), near = 1 - Math.abs(d - ring) / 46;
			if (near <= 0 || d > R) continue;
			pen.globalAlpha = near * (1 - t) * .9; pen.beginPath(); pen.arc(i, j, 3.4 * near, 0, 7); pen.fill();
		}
		if (t < 1) requestAnimationFrame(run); else canvas.remove();
	};
	requestAnimationFrame(run); setTimeout(() => canvas.remove(), 1200);
}
