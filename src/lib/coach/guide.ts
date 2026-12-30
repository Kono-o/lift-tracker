import { nextLog } from './weigh';
/**
 * What to do now, and what to ask. The app should never leave someone wondering about the next step, and never ask
 * for a number it would not use.
 */
import { addDays, daysBetween } from '$lib/dates';
import { isFinished, logKey } from '$lib/training/analytics';
import { muscleName, variationOf } from '$lib/training/library';
import { mean, summarizeActivity } from './activity';
import { bodyShare } from './estimate';
import type { Coach } from './coach';
import { MARKS, type MarkKey } from './marks';
import { brief, debrief } from './session';
import { clockText } from './tuning';

export type Ask = {
	id: string; kind: 'check_in' | 'mark' | 'sore' | 'weigh' | 'measure' | 'rate' | 'profile'; question: string; /** What the answer is good for. */ why: string;
	/** Where the answer goes: a field of the check-in, a mark, a muscle id, a body site or a profile field. */ field: string; day: string;
	type: 'scale' | 'number' | 'yes' | 'choice'; min: number | null; max: number | null; unit: string | null; /** How much the answer would help, 0 to 100. */ worth: number;
};
/**
 * The few answers that would help most right now. Worth grows with how much an engine depends on the value and how
 * old the last one is. Something already answered is never asked again.
 */
