import { describe, expect, it } from 'vitest';
import type { WorkoutHistory } from '$lib/db';
import { addDays, daysBetween, parseDateStr } from '$lib/dates';
import { resolve } from '$lib/catalog/engine';
import type { ActivityDay } from './activity';
import { lateText, type Plan } from './agenda';
import { packAthlete, readAthlete } from './athlete';
import { Coach, type Facts } from './coach';
import { punctuality } from './discipline';
import { comeback } from './forecast';
import { fitCurve, judgeEffort, spearman } from './learn';
import { planNudges } from './nudges';
import type { CheckIn } from './recovery';
import { newLift, type Routine } from './routine';
import { growthAt, nextSetAdds } from './science';
import { regularity } from './sleep';
import { standingOf } from './standing';
import { maxFrom, shareFor } from './strength';
import { DEFAULTS, KNOBS, packTuning, PRESETS, readTuning } from './tuning';

const TODAY = '2027-03-03'; // A Wednesday.
const day = (n: number) => addDays(TODAY, n);
type Row = { key: string; kg: number; reps: number[]; rir?: number | null; kind?: string };
const log = (date: string, extra: Record<string, unknown> = {}, rows: Row[] = [{ key: 'back-squat', kg: 100, reps: [5, 5, 5] }]) => ({
	user_id: 'u', workout_date: date, template_id: 'a', template_name_snapshot: 'Day', workout_status: 0, is_skipped: false, duration_seconds: 3600, is_perfect_day: false, performance_snapshot: {}, created_at: `${date}T18:00:00`, started_minute: 18 * 60,
	workout_snapshot: { exercises: rows.map((r) => ({ exercise_id: r.key, name: r.key.replace(/-/g, ' '), catalog_key: r.key, exercise_type: 'reps', target_sets: r.reps.length, target_reps: r.reps[0], weight_before: r.kg, sets: r.reps.map((reps, i) => ({ set_number: i + 1, reps_completed: reps, seconds_completed: null, weight: r.kg, rir: r.rir ?? null, set_kind: r.kind ?? 'work', is_pr: false })) })) }, ...extra
} as unknown as WorkoutHistory);
const routine: Routine = { id: 'r', name: 'Mine', weekly: true, anchor: null, slots: [null, 'a', null, 'b', null, 'a', null], days: ['a', 'b'].map((id) => ({ id, name: `Day ${id}`, lifts: [newLift(resolve('back-squat')!, { id: 'back-squat', name: 'back squat', sets: 3, reps: 5, kg: 100 })] })) };
const plan = (change: Partial<Plan>): Plan => ({ id: 'p', routine_id: null, days: null, cycle_slots: null, on_date: null, main: false, replaces: null, template_id: null, activity: null, name: null, start_minute: null, minutes: null, distance_m: null, grace_minutes: null, off: false, note: null, starts_on: null, ends_on: null, created_at: '2026-01-01T00:00:00', ...change });
const say = (date: string, change: Partial<CheckIn> = {}): CheckIn => ({ day: date, sleep_hours: null, sleep_quality: null, energy: null, stress: null, soreness: null, sore: {}, pain: {}, note: null, tags: [], bed: null, wake: null, ...change });
const act = (n: number, change: Partial<ActivityDay>): ActivityDay => ({ day: day(n), steps: null, distance_m: null, floors: null, active_minutes: null, vigorous_minutes: null, sleep_minutes: null, resting_hr: null, hrv_ms: null, hours: null, ...change });
const coach = (change: Partial<Facts> & { goals?: Record<string, unknown>; tuning?: Record<string, unknown> } = {}) => {
	const { goals, tuning, ...rest } = change;
	return new Coach({ today: TODAY, logs: [], athlete: readAthlete({ ...goals, tuning }), age: 30, sex: 'male', weekStart: 1, weeklyGoal: 3, gym: [], routine, block: null, days: [], sessions: [], checkIns: [], weights: [], plans: [], heightCm: 180, now: 12 * 60, alarm: null, dayOf: (t) => t.slice(0, 10), minuteOf: (t) => Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16)), load: (kg) => `${kg} kg`, ...rest });
};
/** Every Monday, Wednesday and Friday of the last weeks. */
const dates = (weeks: number) => Array.from({ length: weeks * 7 }, (_, i) => day(i - weeks * 7)).filter((d) => [1, 3, 5].includes(parseDateStr(d)!.getDay()));
const kept = (weeks: number, extra: (date: string, i: number) => Record<string, unknown> | null = () => ({})) => dates(weeks).flatMap((d, i) => { const more = extra(d, i); return more ? [log(d, { template_id: parseDateStr(d)!.getDay() === 3 ? 'b' : 'a', ...more })] : []; });

