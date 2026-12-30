/** Goals, routine analysis, training blocks, readiness, insights, charts, everyday activity and the calculators. */
import { addDays, daysBetween } from '$lib/dates';
import { allRecords, resolve } from '$lib/catalog/engine';
import { EQUIPMENT, JOINTS, MUSCLES, PATTERNS, SPORTS } from '$lib/catalog/vocab';
import { chart, CHARTS, type ChartName } from '$lib/coach/charts';
import { Coach, readFacts } from '$lib/coach/coach';
import { siteOf, type TrackedRow } from '$lib/coach/body';
import { wholeLoad, setLoadFrom } from '$lib/coach/estimate';
import { isMark, MARKS } from '$lib/coach/marks';
import { asRequest } from './side';
import { summarizeActivity, silentFor, withoutTwins, type ActivitySession } from '$lib/coach/activity';
import { adaptTo, type Analysis } from '$lib/coach/analyze';
import { GOALS, LEVELS, NUDGES, packAthlete, PARTS, readAthlete, type Athlete, type NudgeKind } from '$lib/coach/athlete';
import { adjustBlock, blockEnd, buildBlock, MODELS, PHASES, readBlock, weekAt, workWeeks, type Adjustment, type Block, type Model, type PlannedDay, type Target } from '$lib/coach/block';
import { forecast } from '$lib/coach/forecast';
import { planNudges } from '$lib/coach/nudges';
import type { Readiness } from '$lib/coach/recovery';
import { readRoutine, type Routine } from '$lib/coach/routine';
import { attempts, loadFor, maxFrom, nextSet, snap, warmUp } from '$lib/coach/strength';
import { readPreferences } from '$lib/preferences';
import { weekStartOf } from '$lib/training/analytics';
import { clockText, TAGS } from '$lib/coach/tuning';
import { muscleName, variationOf } from '$lib/training/library';
import { toDisplayLoad, type LoadUnits } from '$lib/units';
import { ApiError, dayStart, invalid, missing, timestamp, type Context } from './core';
import { closest, findExercise, mass, minuteOfDay, note, number, oneOrMany, only, text } from './input';
import { agendaOut, disciplineOut, planOut } from './day';
import { allLogs, exerciseBy, optional, plan, routineBy } from './reads';
import type { Param, Route } from './routes';
import { load, WEEKDAYS, weekday, type Plan, type plannedWorkout } from './shape';

type Json = Record<string, any>;
const round = (n: number, by = 10) => Math.round(n * by) / by;
const iso = (value: string) => new Date(value).toISOString();

/* ---- what the coach knows ---- */
/** Tracked numbers that are body measurements. The rest of what someone tracks stays in the database. */
async function bodyRows(ctx: Context, from: string): Promise<TrackedRow[]> {
	const own = (await ctx.call('metrics') as Json[]).filter((m) => siteOf(m.name, m.unit ?? '')).slice(0, 9);
	return Promise.all(own.map(async (m) => ({ name: m.name, unit: m.unit ?? '', values: Object.fromEntries((await ctx.call('metric_logs', { metric_id: m.id, from, limit: 400 }) as Json[]).map((l) => [l.log_date, Number(l.value)])) })));
}
/** `light` leaves out what only the long views need. `near` keeps the days around one date. */
export async function coachFor(ctx: Context, use: { plan?: Plan; logs?: Json[]; light?: boolean; near?: string; view?: 'agenda' | 'discipline' | 'sleep' } = {}): Promise<Coach> {
	const today = await ctx.today(), zone = await ctx.timeZone(), minuteOf = await ctx.minuteOf(), { near, view } = use;
	const sleepOnly = view === 'sleep';
	const noPlan: Plan = { routines: [], templates: [], week: [], schedule: [], exercises: [], plans: [] };
	const [account, own, logs, blocks, days, checkIns, readings, library, sessions, stats] = await Promise.all([
		ctx.account(), sleepOnly ? noPlan : use.plan ?? plan(ctx), sleepOnly ? [] : use.logs ?? allLogs(ctx, {}, true), view ? [] : optional(ctx.call('blocks', { status: 'active' }), []),
		use.light || view === 'agenda' ? [] : optional(ctx.call('activity', { from: addDays(today, -400), limit: 500 }), []), near ? optional(ctx.call('check_ins', { from: near, to: near, limit: 1 }), []) : use.light ? [] : optional(ctx.call('check_ins', { from: addDays(today, -400), limit: 500 }), []),
		sleepOnly || view === 'agenda' ? [] : ctx.call('readings', { from: dayStart(zone, addDays(today, use.light ? -60 : -400)), limit: use.light ? 60 : 500 }), use.light || view ? [] : ctx.call('exercises'),
		sleepOnly ? [] : near ? optional(ctx.call('activity_sessions', { from: dayStart(zone, near), to: dayStart(zone, addDays(near, 1)), limit: 100 }), []) : use.light ? [] : optional(ctx.call('activity_sessions', { from: dayStart(zone, addDays(today, -400)), limit: 1000 }), []),
		use.light || near || view ? [] : bodyRows(ctx, addDays(today, -400))
	]);
	return new Coach(readFacts({ today, logs: logs as any, preferences: account?.preferences, profile: account?.profile, plan: own, library, blocks, days, sessions: withoutTwins(sessions as ActivitySession[]), checkIns, readings, stats, plans: own.plans, dayOf: await ctx.dayOf(), minuteOf, now: minuteOf(ctx.clock()), load: (kg) => `${toDisplayLoad(kg, ctx.units)} ${ctx.units}` }));
}
/** What is needed around one day, for /today: its sessions, and what the running block wants. */
export async function dayFor(ctx: Context, date: string, own: Plan): Promise<{ coach: Coach; phase: string | null }> {
	const coach = await coachFor(ctx, { plan: own, logs: await allLogs(ctx, { from: addDays(date, -120), statuses: [0, 1, 2, 3] }), light: true, near: date }), { block } = coach.facts, week = block && weekAt(block, date);
	return { coach, phase: block && week ? `${block.name}, week ${week.n} of ${block.weeks.length}: ${PHASES[week.phase]}` : null };
}
/** Lay the block's targets over the planned workout. */
export function bend(planned: ReturnType<typeof plannedWorkout>, day: PlannedDay, units: LoadUnits) {
	const targets = new Map(day.targets.map((t) => [t.lift.id, t]));
	return { ...planned, exercises: planned.exercises.map((ex) => { const t = targets.get(ex.id); return t ? { ...ex, sets: t.lift.sets, reps: t.lift.timed ? null : t.lift.reps, reps_max: t.lift.repsMax, weight: load(t.lift.kg, units), rest_seconds: t.lift.rest, target_rir: t.rir, why: t.why } : ex; }) };
}
export async function exportCoach(ctx: Context) {
	const [account, blocks, activity, sessions, checkIns] = [await ctx.account(), await optional(ctx.call('blocks'), []), await optional(ctx.list('activity', {}, (row) => row.day), []), await optional(ctx.list('activity_sessions', {}, (row) => row.started_at), []), await optional(ctx.list('check_ins', {}, (row) => row.day), [])];
	const all = await plan(ctx, false);
	return { goals: goalsOut(ctx, readAthlete(account?.profile?.training), null), settings: readAthlete(account?.profile?.training).tuning, planned_sessions: all.plans.map((p) => planOut(p, all)), blocks: blocks.flatMap((row: Json) => { const b = readBlock(row); return b ? [blockOut(b, null, '')] : []; }), activity: activity.map(dayOut), activity_sessions: sessions.map(tripOut), check_ins: checkIns.map(checkInOut) };
}