export function asks(coach: Coach, most = 3): Ask[] {
	const { today, now, checkIns, weights, logs, athlete, sex, age, heightCm, measures = [], days } = coach.facts, out: Ask[] = [], own = coach.checkIn(), said = new Map(checkIns.map((c) => [c.day, c]));
	const scale = { type: 'scale' as const, min: 1, max: 5, unit: null }, add = (worth: number, ask: Omit<Ask, 'day' | 'worth'> & { day?: string }) => out.push({ day: today, ...ask, worth: Math.round(worth) });
	const done = logs.filter((log) => isFinished(log) && log.workout_date <= today), last = done.at(-1), trains = coach.agenda.on(today).items.some((i) => i.planned?.day && !i.done && i.state !== 'excused'), fresh = now >= 240;
	// Right after training: one tap each, and gone by the next day.
	if (last && daysBetween(last.workout_date, today) <= 1) {
		const day = logKey(last);
		if (last.effort == null) add(78, { id: 'effort', kind: 'rate', question: 'How hard was that workout as a whole?', why: 'It counts the tiredness that single sets do not show, so recovery times fit you.', field: 'effort', day, type: 'scale', min: 1, max: 10, unit: null });
		if (last.enjoyment == null) add(46, { id: 'enjoyment', kind: 'rate', question: 'Did you enjoy it?', why: 'A plan you like is one you keep. Low marks lead to other exercises.', field: 'enjoyment', day, ...scale });
	}
	if (fresh) {
		const boost = trains ? 18 : 0, slept = coach.nights.find((n) => n.day === today);
		if (own?.energy == null) add(52 + boost, { id: 'energy', kind: 'check_in', question: 'How much energy do you have?', why: 'How people feel tracks fatigue at least as well as most sensors.', field: 'energy', ...scale });
		if (!slept) add(50 + boost, { id: 'sleep_hours', kind: 'check_in', question: 'How many hours did you sleep?', why: 'Nothing measured last night. A short one changes what to expect today.', field: 'sleep_hours', type: 'number', min: 0, max: 24, unit: 'h' });
		else if (own?.sleep_quality == null) add(30 + boost, { id: 'sleep_quality', kind: 'check_in', question: 'How well did you sleep?', why: 'The length is known. How it felt is not.', field: 'sleep_quality', ...scale });
		if (own?.stress == null) add(28 + boost / 2, { id: 'stress', kind: 'check_in', question: 'How stressed are you?', why: 'Stress slows recovery as much as a hard session can.', field: 'stress', ...scale });
		// The muscle whose recovery is least certain: worked hard and, by the model, half back.
		const open = coach.freshness.filter((f) => f.sets_7d >= 3 && f.fresh >= 40 && f.fresh <= 88 && f.last && daysBetween(f.last, today) >= 1 && own?.sore[f.muscle] == null).sort((a, b) => Math.abs(a.fresh - 65) - Math.abs(b.fresh - 65))[0];
		if (open) add(38 + (coach.learnedSpeed.n < 12 ? 14 : 0) + boost / 2, { id: `sore.${open.muscle}`, kind: 'sore', question: `How sore: ${muscleName(open.muscle).toLowerCase()}?`, why: 'Teaches the app how fast you recover, muscle by muscle.', field: String(open.muscle), ...scale });
		// One small thing at a time, and first those already begun: fourteen training days make a verdict.
		const begun = (key: MarkKey) => checkIns.filter((c) => c.marks?.[key] != null && c.day > addDays(today, -90)).length, order = (Object.keys(MARKS) as MarkKey[]).filter((key) => own?.marks?.[key] == null).map((key) => ({ key, n: begun(key) }));
		const next = order.filter((m) => m.n > 0 && m.n < 30).sort((a, b) => b.n - a.n)[0] ?? (checkIns.length >= 7 ? order.find((m) => m.n === 0) : undefined);
		if (next) { const m = MARKS[next.key]; add(next.n ? 34 : 16, { id: `mark.${next.key}`, kind: 'mark', question: m.ask, why: next.n ? `${next.n} days noted. From about 14 training days the app can say whether it matters for you.` : m.help || 'The app compares it with your strong and weak days.', field: next.key, type: m.type, min: m.min, max: m.max, unit: m.unit || null }); }
	}
	const weighed = weights.at(-1)?.date, since = weighed ? daysBetween(weighed, today) : null, bodied = (coach.routine?.days ?? []).flatMap((d) => d.lifts).some((l) => bodyShare(variationOf(l)) > 0);
	if (since == null || since >= 7 || nextLog(weights.map(p=>p.date), today) === today) add(since == null ? (bodied ? 76 : 48) : Math.min(70, 30 + since * (athlete.weight_target ? 2.5 : 1.2)), { id: 'weight', kind: 'weigh', question: 'What do you weigh today?', why: bodied && since == null ? 'Pull-ups, dips and push-ups move your body. Without its weight their strength cannot be worked out.' : 'One reading a week keeps the trend honest.', field: 'weight', type: 'number', min: 20, max: 400, unit: 'kg' });
	const waist = measures.find((m) => m.site === 'waist')?.points.at(-1)?.date, moving = Math.abs(coach.body.rate ?? 0) >= 0.15 || !!athlete.weight_target || athlete.goal === 'muscle';
	if (moving && weights.length >= 4 && (!waist || daysBetween(waist, today) >= 14)) add(44, { id: 'waist', kind: 'measure', question: 'What does your waist measure?', why: 'Weight alone cannot tell muscle from fat. Weight and waist together mostly can.', field: 'waist', type: 'number', min: 40, max: 200, unit: 'cm' });
	if (sex == null) add(26, { id: 'sex', kind: 'profile', question: 'What is your sex?', why: 'Strength is compared with people like you.', field: 'sex', type: 'choice', min: null, max: null, unit: null });
	if (age == null) add(24, { id: 'date_of_birth', kind: 'profile', question: 'When were you born?', why: 'Older lifters get easy weeks sooner.', field: 'date_of_birth', type: 'choice', min: null, max: null, unit: null });
	if (heightCm == null && days.length) add(14, { id: 'height_cm', kind: 'profile', question: 'How tall are you?', why: 'Turns steps into distance.', field: 'height_cm', type: 'number', min: 100, max: 250, unit: 'cm' });
	return out.sort((a, b) => b.worth - a.worth || a.id.localeCompare(b.id)).slice(0, most);
}