describe('settings', () => {
	it('falls back per setting and saves only what differs', () => {
		const got = readTuning({ grace: 25, late_limit: 'x', habits: ['steps', 'nonsense'], readiness: 'adapt', start_time: '25:00', rest_below: 60, ease_below: 50, unknown: 1 });
		expect(got).toMatchObject({ grace: 25, late_limit: DEFAULTS.late_limit, habits: ['steps'], readiness: 'adapt', start_time: null, ease_below: 50, rest_below: 50 });
		expect(packTuning(readTuning({}))).toEqual({}); expect(packTuning({ grace: 25, early: DEFAULTS.early })).toEqual({ grace: 25 });
		for (const preset of Object.values(PRESETS)) expect(readTuning(preset.set)).toMatchObject(preset.set);
		for (const [key, knob] of Object.entries(KNOBS)) expect(readTuning({ [key]: knob.usual })[key as keyof typeof DEFAULTS]).toEqual(knob.usual);
		const athlete = readAthlete({ goal: 'strength', tuning: { grace: 25 } }); expect(readAthlete(packAthlete(athlete))).toEqual(athlete);
	});
});

describe('the agenda', () => {
	const morning = plan({ id: 'run', days: [1, 3, 5], activity: 'run', start_minute: 7 * 60, minutes: 30 });
	it('puts several sessions into one day, by time', () => {
		const c = coach({ plans: [plan({ id: 'main', main: true, days: [3], start_minute: 18 * 60 }), morning], logs: kept(4) }), items = c.agenda.on(TODAY).items;
		expect(items.map((i) => [i.planned!.name, i.state, i.late])).toEqual([['Run', 'late', 300], ['Day b', 'due', -360]]);
		expect(lateText(items[0])).toBe('5 h late'); expect(lateText(items[1])).toBe('in 6 h');
		expect(c.agenda.next()!.planned!.name).toBe('Run');
	});
	it('matches a morning run and an evening workout to their own plans', () => {
		const run = { id: 's1', kind: 'run', started_at: `${TODAY}T07:20:00`, ended_at: `${TODAY}T07:50:00`, steps: 4000, distance_m: 5000, source: 'phone' };
		const c = coach({ now: 20 * 60, sessions: [run], plans: [plan({ id: 'main', main: true, days: [3], start_minute: 18 * 60 }), morning], logs: [...kept(4), log(TODAY, { template_id: 'b', started_minute: 17 * 60 + 58, session_no: 2 })] }), items = c.agenda.on(TODAY).items;
		expect(items.map((i) => [i.state, i.punctual, i.late])).toEqual([['done', 'late', 20], ['done', 'on_time', -2]]);
	});
	it('only holds a chosen time against someone', () => {
		const c = coach({ now: 23 * 60, logs: kept(6) }), [item] = c.agenda.on(TODAY).items;
		expect(item).toMatchObject({ state: 'due', late: null, planned: { start: 18 * 60, timed: 'usual' } });
		expect(coach({ now: 23 * 60, logs: kept(6), tuning: { start_time: '18:00' } }).agenda.on(TODAY).items[0]).toMatchObject({ state: 'late', late: 300 });
	});
	it('counts a session caught up, a pause, a sick day and a day called off', () => {
		const missed = day(-5), logs = kept(4, (d) => d === missed ? null : {}); // Friday
		expect(coach({ logs }).agenda.on(missed).items[0].state).toBe('missed');
		expect(coach({ logs: [...logs, log(day(-4))] }).agenda.on(missed).items[0]).toMatchObject({ state: 'moved', moved_to: day(-4) });
		expect(coach({ logs, goals: { pauses: [{ from: day(-6), to: day(-4), why: 'Trip' }] } }).agenda.on(missed)).toMatchObject({ paused: 'Trip', items: [{ state: 'excused' }] });
		expect(coach({ logs, checkIns: [say(missed, { tags: ['ill'] })] }).agenda.on(missed).items[0].state).toBe('excused');
		expect(coach({ logs, plans: [plan({ main: true, on_date: missed, off: true })] }).agenda.on(missed).items).toEqual([]);
	});
	it('starts counting with the first workout of the routine', () => { const c = coach({ logs: kept(1) }); expect(c.agenda.range(day(-40), day(-1)).flatMap((d) => d.items).some((i) => i.state === 'missed')).toBe(false); });
	it('knows that half past midnight is still that evening', () => { const c = coach({ now: 60, plans: [plan({ main: true, days: [1], start_minute: 23 * 60 })], logs: [...kept(3, (d) => d === day(-2) ? null : {}), log(day(-2), { started_minute: 20 })] }); expect(c.agenda.on(day(-2)).items[0]).toMatchObject({ late: 80, punctual: 'late' }); });
});

