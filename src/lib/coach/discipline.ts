/**
 * Discipline: doing what you said you would, when you said you would. Not strength, not volume, not talent.
 * Four parts, each from 0 to 100: showing up, starting on time, finishing the plan, and daily habits.
 * Recent days count more. A pause, an illness or a plan-free day never costs anything.
 */
import { addDays, daysBetween } from '$lib/dates';
import type { ActivityDay } from './activity';
import { Agenda, lateText, type Item } from './agenda';
import type { Athlete } from './athlete';
import type { CheckIn } from './recovery';
import { nightsOf, summarizeSleep, type Night } from './sleep';

export const DISCIPLINE = { show: 'Showing up', time: 'On time', finish: 'Finishing the plan', habits: 'Daily habits' } as const;
export type DisciplinePart = keyof typeof DISCIPLINE;
/** One thing that counted: a session, a finished plan, a night. `value` is 0 to 1. */
export type Unit = { part: DisciplinePart; date: string; value: number; what: string; why: string };
export type DisciplineInput = { agenda: Agenda; athlete: Athlete; days: ActivityDay[]; checkIns: CheckIn[]; weighed: string[]; today: string; nights?: Night[] };
const HABITS: Record<string, string> = { steps: 'Steps', sleep: 'Sleep', bedtime: 'Bedtime', check_in: 'Check-in', weigh: 'Weigh-in' };
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** Whether a day excuses a missed session: a tag such as "ill", real pain, or a check-in that says there was nothing left. */
export function excusedOn(checkIns: CheckIn[], athlete: Athlete): (date: string) => boolean {
	const by = new Map(checkIns.map((c) => [c.day, c])), { excuses, excuse_drained } = athlete.tuning;
	return (date) => {
		const c = by.get(date); if (!c) return false;
		const felt = [c.energy, c.stress && 6 - c.stress, c.soreness && 6 - c.soreness].filter((n): n is number => !!n);
		return c.tags.some((tag) => (excuses as string[]).includes(tag)) || (excuse_drained && (Object.values(c.pain).some((n) => n >= 4) || (felt.length > 0 && felt.reduce((a, b) => a + b, 0) / felt.length <= 1.7)));
	};
}
/** What starting this late is worth. */
export const punctuality = (late: number, grace: number, limit: number) => late <= grace ? 1 : clamp(1 - (late - grace) / Math.max(1, limit - grace));

export function unitsOf(input: DisciplineInput, from: string, to = input.today): Unit[] {
	const { agenda, athlete, days, checkIns, weighed, today } = input, { tuning } = athlete, out: Unit[] = [], excused = excusedOn(checkIns, athlete);
	const nights = input.nights ?? nightsOf(days, checkIns, athlete), night = new Map(nights.map((n) => [n.day, n])), day = new Map(days.map((d) => [d.day, d])), said = new Set(checkIns.map((c) => c.day));
	const usual = summarizeSleep(nights, athlete, today).bedtime, need = athlete.sleep_goal * 60, on = (habit: string) => (tuning.habits as string[]).includes(habit);
	const first = (list: string[]) => list.reduce((min, d) => d < min ? d : min, '9999'), firstSaid = first([...said]), firstWeighed = first(weighed);
	for (const { date, paused, items } of agenda.range(from, to)) {
		if (paused) continue;
		for (const { state, planned, done, late, moved_to } of items) {
			if (!planned) continue;
			const what = planned.name;
			if (state === 'missed' || state === 'skipped') { out.push({ part: 'show', date, value: 0, what, why: state === 'missed' ? 'Missed' : 'Skipped' }); continue; }
			if (state === 'moved') { out.push({ part: 'show', date, value: tuning.makeup_credit / 100, what, why: `Caught up on ${moved_to}` }); if (done?.share != null) out.push({ part: 'finish', date, value: clamp(done.share), what, why: `${Math.round(done.share * 100)}% of the plan done` }); continue; }
			if (state !== 'done' && state !== 'active') continue;
			out.push({ part: 'show', date, value: 1, what, why: 'Done' });
			if (late != null) out.push({ part: 'time', date, value: punctuality(late, planned.grace, tuning.late_limit), what, why: lateText({ late, state, punctual: late > planned.grace ? 'late' : late < -tuning.early ? 'early' : 'on_time' }) ?? 'On time' });
			if (state === 'done' && done?.share != null) out.push({ part: 'finish', date, value: clamp(done.share), what, why: done.share >= 0.995 ? 'Everything done' : `${Math.round(done.share * 100)}% of the plan done` });
		}
		// Today's habits are still being kept.
		if (excused(date) || date === today) continue;
		const add = (habit: string, value: number, why: string) => out.push({ part: 'habits', date, value: clamp(value), what: HABITS[habit], why });
		const steps = day.get(date)?.steps, slept = night.get(date);
		if (on('steps') && steps != null) add('steps', steps / athlete.step_goal, `${steps.toLocaleString('en')} of ${athlete.step_goal.toLocaleString('en')} steps`);
		if (on('sleep') && slept) add('sleep', 1 - Math.max(0, need - 30 - slept.minutes) / 150, `${Math.floor(slept.minutes / 60)} h ${slept.minutes % 60} min`);
		if (on('bedtime') && slept?.from != null && usual != null) { const off = Math.abs(slept.from - usual); add('bedtime', punctuality(off, tuning.bedtime_slack, tuning.bedtime_slack + 90), off <= tuning.bedtime_slack ? 'At the usual time' : `${off} min off the usual time`); }
		if (on('check_in') && date > firstSaid) add('check_in', said.has(date) ? 1 : 0, said.has(date) ? 'Done' : 'Left out');
		if (on('weigh') && date > firstWeighed && daysBetween(firstWeighed, date) % 7 === 0) { const ok = weighed.some((d) => d <= date && d > addDays(date, -7)); add('weigh', ok ? 1 : 0, ok ? 'Done this week' : 'Not this week'); }
	}
	return out;
}

