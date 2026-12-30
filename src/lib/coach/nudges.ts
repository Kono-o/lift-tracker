import { nextLog } from './weigh';
/** Which notifications to schedule for the next two weeks. Replanned whenever something changes, so a logged workout silences what it answers. */
import { addDays, daysBetween, toDateStr } from '$lib/dates';
import { isFinished, weekStartOf } from '$lib/training/analytics';
import { activityName, usualStart } from './agenda';
import type { NudgeKind } from './athlete';
import { PHASES, weekAt } from './block';
import type { Coach } from './coach';

export type Nudge = { kind: NudgeKind; /** Local time, YYYY-MM-DDTHH:MM. */ at: string; title: string; body: string };
const pad = (n: number) => String(n).padStart(2, '0');
const clock = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(Math.round(minutes) % 60)}`;
const minutesIn = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** When someone usually starts, in minutes after midnight. */
const usualOf = (coach: Coach, fallback = 18 * 60) => usualStart(coach.facts.logs.filter(isFinished).slice(-40).map((log) => coach.startOf(log))) ?? fallback;

/** Most important first when two want the same day. */
const RANK: NudgeKind[] = ['late', 'bedtime', 'target', 'block', 'comeback', 'streak', 'missed', 'review', 'weigh', 'metric', 'session', 'check_in'];
export function planNudges(coach: Coach, now: Date = new Date(), days = 14): Nudge[] {
	const { athlete, logs, today, weekStart, weeklyGoal, block, weights } = coach.facts, { nudges, tuning } = athlete;
	if (!nudges.on) return [];
	const from = minutesIn(nudges.from), to = minutesIn(nudges.to), start = coach.agenda.plannedOn(today).find((p) => p.start != null)?.start ?? usualOf(coach), out: Nudge[] = [];
	const add = (kind: NudgeKind, date: string, minutes: number, title: string, body: string) => {
		// Someone who chose a time early or late wants to hear about it then, quiet hours or not.
		const own = kind === 'session' || kind === 'late' || kind === 'bedtime', at = `${date}T${clock(own ? Math.max(0, Math.min(1439, minutes)) : from < to ? Math.max(from, Math.min(to, minutes)) : minutes)}`;
		if (nudges.kinds[kind] && at > `${toDateStr(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}` && date <= addDays(today, days)) out.push({ kind, at, title, body });
	};
	const done = logs.filter((log) => isFinished(log) && log.workout_date <= today), last = done.at(-1)?.workout_date;
	const active = !!last && daysBetween(last, today) <= 21;
	for (let i = 0; i <= days; i++) {
		const date = addDays(today, i), day = coach.agenda.on(date), open = day.paused ? [] : day.items.filter((x) => x.planned && !x.done && (x.state === 'due' || x.state === 'late' || x.state === 'ahead'));
		for (const { planned } of open) {
			const { name, day: plan, activity, timed, minutes, distance_m } = planned!, at = planned!.start ?? start, names = plan?.lifts.slice(0, 3).map((l) => l.name).join(', ');
			const what = names ? `${names}${plan!.lifts.length > 3 ? ` and ${plan!.lifts.length - 3} more` : ''}` : [activity && activityName(activity) !== name ? activityName(activity) : '', distance_m ? `${Math.round(distance_m / 100) / 10} km` : '', minutes ? `${minutes} minutes` : ''].filter(Boolean).join(', ') || 'Ready when you are';
			// Something to look forward to beats a list of exercises.
			const reach = i === 0 && plan ? coach.brief(date, plan)?.lifts.find((l) => l.beat) : null, aim = reach ? ` A best is within reach: ${reach.lift.name} ${coach.facts.load(reach.beat!.kg)} × ${reach.beat!.reps}.` : '';
			add('session', date, at - tuning.remind_before, timed === 'set' ? `${name} at ${clock(at)}` : `${name} today`, `${what}.${timed === 'set' ? '' : ` You usually start around ${clock(at)}.`}${aim}`);
			// Only a time someone chose can be missed. Starting the workout replans, which takes this back.
			if (timed === 'set') add('late', date, at + Math.max(planned!.grace, tuning.late_after), `${name} was set for ${clock(at)}`, 'Starting late still counts for most of it. Not starting counts for nothing.');
		}
		if (open.length && (active || i < 3)) add('check_in', date, from, 'How are you today?', i === 0 && coach.asks[0] ? `${coach.asks[0].question} ${coach.asks[0].why}` : 'Ten seconds on sleep and energy, and today’s plan can adapt.');
	}
	const { tonight } = coach.sleep;
	if (tonight) for (let i = 0; i < 3; i++) add('bedtime', addDays(today, i + (tonight.bed >= 0 ? 1 : 0)), ((tonight.bed - tuning.wind_down) % 1440 + 1440) % 1440, `Lights out at ${clock((tonight.bed + 1440) % 1440)}`, i ? 'So tomorrow starts rested.' : tonight.why);
	// Only the first miss is worth a word. After that the longer break takes over.
	const planned = coach.agenda.range(addDays(today, -1), addDays(today, days - 2)).filter((d) => !d.paused).flatMap((d) => d.items).find((x) => x.planned?.day && !x.done && ['missed', 'due', 'late', 'ahead'].includes(x.state) && (!last || x.date > last));
	if (planned && active) add('missed', addDays(planned.date, 1), Math.min(start, 17 * 60), `${planned.planned!.name} is still open`, 'Do it today, or let it go and carry on with the plan. Both are fine.');
	if (last && active) {
		add('comeback', addDays(last, 9), start - 60, 'A short session counts', 'It has been over a week. Two lifts at 90% are enough to get going again.');
		add('comeback', addDays(last, 21), start - 60, 'Three weeks off costs less than you think', 'Most strength is back within two weeks. Start light and climb.');
	}
	const week = weekStartOf(today, weekStart), count = done.filter((log) => log.workout_date >= week).length, need = weeklyGoal - count, end = addDays(week, 6);
	if (need > 0 && active && last !== today) { const lastChance = addDays(end, -need + 1); if (lastChance >= today) add('streak', lastChance, start - 90, need === 1 ? 'One session to reach this week’s goal' : `${need} sessions to reach this week’s goal`, `${count} of ${weeklyGoal} done. There is just enough time left.`); }
	if (active) for (const sunday of [end, addDays(end, 7)]) add('review', sunday, Math.min(to, 19 * 60), 'Your week in review', sunday === end ? `${count} ${count === 1 ? 'session' : 'sessions'} so far. See what moved and what comes next.` : 'See what moved and what comes next.');
	if (block) for (let i = 0; i <= days; i++) { const date = addDays(today, i), here = weekAt(block, date), before = weekAt(block, addDays(date, -1)); if (here && daysBetween(block.starts_on, date) % 7 === 0 && here.phase !== before?.phase) add('block', date, from + 30, here.n === 1 ? `${block.name} starts today` : here.phase === 'deload' ? 'Deload week' : `${PHASES[here.phase]} phase starts`, here.why); }
	// One reminder for the next expected observation. Logging it replans the schedule.
	const remind = (kind: 'weigh' | 'metric', due: string | null, title: string, message: string) => {
		if (!due || coach.agenda.on(due).paused) return;
		const earliest = due === today ? now.getHours()*60 + now.getMinutes() + 15 : 0;
		const at = Math.max(earliest, from + 15);
		if (at < 1440 && (from >= to || at <= to)) add(kind, due, at, title, message);
	};
	const weighed = weights.at(-1)?.date;
	remind('weigh', nextLog(weights.map(w=>w.date),today) ?? (athlete.weight_target && !weighed ? today : null),
		'Time to weigh in', 'Use your usual scale and conditions. Leave missed days blank.');
	const due = (coach.facts.trackedDays ?? []).map(ds=>nextLog(ds,today)).filter(d=>d!=null).sort()[0];
	remind('metric', due ?? null, 'A regular measurement is due', 'Log today’s value if you have it. You can skip a day.');
	const dates = [...athlete.targets.flatMap((t) => t.by ? [{ name: t.name, by: t.by }] : []), ...(athlete.event ? [{ name: athlete.event.name, by: athlete.event.date }] : [])];
	for (const { name, by } of dates) for (const left of [14, 3]) add('target', addDays(by, -left), from + 60, `${left} days until ${name}`, left === 14 ? 'Last hard work now. From here, less is more.' : 'Sleep well and keep the loads crisp.');
	// One a day, plus the ones someone switched on for training days.
	const daily = new Map<string, number>();
	return out.sort((a, b) => a.at.slice(0, 10).localeCompare(b.at.slice(0, 10)) || RANK.indexOf(a.kind) - RANK.indexOf(b.kind)).filter((n) => {
		if (n.kind === 'session' || n.kind === 'check_in' || n.kind === 'late' || n.kind === 'bedtime') return true;
		const date = n.at.slice(0, 10); const count = daily.get(date) ?? 0; if (count >= tuning.per_day) return false; daily.set(date, count + 1); return true;
	}).sort((a, b) => a.at.localeCompare(b.at));
}
