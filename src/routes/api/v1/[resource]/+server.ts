import { parseDateStr } from '$lib/dates';
import { json } from '@sveltejs/kit';
import { dataClient } from '$lib/server/data';
import type { RequestHandler } from './$types';

const resources = new Map([
	['workouts', ['workout_history', 'workout_date', 'created_at']],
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
	const start = performance.now();
	const headers = new Headers({ 'Cache-Control': 'private, no-store', Vary: 'Authorization' });
	const fail = (status: number, error: string) => {
		if (status === 503) headers.set('Retry-After','5');
		return json({ error }, { status, headers });
	};
	const spec = resources.get(params.resource);
	if (!spec) return fail(404, 'Unknown resource');
	const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
	if (!token) return fail(401, 'Bearer token required');
	const from = url.searchParams.get('from');
	const to = url.searchParams.get('to');
	const status = url.searchParams.get('status');
	for (const key of url.searchParams.keys()) {
		if (!['from','to','status','limit','offset'].includes(key) || url.searchParams.getAll(key).length !== 1)
			return fail(400, 'Unexpected or duplicate parameter');
	}
	if (from !== null || to !== null) {
		if (!['workouts','logs'].includes(params.resource) || (from !== null && !parseDateStr(from))
			|| (to !== null && !parseDateStr(to)) || (from && to && from > to)) return fail(400,'Invalid date range');
	}
	if (status !== null && (params.resource !== 'workouts' || !/^[0-3]$/.test(status)))
		return fail(400, 'Expected workout status 0–3');
	const rawLimit = url.searchParams.get('limit') ?? '50';
	const rawOffset = url.searchParams.get('offset') ?? '0';
	const limit = Number(rawLimit), offset = Number(rawOffset);
	if (!/^\d+$/.test(rawLimit) || !/^\d+$/.test(rawOffset) || limit < 1 || limit > 100 || offset > 2147483500)
		return fail(400, 'Expected limit 1–100 and a non-negative offset');
	try {
		const client = dataClient(token);
		const { data: { user }, error } = await client.auth.getUser(token);
		if (error || !user) return fail(error && (!error.status || error.status >= 500) ? 503 : 401, 'Could not verify session');
		const [table, ...keys] = spec;
		const templates = table === 'templates';
		let query = client.from(table).select(templates ? '*,routines!inner(user_id)' : '*')
			.eq(templates ? 'routines.user_id' : 'user_id', user.id);
		headers.set('Server-Timing', 'auth;dur=' + Math.round(performance.now() - start));
		if (from) query = query.gte(keys[0],from);
		if (to) query = query.lte(keys[0],to);
		if (status !== null) query = query.eq('workout_status', Number(status));
		for (const key of keys) query = query.order(key, { ascending: false });
		// One lookahead row avoids a full count for every page.
		const readStart = performance.now();
		const result = await query.range(offset, offset + limit).abortSignal(request.signal);
		headers.append('Server-Timing','read;dur=' + Math.round(performance.now() - readStart));
		if (result.error) return fail(503, 'Data temporarily unavailable');
		return json({ data: result.data.slice(0, limit), nextOffset: result.data.length > limit ? offset + limit : null }, { headers });
	} catch {
		return fail(503, 'Data temporarily unavailable');
	}
};
