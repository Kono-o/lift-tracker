import { json } from '@sveltejs/kit';
import { dataClient } from '$lib/server/data';
import type { RequestHandler } from './$types';

const resources = new Map([
	['workouts', ['workout_history', 'workout_date']],
	['readings', ['body_readings', 'measured_at', 'id']],
	['stats', ['tracked_stats', 'id']],
	['logs', ['stat_logs', 'log_date', 'stat_id']],
	['exercises', ['exercises', 'id']],
	['routines', ['routines', 'id']],
	['schedule', ['schedule', 'day_of_week']],
	['templates', ['templates', 'id']],
	['bests', ['exercise_personal_bests', 'exercise_id']],
	['profile', ['profiles', 'user_id']]
]);

export const GET: RequestHandler = async ({ request, params, url }) => {
	const headers = { 'Cache-Control': 'private, no-store', Vary: 'Authorization' };
	const fail = (status: number, error: string) => json({ error }, { status, headers });
	const spec = resources.get(params.resource);
	if (!spec) return fail(404, 'Unknown resource');
	const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
	if (!token) return fail(401, 'Bearer token required');
	const rawLimit = url.searchParams.get('limit') ?? '50';
	const rawOffset = url.searchParams.get('offset') ?? '0';
	const limit = Number(rawLimit), offset = Number(rawOffset);
	if (!/^\d+$/.test(rawLimit) || !/^\d+$/.test(rawOffset) || limit < 1 || limit > 100 || offset > 2147483500)
		return fail(400, 'Expected limit 1–100 and a non-negative offset');
	const client = dataClient(token);
	const { data: { user }, error } = await client.auth.getUser(token);
	if (error || !user) return fail(error && (!error.status || error.status >= 500) ? 503 : 401, 'Could not verify session');
	const [table, ...keys] = spec;
	const templates = table === 'templates';
	let query = client.from(table).select(templates ? '*,routines!inner(user_id)' : '*')
		.eq(templates ? 'routines.user_id' : 'user_id', user.id);
	for (const key of keys) query = query.order(key, { ascending: false });
	// One lookahead row avoids a full count for every page.
	const result = await query.range(offset, offset + limit);
	if (result.error) return fail(503, 'Data temporarily unavailable');
	return json({ data: result.data.slice(0, limit), nextOffset: result.data.length > limit ? offset + limit : null }, { headers });
};
