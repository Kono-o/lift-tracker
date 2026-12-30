import { REQUIRED_SCHEMA } from '$lib/schemaVersion';
import { timingSafeEqual } from 'node:crypto';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$lib/publicConfig';
import type { RequestHandler } from './$types';

const reply = (status: number) => new Response(null, { status, headers: { 'cache-control': 'private, no-store' } });

// Exercise PostgREST and the deployed schema without a user, an admin key or a write.
export const GET: RequestHandler = async ({ request }) => {
	const secret = process.env.CRON_SECRET;
	if (!secret) return reply(503);
	const expected = Buffer.from('Bearer ' + secret);
	const received = Buffer.from(request.headers.get('authorization') ?? '');
	if (received.length !== expected.length || !timingSafeEqual(received, expected)) return reply(401);
	try {
		const result = await fetch(new URL('/rest/v1/rpc/app_schema_version', PUBLIC_SUPABASE_URL), {
			method: 'POST', headers: { apikey: PUBLIC_SUPABASE_ANON_KEY, 'content-type': 'application/json' },
			body: '{}', signal: AbortSignal.timeout(8000), redirect: 'error', cache: 'no-store'
		});
		const version = result.ok ? await result.json() : null;
		return reply(Number.isSafeInteger(version) && version >= REQUIRED_SCHEMA ? 204 : 503);
	} catch {
		return reply(503);
	}
};