/* ---- answers ---- */
const names = (ids: number[]) => ids.map(muscleName);
const goalsOut = (ctx: Context, a: Athlete, level: string | null) => ({
	goal: a.goal, about: GOALS[a.goal], sport: a.sport ? SPORTS[a.sport] : null, level: a.level ?? level ?? 'beginner', level_chosen: !!a.level, days_per_week: a.days_per_week, minutes: a.minutes, focus: names(a.focus), protect: a.protect.map((code) => JOINTS[code]),
	step_goal: a.step_goal, sleep_goal: a.sleep_goal, targets: a.targets.map((t) => ({ exercise: t.name, weight: load(t.kg, ctx.units)!, reps: t.reps, by: t.by })),
	weight_target: a.weight_target ? { weight: toDisplayLoad(a.weight_target.kg, ctx.units), by: a.weight_target.by } : null, event: a.event, pauses: a.pauses.map((p) => ({ from: p.from, to: p.to, why: p.why })), set_ranges: Object.entries(a.volume).map(([id, [low, high, most]]) => ({ muscle: muscleName(Number(id)), low, high, most })),
	notifications: { on: a.nudges.on, from: a.nudges.from, to: a.nudges.to, kinds: a.nudges.kinds }
});
const targetOut = (t: Target, units: LoadUnits) => ({
	exercise: t.lift.name, catalog_key: t.lift.catalog_key, sets: t.lift.sets, reps: t.lift.timed ? null : t.lift.reps, reps_max: t.lift.repsMax, seconds: t.lift.timed ? t.lift.seconds : null, weight: load(t.lift.kg, units), rest_seconds: t.lift.rest,
	superset_with_next: t.lift.linked, target_rir: t.rir, percent_of_max: t.share ? Math.round(t.share * 100) : null, why: t.why || null
});
export const workoutsOut = (routine: Routine, units: LoadUnits) => routine.days.map((day) => ({
	workout: day.name, days: routine.slots.flatMap((slot, i) => slot === day.id ? [routine.weekly ? WEEKDAYS[i] : String(i + 1)] : []),
	exercises: day.lifts.map((lift) => targetOut({ lift, rir: null, share: null, hold: false, why: '' }, units))
}));
const plannedOut = (p: PlannedDay, units: LoadUnits) => ({ date: p.date, weekday: weekday(p.date), week: p.week.n, phase: p.week.phase, workout: p.day.name, exercises: p.targets.map((t) => targetOut(t, units)) });
const blockOut = (b: Block, routine: string | null, today: string) => ({
	id: b.id ?? null, name: b.name, status: b.status, goal: b.goal, model: b.model, about: MODELS[b.model].about, routine, starts_on: b.starts_on, ends_on: blockEnd(b), event: b.settings.event ?? null, current_week: today && b.status === 'active' ? weekAt(b, today)?.n ?? null : null,
	weeks: b.weeks.map((w) => ({ week: w.n, starts_on: addDays(b.starts_on, (w.n - 1) * 7), phase: w.phase, why: w.why, main_lifts: w.main.map((a) => ({ focus: a.kind, reps: a.reps, rir: a.rir, sets_factor: a.sets })), other_lifts: { rir: w.side.rir, sets_factor: w.side.sets } }))
});
const analysisOut = (coach: Coach, routine: Routine, a: Analysis) => {
	const day = new Map(routine.days.map((d) => [d.id, d])), lift = new Map(routine.days.flatMap((d) => d.lifts).map((l) => [l.id, l.name]));
	return {
		routine: routine.name, score: round(a.score), grade: a.grade, goal: coach.facts.athlete.goal, level: coach.level, scores: a.parts, strengths: a.strengths,
		findings: a.findings.map((f) => ({ id: f.id, area: PARTS[f.part], severity: f.level, title: f.title, why: f.why, fix: f.fix, workout: f.day ? day.get(f.day)?.name ?? null : null, exercise: f.lift ? lift.get(f.lift) ?? null : null, cost: round(f.cost), automatic: f.changes.length > 0 })),
		muscles: a.muscles.map((m) => ({ muscle: muscleName(m.muscle), sets: round(m.sets), direct_sets: round(m.direct), days: m.days, useful_low: m.span.low, useful_high: m.span.high, most: m.span.max, state: m.state })),
		regions: a.regions.map((r) => ({ region: r.name, muscle: muscleName(r.muscle), sets: round(r.sets) })), patterns: a.patterns.map((r) => ({ pattern: PATTERNS[r.pattern] ?? r.pattern, sets: round(r.sets) })),
		workouts: a.days.map((d) => ({ workout: d.name, minutes: d.minutes, sets: d.sets, fatigue: round(d.fatigue), times_per_week: round(d.times, 100) })), joints: a.joints.map((j) => ({ joint: JOINTS[j.joint] ?? j.joint, stress: round(j.stress), limit: j.limit })),
		reps: { heavy: round(a.reps.heavy), middle: round(a.reps.middle), high: round(a.reps.high) }, weekly: { sessions: round(a.weekly.sessions), sets: round(a.weekly.sets), minutes: Math.round(a.weekly.minutes) }
	};
};
const readinessOut = (r: Readiness, coach: Coach) => ({
	date: coach.facts.today, score: r.score, state: r.state, certain: r.certain, title: r.title, advice: r.advice, signals: r.parts.map((p) => ({ signal: p.key, score: p.score, why: p.why })), sets_factor: r.sets, extra_rir: r.rir, avoid: names(r.avoid), expect: r.expect ? { change_percent: round(r.expect.change * 100), why: r.expect.why } : null,
	muscles: coach.freshness.filter((m) => m.last || m.fresh < 100).map((m) => ({ muscle: muscleName(m.muscle), fresh: m.fresh, ready_in_days: m.ready_in_days, ready_in_hours: m.ready_in_hours, last_trained: m.last, sets_7d: m.sets_7d }))
});
const insightsOut = (coach: Coach) => coach.insights.map((i) => ({ id: i.id, kind: i.kind, tone: i.tone, title: i.title, body: i.body, exercise: i.about?.lift ?? null, muscle: i.about?.muscle ? muscleName(i.about.muscle) : null }));
const dayOut = (d: Json) => ({ date: d.day, steps: d.steps, distance_m: d.distance_m, floors: d.floors, active_minutes: d.active_minutes, vigorous_minutes: d.vigorous_minutes, sleep_minutes: d.sleep_minutes, resting_hr: d.resting_hr, hrv_ms: d.hrv_ms, night: d.night ? { bed: clockText(d.night.from), wake: clockText(d.night.to), awake_minutes: d.night.awake ?? null, wakings: d.night.wakings ?? null, source: d.night.kind } : null,
	phone: d.phone ? { screen_minutes: d.phone.screen ?? null, pickups: d.phone.pickups ?? null, late_minutes: d.phone.late ?? null } : null, steps_by_hour: d.hours ?? [], sources: Object.keys(d.readings ?? {}) });
