// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { fromDatabase, type Caller } from './core';
import { handle, match } from './handler';
import { ROUTES } from './routes';
import { mismatches, SCHEMAS, type Node } from './schema';
import { shorthand } from './input';

/** The real handler on the real SQL. Only PostgREST is skipped. */
let db: PGlite;
let key = '', reader = '';
const NOW = new Date();
const day = (offset: number) => new Date(NOW.getTime() + offset * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
	db = new PGlite();
	await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
		create table auth.users(id uuid primary key default gen_random_uuid(), email text, encrypted_password text, raw_user_meta_data jsonb);
		create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`);
	await db.exec(await readFile('supabase/setup.sql', 'utf8'));
	const { rows: [{ id }] } = await db.query<{ id: string }>(`insert into auth.users(email,encrypted_password,raw_user_meta_data) values ('lt_alex@example.com','x','{"username":"alex"}') returning id`);
	await db.exec(`set request.jwt.claim.sub='${id}'`);
	key = (await db.query<{ k: { key: string } }>(`select create_api_key('Test',true,'UTC') k`)).rows[0].k.key;
	reader = (await db.query<{ k: { key: string } }>(`select create_api_key('Sheet',false,'UTC') k`)).rows[0].k.key;
	await db.exec(`set request.jwt.claim.sub=''`);
}, 60_000);
afterAll(() => db.close());

const callerFor = (value: string): Caller => async (action, args) => {
	try { return (await db.query<{ r: any }>('select public.api($1,$2,$3) r', [action, JSON.stringify(args), value])).rows[0].r; } catch (cause: any) {
		throw fromDatabase({ code: cause.code, message: cause.message, hint: cause.hint, details: cause.detail });
	}
};
async function api(method: string, path: string, body?: unknown, { headers = {}, as = key }: { headers?: Record<string, string>; as?: string } = {}) {
	await db.exec(`update api_keys set window_calls=0`);
	const url = new URL('https://lift.test/api/v2' + path);
	const res = await handle(new Request(url, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) }), url, { caller: callerFor(as) });
	const text = await res.text();
	const json = text && res.headers.get('content-type')?.includes('json') && !res.headers.get('content-type')?.includes('ndjson') ? JSON.parse(text) : null;
	if (json && res.ok && !/openapi|mcp|export/.test(path) && url.pathname !== '/api/v2') {
		const { route } = match(method, url.pathname.slice(8).split('/').map(decodeURIComponent));
		if (route.returns) {
			const node: Node = Array.isArray(route.returns) || Array.isArray(json.data) ? ['#' + [route.returns].flat()[0]] : '#' + route.returns;
			expect(mismatches(json.data, node, route.name), 'the answer matches its documentation').toEqual([]);
		}
	}
	return { status: res.status, json, text, headers: res.headers, data: json?.data, error: json?.error };
}

describe('logging', () => {
	it('logs a workout from names and shorthand, and creates what is missing', async () => {
		const res = await api('POST', '/workouts', { date: day(-3), name: 'Push', duration_minutes: 45, notes: 'Good\nday', exercises: [{ exercise: 'Bench press', sets: '10@40 warmup, 3x8@60' }, { exercise: 'Plank', sets: '2x45s' }] });
		expect(res.status).toBe(201);
		expect(res.data).toMatchObject({ date: day(-3), name: 'Push', status: 'completed', duration_seconds: 2700, sets: 5, volume: 1440, notes: 'Good\nday' });
		expect(res.data.exercises[0]).toMatchObject({ name: 'Bench press', kind: 'reps', muscles: ['Chest'], top_weight: 60, top_reps: 8 });
		expect(res.data.exercises[0].sets[0]).toMatchObject({ type: 'warmup', weight: 40, reps: 10 });
		expect(res.data.exercises[1].sets[1]).toMatchObject({ seconds: 45, weight: null });
		expect(res.json.created_exercises).toEqual(['Bench press', 'Plank']);
	});
	it('treats the same request as the same workout, and refuses a different one', async () => {
		const body = { date: day(-2), exercises: [{ exercise: 'Bench press', sets: [{ reps: 8, weight: 62.5, rpe: 8 }, { reps: 7, weight: '137.8 lb' }] }] };
		const first = await api('POST', '/workouts', body);
		expect(first.data.exercises[0].sets).toMatchObject([{ rir: 2, records: ['weight', 'e1rm'] }, { weight: 62.5 }]);
		expect((await api('POST', '/workouts', body)).data.updated_at).toBe(first.data.updated_at);
		const other = await api('POST', '/workouts', { ...body, notes: 'x' });
		expect(other).toMatchObject({ status: 409, error: { code: 'workout_exists' } });
		expect(other.error.hint).toContain('on_conflict');
	});
	it('adds sets one at a time, reusing the exercise under another name', async () => {
		await api('POST', '/sets', { exercise: 'bench press', sets: '8@60' });
		const res = await api('POST', '/sets', { exercise: 'Barbell Bench Press', reps: 8, weight: 60 });
		expect(res.data.exercises).toHaveLength(1);
		expect(res.data.exercises[0].sets.map((set: any) => set.reps)).toEqual([8, 8]);
		expect(res.data.date).toBe(day(0));
		const options = { headers: { 'idempotency-key': 'tap-1' } };
		await api('POST', '/sets', { exercise: 'bench press', sets: '6@60' }, options);
		expect((await api('POST', '/sets', { exercise: 'bench press', sets: '6@60' }, options)).data.sets).toBe(3);
	});
	it('appends, replaces, edits and deletes', async () => {
		const more = { date: day(-3), exercises: [{ exercise: 'Bench press', sets: '1x5@65' }, { exercise: 'Dips', sets: [10, 9] }] };
		const res = await api('POST', '/workouts?on_conflict=append', more);
		expect(res.data).toMatchObject({ name: 'Push', duration_seconds: 2700, sets: 8 });
		expect((await api('POST', '/workouts?on_conflict=append', more)).data.sets).toBe(8);
		const edited = await api('PATCH', `/workouts/${day(-3)}`, { notes: '', exercises: [{ exercise: 'Bench press', sets: '3x8@61.25' }, { exercise: 'Dips', remove: true }, { exercise: 'Plank', note: 'Slow' }] });
		expect(edited.data).toMatchObject({ notes: null, name: 'Push', volume: 1470, sets: 5 });
		expect(edited.data.exercises.map((ex: any) => [ex.name, ex.note])).toEqual([['Bench press', null], ['Plank', 'Slow']]);
		const put = await api('PUT', `/workouts/${day(-4)}`, { name: 'Legs', exercises: [{ exercise: 'Back squat', sets: 3, reps: 5, weight: 80 }] });
		expect(put.data.exercises[0].sets).toHaveLength(3);
		expect((await api('DELETE', `/workouts/${day(-4)}`)).data).toEqual({ deleted: true });
		expect((await api('GET', `/workouts/${day(-4)}`)).status).toBe(404);
	});
	it('takes a list and says which entry failed', async () => {
		const good = (n: number) => ({ date: day(-n), name: 'Pull', exercises: [{ exercise: 'Barbell row', sets: '3x8@50' }] });
		expect((await api('POST', '/workouts', [good(20), good(21)])).data).toHaveLength(2);
		const bad = await api('POST', '/workouts', [good(22), { date: day(-23), exercises: [{ exercise: 'Row', sets: 'lots' }] }]);
		expect(bad).toMatchObject({ status: 422, error: { message: expect.stringContaining('Workout 2 of 2') } });
		expect((await api('GET', `/workouts/${day(-22)}`)).status).toBe(200);
	});
	it.each([
		[{ exercises: [{ exercise: 'Bench press', wieght: 60, sets: '8' }] }, 'exercises[0].wieght'], [{ exercises: [] }, 'exercises'], [{ exercises: [{ exercise: 'Plank', sets: '3x8' }] }, 'exercises[0].sets'],
		[{ exercises: [{ exercise: 'Bench press', sets: '3x8@900' }] }, 'exercises[0].sets'], [{ date: 'soon', exercises: [{ exercise: 'Bench press', sets: '8' }] }, 'date'], [{ date: '+5d', exercises: [{ exercise: 'Bench press', sets: '8' }] }, 'date'],
		[{ exercises: [{ exercise: '11111111-1111-4111-8111-111111111111', sets: '8' }] }, 'exercises[0].exercise'], [{ exercises: [{ exercise: 'Bench press', sets: [{ reps: 8, seconds: 3 }] }] }, 'exercises[0].sets[0]'],
		[{ duration_minutes: -4, exercises: [{ exercise: 'Bench press', sets: '8' }] }, 'duration_minutes']
	])('explains a mistake: %j', async (body, param) => {
		expect(await api('POST', '/workouts?on_conflict=replace', body)).toMatchObject({ status: 422, error: { param } });
	});
	it('works in pounds both ways', async () => {
		const res = await api('PUT', `/workouts/${day(-30)}?units=lb`, { exercises: [{ exercise: 'Bench press', sets: '5@135' }] });
		expect(res.json.units).toBe('lb');
		expect(res.data.exercises[0].sets[0].weight).toBe(135);
		expect((await api('GET', `/workouts/${day(-30)}`)).data.exercises[0].sets[0].weight).toBeCloseTo(61.23, 1);
	});
});

describe('reading', () => {
	it('pages without gaps through next links', async () => {
		const all = (await api('GET', '/workouts')).data;
		const seen: string[] = [];
		let path: string | null = '/workouts?limit=2&order=asc';
		while (path) {
			const res: any = await api('GET', path);
			seen.push(...res.data.map((row: any) => row.date));
			path = res.json.next && res.json.next.replace('https://lift.test/api/v2', '');
		}
		expect(seen).toEqual(all.map((row: any) => row.date).reverse());
		expect((await api('GET', '/workouts?limit=all')).json.next).toBeNull();
	});
	it('filters by date words, exercise and change time', async () => {
		expect((await api('GET', '/workouts?from=-5d&to=yesterday')).data.map((row: any) => row.date)).toEqual([day(-2), day(-3)]);
		expect((await api('GET', '/workouts?exercise=row')).data.every((row: any) => row.name === 'Pull')).toBe(true);
		expect((await api('GET', '/workouts?updated_since=2999-01-01T00:00:00Z')).data).toEqual([]);
		expect((await api('GET', '/workouts/latest')).data.date).toBe(day(0));
	});
	it('refuses a misspelled filter instead of ignoring it', async () => {
		expect(await api('GET', '/workouts?form=-5d')).toMatchObject({ status: 400, error: { code: 'unknown_parameter', param: 'form', hint: expect.stringContaining('from') } });
		expect((await api('GET', '/workouts?limit=5000')).status).toBe(422);
		expect((await api('GET', '/stats?by=fortnight')).error.hint).toContain('week');
		expect((await api('GET', '/worksout')).error.hint).toContain('/workouts');
		expect(await api('DELETE', '/workouts')).toMatchObject({ status: 405, error: { hint: expect.stringContaining('POST') } });
	});
	it('gives spreadsheets one row per set', async () => {
		const { text, headers } = await api('GET', `/workouts.csv?from=${day(-3)}&to=${day(-3)}`);
		expect(headers.get('content-type')).toContain('text/csv');
		const lines = text.trim().split('\r\n');
		expect(lines[0]).toMatch(/^date,workout,exercise_id,exercise,set,type,weight,reps/);
		expect(lines).toHaveLength(6);
		expect((await api('GET', '/sets?limit=1')).data).toHaveLength(3);
		expect((await api('GET', '/exercises?format=ndjson')).text.trim().split('\n').length).toBeGreaterThan(3);
		expect((await api('GET', '/today.csv')).status).toBe(406);
	});
	it('answers 304 when nothing changed', async () => {
		const { headers } = await api('GET', '/exercises');
		const again = await api('GET', '/exercises', undefined, { headers: { 'if-none-match': headers.get('etag')! } });
		expect([again.status, again.text]).toEqual([304, '']);
	});
	it('summarises progress', async () => {
		const weeks = (await api('GET', '/stats?by=week&from=-4w')).data;
		expect(weeks.length).toBeGreaterThanOrEqual(5);
		expect(weeks.reduce((sum: number, row: any) => sum + row.sets, 0)).toBe((await api('GET', '/stats?by=exercise&from=-4w')).data.reduce((sum: number, row: any) => sum + row.sets, 0));
		expect((await api('GET', '/stats?by=muscle')).data[0]).toMatchObject({ muscle: expect.any(String), sets: expect.any(Number) });
		expect((await api('GET', '/stats?by=month&exercise=Bench press')).data.some((row: any) => row.estimated_1rm > 0)).toBe(true);
		const bench = (await api('GET', '/records')).data.find((row: any) => row.exercise === 'Bench press');
		expect(bench).toMatchObject({ top_weight: 62.5, top_reps: 8 });
		const history = (await api('GET', '/exercises/bench%20press/history')).data;
		expect(history.map((row: any) => row.date)).toEqual([day(-30), day(-3), day(-2), day(0)]);
		expect((await api('GET', '/exercises/Bench%20press')).data).toMatchObject({ exercise: { name: 'Bench press' }, records: { sessions: 4 }, suggestion: { why: expect.any(String) } });
		expect((await api('GET', '/exercises/Bnech')).status).toBe(404);
		expect((await api('GET', '/summary')).data).toMatchObject({ username: 'alex', total_sessions: 7, last_workout: { date: day(0), days_ago: 0 }, today: { status: 'completed' } });
	});
});

describe('plans, body and metrics', () => {
	it('creates a routine and plans the days', async () => {
		const weekday = new Date(NOW.getTime() + 86_400_000).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
		const res = await api('POST', '/routines', { name: 'Split', activate: true, workouts: [{ name: 'Upper', days: [weekday.toLowerCase()], exercises: [{ name: 'Bench press', sets: 3, reps: '6-8', rest_seconds: 150, superset_with_next: true }, { name: 'Plank', seconds: 60 }] }] });
		expect(res.status).toBe(201);
		expect(res.data).toMatchObject({ active: true, mode: 'weekly' });
		expect(res.data.workouts[0].exercises).toMatchObject([{ name: 'Bench press', reps: 6, reps_max: 8, rest_seconds: 150, superset_with_next: true }, { kind: 'time', seconds: 60 }]);
		expect((await api('GET', '/today?date=tomorrow')).data).toMatchObject({ status: 'planned', planned: { name: 'Upper' } });
		const days = (await api('GET', '/schedule')).data;
		expect(days).toHaveLength(14);
		expect(days[1]).toMatchObject({ date: day(1), weekday, workout: 'Upper' });
		expect((await api('GET', '/routines/active')).data.name).toBe('Split');
		const cycle = await api('POST', '/routines', { name: 'Rotation', cycle_length: 3, workouts: [{ name: 'A', days: [1], exercises: [{ name: 'Back squat', reps: 5, weight: 80 }] }, { name: 'B', days: [2], exercises: [{ name: 'Barbell row' }] }] });
		expect(cycle.data).toMatchObject({ active: false, mode: 'cycle', days: [{ day: '1', workout: 'A' }, { day: '2', workout: 'B' }, { day: '3', workout: null }] });
		await api('POST', '/routines/Rotation/activate');
		expect((await api('GET', '/today?date=+1d')).data.planned.name).toBe('B');
		expect((await api('POST', '/routines', { name: 'X', workouts: [{ name: 'A', days: ['funday'], exercises: [{ name: 'Dip' }] }] })).error.param).toBe('workouts[0].days');
		// Logging under the workout's name ties it to the plan.
		expect((await api('PUT', `/workouts/${day(-1)}`, { name: 'a', exercises: [{ exercise: 'Back squat', sets: '3x5@80' }] })).data.workout_id).toBe(cycle.data.workouts[0].id);
	});
	it('changes targets without nudging what was not mentioned', async () => {
		expect((await api('POST', '/exercises', { name: 'Hip thrust', sets: 3, reps: '8-12', weight: 100 })).status).toBe(201);
		const res = await api('PATCH', '/exercises/hip%20thrust?units=lb', { reps: 10 });
		expect(res.error).toBeUndefined();
		expect(res.data).toMatchObject({ reps: 10, reps_max: null, sets: 3 });
		expect((await api('GET', '/exercises/Hip%20thrust')).data.exercise.weight).toBe(100);
		expect((await api('POST', '/exercises', { name: 'hip thrust' })).status).toBe(409);
		expect((await api('PATCH', '/exercises/Plank', { weight: 20 })).status).toBe(422);
		await api('DELETE', '/exercises/Hip%20thrust');
	});
	it('logs body weight and metrics', async () => {
		expect((await api('POST', '/body?units=lb', { weight: 176.4 })).data.weight).toBe(176.4);
		await api('POST', '/body', { weight: '80 kg', measured_at: `${day(-1)}T07:00:00Z`, device: 'Shortcut' });
		expect((await api('GET', '/body?to=yesterday')).data).toMatchObject([{ weight: 80, device: 'Shortcut' }]);
		expect((await api('POST', '/body', { weight: 8 })).status).toBe(422);
		await api('POST', '/metrics/Sleep/entries', { value: 7.5, unit: 'h' });
		await api('POST', '/metrics/sleep/entries', { value: 8 });
		expect((await api('GET', '/metrics')).data).toMatchObject([{ name: 'SLEEP', unit: 'H', latest: { value: 8 } }]);
		expect((await api('GET', '/metrics/sleep/entries')).data).toHaveLength(1);
		expect((await api('DELETE', '/metrics/sleep/entries/today')).data.deleted).toBe(true);
	});
});

describe('staying in step', () => {
	it('lists changes after a cursor', async () => {
		const first = await api('GET', '/events');
		await api('POST', '/body', { weight: 81 });
		const next = await api('GET', `/events?after=${first.json.cursor}`);
		expect(next.data).toMatchObject([{ type: 'body.logged', message: 'Weighed in at 81 kg' }].map((row) => expect.objectContaining(row)));
		expect((await api('GET', `/events?after=${next.json.cursor}`)).json).toMatchObject({ data: [], cursor: next.json.cursor });
		expect((await api('GET', '/events?type=nope')).status).toBe(422);
	});
	it('manages webhooks', async () => {
		const res = await api('POST', '/webhooks', { url: 'https://example.com/x', events: ['workout.completed'] });
		expect(res.json.secret).toMatch(/^whsec_/);
		expect((await api('GET', '/webhooks')).text).not.toContain('whsec_');
		expect((await api('POST', '/webhooks', { url: 'http://localhost/x' })).error.code).toBe('invalid_url');
		expect((await api('POST', '/webhooks', { url: 'https://example.com', events: ['x'] })).status).toBe(422);
		expect((await api('DELETE', `/webhooks/${res.data.id}`)).data.deleted).toBe(true);
	});
	it('exports everything and a calendar', async () => {
		const { json } = await api('GET', '/export');
		expect(mismatches(json.workouts, ['#Workout'])).toEqual([]);
		expect(json.routines.length).toBe(2);
		const { text, headers } = await api('GET', '/calendar.ics');
		expect(headers.get('content-type')).toContain('text/calendar');
		expect(text).toContain('SUMMARY:✓ Push\r\n');
		expect(text.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
	});
});

describe('access', () => {
	it('keeps a read-only key read-only and explains missing keys', async () => {
		expect((await api('GET', '/me', undefined, { as: reader })).data.key).toMatchObject({ name: 'Sheet', can_write: false });
		expect(await api('POST', '/sets', { exercise: 'Bench press', sets: '8@60' }, { as: reader })).toMatchObject({ status: 403, error: { code: 'read_only_key' } });
		expect(await api('GET', '/me', undefined, { as: 'lt_wrong' })).toMatchObject({ status: 401, error: { code: 'invalid_key' } });
		const url = new URL('https://lift.test/api/v2/me');
		const res = await handle(new Request(url), url);
		expect([res.status, (await res.json()).error.code, res.headers.get('access-control-allow-origin')]).toEqual([401, 'missing_key', '*']);
	});
	it('rejects broken bodies', async () => {
		expect((await api('POST', '/sets', '{oops')).error.code).toBe('invalid_json');
		expect((await api('POST', '/sets', ' ')).status).toBe(422);
	});
});

describe('machine-readable', () => {
	it('describes every route with valid references', async () => {
		const { json } = await api('GET', '/openapi.json');
		const refs = [...JSON.stringify(json).matchAll(/"#\/components\/schemas\/(\w+)"/g)].map((m) => m[1]);
		expect(refs.filter((name) => !(name in SCHEMAS))).toEqual([]);
		const ids = Object.values(json.paths as Record<string, Record<string, any>>).flatMap((path) => Object.values(path).map((op) => op.operationId));
		expect(ids).toHaveLength(ROUTES.length);
		expect(new Set(ids).size).toBe(ids.length);
	});
	it('serves tools to assistants', async () => {
		const rpc = (method: string, params?: unknown, id: number | undefined = 1) => api('POST', '/mcp', { jsonrpc: '2.0', ...(id ? { id } : {}), method, params });
		expect((await rpc('initialize', { protocolVersion: '2025-06-18' })).json.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'lift-tracker' } });
		const { tools } = (await rpc('tools/list')).json.result;
		expect(tools.map((tool: any) => tool.name)).toEqual(expect.arrayContaining(['get_today', 'log_workout', 'log_sets', 'create_routine']));
		expect(tools.every((tool: any) => tool.inputSchema.type === 'object')).toBe(true);
		const call = async (name: string, args: unknown) => (await rpc('tools/call', { name, arguments: args })).json.result;
		expect((await call('get_exercise', { exercise: 'bench press' })).structuredContent.data.exercise.name).toBe('Bench press');
		expect((await call('log_workout', { date: day(-40), exercises: [{ exercise: 'Deadlift', sets: '1x5@120' }] })).structuredContent.data.volume).toBe(600);
		expect((await call('edit_workout', { date: day(-40), notes: 'PR' })).structuredContent.data.notes).toBe('PR');
		expect(await call('list_workouts', { form: 1 })).toMatchObject({ isError: true });
		expect((await rpc('nope')).json.error.code).toBe(-32601);
	});
	it('reads set shorthand', () => {
		const read = (value: string) => shorthand(value, 'kg', 'sets').map((set) => [set.reps ?? set.seconds, set.kg, set.kind, set.rir]);
		expect(read('3x8@60')).toEqual(Array(3).fill([8, 60, 'working', null]));
		expect(read('10@40 warmup, 8 @ 62.5 kg rir 2, 6@65 rpe 9.5')).toEqual([[10, 40, 'warmup', null], [8, 62.5, 'working', 2], [6, 65, 'working', 1]]);
		expect(read('2x1:30; 45s')).toEqual([[90, null, 'working', null], [90, null, 'working', null], [45, null, 'working', null]]);
		expect(() => read('heavy')).toThrow('not a set');
	});
});

it('lists every endpoint in docs/API.md', async () => {
	const doc = await readFile('docs/API.md', 'utf8');
	expect(ROUTES.filter((route) => !doc.includes(`| ${route.method} | \`${route.path}\` |`)).map((route) => route.name)).toEqual([]);
});
