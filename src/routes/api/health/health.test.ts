import { afterEach, expect, it, vi } from 'vitest';
import { GET } from './+server';

vi.mock('$lib/publicConfig', () => ({ PUBLIC_SUPABASE_URL: 'https://example.org', PUBLIC_SUPABASE_ANON_KEY: 'anon' }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const probe = (token = 'test') => GET({ request: new Request('https://example.org/api/health', { headers: { authorization: 'Bearer ' + token } }) } as Parameters<typeof GET>[0]);
it('fails closed before querying the database', async () => {
	const query = vi.fn(); vi.stubGlobal('fetch', query);
	vi.stubEnv('CRON_SECRET', '');
	expect((await probe()).status).toBe(503);
	vi.stubEnv('CRON_SECRET', 'test');
	expect((await probe('nope')).status).toBe(401);
	expect(query).not.toHaveBeenCalled();
});
it('requires a compatible database and never echoes upstream errors', async () => {
	vi.stubEnv('CRON_SECRET', 'test');
	const query = vi.fn().mockResolvedValueOnce(Response.json(20270105)).mockResolvedValueOnce(Response.json(20270104))
		.mockResolvedValueOnce(new Response('login')).mockRejectedValueOnce(new Error('private'));
	vi.stubGlobal('fetch', query);
	expect((await probe()).status).toBe(204);
	expect(query.mock.calls[0][0].pathname).toBe('/rest/v1/rpc/app_schema_version');
	for (let i = 0; i < 3; i++) {
		const result = await probe();
		expect(result.status).toBe(503);
		expect(await result.text()).toBe('');
	}
});