const tripOut = (s: Json) => ({ id: s.id, kind: s.kind, started_at: iso(s.started_at), ended_at: iso(s.ended_at), minutes: Math.round((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60000), steps: s.steps, distance_m: s.distance_m, source: s.source });
const named = (row: Json | null, read: (key: string) => string) => Object.fromEntries(Object.entries(row ?? {}).map(([key, value]) => [read(key), value]));
const checkInOut = (c: Json) => ({ date: c.day, sleep_hours: c.sleep_hours == null ? null : Number(c.sleep_hours), sleep_quality: c.sleep_quality, energy: c.energy, stress: c.stress, soreness: c.soreness, sore: named(c.sore, (id) => muscleName(Number(id))), pain: named(c.pain, (code) => JOINTS[code] ?? code), bed: c.bed_minute == null ? null : clockText(c.bed_minute), wake: c.wake_minute == null ? null : clockText(c.wake_minute), tags: c.tags ?? [], marks: c.marks ?? {}, note: c.note });
async function activityOut(coach: Coach) {
	const { days, today, now } = coach.facts, a = summarizeActivity(days, today, coach.stepGoal, Math.floor(now / 60));
	return {
		date: today, steps: a.today.steps, goal: a.today.goal, left: a.today.left, pace: a.today.pace, average_7d: a.average, average_before: a.before, change: a.change == null ? null : round(a.change, 1000), streak_days: a.streak, best: a.best ? { date: a.best.day, steps: a.best.steps } : null,
		suggested_goal: a.suggested_goal, active_minutes_7d: a.active_week, active_goal: a.active_goal, sleep: a.sleep ? { average_minutes: a.sleep.average, last_night_minutes: a.sleep.last, spread_minutes: a.sleep.regular } : null, busiest_hour: a.busiest_hour,
		weekdays: a.weekday.map((w) => ({ weekday: WEEKDAYS[w.day], steps: w.steps })), days_since_last_count: silentFor(days, today)
	};
}

/* ---- reading what was sent ---- */
/** A code or its name, any case. */
function choose<T extends string>(value: unknown, from: Record<T, string>, at: string): T {
	const wanted = String(value).trim().toLowerCase(), entries = Object.entries(from) as [T, string][];
	const found = entries.find(([code, name]) => code.toLowerCase() === wanted || name.toLowerCase() === wanted);
	if (!found) { const meant = closest(wanted, entries.map(([, name]) => name)); throw invalid(`${at}: "${value}" is not known`, at, `${meant ? `Did you mean ${meant}? ` : ''}Use ${entries.map(([code, name]) => /^[a-z_]{4,}$/.test(code) ? code : name).join(', ')}.`); }
	return found[0];
}
const MUSCLE_NAMES = Object.fromEntries(Object.keys(MUSCLES).map((id) => [id, muscleName(Number(id))]));
const listOf = (value: unknown, at: string, max: number): unknown[] => { if (!Array.isArray(value) || value.length > max) throw invalid(`${at} must be a list of at most ${max}`, at); return value; };
/** Equipment by code or name: bars and machines, and things such as a bench or a rack. */
export const readKit = (value: unknown, at: string): string[] => { const needs = new Set(allRecords().flatMap((row) => resolve(row.id)?.needs ?? [])), kinds = { ...Object.fromEntries([...needs].map((n) => [n, n])), ...EQUIPMENT }; return [...new Set(listOf(value, at, 60).map((k) => choose(k, kinds, at)))]; };
const pick = (value: unknown, choices: readonly string[], at: string): string => { if (!choices.includes(String(value))) throw invalid(`${at} must be ${choices.join(', ')}`, at); return String(value); };
const bool = (value: unknown, at: string) => { if (typeof value !== 'boolean') throw invalid(`${at} must be true or false`, at); return value; };
const goalProps = {
	goal: { type: 'string', enum: Object.keys(GOALS) }, sport: { type: ['string', 'null'], description: 'Such as Powerlifting or Running' }, level: { type: ['string', 'null'], enum: [...Object.keys(LEVELS), null], description: 'Null lets the app judge from your log' },
	days_per_week: { type: ['integer', 'null'] }, minutes: { type: ['integer', 'null'], description: 'Time you have per session' }, focus: { type: 'array', items: { type: 'string' }, description: 'Up to 6 muscles that should get more work' }, protect: { type: 'array', items: { type: 'string' }, description: 'Joints to go easy on' },
	step_goal: { type: 'integer' }, sleep_goal: { type: 'number', description: 'Hours' }, targets: { type: 'array', items: { type: 'object', required: ['exercise', 'weight'], properties: { exercise: { type: 'string' }, weight: { type: ['number', 'string'] }, reps: { type: 'integer' }, by: { type: ['string', 'null'] } } }, description: 'Lifts to reach. Replaces the list' },
	weight_target: { type: ['object', 'null'], properties: { weight: { type: ['number', 'string'] }, by: { type: ['string', 'null'] } } }, event: { type: ['object', 'null'], properties: { name: { type: 'string' }, date: { type: 'string' } }, description: 'A meet or a match to be at your best for' },
	pauses: { type: 'array', items: { type: 'object', required: ['from', 'to'], properties: { from: { type: 'string' }, to: { type: 'string' }, why: { type: ['string', 'null'] } } }, description: 'Holidays, injuries and other breaks. Nothing in them counts as missed. Replaces the list' },
	set_ranges: { type: 'array', items: { type: 'object', required: ['muscle', 'low', 'high', 'most'], properties: { muscle: { type: 'string' }, low: { type: 'number' }, high: { type: 'number' }, most: { type: 'number' } } }, description: 'Your own weekly set ranges for single muscles. Replaces the list' },
	notifications: { type: 'object', properties: { on: { type: 'boolean' }, from: { type: 'string', description: 'HH:MM' }, to: { type: 'string', description: 'HH:MM' }, kinds: { type: 'object', description: Object.entries(NUDGES).map(([kind, about]) => `${kind}: ${about}`).join('. ') } } }
};
async function editGoals(ctx: Context) {
	const body = only(ctx.body, Object.keys(goalProps), ''), account = await ctx.account(), next = readAthlete(account?.profile?.training);
	const by = async (value: unknown, at: string) => value == null ? null : ctx.date(String(value), at);
	if (body.goal !== undefined) next.goal = choose(body.goal, GOALS, 'goal');
	if (body.sport !== undefined) next.sport = body.sport === null ? null : choose(body.sport, SPORTS, 'sport');
	if (body.level !== undefined) next.level = body.level === null ? null : choose(body.level, LEVELS, 'level');
	if (body.days_per_week !== undefined) next.days_per_week = body.days_per_week === null ? null : number(body.days_per_week, 'days_per_week', 1, 7, true);
	if (body.minutes !== undefined) next.minutes = body.minutes === null ? null : number(body.minutes, 'minutes', 10, 240, true);
	if (body.focus !== undefined) next.focus = listOf(body.focus, 'focus', 6).map((m) => Number(choose(m, MUSCLE_NAMES, 'focus')));
	if (body.protect !== undefined) next.protect = listOf(body.protect, 'protect', 8).map((j) => choose(j, JOINTS, 'protect'));
	if (body.step_goal !== undefined) next.step_goal = number(body.step_goal, 'step_goal', 500, 100000, true);
	if (body.sleep_goal !== undefined) next.sleep_goal = number(body.sleep_goal, 'sleep_goal', 4, 12);
	if (body.targets !== undefined) {
		const library: Json[] = await ctx.call('exercises');
		next.targets = await Promise.all(listOf(body.targets, 'targets', 20).map(async (raw, i) => {
			const at = `targets[${i}]`, row = only(raw, ['exercise', 'weight', 'reps', 'by'], at), name = text(row.exercise, `${at}.exercise`, 60, true)!, own = findExercise(name, library as { id: string; name: string }[]) as Json | null;
			const kg = mass(row.weight, ctx.units, `${at}.weight`); if (kg < 0.5) throw invalid(`${at}.weight must be above 0`, `${at}.weight`);
			return { name: own?.name ?? name, catalog_key: own?.catalog_key ?? variationOf({ name })?.key ?? null, kg, reps: row.reps == null ? 1 : number(row.reps, `${at}.reps`, 1, 50, true), by: await by(row.by, `${at}.by`) };
		}));
	}
	if (body.weight_target !== undefined) {
		if (body.weight_target === null) next.weight_target = null;
		else { const row = only(body.weight_target, ['weight', 'by'], 'weight_target'), kg = mass(row.weight, ctx.units, 'weight_target.weight'); if (kg < 20 || kg > 400) throw invalid('weight_target.weight is not a body weight', 'weight_target.weight'); next.weight_target = { kg, by: await by(row.by, 'weight_target.by') }; }
	}
	if (body.event !== undefined) { if (body.event === null) next.event = null; else { const row = only(body.event, ['name', 'date'], 'event'); next.event = { name: text(row.name, 'event.name', 60, true)!, date: await ctx.date(String(row.date ?? ''), 'event.date') }; } }
	if (body.pauses !== undefined) next.pauses = await Promise.all(listOf(body.pauses, 'pauses', 40).map(async (raw, i) => {
		const at = `pauses[${i}]`, row = only(raw, ['from', 'to', 'why'], at), start = await ctx.date(String(row.from ?? ''), `${at}.from`), end = await ctx.date(String(row.to ?? ''), `${at}.to`);
		if (start > end) throw invalid(`${at}.from is after to`, `${at}.from`);
		return { from: start, to: end, why: text(row.why, `${at}.why`, 60) ?? null };
	}));
	if (body.set_ranges !== undefined) next.volume = Object.fromEntries(listOf(body.set_ranges, 'set_ranges', 27).map((raw, i) => {
		const at = `set_ranges[${i}]`, row = only(raw, ['muscle', 'low', 'high', 'most'], at), [low, high, most] = (['low', 'high', 'most'] as const).map((key) => number(row[key], `${at}.${key}`, 0, 60));
		if (low > high || high > most) throw invalid(`${at}: low, high and most must go up`, at);
		return [Number(choose(row.muscle, MUSCLE_NAMES, `${at}.muscle`)), [low, high, most]];
	}));
	if (body.notifications !== undefined) {
		const row = only(body.notifications, ['on', 'from', 'to', 'kinds'], 'notifications');
		if (row.on !== undefined) next.nudges.on = bool(row.on, 'notifications.on');
		for (const end of ['from', 'to'] as const) if (row[end] !== undefined) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(row[end]))) throw invalid(`notifications.${end} must be a time such as 08:00`, `notifications.${end}`); next.nudges[end] = String(row[end]); }
		if (row.kinds !== undefined) for (const [kind, on] of Object.entries(only(row.kinds, Object.keys(NUDGES), 'notifications.kinds'))) next.nudges.kinds[kind as NudgeKind] = bool(on, `notifications.kinds.${kind}`);
	}
	await ctx.call('save_athlete', { training: packAthlete(next) });
	ctx.forgetAccount();
	return goalsOut(ctx, next, (await coachFor(ctx)).level);
}

