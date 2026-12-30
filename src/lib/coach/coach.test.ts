import { describe, expect, it } from 'vitest';
import type { WorkoutHistory } from '$lib/db';
import { addDays, parseDateStr } from '$lib/dates';
import { exerciseHistory } from '$lib/training/analytics';
import { readAthlete } from './athlete';
import { metresFrom, nextStepGoal, summarizeActivity, withoutTwins, type ActivityDay } from './activity';
import { buildBlock } from './block';
import { chart, CHARTS, type ChartName } from './charts';
import { Coach, type Facts } from './coach';
import { forecast, maxPoints, smoothWeight, stall, trend } from './forecast';
import { planNudges } from './nudges';
import { usualStart } from './agenda';
import { freshness, loadSeries, readiness, type CheckIn } from './recovery';
import { newLift, type Routine } from './routine';
import { attempts, currentMax, dots, loadFor, maxFrom, nextSet, rirAt, snap, warmUp } from './strength';
import { resolve } from '$lib/catalog/engine';

const TODAY = '2027-03-03'; // A Wednesday.
type Row = { key: string; kg: number; reps: number[]; rir?: number | null };
const NAMES: Record<string, string> = { 'back-squat': 'Back squat', 'bench-press': 'Bench press', deadlift: 'Deadlift', 'bent-over-row': 'Bent-over row', curl: 'Curl' };
const log = (date: string, rows: Row[], extra: Partial<WorkoutHistory> = {}): WorkoutHistory => ({
	user_id: 'u', workout_date: date, template_id: 't', template_name_snapshot: 'Day', workout_status: 0, is_skipped: false, duration_seconds: 3600, is_perfect_day: false,
	performance_snapshot: { total_sets: rows.reduce((n, r) => n + r.reps.length, 0) }, created_at: `${date}T17:30:00`,
	workout_snapshot: { exercises: rows.map((r) => ({ exercise_id: r.key, name: NAMES[r.key] ?? r.key, catalog_key: r.key, exercise_type: 'reps', target_sets: r.reps.length, target_reps: r.reps[0], weight_before: r.kg, sets: r.reps.map((reps, i) => ({ set_number: i + 1, reps_completed: reps, seconds_completed: null, weight: r.kg, rir: r.rir ?? null, is_pr: false })) })) }, ...extra
} as unknown as WorkoutHistory);
/** Monday, Wednesday, Friday for some weeks up to yesterday. */
const program = (weeks: number, make: (week: number, slot: number) => Row[]) => {
	const out: WorkoutHistory[] = [], start = addDays('2027-03-01', -7 * weeks);
	for (let w = 0; w <= weeks; w++) for (const [slot, off] of [0, 2, 4].entries()) { const date = addDays(start, w * 7 + off); if (date < TODAY) out.push(log(date, make(w, slot))); }
	return out;
};
const steady = program(12, (w, slot) => slot === 1
	? [{ key: 'deadlift', kg: 140 + w * 2.5, reps: [5, 5, 5], rir: 2 }, { key: 'bent-over-row', kg: 60, reps: [10, 10, 10], rir: 2 }]
	: [{ key: 'back-squat', kg: 100 + w * 2.5, reps: [5, 5, 5, 5], rir: 2 }, { key: 'bench-press', kg: 80, reps: [5, 5, 5, 5], rir: 2 }]);
