import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$lib/publicConfig';
import { supabase } from './db';

export async function checkConnection(signal: AbortSignal): Promise<boolean> {
	try {
		const { data, error } = await supabase.auth.getSession();
		if (error || !data.session || signal.aborted) return false;
		const response = await fetch(`${PUBLIC_SUPABASE_URL}/rest/v1/usernames?select=user_id&limit=0`, {
			method: 'HEAD',
			cache: 'no-store',
			signal,
			headers: {
				apikey: PUBLIC_SUPABASE_ANON_KEY,
				Authorization: `Bearer ${data.session.access_token}`
			}
		});
		return response.ok;
	} catch {
		return false;
	}
}
