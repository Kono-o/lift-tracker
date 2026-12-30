/** Sideways dragging that counts in steps, for anything that holds a number. Up and down still scrolls the page. */
import { haptic } from '$lib/haptics';

type Options = { /** Pixels a step takes. */ gap?: number; enabled?: () => boolean; start?: () => void; /** Steps since the drag began. */ move: (steps: number, whole: boolean) => void; end?: (moved: boolean, speed: number) => void };
export function scrub({ gap = 10, enabled, start, move, end }: Options) {
	return (node: HTMLElement) => {
		let from = 0, last = 0, lastAt = 0, speed = 0, steps = 0, id = -1, on = false;
		const down = (e: PointerEvent) => { if (e.button || id !== -1 || enabled?.() === false) return; id = e.pointerId; from = last = e.clientX; lastAt = e.timeStamp; speed = 0; steps = 0; on = false; };
		const drag = (e: PointerEvent) => {
			if (e.pointerId !== id) return;
			const dx = e.clientX - from;
			if (!on) { if (Math.abs(dx) < 6) return; on = true; from = e.clientX; node.setPointerCapture(id); node.dataset.scrubbing = ''; start?.(); return; }
			const dt = e.timeStamp - lastAt;
			if (dt > 0) speed = speed * .6 + (e.clientX - last) / dt * .4;
			last = e.clientX; lastAt = e.timeStamp;
			const exact = (e.clientX - from) / gap, n = Math.round(exact);
			if (n !== steps) { steps = n; haptic('select'); move(exact, true); } else move(exact, false);
		};
		const up = (e: PointerEvent) => {
			if (e.pointerId !== id) return;
			id = -1; delete node.dataset.scrubbing;
			if (on) { const block = (c: Event) => { c.stopPropagation(); c.preventDefault(); }; node.addEventListener('click', block, { capture: true, once: true }); setTimeout(() => node.removeEventListener('click', block, true), 50); end?.(e.type === 'pointerup', e.timeStamp - lastAt < 60 ? speed / gap : 0); }
			on = false;
		};
		node.style.touchAction = 'pan-y';
		node.addEventListener('pointerdown', down); node.addEventListener('pointermove', drag); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
		return () => { node.removeEventListener('pointerdown', down); node.removeEventListener('pointermove', drag); node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', up); };
	};
}
