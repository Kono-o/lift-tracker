import { expect, test } from 'vitest';
import { emptyDetail, patchSet } from './detail';
import { liveCounts, loggedSet, snapshotCounts, snapshotOutcome } from './status';

const reps = (over = {}) => ({ exercise_id: 'a', name: 'a', exercise_type: 'reps', target_sets: 2, target_reps: 5, weight_before: 100, sets: [{ reps_completed: 5, weight: 100 }, { reps_completed: 6, weight: 90 }], ...over });

test('a lighter set is done but not on target', () => {
	const snap = { exercises: [reps()] } as any;
	expect(snapshotCounts(snap)).toEqual({ total: 2, done: 2, green: 1 });
	expect(snapshotOutcome(snap)).toBe('yellow');
	const ex = { id: 'a', exercise_type: 'reps', target_sets: 2, target_reps: 5, current_weight: 100 } as any;
	const detail = patchSet(emptyDetail(), 'a-1', { weight: 90 });
	expect(liveCounts({ exercises: [ex] }, detail, { 'a-0': 5, 'a-1': 6 }, {})).toEqual({ total: 2, done: 2, green: 1 });
});

test('old log shapes and empty logs still resolve', () => {
	expect(loggedSet({ exercise_type: 'time', target_minutes: 1, target_seconds: 0, performed_times: ['1m05s'] }, 0)).toEqual({ done: true, met: true });
	expect(loggedSet({ exercise_type: 'reps', target_reps: 5, performed_sets: [4] }, 0)).toEqual({ done: true, met: false });
	expect(snapshotOutcome({ exercises: [reps({ sets: [] })] } as any)).toBe('untouched');
	expect([snapshotOutcome(null), snapshotOutcome({ skipped: true }), snapshotOutcome({ exercises: [reps({ sets: [{ reps_completed: 5, weight: 100 }, { reps_completed: 5, weight: 100 }] })] } as any)]).toEqual(['neutral', 'neutral', 'green']);
});
