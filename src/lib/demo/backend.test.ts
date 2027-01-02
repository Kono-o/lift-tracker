import { expect, test } from 'vitest';
import { account, answer, nextWeight, WORKOUTS } from './backend';
import { variationOf } from '$lib/training/library';
import { toDateStr } from '$lib/dates';

const rpc = async (name: string, body: object) => (await answer(new Request('http://x/rest/v1/rpc/' + name, { method: 'POST', body: JSON.stringify(body) }), {})).json();
const get = async (path: string) => (await answer(new Request('http://x/rest/v1/' + path), {})).json();

test('every demo lift is in the catalog, and there is a workout today', () => {
	for (const [, , lifts] of WORKOUTS) for (const [name] of lifts) expect(variationOf({ name }), name).toBeTruthy();
	const tables = account('2027-01-06');
	expect(tables.schedule.find((row) => row.day_of_week === 3)?.template_id).toBe(tables.templates[0].id);
	expect(tables.workout_history.length).toBeGreaterThan(40);
	expect(tables.workout_history.every((log) => log.workout_date < '2027-01-06')).toBe(true);
});
test('finishing moves a load up once every set got there', async () => {
	const base = { exercise_type: 'reps', target_reps: 6, target_reps_max: 8, current_weight: 60, increment: 2.5 };
	expect(nextWeight(base, [8, 8], [null, null])).toBe(62.5);
	expect(nextWeight(base, [8, 7], [null, null])).toBeNull();
	expect(nextWeight({ ...base, hold: true }, [8, 8], [null, null])).toBeNull();
	const [ex] = await get('exercises?limit=1'), today = toDateStr(new Date());
	const done = await rpc('complete_workout_session', { p_workout_date: today, p_template_id: 'x', p_template_name: 'Push', p_duration_seconds: 1800, p_times: {}, p_reps: { [`${ex.id}-0`]: 8, [`${ex.id}-1`]: 8, [`${ex.id}-2`]: 8 }, p_exercises: [ex] });
	expect(done.updated_exercises).toEqual([{ id: ex.id, current_weight: ex.current_weight + ex.increment }]);
	expect((await get(`workout_history?workout_date=eq.${today}`))[0].workout_status).toBe(0);
});
test('the demo refuses what needs an account', async () => {
	expect((await answer(new Request('http://x/rest/v1/rpc/delete_own_account', { method: 'POST', body: '{}' }), {})).status).toBe(403);
	expect((await answer(new Request('http://x/auth/v1/user', { method: 'PUT', body: '{}' }), {})).status).toBe(403);
});