export type DisciplineResult = {
	score: number | null; level: string | null; parts: { key: DisciplinePart; label: string; score: number | null; weight: number; count: number }[];
	/** Sessions that still have to happen before there is a score. */
	needs: number;
};
const LEVELS: [number, string][] = [[90, 'Excellent'], [75, 'Strong'], [60, 'Fair'], [40, 'Slipping'], [0, 'Low']];
export const levelName = (score: number) => LEVELS.find(([from]) => score >= from)![1];
const weightsOf = (athlete: Athlete): Record<DisciplinePart, number> => ({ show: athlete.tuning.w_show, time: athlete.tuning.w_time, finish: athlete.tuning.w_finish, habits: athlete.tuning.w_habits });
const NEEDED = 3;
/** The score as it stood on a day. */
export function scoreOn(units: Unit[], athlete: Athlete, date: string): DisciplineResult {
	const memory = athlete.tuning.memory, from = addDays(date, -Math.ceil(memory * 4)), weights = weightsOf(athlete);
	const own = units.filter((u) => u.date <= date && u.date > from), shown = own.filter((u) => u.part === 'show').length;
	const parts = (Object.keys(DISCIPLINE) as DisciplinePart[]).map((key) => {
		const list = own.filter((u) => u.part === key); let sum = 0, all = 0;
		for (const u of list) { const w = 0.5 ** (daysBetween(u.date, date) / memory); sum += u.value * w; all += w; }
		return { key, label: DISCIPLINE[key], score: all ? Math.round(100 * sum / all) : null, weight: weights[key], count: list.length, exact: all ? 100 * sum / all : 0 };
	});
	const used = parts.filter((p) => p.score != null && p.weight > 0), weight = used.reduce((sum, p) => sum + p.weight, 0);
	const score = shown >= NEEDED && weight ? Math.round(used.reduce((sum, p) => sum + p.exact * p.weight, 0) / weight) : null;
	return { score, level: score == null ? null : levelName(score), parts: parts.map(({ exact: _, ...p }) => p), needs: Math.max(0, NEEDED - shown) };
}

