/**
 * The coach at someone's side through one workout: what to know before it, what to do between sets, and what it
 * was worth afterwards. Everything comes from the same estimates the rest of the app uses.
 */
import type { Exercise, WorkoutHistory } from '$lib/db';
import { addDays, daysBetween } from '$lib/dates';
import { JOINTS } from '$lib/catalog/vocab';
import { swaps } from '$lib/catalog/engine';
import { advise, allHistories, exerciseSession, isFinished, logKey, muscleSets, restsOf, type Advice, type ExerciseSession, type LoggedSet } from '$lib/training/analytics';
import { identityOf, muscleName, variationOf, type Variation } from '$lib/training/library';
import { setKey, setLoad, setTotal, type SessionDetail } from '$lib/workout/detail';
import { mean, median } from './activity';
import { RULES } from './athlete';
import type { Coach } from './coach';
import { estimate, setLoadFrom, setsBefore, wholeLoad } from './estimate';
import { liveSet, type LiveAdvice } from './live';
import { freshness, loadOf } from './recovery';
import { liftOf, minutesOf, shareOf, type Day, type Lift } from './routine';
import { firstTime, startingLoad } from './starting';
import { loadFor, maxFrom, repsToBeat, rirAt, snap, warmUp, type WarmUp } from './strength';

const work = (s: ExerciseSession) => s.sets.filter((set) => set.kind !== 'warmup');
const stepOf = (lift: Lift, v: Variation | null) => v?.jump || (lift.increment > 0 ? Math.min(lift.increment, 2.5) : 2.5);
const jointName = (code: string | null | undefined) => code && JOINTS[code] ? JOINTS[code].toLowerCase() : null;

/** What hurt lately on a lift, from its last two sessions of the last five weeks. */
export function painOn(sessions: ExerciseSession[], today: string): { level: number; joint: string | null; date: string; times: number } | null {
	const own = sessions.filter((s) => daysBetween(s.date, today) <= 35).slice(-2).filter((s) => (s.pain?.level ?? 0) >= 2), last = own.at(-1);
	return last ? { level: Math.max(...own.map((s) => s.pain!.level)), joint: last.pain!.joint ?? null, date: last.date, times: own.length } : null;
}
/** A lift for the same muscles that leaves a joint alone, with what the gym has. */
export function gentler(coach: Coach, v: Variation, joint: string | null): Variation | null {
	const kit = coach.facts.gym.length ? new Set(coach.facts.gym) : null;
	return swaps(v, 30, kit).find(({ to }) => joint ? (to.stress[joint] ?? 0) <= Math.max(2, (v.stress[joint] ?? 0) - 3) : Object.values(to.stress).reduce((a, b) => a + b, 0) < Object.values(v.stress).reduce((a, b) => a + b, 0) * 0.7)?.to ?? null;
}

export type LiftAdvice = Advice & { /** A lift to do instead. */ instead: { name: string; catalog_key: string } | null };
/**
 * One suggestion for a lift before its first set. Pain comes first, then a plan that fixed the load, then what the
 * log says about the next step.
 */
