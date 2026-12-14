import { Capacitor } from '@capacitor/core';

export const NATIVE_APP_ID = 'com.lifttracker.app';

export function isNativeApp(): boolean {
	return Capacitor.isNativePlatform();
}

let nativeShellReady = false;

/** Status bar and keyboard handling in the native WebView. */
export async function initNativeShell(): Promise<void> {
	if (!isNativeApp() || nativeShellReady) return;
	nativeShellReady = true;

	const { Keyboard } = await import('@capacitor/keyboard');

	try {
		await Keyboard.setAccessoryBarVisible({ isVisible: false });
	} catch {
		/* iOS-only */
	}

}

export async function applyChrome(paper: boolean) {
	const color = paper ? '#f3f2ec' : '#101113';
	document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
	if (!isNativeApp()) return;
	try {
		const { StatusBar, Style } = await import('@capacitor/status-bar');
		await StatusBar.setStyle({ style: paper ? Style.Light : Style.Dark });
		await StatusBar.setBackgroundColor({ color });
	} catch {
		// Android may draw edge-to-edge and ignore a requested bar color.
	}
}