const slot = (key: string, sets: number, reps: number, kg: number) => newLift(resolve(key)!, { id: key, name: NAMES[key], sets, reps, kg });
const routine: Routine = { id: 'r', name: 'Full body', weekly: true, anchor: null, slots: [null, 'a', null, 'b', null, 'a', null], days: [{ id: 'a', name: 'Squat day', lifts: [slot('back-squat', 4, 5, 130), slot('bench-press', 4, 5, 80)] }, { id: 'b', name: 'Pull day', lifts: [slot('deadlift', 3, 5, 170), slot('bent-over-row', 3, 10, 60)] }] };
const walk = (count: number, make: (i: number) => Partial<ActivityDay>): ActivityDay[] => Array.from({ length: count }, (_, i) => ({ day: addDays(TODAY, -i), steps: null, distance_m: null, floors: null, active_minutes: null, vigorous_minutes: null, sleep_minutes: null, resting_hr: null, hrv_ms: null, hours: null, ...make(i) }));
const facts = (change: Partial<Facts> & { goals?: Record<string, unknown> } = {}): Facts => { const { goals, ...rest } = change; return { today: TODAY, logs: steady, athlete: readAthlete({ goal: 'strength', ...goals }), age: 30, sex: 'male', weekStart: 1, weeklyGoal: 3, gym: [], routine, block: null, days: [], sessions: [], checkIns: [], weights: [], plans: [], heightCm: 180, now: 510, alarm: null, dayOf: (time) => time.slice(0, 10), minuteOf: (time) => Number(time.slice(11, 13)) * 60 + Number(time.slice(14, 16)), load: (kg) => `${Math.round(kg * 10) / 10} kg`, ...rest }; };
const feel = (change: Partial<CheckIn>): CheckIn => ({ day: TODAY, sleep_hours: null, sleep_quality: null, energy: null, stress: null, soreness: null, sore: {}, pain: {}, note: null, tags: [], bed: null, wake: null, ...change });

describe('strength math', () => {
	it('counts reps in reserve towards the max and back', () => {
		expect(maxFrom(100, 5, 2)).toBeCloseTo(100 * (1 + 7 / 30), 1);
		expect(maxFrom(100, 1)).toBe(100);
		expect(rirAt(maxFrom(100, 5, 2), 100, 5)).toBeCloseTo(2, 1);
		expect(loadFor(140, 5, 2)).toBeCloseTo(140 / (1 + 7 / 30), 1);
		expect(snap(101.3, 2.5)).toBe(102.5 - 2.5 * Number(101.3 < 101.25));
	});
	it('reads the next set from the last one', () => {
		expect(nextSet({ kg: 100, reps: 5, rir: 5 }, { reps: 5, rir: 2 }).change).toBe('up');
		expect(nextSet({ kg: 100, reps: 3, rir: 0 }, { reps: 5, rir: 2 }).change).toBe('down');
		expect(nextSet({ kg: 100, reps: 5, rir: 2 }, { reps: 5, rir: 2 }).change).toBe('same');
	});
	it('climbs to the working weight and picks safe attempts', () => {
		const ramp = warmUp(140, 5);
		expect(ramp[0].kg).toBe(20); expect(ramp.at(-1)!.kg).toBeLessThan(140);
		expect(ramp.every((s, i) => !i || s.kg > ramp[i - 1].kg)).toBe(true);
		const meet = attempts(200);
		expect(meet.opener).toBeLessThan(meet.second); expect(meet.second).toBeLessThan(meet.third); expect(meet.opener / 200).toBeCloseTo(0.91, 1);
		expect(dots(600, 90, 'male')!).toBeGreaterThan(370); expect(dots(600, 90, 'male')!).toBeLessThan(400);
	});
	it('forgets an old peak', () => {
		const h = exerciseHistory([log(addDays(TODAY, -200), [{ key: 'bench-press', kg: 150, reps: [5] }]), log(addDays(TODAY, -5), [{ key: 'bench-press', kg: 100, reps: [5] }])], { name: 'Bench press', catalog_key: 'bench-press' });
		expect(currentMax(h, TODAY, (a, b) => Math.round((+parseDateStr(b)! - +parseDateStr(a)!) / 864e5))).toBeLessThan(125);
	});
});

describe('activity', () => {
	it('sets a goal just past the usual and knows the time of day', () => {
		const hours = Array.from({ length: 24 }, (_, h) => h >= 8 && h < 20 ? 500 : 0), days = walk(40, (i) => ({ steps: i ? 6000 : 4500, hours: i ? hours : null }));
		expect(nextStepGoal(days, TODAY, 10000)).toBe(6500);
		const a = summarizeActivity(days, TODAY, 6000, 14);
		expect(a.today).toMatchObject({ steps: 4500, left: 1500, pace: 'ahead' });
		expect(a.streak).toBe(39);
		expect(summarizeActivity(days, TODAY, 6000, 20).today.pace).toBe('behind');
	});
	it('keeps the recorded copy of a walk that was also detected', () => {
		const s = (id: string, from: string, to: string) => ({ id, kind: 'walking', started_at: `${TODAY}T${from}:00Z`, ended_at: `${TODAY}T${to}:00Z`, steps: null, distance_m: null, source: 'x' });
		expect(withoutTwins([s('auto-1', '10:02', '10:28'), s('hc-1', '10:00', '10:30'), s('auto-2', '18:00', '18:20')]).map((x) => x.id)).toEqual(['auto-2', 'hc-1']);
		expect(metresFrom(1000, 180)).toBe(745);
	});
});

