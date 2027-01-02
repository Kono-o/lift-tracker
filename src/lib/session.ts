import type { User } from '@supabase/supabase-js';
import { DEMO, DEMO_KEY } from '$lib/demo/mode';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$lib/publicConfig';

/** Where the auth client keeps the session. Same as its default, named so it can be read here. Tabs of one key share sign-outs, so the demo has its own. */
export const AUTH_KEY = DEMO ? DEMO_KEY : `sb-${new URL(PUBLIC_SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

/**
 * Who is signed in according to this device, even when the access token has
 * run out and there is no connection to renew it. The auth client answers
 * "nobody" in that case, but only deletes this record on a real sign-out.
 */
export function storedSession(now = Date.now()): { user: User; expired: boolean; accessToken: string | null } | null {
	try {
		const session = JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null');
		if (typeof session?.user?.id !== 'string' || !session.refresh_token) return null;
		// The auth client renews 90 seconds early.
		return {
			user: session.user,
			expired: (session.expires_at ?? 0) * 1000 - now < 90_000,
			accessToken: typeof session.access_token === 'string' ? session.access_token : null
		};
	} catch { return null; }
}

/** Ask Auth whether this token's user and session still exist without refreshing it. */
export async function isSessionRevoked(accessToken: string, signal: AbortSignal): Promise<boolean> {
	try {
		const response = await fetch(`${PUBLIC_SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, {
			headers: {
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				Authorization: 'Bearer ' + accessToken,
				'X-Supabase-Api-Version': '2024-01-01'
			},
			cache: 'no-store',
			signal
		});
		if (response.ok) return false;
		const { code, error_code } = await response.json();
		const reason = error_code ?? code;
		return reason === 'user_not_found' || reason === 'session_not_found';
	} catch {
		// A missing connection is inconclusive. Keep the offline session.
		return false;
	}
}

/**
 * True for a data request that would go out as an anonymous visitor because the
 * token could not be renewed. Row security would answer it with empty lists,
 * which look like an account that lost everything.
 */
export function lostToken(url: string, headers: HeadersInit | undefined): boolean {
	return url.includes('/rest/v1/') && new Headers(headers).get('authorization') === 'Bearer ' + PUBLIC_SUPABASE_ANON_KEY && !!storedSession();
}
