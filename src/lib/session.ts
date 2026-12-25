import type { User } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$lib/publicConfig';

/** Where the auth client keeps the session. Same as its default, named so it can be read here. */
export const AUTH_KEY = `sb-${new URL(PUBLIC_SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

/**
 * Who is signed in according to this device, even when the access token has
 * run out and there is no connection to renew it. The auth client answers
 * "nobody" in that case, but only deletes this record on a real sign-out.
 */
export function storedSession(now = Date.now()): { user: User; expired: boolean } | null {
	try {
		const session = JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null');
		if (typeof session?.user?.id !== 'string' || !session.refresh_token) return null;
		// The auth client renews 90 seconds early.
		return { user: session.user, expired: (session.expires_at ?? 0) * 1000 - now < 90_000 };
	} catch { return null; }
}

/**
 * True for a data request that would go out as an anonymous visitor because the
 * token could not be renewed. Row security would answer it with empty lists,
 * which look like an account that lost everything.
 */
export function lostToken(url: string, headers: HeadersInit | undefined): boolean {
	return url.includes('/rest/v1/') && new Headers(headers).get('authorization') === 'Bearer ' + PUBLIC_SUPABASE_ANON_KEY && !!storedSession();
}
