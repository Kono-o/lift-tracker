// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { fromDatabase, type Caller } from './core';
import { handle, match } from './handler';
import { ROUTES } from './routes';
import { EVIDENCE } from '$lib/coach/science';
import { mismatches, SCHEMAS, type Node } from './schema';
import { shorthand } from './input';
import '$lib/training/library';
import { allRecords, optionsOf, resolve } from '$lib/catalog/engine';

/** Every exercise with each option, alone and with each kind of equipment. */
const allVariations = () => [...new Set(allRecords().flatMap((row) => (row.o.equipment ?? ['']).flatMap((kit) => [null, ...Object.entries(optionsOf(row)).filter(([name]) => name !== 'equipment').flatMap(([name, values]) => values.map((value) => `${name}=${value}`))]
	.map((extra) => resolve([row.id, kit && `equipment=${kit}`, extra].filter(Boolean).join('|'))?.key))).filter((key) => key != null))];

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
		expect((await api('PATCH', '/exercises/Plank', { reps: 20 })).status).toBe(422);
	});
	it('agrees with the catalog on which lifts are assisted', async () => {
		const keys = allVariations();
		const { rows } = await db.query<{ key: string }>('select key from unnest($1::text[]) key where public.is_assisted(key)', [keys]);
		const expected = keys.filter((key) => resolve(key)?.counts === 'assist');
		expect(expected.length).toBeGreaterThan(8);
		expect(rows.map((row) => row.key).sort()).toEqual(expected.sort());
	});
	it('treats less help as better on an assisted lift', async () => {
		const made = (await api('POST', '/exercises', { name: 'Assisted dip', reps: 8, sets: 2, weight: 30, increment: 5 })).data;
		expect(made).toMatchObject({ assisted: true, catalog_key: 'dip|equipment=machine', weight: 30 });
		await api('PUT', `/workouts/${day(-22)}`, { exercises: [{ exercise: 'Assisted dip', sets: [{ reps: 8, weight: 40 }] }] });
		const log = (await api('PUT', `/workouts/${day(-21)}`, { exercises: [{ exercise: 'Assisted dip', sets: [{ reps: 8, weight: 30 }, { reps: 12, weight: 50 }] }] })).data;
		expect(log).toMatchObject({ volume: 0, records: 1 });
		expect(log.exercises[0]).toMatchObject({ assisted: true, top_weight: 30, estimated_1rm: null, sets: [{ records: ['weight'], estimated_1rm: null }, { records: [] }] });
		expect((await api('GET', '/exercises/Assisted%20dip')).data.records).toMatchObject({ assisted: true, top_weight: 30, top_reps: 8, estimated_1rm: null, rep_maxes: [] });
		expect((await api('GET', '/movements?q=assisted%20dip')).data[0].weight_counts).toBe('assistance');
		for (const n of [-21, -22]) await api('DELETE', `/workouts/${day(n)}`);
		await api('DELETE', '/exercises/Assisted%20dip');
	});
	it('links exercises to the catalog and logs load and distance on timed sets', async () => {
		const made = (await api('POST', '/exercises', { name: 'Farmers walk', seconds: 40, weight: 32 })).data;
		expect(made).toMatchObject({ kind: 'time', weight: 32, catalog_key: 'farmer-carry', setup: null });
		const hotel = (await api('POST', '/exercises', { name: 'Hotel pec machine', catalog_key: 'chest-fly|equipment=machine', setup: 'Hotel' })).data;
		expect(hotel).toMatchObject({ setup: 'Hotel', muscles: ['Chest'] });
		expect((await api('POST', '/exercises', { name: 'X', catalog_key: 'made-up' })).error.param).toBe('catalog_key');
		const log = await api('PUT', `/workouts/${day(-20)}`, { exercises: [{ exercise: 'Farmers walk', sets: [{ seconds: 40, distance: 50 }, { seconds: 30, weight: 40, distance: 40 }] }] });
		expect(log.data.exercises[0]).toMatchObject({ catalog_key: 'farmer-carry', top_weight: 40, sets: [{ weight: 32, distance: 50 }, { weight: 40, distance: 40 }] });
		const records = (await api('GET', '/records')).data.find((row: any) => row.exercise.toLowerCase() === 'farmers walk');
		expect(records).toMatchObject({ top_weight: 40, best_distance: 50, best_seconds: 40 });
		await api('DELETE', `/workouts/${day(-20)}`);
		await api('DELETE', '/exercises/Farmers%20walk');
		await api('DELETE', '/exercises/Hotel%20pec%20machine');
	});
	it('searches the catalog', async () => {
		const [first] = (await api('GET', '/movements?q=rdl')).data;
		expect(first).toMatchObject({ key: 'romanian-deadlift', muscles: expect.arrayContaining(['Hamstrings']), scores: { muscles: { Hamstrings: 10 } } });
		expect((await api('GET', '/movements?muscle=back&equipment=dumbbell')).data.length).toBeGreaterThan(4);
		expect((await api('GET', '/movements?muscle=chst')).error).toMatchObject({ param: 'muscle', hint: 'Did you mean Chest?' });
	});
	it('forgets the extra exercise', async () => {
		await api('DELETE', '/exercises/Hip%20thrust');
	});
	it('logs body weight and metrics', async () => {
		expect((await api('POST', '/body?units=lb', { weight: 176.4 })).data.weight).toBe(176.4);
		await api('POST', '/body', { weight: '80 kg', measured_at: `${day(-1)}T07:00:00Z`, device: 'Shortcut' });
		expect((await api('GET', '/body?to=yesterday')).data).toMatchObject([{ weight: 80, device: 'Shortcut' }]);
		expect((await api('POST', '/body', { weight: 8 })).status).toBe(422);
		expect((await api('GET', '/body/report')).data).toMatchObject({
			status: 'sparse', days_observed: 2, days_missing: 40, kg_per_week: null, readings: 2
		});
		await api('POST', '/metrics/Sleep/entries', { value: 7.5, unit: 'h' });
		await api('POST', '/metrics/sleep/entries', { value: 8 });
		expect((await api('GET', '/metrics')).data).toMatchObject([{ name: 'SLEEP', unit: 'H', latest: { value: 8 } }]);
		expect((await api('GET', '/metrics/sleep/entries')).data).toHaveLength(1);
		expect((await api('DELETE', '/metrics/sleep/entries/today')).data.deleted).toBe(true);
	});
});