export function adviseLift(coach: Coach, lift: Lift, planned: { hold: boolean; rir: number | null } = { hold: false, rir: null }): LiftAdvice {
	const { today, load, athlete } = coach.facts, history = coach.sessionsOf(lift), sessions = history.length && history.at(-1)!.date >= today ? history.filter(s => s.date < today) : history, v = variationOf(lift), base = coach.baseFor(v), helped = v?.counts === 'assist', step = stepOf(lift, v), out = (kind: Advice['kind'], kg: number | null, title: string, why: string, instead: LiftAdvice['instead'] = null): LiftAdvice => ({ kind, kg, title, why, instead });
	const pain = painOn(sessions, today);
	if (pain) {
		const other = v && gentler(coach, v, pain.joint), where = jointName(pain.joint), kg = lift.kg && (base || !helped) ? snap(setLoadFrom(wholeLoad(lift.kg, base, helped) * (pain.level >= 3 ? 0.8 : 0.9), base, helped), step, !helped) : null, swap = other && { name: other.name, catalog_key: other.key };
		if (pain.level >= 4 || (pain.level >= 3 && pain.times > 1)) return out('ease', null, other ? `Try ${other.name} instead` : 'Leave this one out today', `${where ? `Your ${where} hurt` : 'It hurt'} here ${pain.times > 1 ? 'twice in a row' : 'last time'}. ${other ? 'This trains the same muscles and is easier on it. ' : ''}If it does not settle in a week or two, have it looked at.`, swap);
		return out('ease', kg !== lift.kg ? kg : null, 'Go lighter and see', `${where ? `Your ${where} hurt` : 'It hurt'} a little last time. Slow the way down and stop if it comes back.`, swap);
	}
	if (planned.hold && lift.kg != null) return out('hold', null, planned.rir != null ? `Leave about ${planned.rir} in reserve` : 'Follow the plan', 'This load is set by your plan for today, from how strong you are now.');
	if (!sessions.length) {
		const start = !lift.timed && lift.reps ? startingLoad(coach, lift, lift.reps) : null;
		if (start) return out('start', start.kg !== lift.kg ? start.kg : null, start.kg || !v || v.counts !== 'added' ? `Start with ${load(start.kg)}` : `Start with ${start.reps} reps`, start.why);
		return out('start', null, 'First session', lift.timed ? 'Pick an effort you can hold for the whole set. It becomes your baseline.' : firstTime(v));
	}
	const tip = advise(sessions, today, { kg: lift.kg, increment: lift.increment, targetReps: lift.reps, targetRepsMax: lift.repsMax, timed: lift.timed }), strength = lift.timed ? null : coach.strengthOf(sessions);
	// The long view: a load far below or above what the last months say is worth a word even when the last session looks normal.
	if (strength && strength.sessions >= 4 && strength.sd <= 0.045 && lift.kg != null && lift.reps && tip.kind !== 'ease') {
		const k = coach.curveOf(sessions).k, whole = wholeLoad(lift.kg, base, helped), top = rirAt(strength.total, whole, lift.repsMax ?? lift.reps, k) ?? 0, least = rirAt(strength.total, whole, lift.reps, k) ?? 0, aim = RULES[athlete.goal].rir[1];
		const fit = snap(setLoadFrom(loadFor(strength.total, lift.repsMax ?? lift.reps, Math.max(1, aim - 1), k), base, helped), step, !helped);
		// Two steps at most. The estimate can wait a session, a joint cannot.
		const most = snap(setLoadFrom(whole * 1.05, base, helped), step), next = helped ? Math.max(fit, most) : Math.min(fit, Math.max(most, lift.kg + step));
		if (top >= aim + 1.5 && (helped ? next < lift.kg : next > lift.kg) && tip.kind !== 'deload') return out('up', next, helped ? `Room for less help: ${load(next)}` : `Ready for ${load(next)}`, `At this load you should have about ${Math.round(top)} reps left after ${lift.repsMax ?? lift.reps}. Your recent sets point to a max of ${load(Math.round(strength.total))}${base ? ', body included' : ''}.`);
		if (least < -1.5 && tip.kind === 'hold') { const down = snap(setLoadFrom(loadFor(strength.total, lift.reps, 1, k), base, helped), step, !helped); if (helped ? down > lift.kg : down < lift.kg) return out('ease', down, helped ? 'Take a little more help' : `Take it down to ${load(down)}`, `${lift.reps} reps here would be more than your recent sets support. Hit every rep, then climb.`); }
	}
	return { ...tip, instead: null };
}