/** The request that turns the stored routine into the improved one. */
function difference(from: Routine, to: Routine) {
	const dayName = (i: number) => to.weekly ? WEEKDAYS[i].toLowerCase() : i + 1;
	return to.days.flatMap((day): Json[] => {
		const was = from.days.find((d) => d.id === day.id)!, held = new Map(was.lifts.map((l) => [l.id, l]));
		const days = to.slots.flatMap((slot, i) => slot === day.id ? [dayName(i)] : []), moved = days.join() !== from.slots.flatMap((slot, i) => slot === day.id ? [dayName(i)] : []).join();
		const exercises = day.lifts.map((l) => {
			const old = held.get(l.id), range = l.repsMax ? `${l.reps}-${l.repsMax}` : l.reps;
			if (!old) return { name: l.name.slice(0, 40).trim(), catalog_key: l.catalog_key, sets: l.sets, ...(l.timed ? { seconds: l.seconds } : { reps: range }), ...(l.kg ? { weight: l.kg } : {}), rest_seconds: l.rest, increment: l.increment, superset_with_next: l.linked };
			return { name: l.id, ...(l.sets !== old.sets ? { sets: l.sets } : {}), ...(!l.timed && (l.reps !== old.reps || l.repsMax !== old.repsMax) ? { reps: range } : {}), ...(l.kg !== old.kg && l.kg != null ? { weight: l.kg } : {}), ...(l.rest !== old.rest ? { rest_seconds: l.rest } : {}), ...(l.increment !== old.increment ? { increment: l.increment } : {}), superset_with_next: l.linked };
		});
		const same = JSON.stringify(day.lifts) === JSON.stringify(was.lifts);
		return same && !moved ? [] : [{ name: day.id, ...(same ? {} : { exercises }), ...(moved ? { days } : {}) }];
	});
}
async function routineFor(ctx: Context): Promise<{ coach: Coach; routine: Routine; row: Json }> {
	const all = await plan(ctx, false), row = await routineBy(ctx, ctx.params.routine, all), routine = readRoutine(all as any, row.id)!;
	const coach = await coachFor(ctx, { plan: { ...all, routines: all.routines.map((r) => ({ ...r, active: r.id === row.id })) } });
	if (!coach.analysis) throw invalid(`${row.name} has no exercises on its schedule yet`, 'routine', 'Give its workouts exercises and days first.');
	return { coach, routine, row };
}
const uuid = (value: string) => { if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw missing('There is nothing with this id'); return value.toLowerCase(); };
async function blockBy(ctx: Context): Promise<Block> {
	const active = ctx.params.block === 'active', id = active ? null : uuid(ctx.params.block), rows: Json[] = await ctx.call('blocks', active ? { status: 'active' } : {});
	const found = readBlock(active ? rows[0] : rows.find((row) => row.id === id));
	if (!found) throw missing(active ? 'No training block is active' : 'There is no training block with this id', 'POST /blocks starts one.');
	return found;
}
const routineName = async (ctx: Context, b: Block) => (await plan(ctx, false)).routines.find((row) => row.id === b.routine_id)?.name ?? null;
const showBlock = async (ctx: Context, b: Block) => blockOut(b, await routineName(ctx, b), await ctx.today());

/** A max typed in, or the current one of an exercise. In kg. */
async function maxGiven(ctx: Context): Promise<{ max: number; exercise: string | null; /** Body weight inside the max, and whether the weight is help. */ body: number; helped: boolean }> {
	if (ctx.query.max) return { max: mass(ctx.query.max, ctx.units, 'max'), exercise: null, body: 0, helped: false };
	if (!ctx.query.exercise) throw invalid('Send max, or an exercise to take it from', 'max');
	const { row } = await exerciseBy(ctx, ctx.query.exercise), coach = await coachFor(ctx, { logs: await allLogs(ctx, { exercise: row.name }), light: true }), max = coach.maxOf(row as any);
	if (!max) throw missing(`There is no recent max for ${row.name}`, 'Log a hard set of 12 reps or fewer, or send max.');
	const v = variationOf(row as any);
	return { max, exercise: row.name, body: coach.baseFor(v), helped: v?.counts === 'assist' };
}
const step = (units: LoadUnits) => units === 'lb' ? 5 : 2.5;
const shown = (kg: number, units: LoadUnits) => toDisplayLoad(kg, units);
/** Rounded to what can be loaded in the caller's unit. */
const loadable = (kg: number, units: LoadUnits) => snap(shown(kg, units), step(units));

/* ---- activity ---- */
const LIMITS: Record<string, [number, number]> = { steps: [0, 200000], distance_m: [0, 1000000], floors: [0, 2000], active_minutes: [0, 1440], vigorous_minutes: [0, 1440], sleep_minutes: [0, 1440], resting_hr: [25, 150], hrv_ms: [1, 400] };
/** Minutes from the midnight of the day someone woke up. A bedtime later than the wake-up was the evening before. */
const nightFrom = (bed: number, wake: number) => ({ from: bed > wake ? bed - 1440 : bed, to: wake });
async function logActivity(ctx: Context) {
	const { rows, many, at } = oneOrMany(ctx.body, ['date', 'source', ...Object.keys(LIMITS), 'steps_by_hour', 'bed', 'wake', 'awake_minutes'], 400), latest = addDays(await ctx.today(), 1);
	const bySource = new Map<string, Json[]>(), dates: string[] = [];
	for (const [i, row] of rows.entries()) {
		const name = at(i), day = await ctx.date(String(row.date ?? 'today'), name('date'));
		if (day < '2000-01-01') throw invalid('Activity dates start in 2000', name('date'));
		if (day > latest) throw invalid(`${name('date')} is in the future`, name('date'));
		const source = row.source == null ? 'manual' : String(row.source).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'manual', out: Json = { day };
		for (const [field, [min, max]] of Object.entries(LIMITS)) if (row[field] != null) out[field] = number(row[field], name(field), min, max);
		if (row.steps_by_hour != null) {
			if (!Array.isArray(row.steps_by_hour) || row.steps_by_hour.length !== 24) throw invalid('Send 24 hourly step counts', name('steps_by_hour'));
			out.hours = row.steps_by_hour.map((n: unknown) => number(n, name('steps_by_hour'), 0, 60000, true));
			const total = out.hours.reduce((sum: number, n: number) => sum + n, 0);
			if (total > LIMITS.steps[1]) throw invalid('Hourly steps exceed the daily limit', name('steps_by_hour'));
			out.steps ??= total;
		}
		if (row.awake_minutes != null && row.bed == null) throw invalid('Awake minutes need a bedtime and wake time', name('awake_minutes'));
		if (row.bed != null || row.wake != null) {
			if (row.bed == null || row.wake == null) throw invalid(`${name('bed')} and ${name('wake')} go together`, name('bed'));
			const { from, to } = nightFrom(minuteOfDay(row.bed, name('bed')), minuteOfDay(row.wake, name('wake'))), awake = row.awake_minutes == null ? 0 : number(row.awake_minutes, name('awake_minutes'), 0, 600);
			if (from < -1080 || to - from < 30 || to - from > 1200) throw invalid(`${name('wake')} does not fit ${name('bed')}`, name('wake'));
			if (awake > to - from) throw invalid('Awake minutes exceed the sleep window', name('awake_minutes'));
			out.night = { from, to, awake, kind: source === 'manual' ? 'typed' : 'measured' }; out.sleep_minutes ??= Math.max(0, to - from - awake);
		}
		if (Object.keys(out).length < 2) throw invalid(`${name('steps')} is missing`, name('steps'), `Send at least one of ${Object.keys(LIMITS).join(', ')}.`);
		if (!bySource.has(source)) bySource.set(source, []);
		bySource.get(source)!.push(out);
		dates.push(day);
	}
	for (const [source, days] of bySource) await ctx.call('save_activity', { source, days, sessions: [] });
	// Sparse imports can span more than one page of existing history.
	const pending = new Set(dates), saved = new Map<string, Json>();
	const from = [...pending].sort()[0];
	while (pending.size) {
		const to = [...pending].sort().at(-1);
		const page: Json[] = await ctx.call('activity', { from, to, limit: 5000 });
		for (const row of page) if (pending.delete(row.day)) saved.set(row.day, row);
		if (pending.size && (page.length < 5000 || pending.has(to!)))
			throw new ApiError(409, 'activity_changed', 'Activity changed during the save. Reload the affected days.');
	}
	const found = dates.map(date => dayOut(saved.get(date)!));
	return many ? found : found[0];
}
async function logTrip(ctx: Context) {
	const { rows, many, at } = oneOrMany(ctx.body, ['id', 'kind', 'started_at', 'ended_at', 'minutes', 'steps', 'distance_m', 'source'], 100);
	const ids = new Set<string>();
	const sessions = rows.map((row, i) => {
		const name = at(i), start = timestamp(row.started_at, name('started_at')), end = row.ended_at != null ? timestamp(row.ended_at, name('ended_at')) : start + number(row.minutes ?? 0, name('minutes'), 0, 2880) * 60000;
		if (Math.trunc(end) <= start) throw invalid(`${name('ended_at')} must be after started_at`, name('ended_at'), 'Send ended_at or minutes.');
		if (end - start > 2 * 86400000 || start > ctx.clock() + 86400000) throw invalid(`${name('started_at')} is out of range`, name('started_at'));
		const kind = String(row.kind ?? 'walking').trim().toLowerCase().replace(/[^a-z]+/g, '_');
		if (!/^[a-z_]{2,30}$/.test(kind)) throw invalid(`${name('kind')} is not an activity`, name('kind'), 'For example walking, running, cycling or swimming.');
		const id = text(row.id, name('id'), 100) ?? `api-${start}-${kind}`;
		if (ids.has(id)) throw invalid('Each session in a batch needs a distinct id', name('id'));
		ids.add(id);
		return { id, kind, started_at: new Date(start).toISOString(), ended_at: new Date(end).toISOString(), steps: row.steps == null ? null : number(row.steps, name('steps'), 0, 200000), distance_m: row.distance_m == null ? null : number(row.distance_m, name('distance_m'), 0, 1000000), source: text(row.source, name('source'), 60) ?? 'manual' };
	});
	await ctx.call('save_activity', { source: 'manual', days: [], sessions });
	const out = sessions.map((s) => tripOut({ ...s, steps: s.steps == null ? null : Math.round(s.steps), distance_m: s.distance_m == null ? null : Math.round(s.distance_m) }));
	return many ? out : out[0];
}
const dayRange = async (ctx: Context) => { const r = await ctx.range(), zone = await ctx.timeZone(); return { ...(r.from ? { from: dayStart(zone, r.from) } : {}), ...(r.to ? { to: dayStart(zone, addDays(r.to, 1)) } : {}) }; };