/** Independent signs that tiredness is building up. One means nothing; three together are a reason to back off. */
export function fatigueSigns(coach: Coach): string[] {
	const { today, logs, checkIns, days, athlete } = coach.facts, out: string[] = [], near = (from: number, to: number) => (d: string) => d > addDays(today, -from) && d <= addDays(today, -to), now = near(10, 0), before = near(52, 10);
	const pair = (list: { d: string; n: number }[], least = 3) => { const a = list.filter((x) => now(x.d)).map((x) => x.n), b = list.filter((x) => before(x.d)).map((x) => x.n); return a.length >= least && b.length >= Math.max(6, least) ? { now: mean(a), was: mean(b) } : null; };
	// Against the weeks before, so steady progress does not hide a dip.
	const strong = pair([...coach.form].map(([d, n]) => ({ d, n }))); if (strong && strong.now < -0.015 && strong.now < strong.was - 0.015) out.push('Your lifts are below their trend.');
	const effort = pair(logs.filter((l) => isFinished(l) && l.effort != null).map((l) => ({ d: l.workout_date, n: l.effort! }))); if (effort && effort.now >= effort.was + 1) out.push('The same workouts feel harder.');
	const felt = pair(checkIns.flatMap((c) => { const n = [c.energy, c.marks?.motivation, c.marks?.mood].filter((x): x is number => x != null); return n.length ? [{ d: c.day, n: mean(n) }] : []; })); if (felt && felt.now <= felt.was - 0.6) out.push('Your energy and drive are down.');
	const sore = pair(checkIns.flatMap((c) => c.soreness != null ? [{ d: c.day, n: c.soreness }] : [])); if (sore && sore.now >= sore.was + 0.8) out.push('You are sorer than usual.');
	const pulse = pair(days.flatMap((d) => d.resting_hr != null ? [{ d: d.day, n: d.resting_hr }] : []), 4); if (pulse && pulse.now >= pulse.was + 4) out.push('Your resting pulse is up.');
	if (coach.sleep.debt >= 360) out.push('Short nights are adding up.');
	const skipped = coach.agenda.range(addDays(today, -13), addDays(today, -1)).filter((d) => !d.paused).flatMap((d) => d.items).filter((i) => i.planned?.day && (i.state === 'missed' || i.state === 'skipped')).length; if (skipped >= 3 && athlete.tuning.discipline) out.push('You are skipping more sessions.');
	return out;
}