export type BriefLift = {
	lift: Lift; rir: number | null; warm_up: WarmUp[]; last: { date: string; sets: { kg: number; reps: number | null; seconds: number | null; rir: number | null }[]; note: string | null } | null; advice: LiftAdvice;
	/** What would be a best today. */ beat: { kg: number; reps: number } | null; /** Max next to what it was four weeks ago, as a share. */ trend: number | null;
};
export type Brief = { date: string; name: string; workout_id: string; minutes: number; /** From earlier times, not from a formula. */ minutes_known: boolean; start: number | null; title: string; lines: string[]; lifts: BriefLift[]; avoid: number[] };
/** How long a workout really takes this person. */
export function minutesFor(coach: Coach, day: Day): { minutes: number; known: boolean } {
	const count = (d: Day) => d.lifts.reduce((n, l) => n + l.sets, 0), rows = coach.facts.logs.filter((log) => isFinished(log) && (log.duration_seconds ?? 0) >= 600 && log.duration_seconds! <= 4 * 3600).slice(-60).flatMap((log) => { const sets = (log.workout_snapshot?.exercises ?? []).reduce((n, row) => n + exerciseSession(row, log.workout_date).sets.length, 0); return sets >= 4 ? [{ own: log.template_id === day.id, per: log.duration_seconds! / 60 / sets }] : []; });
	const own = rows.filter((r) => r.own).slice(-8), use = own.length >= 3 ? own : rows.length >= 5 ? rows : null;
	return use ? { minutes: Math.round(median(use.map((r) => r.per)) * count(day)), known: true } : { minutes: minutesOf(day), known: false };
}
export function brief(coach: Coach, date = coach.facts.today, day: Day | null = coach.dayOn(date)): Brief | null {
	if (!day?.lifts.length) return null;
	const { today, load, athlete } = coach.facts, planned = coach.planOn(date, day), now = date === today, ready = now ? coach.readiness : null, { minutes, known } = minutesFor(coach, day), lines: string[] = [];
	const lifts = (planned?.targets ?? day.lifts.map((lift) => ({ lift, rir: null, hold: false }))).map((t): BriefLift => {
		const eased = now ? coach.ease(t.lift) : { lift: t.lift, rir: 0, why: [] }, { lift } = eased, all = coach.sessionsOf(lift), sessions = all.filter((s) => s.date < date), last = sessions.at(-1), v = variationOf(lift), base = coach.baseFor(v), helped = v?.counts === 'assist', strength = coach.strengthOf(all), points = coach.pointsOf(all), best = Math.max(0, ...points.map((p) => p.value)), k = coach.curveOf(all).k;
		const whole = lift.kg != null ? wholeLoad(lift.kg, base, helped) : 0, need = repsToBeat(best, whole, coach.curveOf(all)), reach = strength && whole ? Math.floor(k * (strength.total * 1.02 / whole - 1)) : 0;
		const before = points.filter((p) => p.date <= addDays(today, -28)).slice(-3).map((p) => p.value);
		const advice = adviseLift(coach, lift, { hold: t.hold || eased.why.length > 0, rir: t.rir }), lighter = advice.kind === 'ease' || advice.kind === 'deload';
		return {
			lift, rir: t.rir == null ? null : t.rir + eased.rir, advice, beat: !lighter && need && need <= reach && need <= Math.min(12, (lift.repsMax ?? lift.reps) + 2) ? { kg: lift.kg!, reps: need } : null,
			warm_up: !lift.timed && lift.kg && (v?.equipment === 'barbell' || lift.kg >= 40) && v?.counts === 'total' ? warmUp(lift.kg, lift.reps, v.equipment === 'barbell' ? 20 : 0) : [], trend: strength && before.length ? Math.round((strength.total / median(before) - 1) * 1000) / 1000 : null,
			last: last ? { date: last.date, sets: work(last).map((s) => ({ kg: s.kg, reps: s.reps, seconds: s.seconds, rir: s.rir })), note: last.note || null } : null
		};
	});
	const { back } = coach, sore = ready?.avoid ?? [], aches = lifts.filter((l) => l.advice.instead);
	if (back) lines.push(back.why);
	if (ready?.certain) lines.push(ready.state === 'normal' ? [...ready.parts].sort((a, b) => a.score - b.score)[0].why : `${ready.title}. ${ready.advice}`);
	if (ready?.expect && Math.abs(ready.expect.change) >= 0.015) lines.push(ready.expect.why);
	if (sore.length) lines.push(`${sore.map(muscleName).join(' and ')} ${sore.length > 1 ? 'are' : 'is'} not back yet. Keep ${sore.length > 1 ? 'their' : 'its'} sets easy.`);
	if (aches.length) lines.push(`${aches.map((l) => l.lift.name).join(' and ')} hurt last time. There is a gentler choice ready.`);
	if (athlete.minutes && minutes > athlete.minutes + 5) lines.push(`This usually takes you ${minutes} minutes and you have ${athlete.minutes}. Pair the smaller lifts or drop the last one.`);
	const records = lifts.filter((l) => l.beat), up = lifts.filter((l) => l.advice.kind === 'up' && l.advice.kg != null), start = coach.agenda.plannedOn(date).find((p) => p.day?.id === day.id)?.start ?? null;
	if (records.length && ready?.state !== 'rest') lines.push(`A best is within reach: ${records.slice(0, 2).map((l) => `${l.lift.name} ${load(l.beat!.kg)} × ${l.beat!.reps}`).join(', ')}.`);
	return { date, name: day.name, workout_id: day.id, minutes, minutes_known: known, start, lines, lifts, avoid: sore, title: back ? 'Ease back in' : ready?.certain && ready.state !== 'normal' ? ready.title : records.length ? 'A best is within reach' : up.length ? `${up.length === 1 ? up[0].lift.name : `${up.length} lifts`} can go up` : planned ? `Week ${planned.week.n}: ${planned.week.phase}` : 'Train as planned' };
}