const from: Param = { name: 'from', about: 'First day. YYYY-MM-DD, today, yesterday or a span such as -30d, -12w, -6m, -1y', example: '-30d' };
const to: Param = { name: 'to', about: 'Last day, included', example: 'today' };
const scale = (about: string) => ({ type: 'integer', description: `${about}, 1 to 5` });
const checkProps = {
	date: { type: 'string', description: 'Defaults to today' }, sleep_hours: { type: 'number' }, sleep_quality: scale('5 is best'), energy: scale('5 is best'), stress: scale('5 is most stressed'), soreness: scale('Overall. 5 is very sore'),
	sore: { type: 'object', description: 'Muscle to 1-5, such as {"Chest": 3}' }, pain: { type: 'object', description: 'Joint to 1-5, such as {"Knee": 2}' }, bed: { type: ['string', 'null'], description: 'Went to sleep, HH:MM' }, wake: { type: ['string', 'null'], description: 'Woke up, HH:MM' }, tags: { type: 'array', items: { type: 'string' }, description: `What was special: ${Object.keys(TAGS).join(', ')}, or your own words. ill, injured and travel excuse a missed session` }, marks: { type: 'object', description: `Small numbers of the day. ${Object.entries(MARKS).map(([key, m]) => `${key}: ${m.min} to ${m.max}${m.unit && m.type !== 'scale' ? ` ${m.unit}` : ''}`).join(', ')}. Null takes one back` }, note: { type: ['string', 'null'] }
};
const activityProps = { date: { type: 'string', description: 'Defaults to today. For sleep, the day you woke up' }, bed: { type: 'string', description: 'Fell asleep, HH:MM' }, wake: { type: 'string', description: 'Woke up, HH:MM' }, awake_minutes: { type: 'integer', description: 'Awake in between' }, ...Object.fromEntries(Object.keys(LIMITS).map((key) => [key, { type: 'number' }])), steps_by_hour: { type: 'array', items: { type: 'integer' }, description: '24 numbers from midnight' }, source: { type: 'string', description: 'Which app or device. Sources are compared, never added together. Left out means you typed it, and that wins' } };
const maxQuery: Param[] = [{ name: 'exercise', about: 'Use its current estimated max', example: 'Back squat' }, { name: 'max', about: 'Or your max', example: '140' }];

