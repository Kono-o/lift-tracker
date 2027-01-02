/** Keeps the screen on while a workout runs. Android has a window flag for it, browsers a lock they drop whenever the page is hidden. */
let wanted = false, lock: WakeLockSentinel | null = null, listening = false;

export async function keepAwake(on: boolean, native?: (options: { on: boolean }) => Promise<void>): Promise<void> {
	if (on === wanted) return;
	wanted = on;
	if (native) return native({ on }).catch(() => undefined);
	if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
	if (!listening) { listening = true; document.addEventListener('visibilitychange', () => void take()); }
	await take();
}
async function take() {
	if (!wanted) { const held = lock; lock = null; await held?.release().catch(() => undefined); return; }
	if (document.hidden || (lock && !lock.released)) return;
	// Refused on low battery. The workout goes on without it.
	const next = await navigator.wakeLock.request('screen').catch(() => null);
	if (!wanted) await next?.release().catch(() => undefined); else lock = next;
}
