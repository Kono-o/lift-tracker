/**
 * Web fallback for account deletion. The client calls the `delete_own_account`
 * RPC directly; this route only exists for deployments where that RPC is not
 * installed yet.
 *
 * It verifies the caller's JWT, then uses the service role solely to remove the
 * auth user. All app rows reference `auth.users` with ON DELETE CASCADE, so no
 * hand-maintained table list (which drifted from the schema before) is needed.
 */
import { boundedFetch } from '$lib/reliability';
import { createClient } from '@supabase/supabase-js';
import { json, type RequestHandler } from '@sveltejs/kit';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$lib/publicConfig';

const NO_SESSION = { global: { fetch: boundedFetch(fetch) }, auth: { autoRefreshToken: false, persistSession: false } } as const;

export const POST: RequestHandler = async ({ request }) => {
	const token = request.headers
		.get('Authorization')
		?.replace(/^Bearer\s+/i, '')
		.trim();
	if (!token) return json({ error: 'Unauthorized' }, { status: 401 });

	const userClient = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
		...NO_SESSION,
		global: { ...NO_SESSION.global, headers: { Authorization: `Bearer ${token}` } },
	});

	const {
		data: { user },
		error: userErr,
	} = await userClient.auth.getUser(token);
	if (userErr || !user) return json({ error: 'Unauthorized' }, { status: 401 });

	// Preferred path: the same audited RPC the native app uses.
	const { error: rpcErr } = await userClient.rpc('delete_own_account');
	if (!rpcErr) return json({ ok: true });

	// Never escalate a permission denial, timeout or application error.
	if (rpcErr.code !== 'PGRST202') {
		return json({ error: 'Account deletion is unavailable right now.' }, { status: 503 });
	}
	const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
	if (!serviceRoleKey) {
		console.error('[delete-account] RPC failed and no service role key configured', rpcErr);
		return json({ error: 'Account deletion is unavailable right now.' }, { status: 503 });
	}

	const admin = createClient(PUBLIC_SUPABASE_URL, serviceRoleKey, NO_SESSION);
	const { error: deleteErr } = await admin.auth.admin.deleteUser(user.id);
	if (deleteErr) {
		console.error('[delete-account] admin delete failed', deleteErr);
		return json({ error: 'Account deletion failed.' }, { status: 500 });
	}
	return json({ ok: true });
};
