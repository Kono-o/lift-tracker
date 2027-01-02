import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Native shell config. Web assets come from `npm run build:capacitor` (adapter-static → build/).
 *
 * Live reload during native dev (optional):
 *   CAPACITOR_DEV_SERVER_URL=http://YOUR_LAN_IP:5173 npm run cap:sync
 */
const devServerUrl = process.env.CAPACITOR_DEV_SERVER_URL;

const config: CapacitorConfig = {
	appId: 'com.lifttracker.app',
	appName: 'Lift Tracker',
	webDir: 'build',
	server: {
		androidScheme: 'https',
		...(devServerUrl ? { url: devServerUrl, cleartext: devServerUrl.startsWith('http://') } : {}),
	},
	// Only for measuring on a phone: LIFT_INSPECT=1 npm run cap:sync. A release is built without it.
	...(process.env.LIFT_INSPECT ? { android: { webContentsDebuggingEnabled: true } } : {}),
	plugins: {
		SplashScreen: {
			launchAutoHide: true,
			backgroundColor: '#000000',
			androidScaleType: 'CENTER_CROP',
			showSpinner: false,
		},
		StatusBar: {
			style: 'DARK',
			backgroundColor: '#000000',
		},
	},
};

export default config;