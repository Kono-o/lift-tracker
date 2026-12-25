import { describe, expect, test } from 'vitest';
import type { WorkoutHistory } from '$lib/db';
import { advise, describeSets, estimated1rm, exerciseHistory, lastSession, liftTrends, muscleSets, records, setRecords, summarize, weeklyTotals, weekStartOf, weekStreak } from './analytics';

type S = [kg: number, reps: number, extra?: Record<string, unknown>];
const log = (date: string, sets: S[], over: Record<string, any> = {}, ex: Record<string, any> = {}): WorkoutHistory => ({
	user_id: 'u', workout_date: date, template_id: 't', template_name_snapshot: 'A', workout_status: 0, is_skipped: false,
	duration_seconds: 3600, is_perfect_day: false, performance_snapshot: {}, created_at: '', ...over,
	workout_snapshot: { exercises: [{ exercise_id: 'bench', name: 'Barbell bench press', exercise_type: 'reps', exercise_is_pr: false,
		target_sets: 3, target_reps: 5, weight_before: sets[0]?.[0] ?? 0,
		sets: sets.map(([weight, reps, extra], i) => ({ set_number: i + 1, reps_completed: reps, seconds_completed: null, weight, is_pr: false, ...extra })), ...ex }] }
} as WorkoutHistory);
const plan = { kg: 100, increment: 2.5, targetReps: 5, timed: false };

test('estimated max follows Epley and stops at 12 reps', () => {
	expect(estimated1rm(100, 1)).toBe(100);
	expect(estimated1rm(100, 5)).toBeCloseTo(116.67, 2);
	expect(estimated1rm(100, 13)).toBe(0);
});

test('history matches by id or by name, skips drafts and ignores warm-ups', () => {
	const logs = [
		log('2026-01-08', [[60, 10, { type: 'warmup' }], [100, 5]]),
		log('2026-01-01', [[95, 5]], {}, { exercise_id: 'copy', name: 'barbell bench press ' }),
		log('2026-01-09', [[500, 5]], { workout_status: 3 })
	];
	const sessions = exerciseHistory(logs, { id: 'bench', name: 'Barbell bench press' });
	expect(sessions.map((s) => [s.date, s.topKg, s.volume])).toEqual([['2026-01-01', 95, 475], ['2026-01-08', 100, 500]]);
	expect(lastSession(sessions, '2026-01-08')?.date).toBe('2026-01-01');
	expect(lastSession(sessions, '2026-01-01')).toBeNull();
});

test('reads logs saved before typed sets', () => {
	const old = log('2025-01-01', [], {}, { sets: undefined, performed_sets: [5, null, 4], weight_before: 80 });
	expect(exerciseHistory([old], { name: 'Barbell bench press' })[0].sets.map((s) => [s.index, s.reps, s.kg])).toEqual([[0, 5, 80], [2, 4, 80]]);
});

test('rep maxes drop loads already beaten for more reps', () => {
	const best = records(exerciseHistory([log('2026-01-01', [[100, 5], [90, 3], [110, 1]])], { id: 'bench', name: '' }));
	expect(best.repMax.map((r) => [r.reps, r.kg])).toEqual([[1, 110], [5, 100]]);
	expect(best.topKg).toBe(110);
	expect(setRecords(best, { kg: 110, reps: 2 })).toEqual(['reps', 'e1rm']);
	expect(setRecords(best, { kg: 60, reps: 5 })).toEqual([]);
	expect(setRecords(best, { kg: 0, seconds: 30 })).toEqual(['time']);
});

describe('advice', () => {
	const of = (logs: WorkoutHistory[]) => exerciseHistory(logs, { id: 'bench', name: '' });
	test('three misses at one load suggest 10% off', () => {
		const misses = ['2026-01-01', '2026-01-04', '2026-01-07'].map((d) => log(d, [[100, 5], [100, 4], [100, 3]]));
		expect(advise(of(misses), '2026-01-10', plan)).toMatchObject({ kind: 'deload', kg: 90 });
		expect(advise(of(misses.slice(1)), '2026-01-10', plan).kind).toBe('hold');
	});
	test('a long break eases the load, effort can raise it', () => {
		const done = log('2026-01-01', [[100, 5, { rir: 4 }], [100, 5, { rir: 4 }], [100, 5, { rir: 4 }]]);
		expect(advise(of([done]), '2026-02-01', plan)).toMatchObject({ kind: 'ease', kg: 90 });
		expect(advise(of([done]), '2026-01-04', plan)).toMatchObject({ kind: 'up', kg: 102.5 });
		expect(advise([], '2026-01-04', plan).kind).toBe('start');
	});
});

test('weeks include empty ones and respect the first weekday', () => {
	expect(weekStartOf('2026-01-04', 0)).toBe('2026-01-04');
	expect(weekStartOf('2026-01-04', 1)).toBe('2025-12-29');
	const logs = [log('2026-01-05', [[100, 5]]), log('2026-01-14', [[100, 5], [100, 5]]), log('2026-01-20', [[100, 5]])];
	const weeks = weeklyTotals(logs, '2026-01-21', 4, 1);
	expect(weeks.map((w) => [w.sessions, w.sets])).toEqual([[0, 0], [1, 1], [1, 2], [1, 1]]);
	expect(weekStreak(logs, '2026-01-21', 1)).toBe(3);
	expect(weekStreak(logs, '2026-01-28', 1)).toBe(3);
	expect(weekStreak(logs, '2026-02-04', 1)).toBe(0);
	expect(weekStreak(logs, '2026-01-21', 1, 2)).toBe(0);
});

test('supporting muscles count as half a set', () => {
	const sets = muscleSets([log('2026-01-05', [[60, 5, { type: 'warmup' }], [100, 5], [100, 5]])], '2026-01-01', '2026-01-31');
	expect(sets.get(4)).toBe(2);
	expect(sets.get(5)).toBe(1);
	expect(sets.get(10)).toBeUndefined();
});

test('summary compares with the same workout and a stall is found', () => {
	const logs = ['01', '08', '15', '22', '29'].map((d, i) => log(`2026-01-${d}`, [[i ? 95 : 100, 5]]));
	expect(liftTrends(logs, '2026-01-30')[0]).toMatchObject({ sessions: 5, stalled: true });
	const last = log('2026-02-05', [[110, 5, { prs: ['weight'] }]]);
	const result = summarize(last, [...logs, last]);
	expect(result.previousDate).toBe('2026-01-29');
	expect(result.volumeChange).toBeCloseTo(110 / 95 - 1);
	expect(result.records).toMatchObject([{ name: 'Barbell bench press', prs: ['weight', 'e1rm'], kg: 110 }]);
});

test('records are worked out from the sets, whatever the server flagged', () => {
	const history = exerciseHistory([log('2026-01-01', [[100, 5, { prs: ['weight'] }]]), log('2026-01-08', [[60, 10, { type: 'warmup' }], [100, 6], [100, 6], [105, 1]])], { name: 'Barbell bench press' });
	expect(history.map((session) => session.sets.map((set) => set.prs))).toEqual([[[]], [[], ['reps', 'e1rm'], [], ['weight']]]);
	expect(describeSets(history[1], (kg) => `${kg} kg`, String)).toBe('100 kg × 6, 6, 105 kg × 1');
});
