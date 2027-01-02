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

test('reads both Strong layouts and joins two workouts of a day for an older server', () => {
	const strong = `Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps;Distance;Seconds;Notes;Workout Notes;RPE
2023-01-05 07:00:00;Legs;1h 5m;Squat (Barbell);W;60;5;0;0;;;
2023-01-05 07:00:00;Legs;1h 5m;Squat (Barbell);1;100,5;5;0;0;;;
2023-01-05 07:00:00;Legs;1h 5m;Squat (Barbell);Rest Timer;0;0;0;120;;;
2023-01-05 18:00:00;Arms;20m;Curl;1;10;12;0;0;;;`;
	const result = parseTrainingCsv(strong, 'kg', false);
	expect(result).toMatchObject({ app: 'Strong', needsUnit: true, skipped: 0 });
	expect(result.workouts).toHaveLength(1);
	expect(result.workouts[0].seconds).toBe(85 * 60);
	expect(result.workouts[0].exercises[0].sets.map((set) => [set.kind, set.kg])).toEqual([['warmup', 60], ['working', 100.5]]);
	expect(parseTrainingCsv(strong, 'lb', false).workouts[0].exercises[1].sets[0].kg).toBeCloseTo(4.54, 2);
	// A current server keeps them apart, each with its own start.
	const apart = parseTrainingCsv(strong, 'kg').workouts;
	expect(apart.map((day) => [day.name, day.session, day.start, day.seconds])).toEqual([['Legs', undefined, 420, 65 * 60], ['Arms', 2, 1080, 20 * 60]]);
	expect(apart.map((day) => importedLog(day, (name) => name, 'Strong'))).toMatchObject([{ workout_date: '2023-01-05' }, { workout_date: '2023-01-05', session_no: 2, started_minute: 1080 }]);
});

test('rejects other files with a clear message', () => {
	expect(() => parseTrainingCsv('a,b\n1,2', 'kg')).toThrow(/Strong, Hevy or FitNotes/);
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

test('keeps the distance of a timed set', () => {
	const file = `Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps;Distance;Seconds;Notes;Workout Notes;RPE
2023-01-05 07:00:00;Run;30m;Running;1;0;0;5;1500;;;`;
	const { workouts } = parseTrainingCsv(file, 'kg');
	expect(workouts[0].exercises[0].sets[0]).toMatchObject({ seconds: 1500, distance: 5000 });
	const log = importedLog(workouts[0], () => 'id', 'Strong', () => 'run');
	const csv = exportCsv([{ ...log, user_id: 'u', created_at: '' } as any]).split('\r\n');
	expect(csv[0]).toMatch(/distance_m,catalog_key,setup,session,start$/);
	expect(csv[1]).toContain(',5000,run');
});

test('rejects truncated files and impossible clocks without moving workouts to midnight', () => {
	expect(() => parseCsv('Date,Notes\n2026-01-01,"unfinished')).toThrow(/incomplete/);
	for (const stamp of ['2026-02-01T24:01','2026-01-01 09:61','2026-01-01 00:00:60','2026-01-01 unknown','1 Jan 2026, 13:00 PM']) {
		expect(parseStamp(stamp)).toBeNull();
	}
	expect(parseStamp('1 Jan 2026, 12:30 AM')).toMatchObject({ minutes:30 });
	expect(parseDuration('1:73')).toBe(0);
	expect(parseDuration('-1h')).toBe(0);
});

test('preserves sub-minute sessions crossing midnight and accepts timed-only exports', () => {
	const rows = 'start_time,end_time,exercise_title,duration_seconds\n2026-03-01T23:59:58Z,2026-03-02T00:00:12Z,Plank,14';
	expect(parseTrainingCsv(rows, 'kg').workouts[0]).toMatchObject({ start:1439, seconds:14 });
});

test('separates timed sets without overwriting an existing exercise of the same name', () => {
	const result = parseTrainingCsv('Date,Exercise Name,Reps,Seconds\n2026-01-01,Carry,4,\n2026-01-01,Carry,,45\n2026-01-01,Carry (time),,30', 'kg');
	const workout = result.workouts[0];
	const out = importedLog(workout, n => n, 'Strong');
	expect(out.duration_seconds).toBeNull();
	expect(out.workout_snapshot.exercises).toMatchObject([
		{name:'Carry',exercise_type:'reps'}, {name:'Carry (time 2)',exercise_type:'time',sets:[{seconds_completed:45}]},
		{name:'Carry (time)',exercise_type:'time'}
	]);
	expect(() => importedLog(workout, () => 'duplicate', 'Strong')).toThrow(/uniquely/);
});

test('honors per-row units and skips corrupted numbers instead of recording zero', () => {
	const result = parseTrainingCsv('Date;Exercise Name;Weight;Weight Unit;Reps\n' +
		['100;;5','10,5;kg;5','-70;kg;5','10;stones;5','oops;kg;4','20;kg;1,5',';;10'].map(row => '2026-01-01;Press;' + row).join('\n'), 'lb');
	expect(result.needsUnit).toBe(true);
	expect(result.skipped).toBe(4);
	expect(result.workouts[0].exercises[0].sets.map(set => set.kg)).toEqual([45.36,10.5,0]);
});

test('uses actual elapsed time across a clock change and keeps the local start day', () => {
	const csv = 'start_time,end_time,exercise_title,duration_seconds\n2026-11-01T01:50:00-04:00,2026-11-01T01:10:00-05:00,Walk,1200';
	expect(parseTrainingCsv(csv, 'kg').workouts[0]).toMatchObject({date:'2026-11-01', start:110, seconds:1200});
});

test('reads a FitNotes export', () => {
	const result = parseTrainingCsv(`Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time,Comment
2024-03-04,Flat Barbell Bench Press,Chest,80.0,kgs,8,,,,"Felt easy"
2024-03-04,Flat Barbell Bench Press,Chest,82.5,kgs,6,,,,
2024-03-04,Plank,Abs,,,,,,0:01:30,
2024-03-06,Running (Treadmill),Cardio,,,,5,km,0:28:00,`, 'lb');
	expect(result).toMatchObject({ app: 'FitNotes', needsUnit: false, skipped: 0 });
	expect(result.workouts.map((day) => day.date)).toEqual(['2024-03-04', '2024-03-06']);
	expect(result.workouts[0].exercises[0]).toMatchObject({ note: 'Felt easy', sets: [{ kg: 80, reps: 8 }, { kg: 82.5, reps: 6 }] });
	expect(result.workouts[0].exercises[1].sets[0]).toMatchObject({ reps: null, seconds: 90 });
	expect(result.workouts[1].exercises[0].sets[0]).toMatchObject({ seconds: 1680, distance: 5000 });
	const pounds = parseTrainingCsv('Date,Exercise,Category,Weight (lbs),Reps,Distance,Distance Unit,Time\n2024-03-04,Row,Back,100,5,,,', 'kg');
	expect(pounds.workouts[0].exercises[0].sets[0].kg).toBeCloseTo(45.36, 1);
});
