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

	const [{ StatusBar, Style }, { Keyboard }] = await Promise.all([
		import('@capacitor/status-bar'),
		import('@capacitor/keyboard'),
	]);

	try {
		await StatusBar.setStyle({ style: Style.Dark });
		await StatusBar.setBackgroundColor({ color: '#000000' });
	} catch {
		/* Status bar APIs vary by platform/version */
	}

	try {
		await Keyboard.setAccessoryBarVisible({ isVisible: false });
	} catch {
		/* iOS-only */
	}

}
