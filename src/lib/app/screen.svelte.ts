import { isNativeApp } from '$lib/native';
/** Whether the keyboard is up. */
export const typing = $state({ on: false });
/**
 * In the Android app the keyboard makes the window itself smaller, and everything measured in screens would shrink with it.
 * So the height of a screen is the height it has without a keyboard. Browsers leave the window alone and need none of this.
 */
export function watchScreen() {
	if (!isNativeApp()) return () => undefined;
	const root = document.documentElement;
	root.classList.add('native');
	let wide = 0, high = 0;
	const size = () => {
		const text = (document.activeElement as HTMLElement | null)?.matches?.('input, textarea, [contenteditable]');
		typing.on = !!text && innerWidth === wide && innerHeight < high - 140;
		if (typing.on) return;
		wide = innerWidth; high = innerHeight;
		root.style.setProperty('--screen', `${high}px`);
	};
	size(); addEventListener('resize', size);
	return () => removeEventListener('resize', size);
}