describe('discipline', () => {
	const timed = { tuning: { start_time: '18:00', habits: [] } };
	it('is full marks for doing it all on time and says nothing too early', () => {
		const c = coach({ logs: kept(6), ...timed });
		expect(c.discipline).toMatchObject({ score: 100, level: 'Excellent', needs: 0 }); expect(c.discipline!.streak).toBe(18);
		expect(coach({ logs: kept(6).slice(-1), ...timed }).discipline).toMatchObject({ score: null, needs: 2 });
		expect(coach({ logs: kept(6), tuning: { discipline: false } }).discipline).toBeNull();
	});
	it('drops for a missed session more than for a late one, and forgives what it should', () => {
		const full = coach({ logs: kept(6), ...timed }).discipline!.score!, late = coach({ logs: kept(6, (d) => ({ started_minute: d === day(-5) ? 19 * 60 : 18 * 60 })), ...timed }).discipline!, missed = coach({ logs: kept(6, (d) => d === day(-5) ? null : {}), ...timed }).discipline!;
		expect(late.score!).toBeLessThan(full); expect(missed.score!).toBeLessThan(late.score!);
		expect(late.sessions).toMatchObject({ late: 1, average_late: 60 }); expect(missed.costs[0]).toMatchObject({ date: day(-5), why: 'Missed' });
		expect(coach({ logs: kept(6, (d) => d === day(-5) ? null : {}), checkIns: [say(day(-5), { tags: ['ill'] })], ...timed }).discipline!.score).toBe(100);
		expect(missed.next!.points).toBeGreaterThan(0);
	});
	it('grades lateness between grace and limit', () => { expect(punctuality(10, 10, 120)).toBe(1); expect(punctuality(65, 10, 120)).toBeCloseTo(0.5); expect(punctuality(300, 10, 120)).toBe(0); expect(punctuality(-60, 10, 120)).toBe(1); });
	it('shows in insights and in a reminder for a late start', () => {
		const c = coach({ logs: kept(6), now: 19 * 60, goals: { nudges: { on: true, kinds: { late: true, session: true }, from: '09:00', to: '17:00' } }, ...timed });
		expect(c.insights.map((i) => i.id)).toContain('late');
		expect(planNudges(c, new Date(`${TODAY}T08:00:00`)).filter((n) => n.at.startsWith(TODAY)).map((n) => [n.kind, n.at.slice(11)])).toEqual([['session', '17:15'], ['late', '18:20']]);
	});
});

describe('sleep', () => {
	const night = (n: number, from: number, to: number, kind: 'guess' | 'measured' = 'guess') => act(n, { night: { from, to, kind, sure: 0.7 } });
	it('prefers what was typed, corrects guesses by it and sums up what is owed', () => {
		const days = Array.from({ length: 14 }, (_, i) => night(-i, -30, 390)), told = [0, 1, 2, 3, 4, 5].map((i) => say(day(-i), { sleep_hours: 6 })), c = coach({ days, checkIns: told });
		expect(c.nights.at(-1)).toMatchObject({ kind: 'typed', minutes: 360, from: -30 }); expect(c.nights[0].minutes).toBeLessThan(420); expect(c.nights[0].kind).toBe('guess');
		expect(c.sleep.debt).toBeGreaterThan(300); expect(c.sleep).toMatchObject({ bedtime: -30, wake: 390, regular: 100 }); expect(c.sleep.tonight!.bed).toBeLessThan(-30);
		expect(coach({ days, tuning: { sleep_phone: false } }).nights).toEqual([]);
	});
	it('sees shifting nights', () => { const c = coach({ days: Array.from({ length: 10 }, (_, i) => night(-i, i % 2 ? -60 : 180, i % 2 ? 420 : 660)) }); expect(regularity(c.nights)!).toBeLessThan(60); });
	it('counts back from an alarm', () => { const c = coach({ days: Array.from({ length: 8 }, (_, i) => night(-i, -30, 450)), alarm: 6 * 60 }); expect(c.sleep.tonight).toMatchObject({ why: 'Counted back from your alarm.', minutes: 480 }); expect(c.sleep.tonight!.bed).toBe(-135); });
});