describe('recovery', () => {
	it('sees a jump in load and lets it fade', () => {
		const calm = loadSeries(steady, TODAY).at(-1)!, spike = loadSeries([...steady, ...[1, 2, 3, 4].map((d) => log(addDays(TODAY, -d), [{ key: 'back-squat', kg: 100, reps: Array(14).fill(5), rir: 0 }]))], TODAY).at(-1)!;
		expect(calm.ratio).toBeGreaterThan(0.9); expect(calm.ratio).toBeLessThan(1.15);
		expect(spike.ratio).toBeGreaterThan(1.45);
	});
	it('knows which muscles are still tired', () => {
		const now = freshness([log(addDays(TODAY, -1), [{ key: 'back-squat', kg: 100, reps: [5, 5, 5, 5, 5, 5], rir: 0 }])], TODAY), later = freshness([log(addDays(TODAY, -5), [{ key: 'back-squat', kg: 100, reps: [5, 5, 5, 5, 5, 5], rir: 0 }])], TODAY);
		expect(now.find((m) => m.muscle === 10)!.fresh).toBeLessThan(75); expect(later.find((m) => m.muscle === 10)!.fresh).toBeGreaterThan(90);
		expect(now.find((m) => m.muscle === 4)!.fresh).toBe(100);
	});
	it('backs off after a bad night and speaks only with evidence', () => {
		const base = { logs: steady, days: [], athlete: readAthlete({}), today: TODAY, planned: routine.days[1] };
		const good = readiness({ ...base, checkIn: feel({ sleep_hours: 8, energy: 5, stress: 1, soreness: 1 }) }), bad = readiness({ ...base, checkIn: feel({ sleep_hours: 4, energy: 1, stress: 5, soreness: 4 }) });
		expect(good.state).toMatch(/push|normal/); expect(['ease', 'rest']).toContain(bad.state); expect(bad.sets).toBeLessThan(1);
		expect(readiness({ logs: [], days: [], checkIn: null, athlete: readAthlete({}), today: TODAY })).toMatchObject({ certain: false, state: 'normal', parts: [] });
		expect(readiness({ ...base, checkIn: feel({ sleep_hours: 8, energy: 5, pain: { sho: 4 } }) }).state).toBe('ease');
	});
});

describe('forecasts', () => {
	const line = (slope: number, n = 12) => Array.from({ length: n }, (_, i) => ({ date: addDays(TODAY, (i - n + 1) * 7), value: 100 + slope * i }));
	it('ignores one odd day and slows gains down', () => {
		const odd = line(1); odd[5] = { ...odd[5], value: 160 };
		expect(trend(odd)!.slope).toBeCloseTo(1, 1);
		const f = forecast(line(1), TODAY, { value: 116, by: addDays(TODAY, 90) })!;
		expect(f.in[2].likely).toBeLessThan(123); expect(f.in[2].low).toBeLessThan(f.in[2].likely);
		expect(f.target).toMatchObject({ on_time: true });
		expect(forecast(line(1), TODAY, { value: 200, by: null })!.target!.date).toBeNull();
		expect(forecast(line(-0.5), TODAY, { value: 90, by: null })!.target!.date).toBe(addDays(TODAY, 63));
	});
	it('finds a stuck lift and says why', () => {
		const stuck = exerciseHistory(program(10, (w) => [{ key: 'bench-press', kg: 80 + Math.min(w, 3) * 2.5, reps: [5, 5, 5], rir: 0 }]), { name: 'Bench press', catalog_key: 'bench-press' });
		const s = stall(stuck, TODAY, { sets: 4, low: 10, high: 24, muscle: 'Chest', perWeek: 3, sleep: 5.5, sleepGoal: 8, weightPerWeek: null, bodyKg: null, deload: false })!;
		expect(s.weeks).toBeGreaterThanOrEqual(5); expect(s.causes[0].cause).toContain('5.5 hours'); expect(s.causes).toHaveLength(3);
		expect(stall(exerciseHistory(steady, { name: 'Back squat', catalog_key: 'back-squat' }), TODAY)).toBeNull();
		expect(maxPoints(stuck)).toHaveLength(stuck.length);
	});
	it('smooths weigh-ins', () => { const s = smoothWeight([80, 81.5, 79.4, 80.6].map((value, i) => ({ date: addDays(TODAY, i), value }))); expect(Math.abs(s.at(-1)!.value - 80)).toBeLessThan(0.6); });
});

