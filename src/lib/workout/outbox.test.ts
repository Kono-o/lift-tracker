import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Exercise, Template } from '$lib/db';
import { emptyDetail, patchSet } from './detail';
import { dropFinish, isRetryable, pendingFinishes, pendingLog, queueFinish, type PendingFinish } from './outbox';
import { snapshotCounts } from './status';

const store = new Map<string, string>();
beforeEach(() => {
	store.clear();
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => void store.set(k, v),
		removeItem: (k: string) => void store.delete(k)
	});
});
const ex = (id: string, over: Partial<Exercise> = {}) => ({ id, name: id, exercise_type: 'reps', target_sets: 2, target_reps: 5, target_minutes: 0, target_seconds: 0,
	rest_minutes: 1, rest_seconds: 0, increment: 2.5, current_weight: 100, ...over }) as Exercise;
const item = (date: string, over: Partial<PendingFinish> = {}): PendingFinish => ({
	owner: 'me', date, template: { id: 't', name: 'Push', routine_id: 'r', color: 0, exercises: [ex('squat'), ex('plank', { exercise_type: 'time', target_seconds: 30, current_weight: null })] } as Template,
	reps: { 'squat-0': 5, 'squat-1': 4 }, times: { 'plank-0': { result: '00:45', met: true } }, detail: emptyDetail(), duration: 900, startedAt: Date.UTC(2026, 11, 20, 9), revision: 4, ...over });

describe('finished workouts waiting to sync', () => {
	it('keeps one entry per day and per account', () => {
		expect(queueFinish(item('2026-12-20'))).toBe(true);
		queueFinish(item('2026-12-21'));
		queueFinish(item('2026-12-20', { duration: 950 }));
		queueFinish(item('2026-12-20', { owner: 'other' }));
		expect(pendingFinishes('me').map((row) => [row.date, row.duration])).toEqual([['2026-12-21', 900], ['2026-12-20', 950]]);
		queueFinish(item('2026-12-20', { detail: { ...emptyDetail(), session: 2 }, duration: 600 }));
		expect(pendingFinishes('me').map((row) => row.duration)).toEqual([900, 950, 600]);
		dropFinish('me', '2026-12-20.2');
		dropFinish('me', '2026-12-21');
		dropFinish('me', '2026-12-20');
		expect(pendingFinishes('me')).toEqual([]);
		expect(pendingFinishes('other')).toHaveLength(1);
	});
	it('ignores damaged storage and reports a full device', () => {
		store.set('lift-tracker:finished:me', '[{"owner":"me"},7,null]');
		expect(pendingFinishes('me')).toEqual([]);
		store.set('lift-tracker:finished:me', '{');
		expect(pendingFinishes('me')).toEqual([]);
		vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {} });
		expect(queueFinish(item('2026-12-20'))).toBe(false);
	});
	it('builds a log the rest of the app can read', () => {
		const detail = { ...patchSet(emptyDetail(), 'squat-1', { weight: 90, rir: 1 }), extra: { squat: 1 }, note: ' slept badly ' };
		const log = pendingLog(item('2026-12-20', { detail, reps: { 'squat-0': 5, 'squat-1': 6, 'squat-2': 8 } }));
		expect(log).toMatchObject({ workout_date: '2026-12-20', workout_status: 0, duration_seconds: 900, workout_snapshot: { notes: 'slept badly' } });
		const [squat, plank] = log.workout_snapshot.exercises!;
		expect(squat.sets.map((s) => [s.reps_completed, s.weight, s.rir])).toEqual([[5, 100, undefined], [6, 90, 1], [8, 90, undefined]]);
		expect(plank.sets.map((s) => s.seconds_completed)).toEqual([45, null]);
		expect(snapshotCounts(log.workout_snapshot)).toEqual({ total: 4, done: 3, green: 2 });
	});
	it('tells a lost connection from a refusal', () => {
		for (const error of [new TypeError('Failed to fetch'), { message: 'TypeError: Load failed', code: '' }, { code: '57014', message: 'canceling statement' },
			{ code: 'PGRST301', message: 'JWT expired' }, { status: 503, message: '' }]) expect(isRetryable(error)).toBe(true);
		for (const error of [{ code: 'PT409', message: 'conflict' }, { code: '23514', message: 'check' }, new Error('Not signed in'), null, 'x']) expect(isRetryable(error)).toBe(false);
	});
});

it('preserves unreadable storage and isolates a damaged row from later sessions', () => {
	const key = 'lift-tracker:finished:me';
	const good = item('2026-12-20');
	store.set(key, '{');
	expect(queueFinish(good)).toBe(false);
	expect(dropFinish('me', good.date)).toBe(false);
	expect(store.get(key)).toBe('{');
	const broken = [item('2026-02-30'), item(good.date, {startedAt:1e20}), {...good,template:{exercises:[null]}}];
	store.set(key, JSON.stringify(broken));
	expect(queueFinish(good)).toBe(true);
	expect(pendingFinishes('me').map(pendingLog)).toHaveLength(1);
	expect(dropFinish('me', good.date)).toBe(true);
	expect(JSON.parse(store.get(key)!)).toEqual(broken);
});

it('preserves the upper rep target while a finished workout waits for sync', () => {
	const good = item('2026-12-20');
	good.template.exercises[0].target_reps_max = 8;
	queueFinish(good);
	expect(pendingLog(pendingFinishes('me')[0]).workout_snapshot.exercises![0].target_reps_max).toBe(8);
});
