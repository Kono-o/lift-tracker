import { beforeEach, expect, test, vi } from 'vitest';
import { addDays, toDateStr } from '$lib/dates';

const server = vi.hoisted(() => ({ rows: [] as { workout_date: string; tag?: string }[], calls: 0, fail: false, during: null as null | (() => void) }));
vi.mock('$lib/db', () => ({ db: {
	getTrainingLogs: async ({ since = '', before = '9999', limit = 200 }) => {
		server.calls++;
		if (server.fail) throw new Error('offline');
		const answer = server.rows.filter((r) => r.workout_date >= since && r.workout_date < before)
			.sort((a, b) => b.workout_date.localeCompare(a.workout_date)).slice(0, limit);
		server.during?.();
		return answer;
	},
	countLogsBefore: async (date: string) => server.rows.filter((r) => r.workout_date < date).length
} }));
import { mergeLogs, training } from './store.svelte';

const today = toDateStr(new Date());
const row = (daysAgo: number, tag?: string) => ({ workout_date: addDays(today, -daysAgo), tag });
beforeEach(async () => { await training.forget(); Object.assign(server, { rows: [], calls: 0, fail: false, during: null }); });

test('pages through a long history once, then only refreshes recent days', async () => {
	server.rows = Array.from({ length: 450 }, (_, i) => row(i));
	await training.open('a');
	expect(training.logs).toHaveLength(450);
	expect(training.logs[0].workout_date < training.logs[449].workout_date).toBe(true);
	expect(server.calls).toBe(3);
	server.rows[0].tag = 'new';
	await training.sync();
	expect(server.calls).toBe(4);
	expect((training.logs[449] as any).tag).toBe('new');
});

test('a deletion in older history triggers a full pass', async () => {
	server.rows = [row(1), row(100), row(200)];
	await training.open('a');
	server.rows = [row(1), row(200)];
	await training.sync();
	expect(training.logs.map((l) => l.workout_date)).toEqual([row(200), row(1)].map((r) => r.workout_date));
});

test('offline keeps what is known and says so', async () => {
	server.rows = [row(1)];
	await training.open('a');
	server.fail = true;
	await training.sync();
	expect([training.logs.length, training.stale, training.ready]).toEqual([1, true, true]);
});

test('a finish during a sync is not lost, and accounts never mix', async () => {
	server.rows = [row(1)];
	server.during = () => training.put(today, { workout_date: today } as any);
	await training.open('a');
	expect(training.logs).toHaveLength(2);
	server.during = null;
	server.rows = [];
	await training.open('b');
	expect(training.logs).toEqual([]);
	expect(mergeLogs([row(5, 'old') as any], [row(5, 'new') as any], today)).toEqual([row(5, 'new')]);
});