describe('changing what is stored', () => {
	const make = (over = {}) => api('POST', '/routines', { name: 'Editable', workouts: [
		{ name: 'Upper', days: ['monday', 'thursday'], exercises: [{ name: 'Bench press', sets: 3, reps: '6-8', weight: 60, superset_with_next: true }, { name: 'Barbell row', sets: 3, reps: 8, weight: 50 }] },
		{ name: 'Lower', days: ['tuesday'], exercises: [{ name: 'Back squat', sets: 3, reps: 5, weight: 80 }] }], ...over });
	const planned = (res: any) => Object.fromEntries(res.data.days.filter((row: any) => row.workout).map((row: any) => [row.day, row.workout]));
	it('edits a routine in place and leaves the rest alone', async () => {
		const before = (await make()).data;
		const res = await api('PATCH', '/routines/editable?units=lb', { name: 'Edited', workouts: [
			{ name: 'upper', new_name: 'Push', days: ['tue', 'friday'], exercises: ['Barbell row', { name: 'bench press', sets: 4 }, { name: 'Dips', reps: 10 }] }] });
		expect(res.error).toBeUndefined();
		expect(res.data).toMatchObject({ id: before.id, name: 'Edited' });
		expect(planned(res)).toEqual({ Tuesday: 'Push', Friday: 'Push' });
		const { data } = await api('GET', `/routines/${before.id}`);
		expect(data.workouts[0]).toMatchObject({ id: before.workouts[0].id, name: 'Push' });
		expect(data.workouts[0].exercises).toMatchObject([
			{ id: before.workouts[0].exercises[1].id, name: 'Barbell row', sets: 3, reps: 8, weight: 50, superset_with_next: false },
			{ id: before.workouts[0].exercises[0].id, name: 'Bench press', sets: 4, reps: 6, reps_max: 8, weight: 60, superset_with_next: true }, { name: 'Dips', reps: 10 }]);
		expect(data.workouts[1]).toEqual(before.workouts[1]);
	});
	it('adds, removes and reshapes', async () => {
		const added = await api('PATCH', '/routines/Edited', { workouts: [{ name: 'Lower', remove: true }, { name: 'Arms', days: ['sunday'], exercises: [{ name: 'Curl', reps: 12, weight: 10 }] }] });
		expect(added.data.workouts.map((row: any) => row.name)).toEqual(['Push', 'Arms']);
		expect(planned(added)).toEqual({ Tuesday: 'Push', Friday: 'Push', Sunday: 'Arms' });
		const cycle = await api('PATCH', '/routines/Edited', { cycle_length: 3, start_date: 'today', activate: true, workouts: [{ name: 'Push', days: [1] }, { name: 'Arms', days: [2] }] });
		expect(cycle.data).toMatchObject({ mode: 'cycle', cycle_length: 3, cycle_start: day(0), active: true });
		expect((await api('GET', '/today?date=tomorrow')).data.planned.name).toBe('Arms');
		expect((await api('PATCH', '/routines/active', { cycle_length: 4 })).data).toMatchObject({ cycle_start: day(0), days: [{ workout: 'Push' }, { workout: 'Arms' }, { workout: null }, { workout: null }] });
		const week = await api('PATCH', '/routines/active', { cycle_length: null, workouts: [{ name: 'Push', days: ['monday'] }] });
		expect([week.data.mode, planned(week)]).toEqual(['weekly', { Monday: 'Push' }]);
		await api('POST', '/routines/Rotation/activate');
	});
	it('keeps a day’s own targets apart from the other days', async () => {
		const { data } = await make({ name: 'Special' });
		const [upper] = data.workouts, bench = upper.exercises[0].id;
		await db.query(`update templates set exercise_overrides=$1 where id=$2`, [JSON.stringify({ [bench]: { target_sets: 5, current_weight: 70 } }), upper.id]);
		const res = await api('PATCH', '/routines/Special', { workouts: [{ name: 'Upper', exercises: [{ name: 'Bench press', weight: 72.5 }, 'Barbell row'] }] });
		expect(res.data.workouts[0].exercises[0]).toMatchObject({ sets: 5, weight: 72.5, reps: 6 });
		expect((await db.query<any>('select current_weight, target_sets from exercises where id=$1', [bench])).rows[0]).toEqual({ current_weight: 60, target_sets: 3 });
	});
	it.each([
		[{ workouts: [{ name: 'Legs' }] }, 'workouts[0].name'], [{ workouts: [{ name: 'Upper', days: ['monday'] }, { name: 'Lower', days: ['monday'] }] }, 'workouts[1].days'], [{ workouts: [{ name: 'Upper' }, { name: 'UPPER' }] }, 'workouts[1].name'],
		[{ workouts: [{ name: 'Upper', exercises: [{ name: 'Bench press', seconds: 30 }] }] }, 'workouts[0].exercises[0]'], [{ start_date: 'today' }, 'start_date'], [{ workouts: [{ name: 'Upper', exercises: [] }] }, 'workouts[0].exercises']
	])('explains a routine edit it cannot make: %j', async (body, param) => {
		expect(await api('PATCH', '/routines/Special', body)).toMatchObject({ status: 422, error: { param } });
	});
	it('saves all of an edit or none of it', async () => {
		const before = (await api('GET', '/routines/Special')).data;
		expect((await api('PATCH', '/routines/Special', { name: 'Half', workouts: [{ name: 'Upper', remove: true }, { name: 'Lower', remove: true }] })).status).toBe(422);
		expect((await api('GET', '/routines/Special')).data).toEqual(before);
	});
	it('moves a workout to another day and skips one', async () => {
		const cursor = (await api('GET', '/events')).json.cursor;
		await api('PUT', `/workouts/${day(-6)}`, { name: 'Late', exercises: [{ exercise: 'Hammer curl', sets: '2x10@12' }] });
		const res = await api('PATCH', `/workouts/${day(-6)}`, { new_date: day(-5), notes: 'Logged after midnight' });
		expect(res.data).toMatchObject({ date: day(-5), name: 'Late', sets: 2, notes: 'Logged after midnight' });
		expect((await api('GET', `/workouts/${day(-6)}`)).status).toBe(404);
		expect((await api('GET', '/records')).data.find((row: any) => row.exercise === 'Hammer curl').last_date).toBe(day(-5));
		const events = (await api('GET', `/events?after=${cursor}`)).data.map((row: any) => [row.type, row.data.date]);
		expect(events).toEqual([['workout.completed', day(-6)], ['workout.deleted', day(-6)], ['workout.completed', day(-5)], ['workout.updated', day(-5)]]);
		expect((await api('POST', `/workouts/${day(-5)}/skip`)).status).toBe(409);
		const planned = (await api('GET', '/schedule?from=-15d&to=-7d')).data.find((row: any) => row.workout && !row.status);
		expect((await api('POST', `/workouts/${planned.date}/skip`)).data).toMatchObject({ status: 'skipped', name: planned.workout });
		await api('DELETE', `/workouts/${planned.date}`);
		// A day that already has a workout takes one more.
		await api('PUT', `/workouts/${day(-6)}`, { name: 'Late', exercises: [{ exercise: 'Hammer curl', sets: '2x10@12' }] });
		expect((await api('PATCH', `/workouts/${day(-6)}`, { new_date: day(-3) })).data).toMatchObject({ id: `${day(-3)}.2`, date: day(-3), session: 2 });
		await api('DELETE', `/workouts/${day(-3)}.2`);
	});
	it('imports a weight history once, however often it is sent', async () => {
		for (const measured_at of ['2025-02-29T07:00:00Z', '2025-01-01T24:00:00Z', '2025-01-01T07:00', 1]) {
			expect((await api('POST', '/body', [{ weight: 80, measured_at }])).error.param).toBe('[0].measured_at');
		}
		const list = [{ weight_kg: 82, measured_at: `${day(-50)}T07:00:00Z` }, { weight_lb: 180, measured_at: `${day(-49)}T07:00:00Z`, device: 'Withings' }];
		expect((await api('POST', '/body', list)).data).toMatchObject([{ weight: 82 }, { weight: 81.65, device: 'Withings' }]);
		await api('POST', '/body', list);
		const { data } = await api('GET', `/body?to=${day(-40)}`);
		expect(data).toHaveLength(2);
		const cursor = (await api('GET', '/events')).json.cursor;
		expect((await api('PATCH', `/body/${data[0].id}`, { weight: 81.5 })).data).toMatchObject({ weight: 81.5, device: 'Withings', measured_at: data[0].measured_at });
		await api('DELETE', `/body/${data[0].id}`);
		expect((await api('GET', `/events?after=${cursor}`)).data.map((row: any) => row.type)).toEqual(['body.updated', 'body.deleted']);
		expect((await api('POST', '/body', [{ weight: 80 }])).error.param).toBe('[0].measured_at');
		expect((await api('POST', '/body', { weight: 80, weight_kg: 80 })).error.param).toBe('weight_kg');
	});
	it('manages metrics', async () => {
		expect((await api('POST', '/metrics', { name: 'Steps', target: 10000, lower_is_better: false })).data).toMatchObject({ name: 'STEPS', target: 10000, lower_is_better: false, latest: null });
		expect((await api('POST', '/metrics', { name: 'steps' })).error.code).toBe('metric_exists');
		expect((await api('POST', '/metrics/Steps/entries', [{ date: day(-2), value: 8000 }, { date: day(-1), value: 12000 }])).data).toHaveLength(2);
		expect((await api('PATCH', '/metrics/steps', { name: 'Walking', target: null, unit: 'st' })).data).toMatchObject({ name: 'WALKING', unit: 'ST', target: null, latest: { value: 12000 } });
		expect((await api('GET', '/metrics/walking/entries')).data).toHaveLength(2);
		expect((await api('DELETE', '/metrics/walking')).data.deleted).toBe(true);
		expect((await api('GET', '/metrics/walking/entries')).status).toBe(404);
	});
	it('changes settings without touching the others', async () => {
		await db.exec(`update usernames set preferences='{"theme":"oled"}' where username='alex'`);
		expect((await api('PATCH', '/me', { weekly_goal: 4, week_starts_on: 'monday', profile: { height_cm: 178, sex: 'other' } })).data).toMatchObject({ weekly_goal: 4, week_starts_on: 'Monday', profile: { height_cm: 178, sex: 'other', activity: null } });
		expect((await api('PATCH', '/me', { units: 'lb', profile: { sex: null } })).data).toMatchObject({ units: 'lb', weekly_goal: 4, profile: { height_cm: 178, sex: null } });
		expect((await db.query<any>(`select preferences->>'theme' t from usernames where username='alex'`)).rows[0].t).toBe('oled');
		expect((await api('PATCH', '/me', { weekly_goal: 9 })).error.param).toBe('weekly_goal');
		expect((await api('PATCH', '/me', { profile: { date_of_birth: '2999-01-01' } })).error.param).toBe('profile.date_of_birth');
		await api('PATCH', '/me', { units: 'kg', week_starts_on: 'sunday' });
	});
	it('pauses and resumes a webhook', async () => {
		const { data } = await api('POST', '/webhooks', { url: 'https://example.com/pause' });
		expect((await api('PATCH', `/webhooks/${data.id}`, { active: false, events: ['body.logged'] })).data).toMatchObject({ active: false, events: ['body.logged'] });
		expect((await api('PATCH', `/webhooks/${data.id}`, { active: true })).data).toMatchObject({ active: true, events: ['body.logged'] });
		await api('DELETE', `/webhooks/${data.id}`);
	});
	it('guesses what a misspelled name meant', async () => {
		expect((await api('POST', '/body', { wieght: 80 })).error.hint).toContain('Did you mean weight?');
		expect((await api('GET', '/workouts?form=-5d')).error.hint).toContain('Did you mean from?');
		expect((await api('GET', '/worksout')).error.hint).toContain('Did you mean /workouts?');
		expect((await api('POST', '/exercises', { name: 'Leg press', weight_lb: 200 })).data.weight).toBeCloseTo(90.7, 1);
		await api('DELETE', '/exercises/Leg%20press');
	});
	it('keeps every change away from read-only keys and other accounts', async () => {
		for (const [path, body] of [['/routines/active', { name: 'x' }], ['/me', { weekly_goal: 2 }], ['/metrics/sleep', { unit: 'x' }]] as const) expect((await api('PATCH', path, body, { as: reader })).status).toBe(403);
		const { rows: [{ id }] } = await db.query<{ id: string }>(`insert into auth.users(email,encrypted_password,raw_user_meta_data) values ('lt_sam@example.com','x','{"username":"sam"}') returning id`);
		await db.exec(`set request.jwt.claim.sub='${id}'`);
		const sam = (await db.query<{ k: { key: string } }>(`select create_api_key('Sam',true,'UTC') k`)).rows[0].k.key;
		await db.exec(`set request.jwt.claim.sub=''`);
		const mine = { routine: (await api('GET', '/routines/Special')).data, reading: (await api('GET', '/body')).data[0], metric: (await api('GET', '/metrics')).data[0] };
		const call = (action: string, args: object) => callerFor(sam)(action, args as any);
		// Straight at the database, past every check the server makes.
		await expect(call('edit_routine', { id: mine.routine.id, name: 'Stolen' })).rejects.toMatchObject({ status: 404 });
		await expect(call('edit_reading', { id: mine.reading.id, weight_kg: 50 })).rejects.toMatchObject({ status: 404 });
		await expect(call('save_metric', { id: mine.metric.id, name: 'Mine' })).rejects.toMatchObject({ status: 404 });
		await expect(call('delete_metric', { id: mine.metric.id })).rejects.toMatchObject({ status: 404 });
		await expect(call('move_workout', { date: day(-3), to: day(-8) })).rejects.toMatchObject({ status: 404 });
		// A followed routine can be read, not edited, and its parts cannot be pulled into another one.
		await db.query('insert into routine_bookmarks(user_id,routine_id) values ($1,$2)', [id, mine.routine.id]);
		expect(await api('PATCH', '/routines/Special', { name: 'Stolen' }, { as: sam })).toMatchObject({ status: 403, error: { code: 'not_owned' } });
		await expect(call('edit_routine', { id: mine.routine.id, name: 'Stolen' })).rejects.toMatchObject({ status: 403 });
		const own = (await api('POST', '/routines', { name: 'Sams', workouts: [{ name: 'A', exercises: [{ name: 'Dips' }] }] }, { as: sam })).data;
		const row = { id: crypto.randomUUID(), name: 'B', display_order: 1, exercise_ids: [mine.routine.workouts[0].exercises[0].id], exercise_overrides: {}, superset_with_next: [] };
		await expect(call('edit_routine', { id: own.id, workouts: [row] })).rejects.toMatchObject({ status: 422 });
		await expect(call('edit_routine', { id: own.id, workouts: [{ ...row, id: mine.routine.workouts[0].id, exercise_ids: [own.workouts[0].exercises[0].id] }] })).rejects.toMatchObject({ status: 422 });
		await expect(call('edit_routine', { id: own.id, exercises: [{ id: mine.routine.workouts[0].exercises[0].id, current_weight: 1 }] })).rejects.toMatchObject({ status: 404 });
		expect((await api('GET', '/routines/Special')).data).toEqual(mine.routine);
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
		const stored = (await api('GET', '/routines')).data.map((routine: { id: string }) => routine.id);
		expect(json.routines.map((routine: { id: string }) => routine.id).sort()).toEqual(stored.sort());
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

describe('coach', () => {
	const monday = (() => { const d = new Date(day(0) + 'T12:00:00Z'); return -((d.getUTCDay() + 6) % 7); })();
	it('keeps goals, checks them and speaks the caller’s unit', async () => {
		expect((await api('GET', '/goals')).data).toMatchObject({ goal: 'general', level_chosen: false, step_goal: 8000, event: null });
		const set = await api('PATCH', '/goals?units=lb', { goal: 'Get stronger', sport: 'powerlifting', focus: ['glutes'], protect: ['Knee'], step_goal: 7000, targets: [{ exercise: 'Bench press', weight: 225, by: '+12w' }], weight_target: { weight: 180 }, notifications: { kinds: { session: true } } });
		expect(set.data).toMatchObject({ goal: 'strength', sport: 'Powerlifting', focus: ['Glutes'], protect: ['Knee'], targets: [{ exercise: 'Bench press', weight: 225, reps: 1, by: day(84) }], weight_target: { weight: 180, by: null } });
		expect((await api('PATCH', '/goals', { protect: [] })).data).toMatchObject({ goal: 'strength', protect: [], step_goal: 7000, notifications: { kinds: { session: true } } });
		for (const bad of [{ goal: 'huge' }, { focus: ['Wing'] }, { step_goal: 3 }, { nudge: 1 }, { notifications: { from: '8' } }]) expect((await api('PATCH', '/goals', bad)).status).toBe(422);
		expect((await api('PATCH', '/goals', { goal: 'muscle' }, { as: reader })).status).toBe(403);
	});
	it('scores a routine, improves it in place and adapts it to a hotel gym', async () => {
		const made = await api('POST', '/routines', { name: 'Coach split', activate: true, workouts: [
			{ name: 'Chest day', days: ['monday'], exercises: [{ name: 'Chest fly', sets: 5, reps: 12, weight: 14 }, { name: 'Bench press', sets: 5, reps: 5, weight: 80 }] },
			{ name: 'Leg day', days: ['wednesday'], exercises: [{ name: 'Back squat', sets: 5, reps: 5, weight: 100 }, { name: 'Leg extension', sets: 3, reps: 12, weight: 40 }] },
			{ name: 'Chest again', days: ['friday'], exercises: [{ name: 'Bench press', sets: 5, reps: 5, weight: 80 }] }] });
		expect(made.status).toBe(201);
		const before = (await api('GET', '/routines/active/analysis')).data;
		expect(before).toMatchObject({ routine: 'Coach split', goal: 'strength' });
		expect(before.findings.length).toBeGreaterThan(3); expect(before.muscles.find((m: any) => m.muscle === 'Lats').state).toBe('none');
		const look = (await api('POST', '/routines/active/improve', { steps: 6 })).data;
		expect(look.applied).toBe(false); expect(look.after).toBeGreaterThan(look.before);
		expect((await api('GET', '/routines/active/analysis')).data.score).toBe(before.score);
		const done = (await api('POST', '/routines/active/improve?units=lb', { apply: true, steps: 6 })).data;
		expect(done.applied).toBe(true);
		// What was promised is what is saved.
		expect(Math.abs((await api('GET', '/routines/active/analysis')).data.score - done.after)).toBeLessThan(1);
		const saved = (await api('GET', '/routines/active')).data;
		expect(saved.workouts.map((w: any) => w.exercises.map((e: any) => [e.sets, e.reps]))).toEqual(done.workouts.map((w: any) => w.exercises.map((e: any) => [e.sets, e.reps])));
		const hotel = (await api('POST', '/routines/active/adapt', { equipment: ['dumbbell', 'bench'], save_as: 'Hotel' })).data;
		expect(hotel.swapped.length).toBeGreaterThan(1); expect((await api('GET', '/routines/Hotel')).data).toMatchObject({ active: false, name: 'Hotel' });
		expect((await api('POST', '/routines/active/adapt', { equipment: ['spaceship'] })).status).toBe(422);
	});
	it('runs a block: preview, start, targets on the day, deload', async () => {
		for (const back of [3, 10, 17]) expect((await api('POST', '/workouts?on_conflict=replace', { date: day(-back), name: 'Leg day', exercises: [{ exercise: 'Back squat', sets: [{ reps: 5, weight: 120 - back / 2, rir: 1, count: 3 }] }] })).status).toBe(201);
		const look = (await api('POST', '/blocks?preview=true', { weeks: 8, starts_on: day(monday) })).data;
		expect(look).toMatchObject({ id: null, goal: 'strength', current_week: 1, routine: 'Coach split' }); expect((await api('GET', '/blocks')).data).toEqual([]);
		const block = (await api('POST', '/blocks', { weeks: 8, starts_on: day(monday) })).data;
		const days = (await api('GET', `/blocks/active/days?from=${day(monday)}&to=${day(monday + 13)}`)).data, squat = days.find((d: any) => d.workout === 'Leg day');
		expect(days.length).toBeGreaterThanOrEqual(6); expect(squat.exercises[0]).toMatchObject({ exercise: 'Back squat' }); expect(squat.exercises[0].percent_of_max).toBeGreaterThan(60);
		const today = (await api('GET', `/today?date=${squat.date}`)).data;
		expect(today.phase).toContain('of 8'); const planned = today.planned.exercises.find((e: any) => e.name === 'Back squat');
		expect(planned).toMatchObject({ weight: squat.exercises[0].weight, reps: squat.exercises[0].reps, target_rir: squat.exercises[0].target_rir });
		const eased = (await api('PATCH', '/blocks/active', { adjust: 'deload_now' })).data;
		expect(eased.weeks[0].phase).toBe('deload'); expect((await api('PATCH', '/blocks/active', { adjust: 'deload_now' })).status).toBe(422);
		expect((await api('PATCH', `/blocks/${block.id}`, { status: 'stopped' })).data).toMatchObject({ status: 'stopped', current_week: null });
		expect((await api('GET', '/blocks/active')).status).toBe(404); expect((await api('GET', '/today')).data.phase).toBeNull();
		expect((await api('POST', '/blocks', { weeks: 90 })).status).toBe(422); expect((await api('POST', '/blocks', { event: { name: 'Meet', date: day(-3) } })).status).toBe(422);
		expect((await api('DELETE', `/blocks/${block.id}`)).data).toEqual({ deleted: true });
	});
	it('takes steps and sleep from several places without adding them up', async () => {
		const [one] = (await api('POST', '/activity', [{ date: day(-1), steps: 6000, source: 'Watch' }, { date: day(-1), steps: 7500, source: 'phone' }])).data;
		expect(one).toMatchObject({ steps: 7500, sources: ['phone', 'watch'] });
		expect((await api('POST', '/activity', { date: day(-1), steps: 5000, sleep_minutes: 420 })).data).toMatchObject({ steps: 5000, sleep_minutes: 420 });
		await api('POST', '/activity', Array.from({ length: 20 }, (_, i) => ({ date: day(-2 - i), steps: 8000, source: 'phone' })));
		expect((await api('GET', '/activity/summary')).data).toMatchObject({ goal: 7000, streak_days: 0, best: { steps: 8000 }, days_since_last_count: 1 });
		expect((await api('GET', '/activity?limit=2')).data).toHaveLength(2); expect((await api('GET', '/activity.csv')).text.split('\n')[0]).toContain('steps');
		for (const bad of [{ steps: -1 }, {}, { date: day(4), steps: 1 }, { steps_by_hour: [1] }]) expect((await api('POST', '/activity', bad)).status).toBe(422);
		const run = (await api('POST', '/activity/sessions', { kind: 'Running', started_at: `${day(-1)}T07:00:00Z`, minutes: 30, distance_m: 5000 })).data;
		expect(run).toMatchObject({ kind: 'running', minutes: 30 }); expect((await api('GET', `/activity/sessions?from=${day(-1)}`)).data).toHaveLength(1);
		expect((await api('DELETE', `/activity/sessions/${encodeURIComponent(run.id)}`)).data).toEqual({ deleted: true }); expect((await api('GET', '/activity/sessions')).data).toEqual([]);
		expect((await api('GET', '/activity/phones')).data).toEqual([]);
		expect((await api('DELETE', `/activity/${day(-1)}`)).data).toEqual({ deleted: true });
	});
	it('turns a check-in into readiness', async () => {
		expect((await api('POST', '/check-ins', { sleep_hours: 4.5, energy: 1, stress: 5, sore: { Quads: 4 }, pain: { knee: 2 } })).data).toMatchObject({ date: day(0), sore: { Quads: 4 }, pain: { Knee: 2 } });
		expect((await api('POST', '/check-ins', { soreness: 4 })).data).toMatchObject({ sleep_hours: 4.5, soreness: 4 });
		const ready = (await api('GET', '/readiness')).data; expect(['ease', 'rest']).toContain(ready.state); expect(ready.muscles.find((m: any) => m.muscle === 'Quads').fresh).toBeLessThan(75);
		for (const bad of [{ energy: 6 }, {}, { sore: { Wing: 2 } }, { mood: 2 }]) expect((await api('POST', '/check-ins', bad)).status).toBe(422);
		expect((await api('GET', '/check-ins')).data).toHaveLength(1);
	});
	it('answers with insights, charts, forecasts and a review', async () => {
		const all = (await api('GET', '/coach')).data; expect(all).toMatchObject({ level: expect.any(String), readiness: { state: expect.any(String) }, block: null }); expect(all.insights.length).toBeGreaterThan(0);
		await api('GET', '/insights'); await api('GET', '/review?date=-1w'); await api('GET', '/notifications');
		for (const name of ['strength', 'volume', 'muscles', 'load', 'effort', 'reps', 'steps', 'active', 'sleep', 'heart', 'weight', 'calendar']) expect((await api('GET', `/charts/${name}?units=lb`)).status, name).toBe(200);
		expect((await api('GET', '/charts/plan')).status).toBe(404); expect((await api('GET', '/charts/pie')).error.hint).toContain('strength');
		const f = (await api('GET', '/exercises/bench press/forecast?weight=300&units=lb&by=%2B8w')).data; expect(f.exercise).toBe('Bench press');
	});
	it('calculates', async () => {
		const ramp = (await api('GET', '/tools/warmup?weight=225&units=lb')).data; expect(ramp[0].weight).toBe(45); expect(ramp.at(-1).weight).toBeLessThan(225);
		expect((await api('GET', '/tools/load?max=140&reps=5&rir=2')).data).toMatchObject({ weight: 112.5, percent: 81, rpe: 8, exercise: null });
		expect((await api('GET', '/tools/load?exercise=back squat&reps=5')).data).toMatchObject({ exercise: 'Back squat' });
		expect((await api('GET', '/tools/attempts?max=200')).data).toMatchObject({ opener: 182.5, second: 192.5 });
		expect((await api('GET', '/tools/next-set?weight=100&reps=5&rir=5&target_reps=5')).data.change).toBe('up');
		expect((await api('GET', '/tools/load')).status).toBe(422); expect((await api('GET', '/total')).status).toBeGreaterThan(199);
	});
	it('exports it all', async () => { const { json } = await api('GET', '/export'); expect(json.goals.goal).toBe('strength'); expect(json.activity.length).toBeGreaterThan(10); expect(json.check_ins).toHaveLength(1); });
});

describe('several sessions a day', () => {
	const today = day(0), weekday = new Date(today + 'T12:00:00Z').toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' });
	it('keeps a morning run and an evening workout apart', async () => {
		const date = day(-50), lift = { date, name: 'Push', exercises: [{ exercise: 'Bench press', sets: '3x8@60' }], started_at: `${date}T18:20:00Z`, duration_minutes: 50, target_start: '18:00', effort: 7 };
		const run = await api('POST', '/workouts', { date, name: 'Morning run', exercises: [{ exercise: 'Running', sets: '1x30min' }], start_time: '6:30 am' });
		expect(run.data).toMatchObject({ id: date, session: 1, start_time: '06:30', late_minutes: null });
		const evening = await api('POST', '/workouts', lift);
		expect(evening.data).toMatchObject({ id: `${date}.2`, session: 2, start_time: '18:20', target_start: '18:00', late_minutes: 20, effort: 7 });
		expect((await api('POST', '/workouts', lift)).data.id).toBe(`${date}.2`);
		expect((await api('POST', '/workouts', { ...lift, notes: 'x' })).error).toMatchObject({ code: 'workout_exists', hint: expect.stringContaining('another') });
		expect((await api('POST', '/workouts', { ...lift, notes: 'x', another: true })).data.session).toBe(3);
		expect((await api('GET', `/workouts/${date}`)).data.name).toBe('Morning run'); expect((await api('GET', `/workouts/${date}.2`)).data.name).toBe('Push');
		expect((await api('GET', `/workouts?from=${date}&to=${date}`)).data.map((w: any) => w.id)).toEqual([`${date}.3`, `${date}.2`, date]);
		const first = await api('GET', `/workouts?from=${date}&to=${date}&limit=2`), rest = await api('GET', first.json.next.split('/api/v2')[1]); expect(rest.data.map((w: any) => w.id)).toEqual([date]);
		expect((await api('PATCH', `/workouts/${date}.2`, { effort: 9 })).data).toMatchObject({ effort: 9, late_minutes: 20, sets: 3 });
		expect((await api('PATCH', `/workouts/${date}.2`, { notes: 'late' })).data).toMatchObject({ effort: 9, notes: 'late', target_start: '18:00' });
		expect((await api('PATCH', `/workouts/${date}.3`, { new_date: day(-51) })).data).toMatchObject({ id: day(-51), session: 1 });
		expect((await api('DELETE', `/workouts/${date}.2`)).data.deleted).toBe(true); expect((await api('GET', `/workouts/${date}`)).data.name).toBe('Morning run'); expect((await api('GET', `/workouts/${date}.2`)).status).toBe(404);
	});
	it('plans sessions with a target time and shows how late they are', async () => {
		await api('POST', '/routines', { name: 'Two a day', activate: true, workouts: [{ name: 'Evening lift', days: [weekday.toLowerCase()], exercises: [{ name: 'Bench press', sets: 3, reps: 8, weight: 60 }] }] });
		await api('DELETE', `/workouts/${today}`);
		const time = (await api('POST', '/plans', { main: true, time: '00:00', grace_minutes: 0 })).data; expect(time).toMatchObject({ main: true, time: '00:00', days: expect.arrayContaining(['Sunday', 'Saturday']) });
		const run = (await api('POST', '/plans', { activity: 'run', days: [weekday], time: '23:59', minutes: 30 })).data; expect(run).toMatchObject({ name: 'Run', time: '23:59', days: [weekday] });
		const now = (await api('GET', '/today')).data;
		expect(now.sessions.map((s: any) => [s.name, s.target])).toEqual([['Evening lift', '00:00'], ['Run', '23:59']]); expect(now.planned.name).toBe('Evening lift');
		const minute = new Date().getUTCHours() * 60 + new Date().getUTCMinutes(); if (minute > 1) expect(now.sessions[0]).toMatchObject({ state: 'late', punctual: null }); expect(Math.abs(now.sessions[0].late_minutes - minute)).toBeLessThan(2);
		const plan = (await api('GET', '/schedule')).data[0]; expect(plan).toMatchObject({ start: '00:00', also: ['23:59 Run'], workout: 'Evening lift' });
		expect((await api('GET', '/calendar.ics')).text).toContain('T235900');
		expect((await api('PATCH', `/plans/${run.id}`, { time: '23:58' })).data).toMatchObject({ time: '23:58', days: [weekday], minutes: 30 });
		expect((await api('POST', '/plans', { main: true, date: 'today', off: true })).data).toMatchObject({ off: true, date: today }); expect((await api('GET', '/today')).data.sessions).toHaveLength(1);
		const swap = (await api('GET', '/plans')).data.find((p: any) => p.off); await api('DELETE', `/plans/${swap.id}`);
		await api('POST', '/activity/sessions', { kind: 'running', started_at: new Date(Date.parse(today + 'T00:00:00Z') + 1000).toISOString(), minutes: 25, distance_m: 4000 });
		const agenda = (await api('GET', '/agenda')).data; expect(agenda.find((s: any) => s.name === 'Run')).toMatchObject({ state: 'done', minutes: 25 });
		await api('POST', '/check-ins', { tags: ['ill'] });
		const skipped = await api('POST', '/workouts/today/skip'); expect(skipped.data).toMatchObject({ status: 'skipped', name: 'Evening lift', target_start: '00:00' });
		expect((await api('GET', '/agenda')).data).toContainEqual(expect.objectContaining({ state: 'excused', name: 'Evening lift', started: null, late_minutes: null }));
		await api('DELETE', '/check-ins/today');
		expect((await api('GET', '/agenda')).data).toContainEqual(expect.objectContaining({ state: 'skipped', name: 'Evening lift', started: null, late_minutes: null }));
		for (const bad of [{}, { activity: 'flying', days: ['mon'] }, { workout: 'Nope', date: 'today' }, { activity: 'run', days: ['xx'] }, { activity: 'run', date: 'today', time: '25:00' }, { activity: 'run', date: 'today', days: ['mon'] }]) expect((await api('POST', '/plans', bad)).status, JSON.stringify(bad)).toBe(422);
		expect((await api('DELETE', `/plans/${run.id}`)).data.deleted).toBe(true); expect((await api('DELETE', `/plans/${run.id}`)).status).toBe(404);
	});
	it('takes nights, tags, breaks and own set ranges', async () => {
		expect((await api('POST', '/activity', { date: day(-1), bed: '23:30', wake: '07:00', awake_minutes: 20 })).data).toMatchObject({ sleep_minutes: 430, night: { bed: '23:30', wake: '07:00', source: 'typed' } });
		expect((await api('POST', '/check-ins', { date: day(-1), bed: '00:15', wake: '07:30', tags: ['Travelling', 'jet lag'] })).data).toMatchObject({ bed: '00:15', wake: '07:30', tags: ['jet lag', 'travel'] });
		expect((await api('PATCH', '/goals', { pauses: [{ from: day(-9), to: day(-7), why: 'Holiday' }], set_ranges: [{ muscle: 'Chest', low: 8, high: 14, most: 18 }] })).data).toMatchObject({ pauses: [{ why: 'Holiday' }], set_ranges: [{ muscle: 'Chest', most: 18 }] });
		for (const bad of [{ bed: '23:00' }, { bed: '09:00', wake: '08:59' }]) expect((await api('POST', '/activity', bad)).status).toBe(422);
		expect((await api('PATCH', '/goals', { set_ranges: [{ muscle: 'Chest', low: 9, high: 8, most: 18 }] })).status).toBe(422);
	});
	it('changes settings by key, and refuses what does not fit', async () => {
		const list = (await api('GET', '/settings')).data; expect(list.length).toBeGreaterThan(40); expect(list.every((s: any) => !s.changed)).toBe(true);
		const set = (await api('PATCH', '/settings', { preset: 'strict', start_time: '18:00', mute: ['body'] })).data, of = (rows: any[], key: string) => rows.find((s) => s.key === key).value;
		expect([of(set, 'grace'), of(set, 'start_time'), of(set, 'mute')]).toEqual([5, '18:00', ['body']]);
		expect(of((await api('PATCH', '/settings', { reset: ['grace'] })).data, 'grace')).toBe(10); expect((await api('GET', '/goals')).data.goal).toBe('strength');
		for (const bad of [{ grace: 999 }, { grace: 'a lot' }, { start_time: '26:00' }, { deload: 'maybe' }, { habits: ['tv'] }, { discipline: 1 }, { preset: 'odd' }, { gracee: 5 }]) expect((await api('PATCH', '/settings', bad)).status, JSON.stringify(bad)).toBe(422);
		expect((await api('PATCH', '/settings', { discipline: false })).status).toBe(200); expect((await api('GET', '/discipline')).status).toBe(404); await api('PATCH', '/settings', { reset: true });
	});
	it('answers every long view', async () => {
		await api('PATCH', '/me', { profile: { sex: 'male' } }); await api('POST', '/body', { weight: 82 });
		const year = NOW.getUTCFullYear();
		for (const path of ['/coach', '/discipline', '/sleep', '/audit', '/drivers', '/drivers.csv', '/exercises/bench press/profile', '/muscles/chest/response', '/compare', '/compare?before_from=-1y', `/years/${year}`, '/habits', '/standing', '/evidence', '/settings/presets', '/agenda?from=-30d&to=%2B7d', '/plans', '/review'])
			for (const units of ['kg', 'lb']) expect((await api('GET', `${path}${path.includes('?') ? '&' : '?'}units=${units}`)).status, path).toBe(200);
		for (const name of ['discipline', 'punctuality', 'bedtimes', 'sleep_debt', 'readiness', 'monotony', 'intensity', 'adherence', 'times', 'records', 'dose', 'phone']) expect([200, 404], name).toContain((await api('GET', `/charts/${name}`)).status);
		expect((await api('GET', '/muscles/wing/response')).status).toBe(404); expect((await api('GET', '/export')).json.planned_sessions.length).toBeGreaterThan(0);
	});
});

describe('at your side', () => {
	it('keeps set times, pain, enjoyment and daily marks', async () => {
		const res = await api('POST', '/workouts?on_conflict=replace', { date: day(-1), name: 'Side', effort: 8, enjoyment: 4, duration_minutes: 40, exercises: [{ exercise: 'Bench press', pain: { level: 2, joint: 'Shoulder' }, sets: [{ reps: 8, weight: 70, rir: 2, at: 60 }, { reps: 8, weight: 70, rir: 1, at: 240 }, { reps: 6, weight: 70, rir: 0, at: 420 }] }] });
		expect(res.data).toMatchObject({ effort: 8, enjoyment: 4 }); const [bench] = res.data.exercises;
		expect(bench.pain).toEqual({ level: 2, joint: 'Shoulder' }); expect(bench.sets.map((s: any) => [s.at, s.rest_seconds])).toEqual([[60, null], [240, 156], [420, 162]]);
		expect((await api('PATCH', `/workouts/${res.data.id}`, { enjoyment: 5 })).data).toMatchObject({ enjoyment: 5, effort: 8 });
		expect((await api('PATCH', `/workouts/${res.data.id}`, { exercises: [{ exercise: 'Bench press', pain: null }] })).data.exercises[0]).toMatchObject({ pain: null, sets: [{ at: 60 }, { at: 240 }, { at: 420 }] });
		expect((await api('POST', '/check-ins', { marks: { caffeine_mg: 95, creatine: true } })).data.marks).toEqual({ caffeine_mg: 95, creatine: 1 }); expect((await api('POST', '/check-ins', { marks: { creatine: null, motivation: 4 } })).data.marks).toEqual({ caffeine_mg: 95, motivation: 4 });
		for (const marks of [{ cafeine_mg: 3 }, { motivation: 9 }, []]) expect((await api('POST', '/check-ins', { marks })).status).toBe(422);
		expect((await api('GET', '/marks')).data.length).toBeGreaterThan(8); expect((await api('GET', '/charts/mark?mark=caffeine_mg')).data.series[0].points).toHaveLength(1);
	});
	it('stamps sets that are logged as they happen', async () => {
		await api('POST', '/sets', { exercise: 'Bench press', sets: '8@70', another: true }); const sets = (await api('POST', '/sets', { exercise: 'Bench press', sets: '7@70' })).data.exercises[0].sets;
		expect(sets).toHaveLength(2); expect(sets.every((s: any) => Number.isInteger(s.at))).toBe(true);
	});
	it('says what is next, what to ask, and briefs and debriefs', async () => {
		expect((await api('GET', '/next')).data.title).toBeTruthy();
		const asked = (await api('GET', '/questions?limit=12')).data; expect(asked.length).toBeGreaterThan(0); for (const q of asked) expect(q.answer_with).toMatch(/^(POST|PATCH) /);
		const { workouts: [first] } = (await api('GET', '/routines/active')).data; expect((await api('GET', `/brief?workout=${encodeURIComponent(first.name)}&units=lb`)).data).toMatchObject({ workout: first.name, exercises: first.exercises.map((e: any) => expect.objectContaining({ exercise: e.name })) });
		expect((await api('GET', '/brief?workout=Nope')).status).toBe(404);
		expect((await api('GET', `/workouts/${day(-1)}/debrief`)).data.exercises.length).toBeGreaterThan(0); expect((await api('GET', '/body/change')).data.title).toBeTruthy();
	});
	it('guides between sets and into new lifts', async () => {
		const easy = (await api('POST', '/exercises/Bench press/next-set', { sets: '8@50 rir 6', planned_sets: 4, target_rir: 2 })).data; expect(easy).toMatchObject({ change: 'up', set: 2, of: 4, stop: false }); expect(easy.weight).toBeGreaterThan(50);
		expect((await api('POST', '/exercises/Bench press/next-set', { sets: '3x8@70 rir 2', planned_sets: 3 })).data.stop).toBe(true); expect((await api('POST', '/exercises/Bench press/next-set', {})).status).toBe(200);
		const start = (await api('GET', '/exercises/incline bench press/start')).data; expect(start).toMatchObject({ known: true }); expect(start.weight).toBeLessThan(80);
		expect((await api('GET', '/exercises/bench press')).data.suggestion.title).toBeTruthy();
	});
	it('honours selected training days and rejects contradictory schedules', async () => {
		const path = '/routines/design';
		const look = await api('POST', path, { weekdays: ['sunday', 'Tuesday', 'Saturday'], minutes: 20 });
		expect(look.data.workouts.flatMap((w: { days: string[] }) => w.days).sort()).toEqual(['Saturday', 'Sunday', 'Tuesday']);
		for (const body of [{ weekdays: [] }, { weekdays: ['Tuesday', 'tuesday'] }, { weekdays: ['Tues'] }, { days: 2, weekdays: ['Friday'] }])
			expect((await api('POST', path, body)).status).toBe(422);
	});
	it('designs a routine and saves it only when asked', async () => {
		expect((await api('PATCH', '/me', { equipment: ['Dumbbell', 'bench'] })).data.equipment).toEqual(['dumbbell', 'bench']);
		const count = (await api('GET', '/routines')).data.length, look = (await api('POST', '/routines/design', { days: 3, minutes: 45, name: 'Home' })).data;
		expect(look.saved_as).toBeNull(); expect(look.workouts).toHaveLength(3); expect(look.score).toBeGreaterThan(60); expect((await api('GET', '/routines')).data).toHaveLength(count);
		for (const e of look.workouts.flatMap((w: any) => w.exercises)) expect(resolve(e.catalog_key)!.equipment, e.exercise).toMatch(/dumbbell|bodyweight/);
		expect((await api('POST', '/routines/design', { days: 3, minutes: 45, name: 'Home', save: true })).data).toMatchObject({ saved_as: 'Home', following: false }); expect((await api('GET', '/routines/Home')).data.workouts).toHaveLength(3);
		expect((await api('POST', '/routines/design', { activate: true })).status).toBe(422); await api('PATCH', '/me', { equipment: [] });
	});
	it('counts the body in pull-ups', async () => {
		await api('POST', '/body', { weight: 80 });
		for (const [i, kg] of [10, 12.5, 15, 17.5, 20].entries()) await api('POST', '/workouts?on_conflict=append', { date: day(-20 + i * 4), name: 'Pull', exercises: [{ exercise: 'Pull-up', sets: [{ reps: 5, weight: kg, rir: 1, count: 3 }] }] });
		const profile = (await api('GET', '/exercises/pull-up/profile')).data.estimated_max; expect(profile.body_weight_included).toBeGreaterThan(70); expect(profile.now).toBeGreaterThan(105); expect(profile.low).toBeLessThanOrEqual(profile.now);
		const f = (await api('GET', '/exercises/pull-up/forecast?weight=30')).data; expect(f.body_weight_included).toBeGreaterThan(70); expect(f.estimated_max).toBeGreaterThan(105);
		const l = (await api('GET', '/tools/load?exercise=pull-up&reps=5&rir=2')).data; expect(l.weight).toBeGreaterThan(5); expect(l.weight).toBeLessThan(30);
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

it('lists every endpoint in docs/API.md, and every study in docs/SCIENCE.md', async () => {
	const doc = await readFile('docs/API.md', 'utf8');
	expect(ROUTES.filter((route) => !doc.includes(`| ${route.method} | \`${route.path}\` |`)).map((route) => route.name)).toEqual([]);
	const science = await readFile('docs/SCIENCE.md', 'utf8');
	expect(EVIDENCE.filter((e) => !science.includes(e.url) || !science.includes(e.finding)).map((e) => e.id)).toEqual([]);
});

it('limits sleep reads to account, activity days and check-ins', async () => {
	const url = new URL('https://lift.test/api/v2/sleep');
	const actions = new Set<string>(), query = callerFor(reader);
	const result = await handle(new Request(url), url, { caller: (action, args) => {
		actions.add(action);
		return query(action, args);
	} });
	expect(result.status).toBe(200);
	expect([...actions].sort()).toEqual(['account', 'activity', 'check_ins']);
});

it('pages through coincident weigh-ins and activity sessions without loss in either direction', async () => {
	const date = day(-100);
	const stamp = date + 'T08:15:00Z';
	await db.exec('begin');
	try {
		await db.query(`insert into body_readings(user_id, measured_at, weight_kg, source)
			select id, $1, n, 'manual' from auth.users cross join generate_series(70,72) n`, [stamp]);
		await db.query(`insert into activity_sessions(user_id, id, kind, started_at, ended_at, source)
			select id, 'device~' || n, 'running', $1::timestamptz, $1::timestamptz + interval '20 min', 'test'
			from auth.users cross join generate_series(1,3) n`, [stamp]);
		for (const path of ['/body', '/activity/sessions']) {
			const base = path + '?from=' + date + '&to=' + date;
			const all = (await api('GET', base + '&limit=all')).data.map((r: any) => r.id);
			expect(new Set(all).size).toBe(3);
			for (const order of ['asc', 'desc']) {
				let next = base + '&limit=1&order=' + order;
				const ids = [];
				while (next && ids.length < 4) {
					const res = await api('GET', next);
					expect(res.status).toBe(200);
					ids.push(res.data[0].id);
					next = res.json.next?.replace('https://lift.test/api/v2', '');
				}
				expect(ids).toEqual(order === 'asc' ? [...all].reverse() : all);
			}
			expect((await api('GET', base + '&after=' + stamp)).data).toEqual([]);
		}
	} finally { await db.exec('rollback'); }
});

describe('workout write reliability', () => {
	const keyed = (id: string) => ({ headers: { 'idempotency-key': id } });
	const lift = { exercise: 'Bench press', sets: '8@60' };

	it('keeps retries on their original session, checks permissions and rejects key reuse', async () => {
		const date = day(-211), options = keyed('morning');
		expect((await api('POST', '/sets', { date, ...lift }, options)).data.session).toBe(1);
		expect((await api('POST', '/sets', { date, ...lift, another: true })).data.session).toBe(2);
		const retry = { sets: lift.sets, exercise: lift.exercise, date };
		expect((await api('POST', '/sets', retry, options)).data).toMatchObject({ session: 1, sets: 1 });
		expect((await api('GET', '/workouts/' + date + '.2')).data.sets).toBe(1);
		expect((await api('POST', '/sets', retry, { ...options, as: reader })).status).toBe(403);
		expect(await api('POST', '/sets', { ...retry, sets: '7@60' }, options))
			.toMatchObject({ status: 409, error: { code: 'idempotency_conflict' } });
	});

	it('can replay even at the set limit and after many intervening writes', async () => {
		const body = { ...lift, date: day(-212) };
		for (let i = 0; i < 14; i++)
			expect((await api('POST', '/sets', body, keyed('tap-' + i))).data.sets).toBe(i + 1);
		expect((await api('POST', '/sets', body, keyed('tap-0'))).data.sets).toBe(14);
		const last = { ...body, sets: '10x5@60' };
		for (let i = 0; i < 2; i++)
			expect((await api('POST', '/sets', last, keyed('last'))).data.sets).toBe(24);
		expect((await api('POST', '/sets', body)).status).toBe(422);
		expect(await api('POST', '/sets', body, keyed('last'))).toMatchObject({ status: 409, error: { code: 'idempotency_conflict' } });
	});

	it('restores an earlier workout with PUT after replacing it', async () => {
		for (const reps of [8, 5, 8]) {
			const res = await api('PUT', '/workouts/' + day(-213), { exercises: [{ ...lift, sets: reps + '@60' }] });
			expect(res.data.exercises[0].sets[0].reps).toBe(reps);
		}
	});

	it('leaves the original intact on validation errors and rolls back a failed correction in SQL', async () => {
		const date = day(-214), to = day(-215);
		const original = (await api('POST', '/sets', { date, ...lift })).data;
		expect((await api('PATCH', '/workouts/' + date, { new_date: to, effort: 99 })).status).toBe(422);
		await expect(callerFor(key)('move_and_edit_workout', {
			date, to, session: 1, expected: original.updated_at, mode: 'replace', request: 'rollback',
			new_exercises: [], exercises: [{ exercise_id: crypto.randomUUID() }]
		})).rejects.toMatchObject({ status: 422 });
		expect((await api('GET', '/workouts/' + date)).data).toEqual(original);
		expect((await api('GET', '/workouts/' + to)).status).toBe(404);
	});

	it('rejects ambiguous inputs and limits repeated exercises before saving', async () => {
		const date = day(-216);
		for (const body of [{ sets: '0x8@60, 2x8@60' }, { sets: '25x8@60' }, { sets: [{ reps: 8, rir: 2, rpe: 9 }] },
			{ sets: '1:99', exercise: 'Plank' }, { another: true, session: 2 }])
			expect((await api('POST', '/sets', { ...lift, date, ...body })).status).toBe(422);
		expect((await api('POST', '/workouts', { date, exercises: [lift, { ...lift, sets: '24x5@60' }] })).status).toBe(422);
		expect((await api('GET', '/workouts/' + date)).status).toBe(404);
	});
});

it('validates calendar days and offsets and can finish a workout across midnight', async () => {
	const date = day(-220), exercises = [{ exercise: 'Bench press', sets: '8@60', note: 'Keep this' }];
	for (const started_at of ['2024-02-31T12:00:00Z', '2024-02-29T12:00:00', '2024-02-29T24:00:00Z', 123]) {
		expect((await api('POST', '/workouts', { date, started_at, exercises })).status).toBe(422);
		expect((await api('POST', '/activity/sessions', { started_at, minutes: 20 })).status).toBe(422);
	}
	const ended_at = day(-219) + 'T00:10:00+05:30';
	expect((await api('POST', '/workouts', { date, ended_at, exercises })).status).toBe(422);
	const logged = await api('POST', '/workouts', { date, started_at: date + 'T23:50:00+05:30', exercises });
	expect(logged.data.exercises[0].note).toBe('Keep this');
	const path = '/workouts/' + date;
	expect((await api('PATCH', path, { exercises: [{ ...exercises[0], remove: true }] })).status).toBe(422);
	const corrected = await api('PATCH', path, { ended_at, exercises: [{ exercise: 'Bench press', note: null }] });
	expect(corrected.data).toMatchObject({ duration_seconds: 1200, exercises: [{ note: null }] });
});

it('rejects impossible activity data and duplicate session IDs before writing', async () => {
	const date = day(-221), started_at = date + 'T08:00:00Z', session = { started_at, minutes: 20, kind: 'walking' };
	for (const bad of [{ steps_by_hour: Array(24).fill(10000) }, { steps: 10, awake_minutes: 5 },
		{ bed: '23:30', wake: '00:30', awake_minutes: 61 }])
		expect((await api('POST', '/activity', { date, ...bad })).status).toBe(422);
	for (const id of [undefined, 'walk']) {
		const res = await api('POST', '/activity/sessions', [{ ...session, id }, { ...session, id, minutes: 30 }]);
		expect(res).toMatchObject({ status: 422, error: { param: '[1].id' } });
	}
	expect((await api('GET', '/activity/sessions?from=' + date + '&to=' + date)).data).toEqual([]);
	expect((await api('POST', '/activity', { date, steps_by_hour: Array(24).fill(100) })).data.steps).toBe(2400);
});

it('returns sparse activity imports in input order even with over 5000 days in between', async () => {
	await db.exec('begin');
	try {
		await db.query(`insert into activity_days (user_id, day, readings)
			select id, $1::date - n, '{}'::jsonb from auth.users cross join generate_series(1,5001) n
			on conflict do nothing`, [day(-300)]);
		const rows = [{ date: day(-5302), steps: 30 }, { date: day(-300), steps: 60 }];
		expect((await api('POST', '/activity', rows)).data).toMatchObject(rows);
	} finally { await db.exec('rollback'); }
});
