import { isNativeApp } from './native';

/** Where the hosted app lives. The Android bundle has no server of its own. */
export const siteOrigin = (): string => isNativeApp()
	? (import.meta.env.VITE_PUBLIC_SITE_URL || 'https://lift-tracker-self.vercel.app').replace(/\/$/, '') : location.origin;
