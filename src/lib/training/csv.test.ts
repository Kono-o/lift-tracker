import { expect, test } from 'vitest';
import { exportCsv, importedExercises, importedLog, parseCsv, parseDuration, parseStamp, parseTrainingCsv } from './csv';

const hevy = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_lbs","reps","distance_miles","duration_seconds","rpe"
"Push, A","29 Jul 2024, 23:30","30 Jul 2024, 00:45","Felt ""good""
second line","Bench Press (Barbell)",,"",0,"warmup",135,10,,,
"Push, A","29 Jul 2024, 23:30","30 Jul 2024, 00:45","","Bench Press (Barbell)",,"",1,"normal",225,5,,,8
"Push, A","29 Jul 2024, 23:30","30 Jul 2024, 00:45","","Bench Press (Barbell)",,"",2,"failure",225,4,,,10
"Push, A","29 Jul 2024, 23:30","30 Jul 2024, 00:45","","Plank",,"",0,"normal",,,,60,
"Push, A","29 Jul 2024, 23:30","30 Jul 2024, 00:45","","Treadmill",,"",0,"normal",,,2.1,,`;

test('reads a Hevy export', () => {
	const result = parseTrainingCsv(hevy, 'kg');
	expect(result.app).toBe('Hevy');
	expect(result.needsUnit).toBe(false);
	expect(result.skipped).toBe(1);
	const [day] = result.workouts;
	expect(day).toMatchObject({ date: '2024-07-29', name: 'Push, A', seconds: 75 * 60, note: 'Felt "good"\nsecond line' });
	expect(day.exercises.map((ex) => ex.name)).toEqual(['Bench Press (Barbell)', 'Plank']);
	expect(day.exercises[0].sets[1]).toEqual({ reps: 5, seconds: null, kg: 102.06, kind: 'working', rir: 2 });
	expect(day.exercises[0].sets.map((set) => set.kind)).toEqual(['warmup', 'working', 'failure']);
	expect(day.exercises[1].sets[0].seconds).toBe(60);
});

test('reads both Strong layouts and merges two workouts in a day', () => {
	const strong = `Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps;Distance;Seconds;Notes;Workout Notes;RPE
2023-01-05 07:00:00;Legs;1h 5m;Squat (Barbell);W;60;5;0;0;;;
2023-01-05 07:00:00;Legs;1h 5m;Squat (Barbell);1;100,5;5;0;0;;;
2023-01-05 07:00:00;Legs;1h 5m;Squat (Barbell);Rest Timer;0;0;0;120;;;
2023-01-05 18:00:00;Arms;20m;Curl;1;10;12;0;0;;;`;
	const result = parseTrainingCsv(strong, 'kg');
	expect(result).toMatchObject({ app: 'Strong', needsUnit: true, skipped: 0 });
	expect(result.workouts).toHaveLength(1);
	expect(result.workouts[0].seconds).toBe(85 * 60);
	expect(result.workouts[0].exercises[0].sets.map((set) => [set.kind, set.kg])).toEqual([['warmup', 60], ['working', 100.5]]);
	expect(parseTrainingCsv(strong, 'lb').workouts[0].exercises[1].sets[0].kg).toBeCloseTo(4.54, 2);
});

test('rejects other files with a clear message', () => {
	expect(() => parseTrainingCsv('a,b\n1,2', 'kg')).toThrow(/Strong or Hevy/);
	expect(() => parseTrainingCsv('', 'kg')).toThrow();
	expect(() => parseTrainingCsv(hevy.split('\n')[0], 'kg')).toThrow(/No sets/);
	expect(parseCsv('a,"b ""c"" d"\r\n\r\n1,2')).toEqual([['a', 'b "c" d'], ['1', '2']]);
	expect(parseStamp('31 Feb 2024, 10:00')).toBeNull();
	expect(parseStamp('5 Jan 2024, 1:05 PM')).toEqual({ date: '2024-01-05', minutes: 785 });
	expect([parseDuration('1h 5m'), parseDuration('90'), parseDuration('1:02:03'), parseDuration('')]).toEqual([3900, 90, 3723, 0]);
});

test('import output is a valid finished log and exports again', () => {
	const { workouts } = parseTrainingCsv(hevy, 'kg');
	const created = importedExercises(workouts);
	expect(created.get('bench press (barbell)')).toMatchObject({ exercise_type: 'reps', target_sets: 2, target_reps: 5, current_weight: 102.1 });
	expect(created.get('plank')).toMatchObject({ exercise_type: 'time', target_minutes: 1, target_seconds: 0, target_reps: null, current_weight: null });
	const log = importedLog(workouts[0], (name) => 'id-' + name, 'Hevy');
	expect(log.performance_snapshot.total_sets).toBe(3);
	expect(log.performance_snapshot.total_volume_kg).toBeCloseTo(918.54, 2);
	const csv = exportCsv([{ ...log, user_id: 'u', created_at: '' } as any]);
	expect(csv.split('\r\n')[2]).toContain('2024-07-29,"Push, A",4500,Bench Press (Barbell),2,working,102.06,5,,2,119.1');
});

test('exported text cannot become a spreadsheet formula', () => {
	const { workouts } = parseTrainingCsv(hevy, 'kg');
	const log = importedLog({ ...workouts[0], name: '=HYPERLINK("x")' }, (name) => name, 'Hevy');
	expect(exportCsv([log as any])).toContain(`"'=HYPERLINK(""x"")"`);
});