describe('the coach', () => {
	it('finds lifts by name, key or id and adds up a total', () => {
		const c = new Coach(facts({ weights: [{ date: TODAY, value: 90 }] }));
		expect(c.sessionsOf('back squat').length).toBeGreaterThan(20); expect(c.sessionsOf('bench-press').length).toBe(c.sessionsOf('Bench press').length); expect(c.sessionsOf('nothing')).toEqual([]);
		expect(c.total!.total).toBeCloseTo(c.total!.squat + c.total!.bench + c.total!.deadlift, 5); expect(c.total!.dots).toBeGreaterThan(200);
		expect(c.dayOn(TODAY)?.id).toBe('b'); expect(c.dayOn(addDays(TODAY, 1))).toBeNull();
	});
	it('says what matters: the stuck bench, the climbing squat, the untouched muscles', () => {
		const c = new Coach(facts({ goals: { targets: [{ name: 'Back squat', catalog_key: 'back-squat', kg: 180, reps: 1, by: addDays(TODAY, 120) }] } })), ids = c.insights.map((i) => i.id);
		expect(ids).toContain('stall.Bench press'); expect(ids.some((id) => id.startsWith('short.'))).toBe(true); expect(ids.some((id) => id.startsWith('target.'))).toBe(true);
		expect(ids).not.toContain('stall.Back squat');
		expect(c.insights.every((i, n, all) => !n || i.weight <= all[n - 1].weight)).toBe(true);
		for (const i of c.insights) expect(i.title + i.body).not.toMatch(/undefined|NaN|null/);
	});
	it('links sleep to strength only when the numbers carry it', () => {
		const days = (good: (i: number) => boolean) => walk(90, (i) => ({ sleep_minutes: good(i) ? 480 : 330 }));
		const nights = days((i) => i % 3 !== 0), short = new Set(nights.filter((d) => d.sleep_minutes === 330).map((d) => d.day));
		const logs = program(12, () => []).map((l) => log(l.workout_date, [{ key: 'back-squat', kg: short.has(l.workout_date) ? 94 : 100, reps: [5, 5, 5] }]));
		expect(new Coach(facts({ logs, days: nights })).insights.map((i) => i.id)).toContain('driver.sleep');
		expect(new Coach(facts({ days: nights })).drivers.filter((d) => d.sure)).toEqual([]);
	});
	it('is quiet for someone new', () => {
		const c = new Coach(facts({ logs: [], routine: null }));
		expect(c.insights).toEqual([]); expect(c.analysis).toBeNull(); expect(c.total).toBeNull(); expect(planNudges(c, new Date(`${TODAY}T08:00:00`))).toEqual([]);
		for (const name of Object.keys(CHARTS) as ChartName[]) expect(() => chart(c, name)).not.toThrow();
		expect(c.review()).toMatchObject({ sessions: 0, goal: 3 });
	});
	it('reviews a week', () => { const r = new Coach(facts()).review(addDays(TODAY, -7)); expect(r).toMatchObject({ start: '2027-02-22', sessions: 3, goal: 3 }); expect(r.sets).toBe(22); expect(r.records.map((x) => x.name)).toContain('Back squat'); });
	it('draws every chart with finite points', () => {
		const block = buildBlock({ athlete: readAthlete({ goal: 'strength' }), level: 'intermediate', weeks: 8, starts_on: '2027-03-01', routine_id: 'r' });
		const own = steady.map((l) => ({ ...l, effort: 7, enjoyment: 4, template_id: new Date(`${l.workout_date}T12:00:00`).getDay() === 3 ? 'b' : 'a', workout_snapshot: { exercises: l.workout_snapshot!.exercises!.map((e, n) => ({ ...e, sets: e.sets!.map((s, i) => ({ ...s, at: n * 1200 + i * 200 })) })) } })) as unknown as WorkoutHistory[];
		const c = new Coach(facts({ logs: own, block, measures: [{ site: 'waist', points: [{ date: addDays(TODAY, -20), value: 86 }, { date: TODAY, value: 84 }] }], checkIns: walk(20, () => ({})).map((d) => feel({ day: d.day, energy: 4, stress: 2, marks: { motivation: 4, caffeine_mg: 90 } })), goals: { tuning: { start_time: '17:15' } }, days: walk(60, (i) => ({ steps: 5000 + i * 10, sleep_minutes: 450, active_minutes: 20, resting_hr: 55, hrv_ms: 60, night: { from: -30, to: 430, kind: 'guess' }, phone: { screen: 200, pickups: 60, late: 30 } })), weights: [{ date: addDays(TODAY, -8), value: 81 }, { date: TODAY, value: 80 }] }));
		for (const name of Object.keys(CHARTS) as ChartName[]) { const got = chart(c, name)!; expect(got, name).not.toBeNull(); expect(got.series.some((s) => s.points.length), name).toBe(true); for (const s of got.series) for (const p of s.points) expect(Number.isFinite(p.y), `${name} ${s.key} ${p.x}`).toBe(true); }
	});
});