describe('learning from the log', () => {
	it('finds a person’s own rep curve', () => {
		const logs = Array.from({ length: 24 }, (_, i) => { const reps = i % 2 ? 10 : 3; return log(day(-72 + i * 3), {}, [{ key: 'bench-press', kg: Math.round(100 * shareFor(reps, 0, 45) * 10) / 10, reps: [reps], rir: 0, kind: 'failure' }]); }), own = fitCurve(coach({ logs }).histories[0])!;
		expect(own.k).toBeGreaterThan(33); expect(own.k).toBeLessThanOrEqual(46);
		expect(fitCurve(coach({ logs: logs.slice(0, 3) }).histories[0])).toBeNull();
	});
	it('ranks without being fooled by one odd value', () => { expect(spearman([1, 2, 3, 4, 5], [1, 2, 3, 4, 500])).toBeCloseTo(1); expect(spearman([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1); expect(judgeEffort([])).toBeNull(); });
	it('knows diminishing returns', () => { expect(growthAt(20)).toBeGreaterThan(growthAt(10)); expect(nextSetAdds(20)).toBeLessThan(nextSetAdds(6)); expect(maxFrom(100, 5, 0)).toBeCloseTo(116.7, 0); });
	it('eases in after a break', () => {
		expect(comeback([day(-3), day(-5)], TODAY)).toBeNull();
		const back = comeback([day(-42)], TODAY)!; expect(back).toMatchObject({ days_off: 42, week: 1, weeks: 3 }); expect(back.load).toBeLessThan(0.95); expect(back.sets).toBeLessThan(back.load);
		expect(comeback([day(-50), day(-8), day(-1)], TODAY)!.week).toBe(2);
		const c = coach({ logs: [log(day(-42))] }); expect(c.ease(routine.days[0].lifts[0]).lift).toMatchObject({ sets: 2 }); expect(c.ease(routine.days[0].lifts[0]).lift.kg!).toBeLessThan(100);
	});
	it('places a lift among people of the same size', () => { const s = standingOf('squat', 180, 80, 'male', 25)!, more = standingOf('squat', 220, 80, 'male', 25)!; expect(s.percentile).toBeGreaterThan(5); expect(more.percentile).toBeGreaterThan(s.percentile); expect(standingOf('squat', 0, 80, 'male', 25)).toBeNull(); expect(standingOf('squat', 180, 80, null, 25)).toBeNull(); });
});

describe('looking back', () => {
	const logs = kept(12, (_, i) => ({ workout_snapshot: log(TODAY, {}, [{ key: 'back-squat', kg: 80 + i, reps: [5, 5, 5], rir: 2 }]).workout_snapshot, duration_seconds: i === 30 ? 6 * 3600 : 3600 }));
	const c = coach({ logs });
	it('knows a lift inside out', () => {
		const p = c.profile('back squat')!; expect(p).toMatchObject({ sessions: 36, sets: 108, rest_days: 2 }); expect(p.records[0]).toMatchObject({ reps: 5, kg: 115 }); expect(p.records[0].expected).toBeGreaterThan(115); expect(p.muscles[0].share).toBe(1); expect(p.time_of_day).toEqual([{ part: 'Evening', sessions: 36, form: null }].map((t) => ({ ...t, form: p.time_of_day[0].form })));
		expect(c.profile('nothing')).toBeNull();
	});
	it('compares two stretches and a year', () => {
		const diff = c.compare(day(-28), day(-1)); expect(diff.before.from).toBe(day(-56)); expect(diff.lifts[0].change).toBeGreaterThan(0.05); expect(diff.changes.map((x) => x.key)).toContain('sets');
		const year = c.year(2027); expect(year.period.sessions).toBe(logs.filter((l) => l.workout_date >= '2027').length); expect(year.lines[0]).not.toMatch(/undefined|NaN/); expect(c.year(2020)).toMatchObject({ best_month: null, lines: [] });
		expect(c.habits).toMatchObject({ usual_start: 1080, usual_minutes: 60, two_a_day: 0, longest_gap: 3 });
	});
	it('names what is missing in the data, most important first', () => {
		const ids = c.audit.gaps.map((g) => g.id); expect(ids).toEqual(expect.arrayContaining(['data.long', 'data.start', 'data.sleep', 'data.weight', 'muscle.none']));
		expect(c.audit.gaps.every((g, i, all) => !i || g.weight <= all[i - 1].weight)).toBe(true); for (const g of c.audit.gaps) expect(g.title + g.why + g.fix).not.toMatch(/undefined|NaN|null/);
		expect(c.audit.coverage).toBeGreaterThan(15); expect(coach().audit.gaps.filter((g) => g.level === 'fix')).toEqual([]);
	});
	it('sees a mistyped load and a last exercise nobody does', () => {
		const rows = (i: number): Row[] => [{ key: 'back-squat', kg: i === 20 ? 1000 : 100, reps: [5, 5, 5] }, { key: 'bench-press', kg: 80, reps: [5, 5] }, { key: 'curl', kg: 15, reps: [10] }, { key: 'lateral-raise', kg: 8, reps: i % 2 ? [0] : [12] }];
		const ids = coach({ logs: kept(10, (_, i) => ({ workout_snapshot: log(TODAY, {}, rows(i)).workout_snapshot })) }).audit.gaps.map((g) => g.id); expect(ids).toContain('data.odd'); expect(ids).toContain('plan.tail');
	});
	it('counts days right', () => expect(daysBetween(day(-7), TODAY)).toBe(7));
});

describe('multiple sessions and competing plans', () => {
	const run = { id: 'watch1', kind: 'run', started_at: TODAY + 'T18:04:00', ended_at: TODAY + 'T18:34:00', steps: 4000, distance_m: 5000, source: 'watch' };
	it('gives the evening plan the evening run and ignores duplicate imports', () => {
		const c = coach({ routine: null, plans: [420, 1080].map((start_minute) => plan({ id: String(start_minute), start_minute, activity: 'run', on_date: TODAY })),
			sessions: [run, run, { ...run, id: 'lift-echo' }, { ...run, id: 'bad', ended_at: run.started_at }] });
		expect(c.agenda.on(TODAY).items.map((i) => i.state)).toEqual(['late', 'done']);
		expect(c.period(TODAY, TODAY)).toMatchObject({ cardio_minutes: 30, distance_m: 5000 });
	});
	it('matches repeated templates by start time, unless explicitly linked', () => {
		const plans = [420, 1080].map((start_minute) => plan({ id: String(start_minute), start_minute, template_id: 'a', on_date: TODAY }));
		const states = (plan_id: string | null) => coach({ routine: null, plans, logs: [log(TODAY, { plan_id })] }).agenda.on(TODAY).items.map((i) => i.state);
		expect(states(null)).toEqual(['late', 'done']);
		expect(states('420')).toEqual(['done', 'due']);
	});
	it('allocates makeup credit once, oldest eligible first, regardless of report order', () => {
		const plans = [-2, -1].map((n) => plan({ id: String(n), on_date: day(n), template_id: 'a' }));
		for (const first of [-1, -2]) {
			const c = coach({ routine: null, plans, logs: [log(TODAY)] });
			c.agenda.on(day(first));
			expect(c.agenda.range(day(-2), day(-1)).map((d) => d.items[0].state)).toEqual(['moved', 'missed']);
		}
	});
});

it('uses elapsed sleep across a clock change and ignores invalid durations', () => {
	const night = { from: -60, to: 420, kind: 'guess' as const };
	const c = coach({ days: [act(0, { night, sleep_minutes: 420 }), act(-1, { night, sleep_minutes: NaN })] });
	expect(c.nights).toMatchObject([{ minutes: 420, from: -60, to: 420 }]);
});
