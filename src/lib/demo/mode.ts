/**
 * The demo at /demo: the real app with a made-up account that lives in this tab. Imported before anything
 * that reads storage or talks to the server, so neither a real account on this device nor the real server is ever touched.
 */
import { Capacitor } from '@capacitor/core';
import { PUBLIC_SUPABASE_URL } from '$lib/publicConfig';

export const DEMO = typeof window !== 'undefined' && !Capacitor.isNativePlatform() && /^\/demo(\/|$)/.test(window.location?.pathname ?? '');
export const DEMO_USER = '00000000-0000-4000-8000-00000000de30';
export const DEMO_KEY = 'lift-demo-auth';
const SESSION_LENGTH = 30 * 86400;

/** Storage that is gone with the page. Entries are own properties, as in the real one. */
class TabStorage {
	[key: string]: unknown;
	getItem(key: string) { return Object.hasOwn(this, key) ? this[key] as string : null; }
	setItem(key: string, value: string) { this[key] = String(value); }
	removeItem(key: string) { delete this[key]; }
	clear() { for (const key of Object.keys(this)) delete this[key]; }
	key(i: number) { return Object.keys(this)[i] ?? null; }
	get length() { return Object.keys(this).length; }
}

if (DEMO) {
	for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { value: new TabStorage(), configurable: true });
	// The history cache of real accounts is in there. Everything works without it.
	Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true });
	const part = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replaceAll('+', '-').replaceAll('/', '_');
	const now = Math.floor(Date.now() / 1000), expires_at = now + SESSION_LENGTH;
	const user = { id: DEMO_USER, aud: 'authenticated', role: 'authenticated', email: '', created_at: new Date().toISOString(), app_metadata: {}, user_metadata: { username: 'demo' } };
	localStorage.setItem(DEMO_KEY, JSON.stringify({ access_token: [part({ alg: 'HS256', typ: 'JWT' }), part({ sub: DEMO_USER, exp: expires_at, iat: now, role: 'authenticated' }), 'demo'].join('.'), refresh_token: 'demo', token_type: 'bearer', expires_in: SESSION_LENGTH, expires_at, user }));

	const real = window.fetch.bind(window), server = new URL(PUBLIC_SUPABASE_URL).origin;
	window.fetch = async (input, init) => {
		const request = new Request(input, init), url = new URL(request.url);
		if (url.origin === server) return (await import('./backend')).answer(request, user);
		// Files of the app itself may load. Nothing else leaves the tab.
		if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return Response.json({ error: 'This is not part of the demo.' }, { status: 403 });
		return real(input, init);
	};
}