export type Discipline = DisciplineResult & {
	/** Change against four weeks ago, in points. */
	change: number | null; streak: number; best_streak: number; on_time_streak: number;
	sessions: { planned: number; done: number; on_time: number; late: number; average_late: number | null; missed: number; moved: number; excused: number };
	/** What cost the most in the last two weeks, and what today can still bring. */
	costs: { date: string; what: string; why: string; points: number }[]; next: { text: string; points: number } | null;
	today: { score: number | null; items: Item[] };
};
export function discipline(input: DisciplineInput): Discipline {
	const { agenda, athlete, today } = input, back = addDays(today, -Math.max(56, athlete.tuning.memory * 4 + 28)), units = unitsOf(input, back), now = scoreOn(units, athlete, today), before = scoreOn(units, athlete, addDays(today, -28));
	const month = agenda.range(addDays(today, -27), today).flatMap((d) => d.items).filter((i) => i.planned), long = agenda.range(addDays(today, -365) > agenda.since ? addDays(today, -365) : agenda.since, today).flatMap((d) => d.items).filter((i) => i.planned);
	const kept = (i: Item) => i.state === 'done' || i.state === 'active' || i.state === 'moved', settled = (i: Item) => kept(i) || i.state === 'missed' || i.state === 'skipped';
	const run = (list: Item[], good: (i: Item) => boolean) => { let best = 0, open = 0; for (const i of list) { open = good(i) ? open + 1 : 0; best = Math.max(best, open); } return { best, open }; };
	const kepts = run(long.filter(settled), kept), timely = run(long.filter((i) => i.punctual), (i) => i.punctual !== 'late'), lates = month.filter((i) => i.punctual === 'late');
	const weights = weightsOf(athlete), total = now.parts.filter((p) => p.score != null && p.weight > 0).reduce((sum, p) => sum + p.weight, 0), memory = athlete.tuning.memory;
	const mass = (part: DisciplinePart) => units.filter((u) => u.part === part && u.date > addDays(today, -memory * 4)).reduce((sum, u) => sum + 0.5 ** (daysBetween(u.date, today) / memory), 0);
	const costs = total ? units.filter((u) => u.date > addDays(today, -14) && u.value < 0.95).map((u) => ({ date: u.date, what: u.what, why: u.why, points: Math.round(10 * 100 * (1 - u.value) * 0.5 ** (daysBetween(u.date, today) / memory) / mass(u.part) * weights[u.part] / total) / 10 })).filter((c) => c.points >= 0.3).sort((a, b) => b.points - a.points).slice(0, 5) : [];
	const day = agenda.on(today), open = day.paused ? undefined : day.items.find((i) => i.state === 'late' || i.state === 'due');
	let next: Discipline['next'] = null;
	if (open && now.score != null) {
		const late = open.state === 'late', add: Unit[] = [{ part: 'show', date: today, value: 1, what: '', why: '' }, { part: 'finish', date: today, value: 1, what: '', why: '' }];
		if (open.planned!.timed === 'set') add.push({ part: 'time', date: today, value: punctuality(late ? open.late! : 0, open.planned!.grace, athlete.tuning.late_limit), what: '', why: '' });
		const best = scoreOn([...units, ...add], athlete, today).score!, worst = scoreOn([...units, { part: 'show', date: today, value: 0, what: '', why: '' }], athlete, today).score!;
		next = { text: late ? `${open.planned!.name} still counts. Starting now beats not starting.` : `Finish ${open.planned!.name}${open.planned!.timed === 'set' ? ' on time' : ''}.`, points: best - worst };
	}
	const own = units.filter((u) => u.date === today), daily = scoreOn(own, athlete, today).parts.filter((p) => p.score != null && p.weight > 0), dw = daily.reduce((sum, p) => sum + p.weight, 0);
	return {
		...now, change: now.score != null && before.score != null ? now.score - before.score : null, streak: kepts.open, best_streak: kepts.best, on_time_streak: timely.open,
		sessions: {
			planned: month.filter((i) => settled(i) || i.state === 'excused').length, done: month.filter((i) => i.state === 'done').length, on_time: month.filter((i) => i.punctual === 'on_time' || i.punctual === 'early').length, late: lates.length,
			average_late: lates.length ? Math.round(lates.reduce((sum, i) => sum + i.late!, 0) / lates.length) : null, missed: month.filter((i) => i.state === 'missed' || i.state === 'skipped').length, moved: month.filter((i) => i.state === 'moved').length, excused: month.filter((i) => i.state === 'excused').length
		},
		costs, next, today: { score: dw ? Math.round(daily.reduce((sum, p) => sum + p.score! * p.weight, 0) / dw) : null, items: day.items }
	};
}
/** One score per day, for a chart. */
export function disciplineSeries(input: DisciplineInput, from: string): { date: string; score: number }[] {
	const units = unitsOf(input, addDays(from, -input.athlete.tuning.memory * 4)), out: { date: string; score: number }[] = [];
	for (let date = from; date <= input.today; date = addDays(date, 1)) { const { score } = scoreOn(units, input.athlete, date); if (score != null) out.push({ date, score }); }
	return out;
}