/** The next set of a lift, from the ones done today. Null when live advice is switched off. */
export function live(coach: Coach, lift: Lift, done: LoggedSet[], planned: { rir: number | null } = { rir: null }): LiveAdvice | null {
	const { athlete, today, load } = coach.facts; if (!athlete.tuning.live) return null;
	const all = coach.sessionsOf(lift), v = variationOf(lift), base = coach.baseFor(v), helped = v?.counts === 'assist', ready = coach.readiness, rests = restsOf({ sets: done });
	// Help from a machine cannot be weighed without knowing the body it lifts.
	const strength = coach.strengthOf(all.some((s) => s.date === today) ? all.filter((s) => s.date < today) : all), rules = RULES[athlete.goal];
	return liveSet({ lift, done, rir: planned.rir ?? Math.round((rules.rir[0] + rules.rir[1]) / 2), strength, curve: coach.curveOf(all), drop: coach.dropOff, base, assisted: helped, step: stepOf(lift, v), goal: athlete.goal, expect: ready.certain ? ready.expect?.change ?? 0 : 0, best: Math.max(0, ...coach.pointsOf(all).map((p) => p.value)), rested: rests.at(-1) ?? null, push: ready.certain && ready.state === 'push', load });
}

/** Sets of a running session that hold something, the way the engines read them. */
export function setsDone(ex: Exercise, detail: SessionDetail, reps: Record<string, number>, seconds: Record<string, number> = {}): LoggedSet[] {
	const timed = ex.exercise_type === 'time';
	return Array.from({ length: setTotal(detail, ex) }, (_, i): LoggedSet => { const key = setKey(ex.id, i), own = detail.sets[key]; return { index: i, kind: own?.type ?? 'working', reps: timed ? null : reps[key] ?? null, seconds: timed ? seconds[key] ?? null : null, kg: setLoad(detail, ex, i) ?? 0, distance: own?.distance ?? 0, rir: own?.rir ?? null, prs: [], at: own?.at ?? null }; })
		.filter((set) => set.reps || set.seconds).sort((a, b) => (a.at ?? 0) - (b.at ?? 0) || a.index - b.index);
}
/** The one line of advice for a lift right now: how to start it, or what the sets so far say about the next one. */
export function tipFor(coach: Coach, ex: Exercise, detail: SessionDetail, reps: Record<string, number>, running: boolean): Pick<Advice, 'kg' | 'title' | 'why'> {
	const lift = liftOf(ex), target = detail.plan?.targets[ex.id], done = running ? setsDone(ex, detail, reps) : [], next = done.some((set) => set.kind !== 'warmup') ? live(coach, { ...lift, sets: setTotal(detail, ex) - Object.entries(detail.sets).filter(([key, set]) => key.startsWith(`${ex.id}-`) && set.type === 'warmup').length }, done, { rir: target?.rir ?? null }) : null;
	return next ?? adviseLift(coach, lift, { hold: !!target?.hold, rir: target?.rir ?? null });
}