export type Step = { step: 'goal' | 'routine' | 'training' | 'start' | 'later' | 'review' | 'sleep' | 'rest'; title: string; why: string; /** Two or three things to know or do, most useful first. */ points: string[]; at: number | null; workout_id: string | null; then: string | null };
/** The one next step, from the first time someone opens the app to lights out. */
export function nextStep(coach: Coach): Step {
	const { today, now, athlete, logs, days, load } = coach.facts, out = (step: Step['step'], title: string, why: string, more: Partial<Step> = {}): Step => ({ step, title, why, points: [], at: null, workout_id: null, then: null, ...more });
	const own = coach.agenda.on(today), next = coach.agenda.next(), then = (() => { const ahead = coach.agenda.range(addDays(today, 1), addDays(today, 7)).filter((d) => !d.paused).flatMap((d) => d.items).find((i) => i.planned?.day); return ahead ? `Next: ${ahead.planned!.name}, ${daysBetween(today, ahead.date) === 1 ? 'tomorrow' : new Date(`${ahead.date}T12:00:00`).toLocaleDateString('en', { weekday: 'long' })}${ahead.planned!.start != null ? ` at ${clockText(ahead.planned!.start)}` : ''}.` : null; })();
	const active = own.items.find((i) => i.state === 'active');
	if (active) return out('training', active.planned?.name ?? active.done?.name ?? 'Workout', 'Rate the last hard set of each lift. The next loads follow from it.', { workout_id: active.planned?.day?.id ?? active.done?.log?.template_id ?? null });
	const none = !coach.routine?.days.some((d) => d.lifts.length) && !own.items.some((i) => i.planned), untold = athlete.days_per_week == null && athlete.minutes == null && !athlete.level && !athlete.targets.length;
	if (none && untold && !logs.some(isFinished)) return out('goal', 'Say what you train for', 'Your goal, how many days you have and how long. That is all it takes to build a plan that fits.', { points: ['Name joints that give you trouble and the plan goes easy on them.', 'You can change everything later.'] });
	if (none) { const plan = coach.design(); return out('routine', 'Get your first plan', plan.about, { points: plan.routine.days.slice(0, 3).map((d) => `${d.name}: ${d.lifts.slice(0, 4).map((l) => l.name).join(', ')}`) }); }
	const night = coach.sleep.tonight, bed = night ? ((night.bed % 1440) + 1440) % 1440 : null, toBed = bed == null ? null : (bed - now + 1440) % 1440, open = own.paused ? undefined : own.items.find((i) => i.planned && !i.done && (i.state === 'due' || i.state === 'late'));
	if (open && !(toBed != null && toBed <= 60)) {
		const p = open.planned!, b = p.day ? brief(coach, today, p.day) : null, wait = p.start != null ? p.start - now : 0, points = b ? [b.title, ...b.lines].slice(0, 3) : [], info = { points, at: p.start, workout_id: p.day?.id ?? null, then };
		if (wait > 90) return out('later', `${p.name} at ${clockText(p.start!)}`, p.timed === 'set' ? 'That is the time you set.' : 'That is when you usually start.', info);
		return out('start', open.state === 'late' ? `${p.name} is waiting` : `Time for ${p.name}`, b ? `About ${b.minutes} minutes.${coach.readiness.state === 'ease' || coach.readiness.state === 'rest' ? ` ${coach.readiness.advice}` : ''}` : p.minutes ? `About ${p.minutes} minutes.` : 'Whenever you are ready.', info);
	}
	const finished = own.items.map((i) => i.done?.log).filter((l) => !!l && isFinished(l)).at(-1), moves = summarizeActivity(days, today, coach.stepGoal, Math.floor(now / 60)), left = moves.today.steps != null ? moves.today.left : 0, evening = toBed != null && toBed <= 120;
	if (evening) return out('sleep', `Lights out at ${clockText(night!.bed)}`, night!.why, { at: bed, points: finished ? ['You trained today. This is when it turns into progress.'] : [], then });
	const walk = left > 0 && left < 8000 ? [`${left.toLocaleString('en')} steps left for today. A walk also helps you recover.`] : [];
	if (finished) { const d = debrief(coach, finished), slow = [...d.muscles].sort((a, b) => b.ready_in_hours - a.ready_in_hours)[0]; return out('review', d.title, d.lines[0] ?? `${d.sets} sets done.`, { points: [...d.lines.slice(1, 2), ...(slow?.ready_in_hours ? [`${muscleName(slow.muscle)}: ready again in about ${slow.ready_in_hours < 36 ? `${slow.ready_in_hours} hours` : `${Math.round(slow.ready_in_hours / 24)} days`}.`] : []), ...walk].slice(0, 3), then }); }
	const target = coach.targets.find((t) => t.result?.target?.date && t.result.target.date > today);
	return out('rest', own.paused ? `${own.paused}: enjoy the break` : 'Rest day', own.paused ? 'Nothing counts against you until it is over.' : 'Muscles grow between sessions, not in them.', { points: [...walk, ...(target ? [`${target.name}: ${load(target.target.kg)} is about ${Math.max(1, Math.round(daysBetween(today, target.result!.target!.date!) / 7))} weeks away.`] : [])], then: then ?? (next ? null : 'Nothing is planned for the next two weeks.') });
}