describe('notifications', () => {
	const at = new Date(`${TODAY}T08:30:00`);
	it('learns when someone trains', () => { expect(usualStart(steady.map((l) => new Coach(facts()).startOf(l)))).toBe(17 * 60 + 30); expect(new Coach(facts()).startOf({ ...steady[0], created_at: '2027-01-01T09:00:00' })).toBeNull(); expect(usualStart([600, 610])).toBeNull(); });
	it('respects choices and quiet hours, never stacks', () => {
		const all = Object.fromEntries(['session', 'missed', 'block', 'review', 'streak', 'comeback', 'check_in', 'weigh', 'target'].map((k) => [k, true]));
		const c = new Coach(facts({ goals: { nudges: { on: true, kinds: all, from: '09:00', to: '20:00' }, event: { name: 'Meet', date: addDays(TODAY, 10) } }, block: buildBlock({ athlete: readAthlete({ goal: 'strength' }), level: 'intermediate', weeks: 8, starts_on: '2027-03-08', routine_id: 'r' }) })), plan = planNudges(c, at);
		expect(plan.length).toBeGreaterThan(4);
		for (const n of plan) { expect(n.at > `${TODAY}T08:30`).toBe(true); expect(n.at.slice(11) >= '09:00' && n.at.slice(11) <= '20:00', n.at).toBe(true); expect(n.title + n.body).not.toMatch(/undefined|NaN/); }
		const single = plan.filter((n) => !['session', 'check_in', 'late', 'bedtime'].includes(n.kind)).map((n) => n.at.slice(0, 10)); expect(new Set(single).size).toBe(single.length);
		expect(plan.map((n) => n.kind)).toEqual(expect.arrayContaining(['session', 'check_in', 'block', 'target']));
		expect(planNudges(new Coach(facts({ goals: { nudges: { on: false } } })), at)).toEqual([]);
	});
	it('drops what a logged workout answers', () => {
		const goals = { nudges: { on: true, kinds: { session: true } } }, open = planNudges(new Coach(facts({ goals })), at), done = planNudges(new Coach(facts({ goals, logs: [...steady, log(TODAY, [{ key: 'deadlift', kg: 170, reps: [5] }])] })), at);
		expect(open.some((n) => n.kind === 'session' && n.at.startsWith(TODAY))).toBe(true); expect(done.some((n) => n.at.startsWith(TODAY) && n.kind === 'session')).toBe(false);
	});
});

it('keeps step history unique and suppresses pace before usual activity starts', () => {
	const days = walk(8, () => ({ steps:6000, hours:Array(24).fill(250) }));
	const result = summarizeActivity([...days, days[0], {...days[0], day:'2099-12-31', steps:50000}], TODAY, 0, 0);
	expect(result.days).toBe(8);
	expect(result.today).toMatchObject({goal:8000,pace:null});
	expect(result.streak).toBe(0);
	expect(result.best?.steps).toBe(6000);
});
