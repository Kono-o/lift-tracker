/** Short, specific things worth knowing today, most useful first. Rules only; each needs enough data to speak. */
import { addDays, daysBetween } from '$lib/dates';
import { dateText } from '$lib/intl';
import { JOINTS } from '$lib/catalog/vocab';
import { isFinished, muscleSets, weekStartOf, weekStreak } from '$lib/training/analytics';
import { muscleName } from '$lib/training/library';
import { mean, silentFor, summarizeActivity, values } from './activity';
import { lateText } from './agenda';
import { spanFor } from './athlete';
import { blockEnd, PHASES, weekAt, workWeeks } from './block';
import { weightWindow } from './weigh';
import { forecast } from './forecast';
import { clockText } from './tuning';
import type { Coach } from './coach';
import { painOn } from './session';

export type Insight = { id: string; kind: 'record' | 'progress' | 'training' | 'plan' | 'recovery' | 'activity' | 'body' | 'habit'; tone: 'good' | 'info' | 'warn'; title: string; body: string; weight: number; /** What the text is about, to open from it. */ about: { lift?: string; muscle?: number; date?: string; joint?: string } | null };

export function findInsights(coach: Coach, limit = coach.facts.athlete.tuning.tips): Insight[] {
	const { today, logs, athlete, days, checkIns, weekStart, weeklyGoal, block, load } = coach.facts, level = coach.level;
	const out: Insight[] = [];
	const add = (weight: number, id: string, kind: Insight['kind'], tone: Insight['tone'], title: string, body: string, about: Insight['about'] = null) => out.push({ id, kind, tone, title, body, weight, about });
	const done = logs.filter((log) => isFinished(log) && log.workout_date <= today), last = done.at(-1)?.workout_date ?? null;
	const first = done[0]?.workout_date ?? today, age = daysBetween(first, today);
	const pct = (n: number) => `${Math.round(Math.abs(n) * 100)}%`;

	/* ---- lifts ---- */
	const fresh = coach.histories.flatMap((sessions) => { const s = sessions.at(-1)!; return daysBetween(s.date, today) <= 6 && s.sets.some((set) => set.prs.some((p) => p !== 'reps')) ? [s] : []; }).sort((a, b) => b.e1rm - a.e1rm);
	if (fresh.length) { const s = fresh[0]; add(80, `record.${s.date}`, 'record', 'good', fresh.length === 1 ? `New best on ${s.name}` : `${fresh.length} new bests this week`, s.timed ? `${s.name} went further than ever.` : `${s.name}: ${s.topKg ? `${load(s.topKg)} × ` : ''}${s.topReps}${fresh.length > 1 ? `, and ${fresh.slice(1, 3).map((x) => x.name).join(' and ')}` : ''}.`, { lift: s.name, date: s.date }); }
	const stalls = coach.stalls;
	for (const { sessions, stall } of stalls.slice(0, 2)) add(70 - stalls.length, `stall.${sessions.at(-1)!.name}`, 'progress', 'warn', `${sessions.at(-1)!.name} has not moved in ${stall.weeks} weeks`, `${stall.causes[0].cause} ${stall.causes[0].fix}`, { lift: sessions.at(-1)!.name });
	for (const { target, name, result } of coach.targets) if (result?.target) {
		const when = result.target.date;
		if (target.by && daysBetween(today, target.by) < 0) continue;
		if (when === today) add(75, `target.${name}`, 'progress', 'good', `${name}: goal reached`, 'Your estimated strength covers it. Try it on a good day, then set the next one.', { lift: name });
		else add(result.target.on_time === false ? 66 : 48, `target.${name}`, 'progress', result.target.on_time === false ? 'warn' : 'info', `${name}: ${load(target.kg)} ${target.reps > 1 ? `× ${target.reps} ` : ''}${when ? `around ${pretty(when)}` : 'is not in sight yet'}`,
			result.target.on_time === false ? `At the current pace it comes after ${pretty(target.by!)}. A focused block would help.` : `You gain about ${load(Math.max(0, result.per_week))} a week.`, { lift: name });
	}
	const movers = coach.histories.map((sessions) => ({ name: sessions.at(-1)!.name, f: forecast(coach.pointsOf(sessions), today) })).filter((x) => x.f && x.f.points >= 5 && x.f.per_week / x.f.now > 0.004).sort((a, b) => b.f!.per_week / b.f!.now - a.f!.per_week / a.f!.now);
	if (movers.length) add(40, 'mover', 'progress', 'good', `${movers[0].name} is climbing fastest`, `About ${pct(movers[0].f!.per_week * 4 / movers[0].f!.now)} a month.`, { lift: movers[0].name });

	/* ---- volume that was really done ---- */
	if (age >= 21 && last && daysBetween(last, today) <= 10) {
		const span = Math.min(28, age), counted = muscleSets(done, addDays(today, -span + 1), today, coach.savedRef);
		const short = [...Array(27)].map((_, i) => i + 1).map((id) => ({ id, sets: (counted.get(id) ?? 0) / span * 7, span: spanFor(id, athlete, level) })).filter((m) => m.span.key && m.sets < m.span.min).sort((a, b) => a.sets / a.span.min - b.sets / b.span.min);
		if (short.length) add(58, `short.${short[0].id}`, 'training', 'warn', `${muscleName(short[0].id)} ${short[0].sets < 0.5 ? 'got no work' : `got ${Math.round(short[0].sets * 10) / 10} sets a week`} this month`, `Aim for ${short[0].span.low} to ${short[0].span.high}.${short.length > 1 ? ` ${short.slice(1, 3).map((m) => muscleName(m.id)).join(' and ')} ${short.length > 2 ? 'are' : 'is'} short too.` : ''}`, { muscle: short[0].id });
		const rirs = coach.histories.flatMap((h) => h.filter((s) => s.date > addDays(today, -21)).flatMap((s) => s.sets.filter((set) => set.kind !== 'warmup' && set.rir != null).map((set) => set.rir!)));
		if (rirs.length >= 20 && mean(rirs) > 3.5) add(52, 'effort.easy', 'training', 'info', 'Your sets could be harder', `You stop with about ${Math.round(mean(rirs))} reps left. One to three builds more from the same time.`);
		else if (rirs.length >= 20 && rirs.filter((n) => n === 0).length / rirs.length > 0.6) add(50, 'effort.hard', 'training', 'info', 'Most of your sets go to failure', 'Stopping one or two reps short gives almost the same result and lets you do more good sets.');
	}

	/* ---- load and recovery ---- */
	const { tuning } = athlete, series = coach.load.slice(-70), now = series.at(-1);
	// Against the person's own ups and downs. The plain ratio only stands in until there are enough weeks.
	if (now?.ratio != null && now.ratio >= 1.25 && (now.unusual != null ? now.unusual >= 2 : now.ratio >= 1.45)) add(72, 'load.spike', 'recovery', 'warn', 'A big jump in training', `This week is about ${pct(now.ratio - 1)} above what you are used to. Hold here for a week before adding more.`);
	const hard = Array.from({ length: 10 }, (_, i) => mean(series.slice(Math.max(0, series.length - (i + 1) * 7), series.length - i * 7).map((p) => p.strain)));
	const usual = mean(hard.filter((n) => n > 0)); let run = 0;
	while (run < hard.length && hard[run] > usual * 0.65) run++;
	const timed = tuning.deload === 'timed', due = timed ? tuning.deload_weeks : workWeeks(level, coach.age, athlete.goal) + 1;
	if (!block && tuning.deload !== 'never' && run >= due && (timed || stalls.length >= 2 || (now?.ratio ?? 0) > 1.15 || run >= due + 3 || coach.fatigue.length >= 2)) add(62, 'deload', 'recovery', 'info', 'Time for an easy week', `${run} hard weeks in a row${stalls.length >= 2 ? ', and several lifts have stopped moving' : ''}. ${coach.fatigue.slice(0, 2).join(' ')}${coach.fatigue.length ? ' ' : ''}Do half the sets with lighter loads for a week.`);
	else if (coach.fatigue.length >= 3 && weekAt(block ?? { starts_on: '9999-12-31', weeks: [] }, today)?.phase !== 'deload') add(71, 'fatigue', 'recovery', 'warn', 'Tiredness is building up', `${coach.fatigue.slice(0, 3).join(' ')} ${block ? 'Move the deload of your block to this week.' : 'Take an easy week: half the sets, lighter loads.'}`);
	const ready = coach.readiness;
	if (tuning.readiness !== 'off' && ready.certain && (ready.state === 'ease' || ready.state === 'rest')) add(78, 'ready', 'recovery', 'warn', ready.title, `${[...ready.parts].sort((a, b) => a.score - b.score)[0].why} ${ready.advice}`);
	if (ready.expect && ready.expect.change < 0) add(39, 'ready.expect', 'recovery', 'info', 'Expect a little less today', `${ready.expect.why} One day says nothing about your strength.`);
	else if (ready.expect && ready.expect.change >= 0.015) add(39, 'ready.expect', 'recovery', 'good', 'You could be stronger than usual today', ready.expect.why);
	const { back } = coach; if (back && back.days_off >= 10) add(73, 'comeback', 'recovery', 'info', `Back after ${back.days_off} days`, back.why);
	const aches = new Map<string, number>(); for (const c of checkIns) if (c.day > addDays(today, -14)) for (const [joint, n] of Object.entries(c.pain)) if (n >= 2) aches.set(joint, (aches.get(joint) ?? 0) + 1);
	for (const [joint, n] of aches) if (n >= 3 && JOINTS[joint] && !athlete.protect.includes(joint)) add(74, `pain.${joint}`, 'recovery', 'warn', `Your ${JOINTS[joint].toLowerCase()} keeps hurting`, `You noted it ${n} times in two weeks. Mark it as a joint to protect and the routine check will suggest gentler lifts. See a professional if it does not settle.`, { joint });

	// Pain that belongs to one lift. The joint alone does not say what to change.
	const sore = coach.histories.flatMap((h) => { const p = painOn(h, today); return p && (p.times > 1 || p.level >= 3) ? [{ name: h.at(-1)!.name, ...p }] : []; }).sort((a, b) => b.level - a.level)[0];
	if (sore) add(76, `pain.lift.${sore.name}`, 'recovery', 'warn', `${sore.name} hurts${sore.times > 1 ? ' again' : ''}`, `${sore.joint && JOINTS[sore.joint] ? `${JOINTS[sore.joint]}, ` : ''}${sore.level} of 5 on ${pretty(sore.date)}. Swap it for something gentler for a few weeks and come back light. See a professional if it stays.`, { lift: sore.name });
	const { dropOff: drop } = coach;
	if (drop.short != null && drop.long != null && drop.short - drop.long >= 0.02) add(45, 'rest.short', 'training', 'info', 'Longer rests would pay off', `After less than 90 seconds you lose about ${pct(drop.short)} from set to set, after longer rests ${pct(Math.max(0, drop.long))}.${drop.enough && drop.enough > 90 ? ` For you, ${drop.enough} seconds seem to be enough.` : ''}`);
	const fun = done.filter((log) => log.enjoyment != null && log.workout_date > addDays(today, -42)).slice(-8);
	if (fun.length >= 4 && mean(fun.map((log) => log.enjoyment!)) <= 2.4) add(59, 'fun.low', 'habit', 'info', 'You do not enjoy your workouts', 'What you like, you keep doing, and that decides more than the perfect plan. Swap two exercises for ones you look forward to.');

	/* ---- plan ---- */
	if (block) {
		const week = weekAt(block, today), next = weekAt(block, addDays(today, 7));
		if (week) { add(week.phase === 'deload' || week.phase === 'taper' ? 60 : 36, 'block', 'plan', 'info', `${block.name}: week ${week.n} of ${block.weeks.length}, ${PHASES[week.phase].toLowerCase()}`, week.why); if (next?.phase === 'deload' && week.phase !== 'deload') add(38, 'block.next', 'plan', 'info', 'Deload next week', 'Make this week count, then back off.'); }
		else if (today > blockEnd(block)) add(68, 'block.over', 'plan', 'good', `${block.name} is finished`, 'Look at what moved, then start the next block from your new bests.');
	} else if (coach.analysis && coach.analysis.score < 74) { const top = coach.analysis.findings.find((f) => f.fix); if (top) add(54, 'routine', 'plan', 'info', `${coach.routine!.name} scores ${Math.round(coach.analysis.score)} of 100 for your goal`, `${top.title}. ${top.fix}`); }
	if (coach.routine && age >= 14) {
		const missed = coach.agenda.range(addDays(today, -14), addDays(today, -1)).filter((d) => d.date > first).flatMap((d) => d.items).filter((i) => i.state === 'missed');
		if (missed.length >= 3) add(56, 'missed', 'habit', 'info', `${missed.length} planned workouts missed in two weeks`, 'A plan with one day less that you finish beats a fuller one you skip. A rotating plan also helps: missed days move instead of vanishing.');
	}

	/* ---- discipline and start times ---- */
	const late = coach.agenda.on(today).items.find((i) => i.state === 'late' && i.planned?.timed === 'set'), score = coach.discipline;
	if (late) add(79, 'late', 'habit', 'warn', `${late.planned!.name} is ${lateText(late)}`, `It was set for ${clockText(late.planned!.start!)}. ${score?.next?.points ? `Doing it now is still worth ${score.next.points} points of discipline.` : 'It still counts.'}`, { date: today });
	if (score?.score != null) {
		const month = score.sessions, cost = score.costs[0];
		if ((score.change ?? 0) <= -10) add(63, 'discipline.down', 'habit', 'warn', `Discipline is down ${-score.change!} points in a month`, `Now ${score.score}.${cost ? ` ${cost.what} on ${pretty(cost.date)} cost the most: ${cost.why.toLowerCase()}.` : ''}`);
		else if ((score.change ?? 0) >= 10) add(47, 'discipline.up', 'habit', 'good', `Discipline is up ${score.change} points in a month`, `Now ${score.score}, ${score.level!.toLowerCase()}.`);
		if (score.streak >= 6 && (score.streak % 6 === 0 || score.streak === 10)) add(44, `discipline.streak.${score.streak}`, 'habit', 'good', `${score.streak} planned sessions in a row`, score.streak >= score.best_streak ? 'Your longest run so far.' : `Your best is ${score.best_streak}.`);
		if (month.late >= 4 && month.late > month.on_time) add(49, 'discipline.late', 'habit', 'info', `Late to ${month.late} of ${month.late + month.on_time} sessions`, `By about ${month.average_late} minutes. A start time you can keep beats one that sounds good.`);
	}
	const streak = weekStreak(logs, today, weekStart, weeklyGoal);
	if (streak >= 4 && (streak % 4 === 0 || streak === 6 || streak === 10)) add(46, `streak.${streak}`, 'habit', 'good', `${streak} weeks in a row`, `At least ${weeklyGoal} ${weeklyGoal === 1 ? 'session' : 'sessions'} each week. Consistency is what most results come from.`);

	/* ---- activity, sleep, body ---- */
	const moves = summarizeActivity(days, today, coach.stepGoal);
	if (moves.change != null && Math.abs(moves.change) >= 0.15) add(moves.change < 0 ? 42 : 34, 'steps.trend', 'activity', moves.change < 0 ? 'info' : 'good', `${pct(moves.change)} ${moves.change < 0 ? 'fewer' : 'more'} steps than last month`, `${moves.average!.toLocaleString('en')} a day this week, ${moves.before!.toLocaleString('en')} before.`);
	if (moves.suggested_goal && moves.average && moves.average < athlete.step_goal * 0.7 && moves.suggested_goal < athlete.step_goal) add(30, 'steps.goal', 'activity', 'info', `Try ${moves.suggested_goal.toLocaleString('en')} steps first`, `You average ${moves.average.toLocaleString('en')}. A goal you reach on most days moves you further than ${athlete.step_goal.toLocaleString('en')} you do not.`);
	if (moves.streak >= 7) add(32, `steps.streak`, 'activity', 'good', `Step goal reached ${moves.streak} days in a row`, 'Everyday walking also helps you recover between sessions.');
	const silent = silentFor(days, today);
	if (silent != null && silent >= 3 && silent <= 45) add(64, 'steps.silent', 'activity', 'warn', `No steps counted for ${silent} days`, 'Open the app on your phone and check its access to steps.');
	if (moves.sleep && moves.sleep.average < athlete.sleep_goal * 60 - 45) add(55, 'sleep.short', 'recovery', 'warn', `You sleep about ${(moves.sleep.average / 60).toFixed(1)} hours`, 'Short nights cost strength, and more of what you gain or lose comes from the wrong place.');
	const { sleep } = coach;
	if (sleep.debt >= 300 && !moves.sleep) add(53, 'sleep.debt', 'recovery', 'warn', `You are about ${Math.round(sleep.debt / 60)} hours of sleep behind`, sleep.tonight ? `Lights out at ${clockText(sleep.tonight.bed)} tonight pays back some of it.` : 'A few earlier nights pay it back.');
	else if (sleep.regular != null && sleep.regular < 60) add(41, 'sleep.irregular', 'recovery', 'info', 'Your bedtime moves around a lot', `By about ${sleep.bedtime_spread ?? 90} minutes from night to night. A steady time to get up is the easiest fix.`);
	// What goes together with good and bad days, in this person's own numbers.
	for (const d of coach.drivers.filter((d) => d.sure).slice(0, 2)) add(57, `driver.${d.key}`, 'recovery', 'info', `You lift about ${pct(d.effect)} more with ${d.better}`, `${d.label}, compared over ${d.n} training days. It goes together; it does not have to be the cause.`);
	const topGap = coach.audit.gaps.find((g) => g.level === 'fix' && !g.id.startsWith('muscle.') && g.id !== 'data.steps' && g.id !== 'break'); if (topGap) add(51, `gap.${topGap.id}`, topGap.area === 'plan' ? 'plan' : topGap.area === 'recovery' ? 'recovery' : 'training', 'info', topGap.title, `${topGap.why} ${topGap.fix}`, topGap.about);
	const { body } = coach;
	if (body.verdict === 'recomposition' || (body.verdict === 'lean_gain' && athlete.goal === 'muscle')) add(43, `body.${body.verdict}`, 'body', 'good', body.title, body.advice);
	else if (body.verdict === 'fast_gain') add(52, 'body.fast_gain', 'body', 'info', body.title, body.advice);
	const weights = weightWindow(coach.facts.weights, today).series;
	if (weights.length >= 5 && body.rate != null) {
		const f = forecast(weights, today, athlete.weight_target ? { value: athlete.weight_target.kg, by: athlete.weight_target.by } : null, 42);
		if (f) {
			const rate = f.per_week / f.now;
			if (rate < -0.01) add(60, 'weight.fast', 'body', 'warn', `You are losing ${load(-f.per_week)} a week`, 'Check the measurements and compare with your strength trend.');
			else if (athlete.weight_target && f.target?.date) add(37, 'weight.target', 'body', f.target.on_time === false ? 'warn' : 'info', f.target.date === today ? 'Weight goal reached' : `Weight goal around ${pretty(f.target.date)}`, `Your trend is ${load(f.now)}, moving ${load(Math.abs(f.per_week))} a week.`);
		}
	}
	return out.filter((i) => !(tuning.mute as string[]).includes(i.kind)).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id)).slice(0, limit);
}
const pretty = (date: string) => dateText(new Date(date + 'T12:00:00'), { month: 'long', day: 'numeric' }, 'en');