export const coachRoutes = (editRoutine: (ctx: Context, apart?: boolean) => Promise<unknown>, createRoutine: (ctx: Context) => Promise<any>): Route[] => [
	/* ---------------- coach ---------------- */
	{
		method: 'GET', path: '/coach', name: 'get_coach', group: 'Coach', summary: 'Everything worth knowing today, in one request', about: 'Today’s sessions, discipline, readiness, insights, the running block and everyday activity. All worked out by fixed rules from your own data.', returns: 'CoachToday',
		run: async (ctx) => { const coach = await coachFor(ctx), { block, routine } = coach.facts; return { date: coach.facts.today, level: coach.level, sessions: agendaOut([coach.agenda.on(coach.facts.today)]), discipline: disciplineOut(coach), readiness: readinessOut(coach.readiness, coach), sleep_debt_minutes: coach.sleep.nights ? coach.sleep.debt : null, coming_back: coach.back ? { week: coach.back.week, weeks: coach.back.weeks, load_percent: Math.round(coach.back.load * 100), why: coach.back.why } : null, insights: insightsOut(coach), activity: await activityOut(coach), block: block ? blockOut(block, routine?.name ?? null, coach.facts.today) : null, routine_score: coach.analysis ? round(coach.analysis.score) : null }; }
	},
	{
		method: 'GET', path: '/readiness', name: 'get_readiness', group: 'Coach', summary: 'Whether to push, hold or back off today', about: 'Compares load, muscle recovery, sleep, how you feel, pulse and heart rate variability with your own normal. A signal without data is left out. certain is false when there is little to go on.', returns: 'Readiness',
		run: async (ctx) => { const coach = await coachFor(ctx); return readinessOut(coach.readiness, coach); }
	},
	{ method: 'GET', path: '/insights', name: 'list_insights', group: 'Coach', summary: 'What stands out in your training, most useful first', about: 'New bests, stuck lifts and why, jumps in load, neglected muscles, goal dates, sleep, steps and more.', returns: ['Insight'], run: async (ctx) => insightsOut(await coachFor(ctx)) },
	{
		method: 'GET', path: '/review', name: 'get_review', group: 'Coach', summary: 'One week in numbers', query: [{ name: 'date', about: 'Any day of the week', example: '-1w', default: 'today' }], returns: 'Review',
		run: async (ctx) => { const coach = await coachFor(ctx), r = coach.review(await ctx.date(ctx.query.date ?? 'today', 'date')); return { ...r, started_on_time: r.on_time, on_time: undefined, volume: Math.round(shown(r.volume, ctx.units)), change: r.change == null ? null : round(r.change, 1000), records: r.records.map((x) => ({ exercise: x.name, weight: load(x.kg, ctx.units), reps: x.reps || null })) }; }
	},
	{
		method: 'GET', path: '/charts/{chart}', name: 'get_chart', group: 'Coach', summary: 'Data for one chart, ready to draw', about: `Points, the range to aim for and days worth marking. ${Object.entries(CHARTS).map(([key, about]) => `${key}: ${about}`).join('. ')}.`,
		query: [{ ...from, default: '-90d' }, { name: 'exercise', about: 'For strength', example: 'Bench press' }, { name: 'muscle', about: 'For dose', example: 'Chest' }, { name: 'mark', about: 'For mark', enum: Object.keys(MARKS) }], returns: 'Chart',
		run: async (ctx) => {
			if (!(ctx.params.chart in CHARTS)) throw missing(`There is no chart called "${ctx.params.chart}"`, `Use ${Object.keys(CHARTS).join(', ')}.`);
			const coach = await coachFor(ctx), start = await ctx.date(ctx.query.from ?? '-90d', 'from'); if (start < addDays(coach.facts.today, -1100)) throw invalid('A chart can cover at most three years', 'from');
			const lift = ctx.query.exercise ? (await exerciseBy(ctx, ctx.query.exercise)).row.name : undefined, got = chart(coach, ctx.params.chart as ChartName, { from: start, lift, ...(ctx.query.muscle ? { muscle: Number(choose(ctx.query.muscle, MUSCLE_NAMES, 'muscle')) } : {}), ...(ctx.query.mark ? { mark: ctx.query.mark } : {}) });
			if (!got) throw missing(ctx.params.chart === 'plan' ? 'No training block is active' : 'There is nothing to draw yet', ctx.params.chart === 'plan' ? 'POST /blocks starts one.' : 'Log a few sets first.');
			const own = (unit: string) => unit === 'kg' ? ctx.units : unit, y = (unit: string, n: number) => unit === 'kg' ? shown(n, ctx.units) : n;
			return { ...got, unit: own(got.unit), series: got.series.map((s) => ({ ...s, unit: own(s.unit), points: s.points.map((p) => ({ x: p.x, y: y(s.unit, p.y) })), band: (s.band ?? []).map((b) => ({ x: b.x, low: y(s.unit, b.low), high: y(s.unit, b.high) })) })), ranges: got.ranges.map((r) => ({ ...r, low: y(got.unit, r.low), high: y(got.unit, r.high) })) };
		}
	},
	{
		method: 'GET', path: '/exercises/{exercise}/forecast', name: 'get_forecast', group: 'Coach', summary: 'Where a lift is heading, and why it is stuck if it is', about: 'Estimated max now and in 4, 8 and 12 weeks. Send weight, and reps, to learn when you will get there.',
		query: [{ name: 'weight', about: 'A load to reach', example: '120' }, { name: 'reps', about: 'For this many reps', type: 'integer', default: '1' }, { name: 'by', about: 'The day you want it by', example: '+12w' }], returns: 'Forecast',
		run: async (ctx) => {
			const { row } = await exerciseBy(ctx, ctx.params.exercise), coach = await coachFor(ctx), sessions = coach.sessionsOf(row as any), reps = ctx.query.reps ? number(ctx.query.reps, 'reps', 1, 12, true) : 1;
			const v = variationOf(row as any), body = coach.baseFor(v), goal = ctx.query.weight ? { value: maxFrom(wholeLoad(mass(ctx.query.weight, ctx.units, 'weight'), body, v?.counts === 'assist'), reps), by: ctx.query.by ? await ctx.date(ctx.query.by, 'by') : null } : null, f = forecast(coach.pointsOf(sessions), coach.facts.today, goal), stuck = coach.stallOf(sessions);
			const big = (kg: number) => shown(kg, ctx.units);
			return { exercise: row.name, enough_data: !!f, estimated_max: f ? big(f.now) : null, body_weight_included: body ? big(body) : null, per_week: f ? round(ctx.units === 'lb' ? f.per_week * 2.20462 : f.per_week, 100) : null, sessions: f?.points ?? sessions.length, outlook: (f?.in ?? []).map((w) => ({ weeks: w.weeks, low: big(w.low), likely: big(w.likely), high: big(w.high) })),
				target: f?.target && goal ? { weight: shown(mass(ctx.query.weight, ctx.units, 'weight'), ctx.units), reps, date: f.target.date, by: f.target.by, on_time: f.target.on_time } : null, stuck: stuck ? { weeks: stuck.weeks, causes: stuck.causes } : null };
		}
	},
	{
		method: 'GET', path: '/total', name: 'get_total', group: 'Coach', summary: 'Squat, bench and deadlift added up, with DOTS points', about: 'From estimated maxes of the last four months. DOTS compares strength across body weights and needs a weigh-in and a sex in your profile.', returns: 'Total',
		run: async (ctx) => { const t = (await coachFor(ctx)).total; if (!t) throw missing('A total needs a recent squat, bench press and deadlift', 'Log a hard set of 12 reps or fewer of each.'); return { squat: shown(t.squat, ctx.units), bench: shown(t.bench, ctx.units), deadlift: shown(t.deadlift, ctx.units), total: shown(t.total, ctx.units), dots: t.dots }; }
	},
	{ method: 'GET', path: '/goals', name: 'get_goals', group: 'Coach', summary: 'What you train for', returns: 'Goals', run: async (ctx) => { const coach = await coachFor(ctx); return goalsOut(ctx, coach.facts.athlete, coach.level); } },
	{
		method: 'PATCH', path: '/goals', name: 'edit_goals', group: 'Coach', summary: 'Set your goal, level, focus, joints to protect, targets and notifications', about: 'Everything the coach says is judged against these. Send only what changes.',
		body: { about: 'Only what changes', schema: { type: 'object', properties: goalProps }, example: { goal: 'strength', days_per_week: 4, focus: ['Glutes'], targets: [{ exercise: 'Back squat', weight: 140, by: '2027-06-01' }] } }, returns: 'Goals', run: editGoals
	},
	{ method: 'GET', path: '/notifications', name: 'list_notifications', group: 'Coach', summary: 'What the app plans to remind you of in the next two weeks', about: 'Choose the kinds and hours with PATCH /goals.', quiet: true, returns: ['Nudge'], run: async (ctx) => { const coach = await coachFor(ctx); return planNudges(coach, new Date(`${coach.facts.today}T${clockText(coach.facts.now)}:00`)); } },
	/* ---------------- routine checks ---------------- */
	{
		method: 'GET', path: '/routines/{routine}/analysis', name: 'analyze_routine', group: 'Routine check', summary: 'Score a routine against your goal and say what to improve', about: 'Checks weekly sets per muscle and region, balance, frequency, loads and reps, recovery between days, exercise choice and order, progression, session length, joint stress and your gym. Each finding says why and what to do. Use active for the one you follow.', returns: 'RoutineAnalysis',
		run: async (ctx) => { const { coach, routine } = await routineFor(ctx); return analysisOut(coach, routine, coach.analysis!); }
	},
	{
		method: 'POST', path: '/routines/{routine}/improve', name: 'improve_routine', group: 'Routine check', summary: 'Work out a better version of a routine, and apply it if you want', about: 'Takes the most useful fixes one at a time and keeps those that raise the score. Nothing changes unless apply is true.',
		body: { about: 'Options', schema: { type: 'object', properties: { apply: { type: 'boolean', description: 'Save it. False only shows it' }, steps: { type: 'integer', description: 'At most this many changes, 1 to 30. Defaults to 12' } } }, example: { apply: false, steps: 5 } }, returns: 'RoutineImprovement',
		run: async (ctx) => {
			const body = only(ctx.body, ['apply', 'steps'], ''), apply = body.apply === undefined ? false : bool(body.apply, 'apply'), steps = body.steps == null ? 12 : number(body.steps, 'steps', 1, 30, true);
			const { coach, routine } = await routineFor(ctx), better = coach.improve(steps)!, changes = apply ? difference(routine, better.routine) : [];
			if (changes.length) { const units = ctx.units; ctx.units = 'kg'; ctx.body = { workouts: changes }; ctx.params.routine = routine.id; try { await editRoutine(ctx, true); } finally { ctx.units = units; } }
			return { routine: routine.name, before: round(better.before), after: round(better.after), applied: changes.length > 0, steps: better.steps.map((s) => ({ title: s.title, fix: s.fix, gain: s.gain })), workouts: workoutsOut(better.routine, ctx.units) };
		}
	},
	{
		method: 'POST', path: '/routines/{routine}/adapt', name: 'adapt_routine', group: 'Routine check', summary: 'The same routine with other equipment, for travel, home or a sore joint', about: 'Swaps what is not possible for the closest match. Send save_as to keep it as a new routine.',
		body: { about: 'What there is', schema: { type: 'object', required: ['equipment'], properties: { equipment: { type: 'array', items: { type: 'string' }, description: `Any of ${Object.keys(EQUIPMENT).join(', ')}, and things such as bench or rack. [] is bodyweight only` }, protect: { type: 'array', items: { type: 'string' }, description: 'Joints to spare' }, save_as: { type: 'string' } } }, example: { equipment: ['dumbbell', 'bench'], save_as: 'Hotel' } }, returns: 'RoutineAdaptation',
		run: async (ctx) => {
			const body = only(ctx.body, ['equipment', 'protect', 'save_as'], ''), kit = readKit(body.equipment ?? null, 'equipment');
			const protect = body.protect == null ? [] : listOf(body.protect, 'protect', 8).map((j) => choose(j, JOINTS, 'protect')), name = text(body.save_as, 'save_as', 40);
			const all = await plan(ctx, false), routine = readRoutine(all as any, (await routineBy(ctx, ctx.params.routine, all)).id)!, out = adaptTo(routine, kit, protect), days = out.routine.days.filter((d) => d.lifts.length);
			if (name) {
				if (!days.length) throw invalid('Nothing in this routine can be done with that', 'equipment');
				const units = ctx.units; ctx.units = 'kg';
				ctx.body = asRequest(name, routine, days);
				try { await createRoutine(ctx); } finally { ctx.units = units; }
			}
			return { routine: routine.name, saved_as: name ?? null, swapped: out.swapped.map((s) => ({ workout: s.day, from: s.from, to: s.to, why: s.why })), left_out: out.kept_out.map((k) => ({ workout: k.day, exercise: k.name })), workouts: workoutsOut({ ...out.routine, days }, ctx.units) };
		}
	},
	/* ---------------- blocks ---------------- */
	{ method: 'GET', path: '/blocks', name: 'list_blocks', group: 'Training blocks', summary: 'Your training blocks, the active one first', quiet: true, returns: ['Block'], run: async (ctx) => { const [rows, all, today] = [await ctx.call('blocks'), await plan(ctx, false), await ctx.today()]; return rows.flatMap((row: Json) => { const b = readBlock(row); return b ? [blockOut(b, all.routines.find((r) => r.id === b.routine_id)?.name ?? null, today)] : []; }); } },
	{
		method: 'POST', path: '/blocks', name: 'start_block', group: 'Training blocks', summary: 'Plan weeks of training that build up, back off and peak', status: 201,
		about: 'Lays a plan over your routine: sets, reps, loads and effort change from week to week, with deloads where your level needs them. The model, length and phases follow your goal unless you choose. With an event it peaks that week. /today and the app then show the adjusted targets. Ends the block before it.',
		query: [{ name: 'preview', about: 'Show it without saving', type: 'boolean', enum: ['true', 'false'], default: 'false' }],
		body: { about: 'All optional', schema: { type: 'object', properties: { name: { type: 'string' }, weeks: { type: 'integer', description: '2 to 52' }, starts_on: { type: 'string', description: 'Defaults to the start of next week, or today if a week starts today' }, model: { type: 'string', enum: Object.keys(MODELS), description: Object.entries(MODELS).map(([key, m]) => `${key}: ${m.about}`).join(' ') }, routine: { type: 'string', description: 'Defaults to the active one' }, event: { type: 'object', properties: { name: { type: 'string' }, date: { type: 'string' } }, description: 'Peak for this day' }, main_lifts: { type: 'array', items: { type: 'string' }, description: 'Lifts that follow the heavy plan. Defaults to the big ones' } } }, example: { weeks: 8, event: { name: 'Meet', date: '+8w' } } }, returns: 'Block',
		run: async (ctx) => {
			const body = only(ctx.body, ['name', 'weeks', 'starts_on', 'model', 'routine', 'event', 'main_lifts'], ''), all = await plan(ctx, false), row = await routineBy(ctx, text(body.routine, 'routine', 80) ?? 'active', all), routine = readRoutine(all as any, row.id)!;
			const coach = await coachFor(ctx, { plan: all }), { today, weekStart, athlete } = coach.facts, monday = weekStartOf(today, weekStart), starts = body.starts_on ? await ctx.date(String(body.starts_on), 'starts_on') : monday === today ? today : addDays(monday, 7);
			let event = athlete.event && daysBetween(starts, athlete.event.date) >= 21 && daysBetween(starts, athlete.event.date) < 364 && body.weeks == null ? athlete.event : null;
			if (body.event !== undefined) { if (body.event === null) event = null; else { const e = only(body.event, ['name', 'date'], 'event'); event = { name: text(e.name, 'event.name', 60) ?? 'Event', date: await ctx.date(String(e.date ?? ''), 'event.date') }; } }
			if (event && (event.date < starts || daysBetween(starts, event.date) >= 364)) throw invalid('The event must be within a year after the start', 'event.date');
			const main = body.main_lifts == null ? undefined : listOf(body.main_lifts, 'main_lifts', 12).map((ref, i) => { const hit = findExercise(String(ref), routine.days.flatMap((d) => d.lifts)); if (!hit) throw invalid(`main_lifts[${i}]: ${routine.name} has no exercise called "${ref}"`, 'main_lifts'); return hit.id; });
			const goal = athlete.goal, weeks = body.weeks == null ? goal === 'strength' || goal === 'power' ? 8 : workWeeks(coach.level, coach.age, goal) + 1 : number(body.weeks, 'weeks', 2, 52, true);
			const block = buildBlock({ athlete, level: coach.level, age: coach.age, weeks, starts_on: starts, routine_id: routine.id, name: text(body.name, 'name', 60), model: body.model == null ? undefined : pick(body.model, Object.keys(MODELS), 'model') as Model, event, main });
			const saved = ctx.query.preview === 'true' ? block : readBlock(await ctx.call('save_block', { ...block }))!;
			return blockOut(saved, routine.name, today);
		}
	},
	{ method: 'GET', path: '/blocks/{block}', name: 'get_block', group: 'Training blocks', summary: 'One training block', about: 'Use active for the running one.', returns: 'Block', run: async (ctx) => showBlock(ctx, await blockBy(ctx)) },
	{
		method: 'GET', path: '/blocks/{block}/days', name: 'list_block_days', group: 'Training blocks', summary: 'Every session of a block with its loads, reps and effort', about: 'Loads come from your current maxes, so later weeks move as you get stronger.', query: [{ ...from, default: 'today' }, { ...to, default: '+13d' }], returns: ['BlockDay'],
		run: async (ctx) => {
			const block = await blockBy(ctx), start = await ctx.date(ctx.query.from ?? 'today', 'from'), end = ctx.query.to ? await ctx.date(ctx.query.to, 'to') : addDays(start, 13);
			if (start > end || daysBetween(start, end) > 366) throw invalid('Ask for between a day and a year', 'to');
			const all = await plan(ctx, false), coach = await coachFor(ctx, { plan: { ...all, routines: all.routines.map((r) => ({ ...r, active: r.id === block.routine_id })) } });
			return coach.preview(start, daysBetween(start, end) + 1, block).map((d) => plannedOut(d, ctx.units));
		}
	},
	{
		method: 'PATCH', path: '/blocks/{block}', name: 'edit_block', group: 'Training blocks', summary: 'Bend a block when life or fatigue disagrees', about: 'repeat_week after a bad or missed week, deload_now when you are worn out, skip_deload when you feel fresh. An event keeps its date.',
		body: { about: 'One or more', schema: { type: 'object', properties: { adjust: { type: 'string', enum: ['repeat_week', 'deload_now', 'skip_deload'] }, status: { type: 'string', enum: ['active', 'done', 'stopped'] }, name: { type: 'string' } } }, example: { adjust: 'deload_now' } }, returns: 'Block',
		run: async (ctx) => {
			const body = only(ctx.body, ['adjust', 'status', 'name'], ''), held = await blockBy(ctx), today = await ctx.today(); let next = held;
			if (body.adjust != null) {
				if (!weekAt(held, today)) throw invalid('This block is not running this week', 'adjust');
				next = adjustBlock(held, pick(body.adjust, ['repeat_week', 'deload_now', 'skip_deload'], 'adjust') as Adjustment, today);
				if (next === held) throw invalid(body.adjust === 'skip_deload' ? 'There is no deload close enough to skip, or you have not had one for too long' : 'This is already a deload week', 'adjust');
			}
			const saved = readBlock(await ctx.call('save_block', { id: held.id, weeks: next.weeks, settings: next.settings, ...(body.status != null ? { status: pick(body.status, ['active', 'done', 'stopped'], 'status') } : {}), ...(body.name != null ? { name: text(body.name, 'name', 60, true) } : {}) }))!;
			return showBlock(ctx, saved);
		}
	},
	{ method: 'DELETE', path: '/blocks/{block}', name: 'delete_block', group: 'Training blocks', summary: 'Delete a block', about: 'Logged workouts and the routine stay.', quiet: true, returns: 'Deleted', run: async (ctx) => ctx.call('delete_block', { id: uuid(ctx.params.block) }) },
	/* ---------------- activity ---------------- */
	{ method: 'GET', path: '/activity', name: 'list_activity', group: 'Activity and check-ins', summary: 'Steps, movement, sleep and pulse per day, newest first', paged: true, csv: true, query: [from, to], returns: ['ActivityDay'], run: async (ctx) => (await ctx.list('activity', await ctx.range(), (row) => row.day)).map(dayOut) },
	{
		method: 'POST', path: '/activity', name: 'log_activity', group: 'Activity and check-ins', summary: 'Log steps, sleep and the like, for one day or up to 400', status: 201, about: 'For another tracker, a script or by hand. Several sources for one day are compared and the most complete one counts, so nothing is counted twice.',
		body: { about: 'A day, or a list', schema: { oneOf: [{ type: 'object', properties: activityProps }, { type: 'array', maxItems: 400, items: { type: 'object', properties: activityProps } }] }, example: { date: 'yesterday', steps: 9120, sleep_minutes: 445 } }, returns: 'ActivityDay', run: logActivity
	},
	{ method: 'DELETE', path: '/activity/{date}', name: 'delete_activity', group: 'Activity and check-ins', summary: 'Delete a day of activity', quiet: true, returns: 'Deleted', run: async (ctx) => ctx.call('delete_activity', { day: await ctx.date(ctx.params.date, 'date') }) },
	{ method: 'GET', path: '/activity/summary', name: 'get_activity', group: 'Activity and check-ins', summary: 'Today against your goal, trends, streak and sleep', returns: 'ActivitySummary', run: async (ctx) => activityOut(await coachFor(ctx, { logs: [] })) },
	{ method: 'GET', path: '/activity/sessions', name: 'list_activity_sessions', group: 'Activity and check-ins', summary: 'Walks, runs and workouts from other apps', paged: true, csv: true, query: [from, to], returns: ['ActivitySession'], run: async (ctx) => { const rows = await ctx.list('activity_sessions', await dayRange(ctx), (row) => row.started_at); return rows.map(tripOut); } },
	{
		method: 'POST', path: '/activity/sessions', name: 'log_activity_session', group: 'Activity and check-ins', summary: 'Log a walk, run, ride or match', status: 201, about: 'Sending the same start and kind again replaces it.',
		body: { about: 'A session, or up to 100', schema: { type: 'object', required: ['started_at'], properties: { kind: { type: 'string', description: 'walking, running, cycling, swimming and so on' }, started_at: { type: 'string', format: 'date-time' }, ended_at: { type: 'string', format: 'date-time' }, minutes: { type: 'number', description: 'Instead of ended_at' }, steps: { type: 'integer' }, distance_m: { type: 'number' }, source: { type: 'string' }, id: { type: 'string', description: 'Your own id' } } }, example: { kind: 'running', started_at: '2026-12-01T07:00:00Z', minutes: 32, distance_m: 5400 } }, returns: 'ActivitySession', run: logTrip
	},
	{ method: 'DELETE', path: '/activity/sessions/{id}', name: 'delete_activity_session', group: 'Activity and check-ins', summary: 'Delete one of them', quiet: true, returns: 'Deleted', run: (ctx) => ctx.call('delete_activity_session', { id: ctx.params.id }) },
	{ method: 'GET', path: '/activity/phones', name: 'list_phones', group: 'Activity and check-ins', summary: 'Phones that send activity in the background', quiet: true, returns: ['Phone'], run: async (ctx) => (await ctx.call('activity_devices')).map((d: Json) => ({ id: d.id, name: d.name, created_at: iso(d.created_at), last_seen_at: d.last_seen_at ? iso(d.last_seen_at) : null })) },
	{ method: 'DELETE', path: '/activity/phones/{id}', name: 'delete_phone', group: 'Activity and check-ins', summary: 'Stop a phone from sending activity', quiet: true, returns: 'Deleted', run: (ctx) => ctx.call('delete_activity_device', { id: uuid(ctx.params.id) }) },
	{ method: 'GET', path: '/check-ins', name: 'list_check_ins', group: 'Activity and check-ins', summary: 'How you slept and felt, newest first', paged: true, csv: true, query: [from, to], returns: ['CheckIn'], run: async (ctx) => (await ctx.list('check_ins', await ctx.range(), (row) => row.day)).map(checkInOut) },
	{
		method: 'POST', path: '/check-ins', name: 'log_check_in', group: 'Activity and check-ins', summary: 'Say how you slept and feel', status: 201, about: 'Feeds readiness. Send what you know; the rest of that day stays as it was.',
		body: { about: 'Any of these', schema: { type: 'object', properties: checkProps }, example: { sleep_hours: 7.5, energy: 4, sore: { Quads: 3 } } }, returns: 'CheckIn',
		run: async (ctx) => {
			const body = only(ctx.body, Object.keys(checkProps), ''), day = await ctx.date(String(body.date ?? 'today'), 'date'), out: Json = { day };
			if (day > addDays(await ctx.today(), 1)) throw invalid('date is in the future', 'date');
			if (body.sleep_hours !== undefined) out.sleep_hours = body.sleep_hours === null ? null : round(number(body.sleep_hours, 'sleep_hours', 0, 24));
			for (const key of ['sleep_quality', 'energy', 'stress', 'soreness']) if (body[key] !== undefined) out[key] = body[key] === null ? null : number(body[key], key, 1, 5, true);
			for (const [key, list] of [['sore', MUSCLE_NAMES], ['pain', JOINTS]] as const) if (body[key] !== undefined) { if (!body[key] || typeof body[key] !== 'object' || Array.isArray(body[key])) throw invalid(`${key} must be an object`, key); out[key] = Object.fromEntries(Object.entries(body[key]).map(([name, n]) => [choose(name, list, key), number(n, `${key}.${name}`, 1, 5, true)])); }
			for (const key of ['bed', 'wake'] as const) if (body[key] !== undefined) out[`${key}_minute`] = body[key] === null ? null : minuteOfDay(body[key], key);
			// Without a wake-up time, a bedtime after noon was the evening before.
			if (out.bed_minute != null) out.bed_minute = nightFrom(out.bed_minute, out.wake_minute ?? 719).from;
			if (out.bed_minute < -720) throw invalid('wake does not fit bed', 'wake');
			if (body.tags !== undefined) out.tags = listOf(body.tags, 'tags', 12).map((tag) => { const word = String(tag).trim().toLowerCase(); if (!/^[a-z0-9 _-]{1,24}$/.test(word)) throw invalid(`"${tag}" cannot be a tag`, 'tags', 'Up to 24 letters, digits, spaces or dashes.'); return Object.entries(TAGS).find(([, name]) => name.toLowerCase() === word)?.[0] ?? word; });
			if (body.marks !== undefined) { if (!body.marks || typeof body.marks !== 'object' || Array.isArray(body.marks)) throw invalid('marks must be an object', 'marks'); out.marks = Object.fromEntries(Object.entries(body.marks).map(([key, n]) => { if (!isMark(key)) throw invalid(`marks.${key} is not known`, `marks.${key}`, `${(() => { const meant = closest(key, Object.keys(MARKS)); return meant ? `Did you mean ${meant}? ` : ''; })()}GET /marks lists them.`); return [key, n === null ? null : number(typeof n === 'boolean' ? Number(n) : n, `marks.${key}`, MARKS[key].min, MARKS[key].max)]; })); }
			if (body.note !== undefined) out.note = note(body.note, 'note', 500);
			if (Object.keys(out).length < 2) throw invalid('Send at least one value', undefined, `Any of ${Object.keys(checkProps).slice(1).join(', ')}.`);
			return checkInOut(await ctx.call('save_check_in', out));
		}
	},
	{ method: 'DELETE', path: '/check-ins/{date}', name: 'delete_check_in', group: 'Activity and check-ins', summary: 'Delete a check-in', quiet: true, returns: 'Deleted', run: async (ctx) => ctx.call('delete_check_in', { day: await ctx.date(ctx.params.date, 'date') }) },
	/* ---------------- calculators ---------------- */
	{
		method: 'GET', path: '/tools/warmup', name: 'get_warmup', group: 'Calculators', summary: 'Warm-up sets for a working weight', query: [{ name: 'weight', about: 'Working weight', example: '100' }, { name: 'reps', about: 'Working reps', type: 'integer', default: '5' }, { name: 'bar', about: 'Bar weight. Yours if left out' }], returns: ['WarmupSet'],
		run: async (ctx) => {
			if (!ctx.query.weight) throw invalid('weight is required', 'weight');
			const prefs = readPreferences((await ctx.account())?.preferences), work = shown(mass(ctx.query.weight, ctx.units, 'weight'), ctx.units), bar = ctx.query.bar ? shown(mass(ctx.query.bar, ctx.units, 'bar'), ctx.units) : ctx.units === 'lb' ? Math.round(prefs.bar_kg * 2.25 / 5) * 5 : prefs.bar_kg;
			return warmUp(work, ctx.query.reps ? number(ctx.query.reps, 'reps', 1, 50, true) : 5, bar, ctx.units === 'lb' ? 2.5 : 1.25).map((s) => ({ weight: s.kg, reps: s.reps }));
		}
	},
	{
		method: 'GET', path: '/tools/load', name: 'get_load', group: 'Calculators', summary: 'The load for some reps with some left in reserve', query: [...maxQuery, { name: 'reps', about: 'Reps to do', type: 'integer', default: '5' }, { name: 'rir', about: 'Reps left over', type: 'integer', default: '2' }], returns: 'LoadAnswer',
		run: async (ctx) => { const { max, exercise, body, helped } = await maxGiven(ctx), reps = ctx.query.reps ? number(ctx.query.reps, 'reps', 1, 30, true) : 5, rir = ctx.query.rir ? number(ctx.query.rir, 'rir', 0, 10, true) : 2, kg = loadFor(max, reps, rir); return { exercise, max: shown(max, ctx.units), body_weight_included: body ? shown(body, ctx.units) : null, weight: loadable(setLoadFrom(kg, body, helped), ctx.units), percent: Math.round(kg / max * 100), reps, rir, rpe: 10 - rir }; }
	},
	{
		method: 'GET', path: '/tools/attempts', name: 'get_attempts', group: 'Calculators', summary: 'Three attempts for a meet', query: [...maxQuery, { name: 'goal', about: 'What you hope for on the third' }], returns: 'Attempts',
		run: async (ctx) => { const { max: whole, exercise, body, helped } = await maxGiven(ctx); if (helped) throw invalid('Attempts are for lifts with a weight, not with help', 'exercise'); const max = whole - body; if (max <= 0) throw invalid('This max is less than your body weight', 'exercise'); const a = attempts(shown(max, ctx.units), ctx.query.goal ? shown(mass(ctx.query.goal, ctx.units, 'goal'), ctx.units) : null, step(ctx.units)); return { exercise, max: shown(max, ctx.units), ...a }; }
	},
	{
		method: 'GET', path: '/tools/next-set', name: 'get_next_set', group: 'Calculators', summary: 'Keep, raise or lower the load after a set', query: [{ name: 'weight', about: 'What you just lifted', example: '100' }, { name: 'reps', about: 'Reps you got', type: 'integer' }, { name: 'rir', about: 'Reps you had left', type: 'integer' }, { name: 'target_reps', about: 'Reps you wanted', type: 'integer' }, { name: 'target_rir', about: 'Reps you wanted left', type: 'integer', default: '2' }], returns: 'NextSet',
		run: async (ctx) => {
			for (const key of ['weight', 'reps', 'target_reps']) if (!ctx.query[key]) throw invalid(`${key} is required`, key);
			const n = nextSet({ kg: shown(mass(ctx.query.weight, ctx.units, 'weight'), ctx.units), reps: number(ctx.query.reps, 'reps', 0, 100, true), rir: ctx.query.rir ? number(ctx.query.rir, 'rir', 0, 10, true) : null }, { reps: number(ctx.query.target_reps, 'target_reps', 1, 50, true), rir: ctx.query.target_rir ? number(ctx.query.target_rir, 'target_rir', 0, 10, true) : 2 }, step(ctx.units));
			return { weight: n.kg, change: n.change, why: n.why };
		}
	}
];