export type DebriefLift = { name: string; /** Whole load for one rep that day, and what was expected. */ max: number | null; expected: number | null; verdict: 'best' | 'above' | 'as_expected' | 'below' | 'first' | null; rest_seconds: number | null; /** Strength lost from the first set to the last. */ faded: number | null; next: { kg: number | null; reps: number; why: string } | null; pain: number | null };
export type Debrief = { date: string; title: string; lines: string[]; lifts: DebriefLift[]; sets: number; minutes: number | null; effort: number | null; muscles: { muscle: number; sets: number; ready_in_hours: number }[]; ask: ('effort' | 'enjoyment' | 'pain' | 'reserve')[] };
/** What a finished workout was worth, and what to change next time. */
export function debrief(coach: Coach, log: WorkoutHistory): Debrief {
	const date = log.workout_date, { tuning } = coach.facts.athlete, key = logKey(log), rows: DebriefLift[] = [], rirs: number[] = [], rests: number[] = []; let sets = 0, unrated = 0;
	// Count a top set and back-off blocks once, even for a detached log from
	// the API. A single next-load prescription doesn't fit different blocks.
	const blocks = new Map<string, NonNullable<typeof log.workout_snapshot.exercises>>();
	for (const row of log.workout_snapshot?.exercises ?? []) {
		const id = identityOf(row);
		const list = blocks.get(id) ?? [];
		list.push(row);
		blocks.set(id, list);
	}
	for (const [s] of allHistories([log])) {
		const group = blocks.get(identityOf(s))!;
		const row = group[0], all = coach.sessionsOf(s), own = work(s);
		if (!own.length) continue;
		sets += own.length; for (const set of own) if (set.rir != null) rirs.push(set.rir); else if (!s.timed && set.kind === 'working') unrated++;
		const rest = restsOf(s).filter((n): n is number => n != null); rests.push(...rest);
		const v = variationOf(s), base = coach.baseFor(v), helped = v?.counts === 'assist',
			dayBase = base ? coach.baseFor(v, date) || base : 0,
			unknownAssistance = helped && dayBase <= Math.max(...own.map(set => set.kg)),
			curve = coach.curveOf(all), past = all.filter((x) => x !== s && x.date <= date && (!x.log || logKey(x.log) < key));
		const before = !s.timed && past.length && !unknownAssistance ? estimate(coach.loaded(past), date, { curve, after: tuning.fade_after, rate: tuning.fade_rate, before: setsBefore, usual: coach.usualReserve }, dayBase) : null;
		const of = (set: LoggedSet) => maxFrom(wholeLoad(set.kg, dayBase, helped), set.reps ?? 0, set.kind === 'failure' ? 0 : set.rir ?? coach.usualReserve, curve), seen = s.timed || unknownAssistance ? 0 : Math.max(0, ...own.map(of)), best = Math.max(0, ...coach.pointsOf(past).map((p) => p.value)), off = before && seen ? seen / before.total - 1 : null, rated = own.some((set) => set.rir != null || set.kind === 'failure'), edge = Math.max(0.02, before?.sd ?? 0), ends = !unknownAssistance && own.length >= 3 && of(own[0]) && of(own.at(-1)!) ? 1 - of(own.at(-1)!) / of(own[0]) : null;
		const reps = row.target_reps ?? own[0].reps ?? 0, goal = row.target_reps_max && row.target_reps_max > reps ? row.target_reps_max : reps, step = row.increment ?? (v?.jump || 2.5), hit = step > 0 && own.length >= (row.target_sets ?? 1) && own.every(set => set.kind === 'working' && set.kg === s.topKg && set.rir !== 0 && (set.reps ?? 0) >= goal), short = own.filter((set) => (set.reps ?? 0) < reps).length, spare = own.flatMap((set) => set.rir != null ? [set.rir] : []), up = snap(setLoadFrom(wholeLoad(s.topKg, dayBase, helped) + step, dayBase, helped), step, helped);
		rows.push({
			name: s.name, max: seen || null, expected: before?.total ?? null, rest_seconds: rest.length ? Math.round(median(rest)) : null, faded: ends == null ? null : Math.round(ends * 1000) / 1000, pain: s.pain?.level ?? null,
			verdict: !past.length ? 'first' : s.timed ? null : best && seen > best * 1.001 ? 'best' : off == null ? null : off > edge ? 'above' : off < -edge && rated ? 'below' : 'as_expected',
			next: s.timed || !reps || group.length > 1 ? null : (s.pain?.level ?? 0) >= 3 ? { kg: null, reps, why: 'It hurt. Go lighter next time or choose something gentler.' } : unknownAssistance
				? { kg: null, reps, why: 'Check your body weight and the machine assistance before changing the load.' }
				: hit && !(spare.length && mean(spare) < 0.5) ? { kg: s.topKg || v?.counts === 'added' ? up : null, reps, why: s.topKg || v?.counts === 'added' ? 'Every set reached the target. Take the next step.' : 'Every set reached the target. Add reps or a harder version.' }
				: step > 0 && short >= Math.max(2, own.length / 2) ? { kg: snap(setLoadFrom(wholeLoad(s.topKg, dayBase, helped) * 0.95, dayBase, helped), step, !helped), reps, why: 'Most sets came up short. A little less load gives more good reps.' } : { kg: s.topKg, reps: Math.min(goal, Math.min(...own.map((set) => set.reps ?? 0)) + 1), why: 'Same load. Add a rep to the weakest set.' }
		});
	}
	const bests = rows.filter((r) => r.verdict === 'best'), judged = rows.filter((r) => r.max && r.expected), mood = judged.length ? median(judged.map((r) => r.max! / r.expected! - 1)) : null, lines: string[] = [], minutes = log.duration_seconds ? Math.round(log.duration_seconds / 60) : null;
	if (bests.length > 1) lines.push(`New best on ${bests.slice(0, 3).map((r) => r.name).join(', ')}.`);
	if (mood != null && Math.abs(mood) >= 0.025) lines.push(mood > 0 ? `You were about ${Math.round(mood * 100)}% stronger than expected.` : `About ${Math.round(-mood * 100)}% below your usual strength. One such day means nothing; two or three in a row mean rest.`);
	const rested = rests.length >= 5 ? median(rests) : null, fade = rows.flatMap((r) => r.faded != null ? [r.faded] : []); if (rested != null && rested < 75 && fade.length && mean(fade) > 0.1) lines.push(`You rested about ${Math.round(rested)} seconds and lost ${Math.round(mean(fade) * 100)}% by the last sets. Another minute would keep them useful.`);
	if (rirs.length >= 5 && mean(rirs) >= 4) lines.push(`Your sets ended with about ${Math.round(mean(rirs))} reps left. One to three does more.`);
	const usual = coach.facts.logs.filter((x) => isFinished(x) && x.template_id && x.template_id === log.template_id && logKey(x) < key).slice(-8), typical = usual.length >= 3 ? median(usual.map((x) => loadOf(x).strain)) : null, strain = loadOf(log).strain; if (typical && strain > typical * 1.35) lines.push('A much bigger session than usual for this workout. Expect to feel it for a day longer.');
	const fresh = new Map(freshness(coach.facts.logs, coach.facts.today, null, coach.speed, tuning.ready_from, { now: coach.facts.now, startOf: (x) => coach.startOf(x), others: coach.others }).map((f) => [f.muscle, f])), muscles = [...muscleSets([log], date, date, coach.savedRef)].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([muscle, n]) => ({ muscle, sets: Math.round(n * 10) / 10, ready_in_hours: fresh.get(muscle)?.ready_in_hours ?? 0 }));
	const recent = daysBetween(date, coach.facts.today) <= 1, ask: Debrief['ask'] = recent ? [...(log.effort == null ? ['effort' as const] : []), ...(log.enjoyment == null ? ['enjoyment' as const] : []), ...(unrated >= 4 && unrated > rirs.length ? ['reserve' as const] : [])] : [];
	return { date, title: bests.length ? bests.length === 1 ? `New best on ${bests[0].name}` : `${bests.length} new bests` : mood != null && mood >= 0.025 ? 'A strong day' : mood != null && mood <= -0.04 ? 'A hard day, and you showed up' : 'Work done', lines, lifts: rows, sets, minutes, effort: rirs.length >= 3 ? Math.round(mean(rirs) * 10) / 10 : null, muscles, ask };
}

/** Muscles a day works hard, most first. */
export const targetsOf = (day: Day): number[] => { const by = new Map<number, number>(); for (const l of day.lifts) for (const [id, share] of shareOf(l)) if (share >= 0.5) by.set(id, (by.get(id) ?? 0) + l.sets * share); return [...by].sort((a, b) => b[1] - a[1]).map(([id]) => id); };