const athleteScore = (coach: Coach, date: string) => coach.facts.athlete.tuning.discipline ? coach.disciplineOn(date).score : null;

/** One finished week in numbers and a sentence. */
export type Review = { start: string; end: string; sessions: number; goal: number; sets: number; volume: number; minutes: number; change: number | null; records: { name: string; kg: number; reps: number }[]; steps: number | null; sleep_hours: number | null; /** Planned sessions kept and started on time, and the discipline score at the end. */ planned: number; kept: number; on_time: number; late: number; discipline: number | null; best: string; next: string };
export function reviewWeek(coach: Coach, date = coach.facts.today): Review {
	const { logs, weekStart, weeklyGoal, days, today } = coach.facts, start = weekStartOf(date, weekStart), end = addDays(start, 6);
	const total = (from: string, to: string) => coach.histories.flatMap((h) => h.filter((s) => s.date >= from && s.date <= to)).reduce((sum, s) => ({ sets: sum.sets + s.sets.filter((set) => set.kind !== 'warmup').length, volume: sum.volume + s.volume }), { sets: 0, volume: 0 });
	const own = logs.filter((log) => isFinished(log) && log.workout_date >= start && log.workout_date <= end), now = total(start, end), before = total(addDays(start, -7), addDays(start, -1));
	const records = coach.histories.flatMap((h) => { const s = h.filter((x) => x.date >= start && x.date <= end && x.sets.some((set) => set.prs.length)).at(-1); return s ? [{ name: s.name, kg: s.topKg, reps: s.topReps }] : []; });
	const steps = values(days, 'steps', start, end), sleep = coach.nights.filter((n) => n.day >= start && n.day <= end).map((n) => n.minutes), left = weeklyGoal - own.length;
	const items = coach.agenda.range(start, end < today ? end : today).flatMap((d) => d.items).filter((i) => i.planned && !['due', 'late', 'ahead', 'excused'].includes(i.state));
	const top = coach.insights.find((i) => i.tone === 'warn') ?? coach.insights[0];
	return {
		start, end, sessions: own.length, goal: weeklyGoal, ...now, volume: Math.round(now.volume), minutes: Math.round(own.reduce((sum, log) => sum + (log.duration_seconds ?? 0), 0) / 60), change: before.volume > 0 && end <= today ? now.volume / before.volume - 1 : null, records,
		steps: steps.length ? Math.round(mean(steps)) : null, sleep_hours: sleep.length ? Math.round(mean(sleep) / 6) / 10 : null,
		planned: items.length, kept: items.filter((i) => i.state === 'done' || i.state === 'active' || i.state === 'moved').length, on_time: items.filter((i) => i.punctual && i.punctual !== 'late').length, late: items.filter((i) => i.punctual === 'late').length, discipline: athleteScore(coach, end < today ? end : today),
		best: records.length ? `New best on ${records.slice(0, 3).map((r) => r.name).join(', ')}.` : left <= 0 ? 'You reached your goal for the week.' : own.length ? `${own.length} of ${weeklyGoal} sessions done.` : 'No sessions this week.',
		next: top ? `${top.title}. ${top.body}` : 'Keep going as you are.'
	};
}
