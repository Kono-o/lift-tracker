import { describe, expect, test } from 'vitest';
import type { WorkoutHistory } from '$lib/db';
import { allHistories, advise, describeSets, estimated1rm, exerciseHistory, lastSession, liftTrends, muscleSets, records, restsOf, setRecords, summarize, weeklyTotals, weekStartOf, weekStreak, weekStreaks } from './analytics';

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

test('each muscle gets its share of a set', () => {
	const sets = muscleSets([log('2026-01-05', [[60, 5, { type: 'warmup' }], [100, 5], [100, 5]])], '2026-01-01', '2026-01-31');
	expect(sets.get(4)).toBe(2);
	expect(sets.get(5)).toBe(1.2);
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

describe('assisted lifts', () => {
	const chin = { exercise_id: 'chin', name: 'Assisted chin-up', catalog_key: 'chin-up|equipment=machine', target_sets: 1 };
	const ref = { id: 'chin', name: 'Assisted chin-up', catalog_key: chin.catalog_key };
	const at = (date: string, sets: S[], over = {}) => log(date, sets, {}, { ...chin, ...over });
	const history = exerciseHistory([at('2026-01-01', [[40, 8]]), at('2026-01-05', [[50, 12], [30, 5]]), at('2026-01-09', [[30, 6], [0, 1]])], ref);

	test('less help is the record, and help is never volume or a max', () => {
		expect(history.map((s) => s.sets.map((set) => set.prs))).toEqual([[[]], [[], ['weight']], [['reps'], ['weight']]]);
		expect(history.map((s) => [s.topKg, s.topReps, s.volume, s.e1rm])).toEqual([[40, 8, 0, 0], [30, 5, 0, 0], [0, 1, 0, 0]]);
		expect(records(history.slice(0, 2))).toMatchObject({ topKg: 30, topReps: 5, e1rm: 0, volume: 0, repMax: [] });
		expect(setRecords(records(history.slice(0, 2)), { kg: 25, reps: 3 }, true)).toEqual(['weight']);
		expect(setRecords(records(history.slice(0, 2)), { kg: 60, reps: 20 }, true)).toEqual([]);
	});
	test('older logs take the variation from the saved exercise', () => {
		expect(exerciseHistory([at('2026-01-01', [[40, 8]], { catalog_key: undefined })], ref)[0].assisted).toBe(true);
	});
	test('advice moves the help the right way', () => {
		const tip = (sets: S[][], kg: number, today = '2026-01-20') => advise(exerciseHistory(sets.map((row, i) => at(`2026-01-${10 + i}`, row)), ref), today, { kg, increment: 5, targetReps: 8, timed: false });
		expect(tip([[[40, 8, { rir: 5 }]]], 40)).toMatchObject({ kind: 'up', kg: 35 });
		expect(tip([[[40, 5]], [[40, 5]], [[40, 6]]], 40)).toMatchObject({ kind: 'deload', kg: 45 });
		expect(tip([[[40, 8]]], 40, '2026-03-20')).toMatchObject({ kind: 'ease', kg: 47.5 });
		expect(tip([[[40, 8]]], 35)).toMatchObject({ kind: 'up', kg: null, title: 'Less help this time' });
	});
});

test('rest is the time between sets, without the lifting', () => {
	const [s] = exerciseHistory([log('2026-01-01', [[60, 10, { type: 'warmup', at: 5 }], [100, 5, { at: 100 }], [100, 5, { at: 265 }], [100, 5, { at: 270 }], [100, 5]])], { id: 'bench', name: 'Barbell bench press' });
	expect(restsOf(s)).toEqual([null, 150, null, null]);
});

test('a repeated exercise block retains its work without creating a second session', () => {
	const first = log('2026-01-01', [[100, 3]]);
	const second = log('2026-01-01', [[90, 5], [90, 4]], {}, { exercise_id: 'backoff' });
	first.workout_snapshot!.exercises!.push(second.workout_snapshot!.exercises![0]);
	for (const history of [allHistories([first])[0], exerciseHistory([first], { name: 'Barbell bench press' })]) {
		expect(history).toHaveLength(1);
		expect(history[0]).toMatchObject({ volume: 1110, topKg: 100, targetSets: 6 });
		expect(history[0].sets.map((s) => s.index)).toEqual([0, 1, 2]);
	}
});

test('an empty exercise cannot inherit a previous record and warmups cannot create a baseline', () => {
	const warm = log('2026-01-01', [[60, 5, { type: 'warmup' }]]);
	const first = log('2026-01-02', [[80, 5]]);
	const best = log('2026-01-03', [[100, 5]]);
	expect(summarize(first, [warm]).records).toEqual([]);
	expect(summarize(log('2026-01-04', []), [first, best]).records).toEqual([]);
	expect(lastSession(exerciseHistory([warm], { name:'Barbell bench press' }), '2026-01-02')).toBeNull();
});

test('trends order daily sessions, merge back-off blocks and exclude future workouts', () => {
	const first = log('2026-02-01', [[100, 5]]);
	const second = log('2026-02-01', [[110, 5]], { session_no: 2 });
	second.workout_snapshot.exercises!.push(log('2026-02-01', [[80, 5]]).workout_snapshot.exercises![0]);
	const logs = [log('2026-02-03', [[150,5]]), second, first];
	expect(liftTrends(logs, '2026-02-02')[0]).toMatchObject({ sessions: 2, latest: estimated1rm(110, 5) });
	expect(summarize(second, logs).records).toHaveLength(1);
});

test('easy early sets cannot override missed reps, missing effort, failure or a rep range', () => {
	const easy: S = [100, 5, { rir: 6 }];
	const tip = (sets: S[], max = 5) => advise(exerciseHistory([log('2026-01-01', sets)], { id:'bench', name:'' }),
		'2026-01-02', { ...plan, targetRepsMax: max });
	for (const end of [[100, 3, { rir: 5 }], [100, 5], [100, 5, { type:'failure', rir:5 }], [90, 5, { rir:5 }]] as S[]) {
		expect(tip([easy,easy,end]).kind).toBe('hold');
	}
	expect(tip([easy,easy,easy], 8).kind).toBe('hold');
	expect(tip([easy,easy]).kind).toBe('hold');
});

test('counts independent sessions once and ignores future sessions and invalid goals', () => {
	const today = '2026-01-21';
	const first = log('2026-01-19', [[90, 5]]);
	const second = log('2026-01-19', [[90, 5]], {session_no:2});
	const future = log('2026-01-22', [[100,5]]);
	expect(weekStreak([first,first,future], today, 1, 2)).toBe(0);
	expect(weekStreak([first,second], today, 1, 2)).toBe(1);
	expect(weekStreak([first], today, 1, 0)).toBe(0);
	expect(weeklyTotals([first,future], today, 1, 1)[0].sessions).toBe(1);
	expect(weekStreaks([first,log('2025-12-29', []),log('2026-01-05', [])], today, 1)).toEqual({current:1,best:2});
});
