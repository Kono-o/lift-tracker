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

export async function applyChrome() {
	if (!isNativeApp()) return;
	try {
		const { StatusBar, Style } = await import('@capacitor/status-bar');
		await StatusBar.setStyle({ style: Style.Dark });
		await StatusBar.setBackgroundColor({ color: '#0a0a0a' });
	} catch {
		// Android may draw edge-to-edge and ignore a requested bar color.
	}
}
