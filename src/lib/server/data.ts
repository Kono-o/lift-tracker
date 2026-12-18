import { boundedFetch } from '../reliability';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$lib/publicConfig';
import { error } from '@sveltejs/kit';

export function dataClient(token?: string) {
	return createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
		auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
		global: { fetch: boundedFetch(fetch, 8000), headers: token ? { Authorization: 'Bearer ' + token } : {} }
	});
}

export type PublicProfile = { username: string; sessions: number; sets: number; minutes: number };

export async function publicProfile(handle: string): Promise<PublicProfile> {
	if (!/^[a-z0-9_-]{3,24}$/.test(handle)) error(404, 'Profile unavailable');
	const result = await dataClient().rpc('shared_training_profile', { handle });
	if (result.error) error(503, 'Profiles are temporarily unavailable');
	if (!result.data) error(404, 'Profile unavailable');
	return result.data;
}
