import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('$lib/publicConfig', () => ({ PUBLIC_SUPABASE_URL: 'https://ref.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'anon' }));
import { AUTH_KEY, lostToken, storedSession } from './session';

const NOW = 1_700_000_000_000;
const save = (value: unknown) => localStorage.setItem(AUTH_KEY, JSON.stringify(value));
beforeEach(() => {
	const items = new Map<string, string>();
	vi.stubGlobal('localStorage', { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => items.set(key, value) });
});

it('knows who is signed in after the token ran out', () => {
	expect(storedSession(NOW)).toBeNull();
	save({ user: { id: 'a' }, refresh_token: 'r', expires_at: NOW / 1000 - 10 });
	expect(storedSession(NOW)).toMatchObject({ user: { id: 'a' }, expired: true });
	save({ user: { id: 'a' }, refresh_token: 'r', expires_at: NOW / 1000 + 3600 });
	expect(storedSession(NOW)?.expired).toBe(false);
	localStorage.setItem(AUTH_KEY, '{broken');
	expect(storedSession(NOW)).toBeNull();
});
it('stops a signed-in request from going out as an anonymous visitor', () => {
	const headers = { Authorization: 'Bearer anon' };
	expect(lostToken('https://x.test/rest/v1/routines', headers)).toBe(false);
	save({ user: { id: 'a' }, refresh_token: 'r', expires_at: 1 });
	expect(lostToken('https://x.test/rest/v1/routines', headers)).toBe(true);
	expect(lostToken('https://x.test/auth/v1/token', headers)).toBe(false);
	expect(lostToken('https://x.test/rest/v1/routines', { Authorization: 'Bearer user-token' })).toBe(false);
});
