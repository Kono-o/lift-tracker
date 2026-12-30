/** The coach at someone's side: what to do now, before, during and after a workout, and a first routine. */
import type { Coach } from '$lib/coach/coach';
import type { Design } from '$lib/coach/design';
import { asks } from '$lib/coach/guide';
import { MARKS } from '$lib/coach/marks';
import { live, type BriefLift, type LiftAdvice } from '$lib/coach/session';
import { liftOf, type Routine } from '$lib/coach/routine';
import { firstTime, startingLoad } from '$lib/coach/starting';
import { clockText } from '$lib/coach/tuning';
import { muscleName, variationOf } from '$lib/training/library';
import type { LoggedSet } from '$lib/training/analytics';
import { invalid, missing, type Context } from './core';
import { number, only, readSets, text, type InputSet } from './input';
import { exerciseBy, logOn } from './reads';
import type { Route } from './routes';
import { load, total, WEEKDAYS, type Plan } from './shape';

type Json = Record<string, any>;
type CoachFor = (ctx: Context, use?: { plan?: Plan }) => Promise<Coach>;
const G = 'At your side';
const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;
const percent = (share: number | null | undefined) => share == null ? null : round(share * 100);

export const adviceOut = (a: LiftAdvice, ctx: Context) => ({ kind: a.kind, weight: load(a.kg, ctx.units), title: a.title, why: a.why, instead: a.instead });
const briefLiftOut = (l: BriefLift, ctx: Context) => ({
	exercise: l.lift.name, catalog_key: l.lift.catalog_key, sets: l.lift.sets, reps: l.lift.timed ? null : l.lift.reps, reps_max: l.lift.repsMax, seconds: l.lift.timed ? l.lift.seconds : null, weight: load(l.lift.kg, ctx.units), rest_seconds: l.lift.rest, target_rir: l.rir, superset_with_next: l.lift.linked,
	warm_up: l.warm_up.map((w) => ({ weight: load(w.kg, ctx.units)!, reps: w.reps })), last: l.last ? { date: l.last.date, sets: l.last.sets.map((s) => ({ weight: load(s.kg, ctx.units), reps: s.reps, seconds: s.seconds, rir: s.rir })), note: l.last.note } : null,
	advice: adviceOut(l.advice, ctx), best_in_reach: l.beat ? { weight: load(l.beat.kg, ctx.units)!, reps: l.beat.reps } : null, trend_percent: percent(l.trend)
});
/** A routine that is only an idea, as the request that creates it. Loads are in kg. */
export const asRequest = (name: string, routine: Routine, days = routine.days): Json => ({
	name, ...(routine.weekly ? {} : { cycle_length: routine.slots.length }), workouts: days.map((d) => ({
		name: d.name, days: routine.slots.flatMap((slot, i) => slot === d.id ? [routine.weekly ? WEEKDAYS[i].toLowerCase() : i + 1] : []),
		exercises: d.lifts.map((l) => ({ name: l.name.slice(0, 40).trim(), catalog_key: l.catalog_key, ...(l.setup_label && !l.id.startsWith('new:') ? { setup: l.setup_label } : {}), sets: l.sets, ...(l.timed ? { seconds: l.seconds || 30 } : { reps: l.repsMax ? `${l.reps}-${l.repsMax}` : l.reps || 10 }), ...(l.kg ? { weight: l.kg } : {}), rest_seconds: l.rest, increment: l.increment, superset_with_next: l.linked }))
	}))
});
const designOut = (d: Design, workouts: Json[], saved: string | null, following: boolean) => ({ name: d.routine.name, saved_as: saved, following, about: d.about, score: d.score, steps: d.steps.map((s) => ({ title: s.title, fix: s.fix, gain: s.gain })), workouts });
const asLogged = (sets: InputSet[]): LoggedSet[] => sets.map((s, index) => ({ index, kind: s.kind, reps: s.reps, seconds: s.seconds, kg: s.kg ?? 0, distance: s.distance ?? 0, rir: s.rir, prs: [], at: s.at ?? null }));

export const sideRoutes = (coachFor: CoachFor, createRoutine: (ctx: Context) => Promise<any>, workoutsOut: (routine: Routine, units: Context['units']) => Json[]): Route[] => [
	{
		method: 'GET', path: '/next', name: 'get_next_step', group: G, summary: 'The one thing to do now', about: 'From setting a goal and getting a first plan to starting today’s workout, what it was worth, and when to go to bed.', returns: 'NextStep',
		run: async (ctx) => { const s = (await coachFor(ctx)).next; return { step: s.step, title: s.title, why: s.why, points: s.points, at: s.at == null ? null : clockText(s.at), workout_id: s.workout_id, then: s.then }; }
	},
	{
		method: 'GET', path: '/questions', name: 'list_questions', group: G, summary: 'The few answers that would help the coach most right now', about: 'Never asks for something already known today. answer_with names the request to send, and field where the answer goes.', query: [{ name: 'limit', about: 'How many, 1 to 12', type: 'integer', default: '3' }], returns: ['Question'],
		run: async (ctx) => {
			const coach = await coachFor(ctx), most = ctx.query.limit ? number(ctx.query.limit, 'limit', 1, 12, true) : 3;
			return asks(coach, most).map((a) => ({
				id: a.id, question: a.question, why: a.why, type: a.type, min: a.min, max: a.max, unit: a.unit, worth: a.worth, date: a.day, field: a.kind === 'mark' ? `marks.${a.field}` : a.kind === 'sore' ? `sore.${muscleName(Number(a.field))}` : a.field,
				answer_with: { check_in: 'POST /check-ins', mark: 'POST /check-ins', sore: 'POST /check-ins', weigh: 'POST /body', measure: 'POST /metrics/{metric}/entries', rate: `PATCH /workouts/${a.day}`, profile: 'PATCH /me' }[a.kind]
			}));
		}
	},
	{
		method: 'GET', path: '/brief', name: 'get_brief', group: G, summary: 'What to know before a workout: loads, warm-ups, last time, bests in reach and what to watch', query: [{ name: 'date', about: 'The day', example: 'tomorrow', default: 'today' }, { name: 'workout', about: 'Name or id, when it is not the one planned' }], returns: 'Briefing',
		run: async (ctx) => {
			const coach = await coachFor(ctx), date = await ctx.date(ctx.query.date ?? 'today', 'date'), wanted = ctx.query.workout?.trim().toLowerCase(), day = wanted ? coach.routine?.days.find((d) => d.id === wanted || d.name.toLowerCase() === wanted) : undefined;
			if (wanted && !day) throw missing(`There is no workout called "${ctx.query.workout}" in your routine`, `It has ${(coach.routine?.days ?? []).map((d) => d.name).join(', ') || 'none'}.`);
			const b = coach.brief(date, day); if (!b) throw missing(`Nothing is planned on ${date}`, 'Name a workout to see it anyway.');
			return { date: b.date, workout: b.name, workout_id: b.workout_id, title: b.title, points: b.lines, minutes: b.minutes, minutes_from_your_log: b.minutes_known, start: b.start == null ? null : clockText(b.start), avoid: b.avoid.map(muscleName), exercises: b.lifts.map((l) => briefLiftOut(l, ctx)) };
		}
	},
	{
		method: 'GET', path: '/workouts/{date}/debrief', name: 'get_debrief', group: G, summary: 'What a workout was worth, and what to change next time', about: 'Each lift against what was expected of it that day, the next load, how much rest there was, and when each muscle is ready again. Use latest for the last one.', returns: 'Debrief',
		run: async (ctx) => {
			const [row, coach] = await Promise.all([logOn(ctx, ctx.params.date), coachFor(ctx)]), log = coach.facts.logs.find((l) => l.workout_date === row.workout_date && (l.session_no ?? 1) === (row.session_no ?? 1));
			if (!log || row.workout_status !== 0) throw missing('This workout is not finished yet');
			const d = coach.debrief(log), w = (kg: number | null) => kg == null ? null : total(kg, ctx.units);
			return {
				date: d.date, title: d.title, points: d.lines, sets: d.sets, minutes: d.minutes, average_rir: d.effort, still_open: d.ask, muscles: d.muscles.map((m) => ({ muscle: muscleName(m.muscle), sets: m.sets, ready_in_hours: m.ready_in_hours })),
				exercises: d.lifts.map((l) => ({ exercise: l.name, verdict: l.verdict, estimated_max: w(l.max), expected_max: w(l.expected), median_rest_seconds: l.rest_seconds, strength_lost_percent: percent(l.faded), pain: l.pain, next: l.next ? { weight: load(l.next.kg, ctx.units), reps: l.next.reps, why: l.next.why } : null }))
			};
		}
	},
	{
		method: 'POST', path: '/exercises/{exercise}/next-set', name: 'get_live_set', group: G, summary: 'The next set, from the ones you just did', about: 'Compares today’s sets with your known strength, corrects the load, says how long to rest and when to stop. Without sets it uses today’s log. Nothing is saved.',
		body: { about: 'What you did so far', schema: { type: 'object', properties: { sets: { description: 'As in POST /sets: "8@60 rir 2, 7@60 rir 1", or a list. Left out: what is logged today' }, planned_sets: { type: 'integer', description: 'How many you want to do. Your target if left out' }, target_rir: { type: 'integer', description: 'Reps to leave in reserve' } } }, example: { sets: '8@60 rir 3, 8@60 rir 1', planned_sets: 4 } }, returns: 'LiveSet',
		run: async (ctx) => {
			const body = only(ctx.body ?? {}, ['sets', 'planned_sets', 'target_rir'], ''), { row } = await exerciseBy(ctx, ctx.params.exercise), coach = await coachFor(ctx), base = liftOf(row as any), lift = { ...base, sets: body.planned_sets == null ? base.sets : number(body.planned_sets, 'planned_sets', 1, 24, true) };
			const done = body.sets != null ? asLogged(readSets({ sets: body.sets, weight: base.kg == null ? undefined : `${base.kg} kg` }, ctx.units, 'sets')) : coach.sessionsOf(lift).filter((s) => s.date === coach.facts.today).at(-1)?.sets ?? [];
			const a = live(coach, lift, done, { rir: body.target_rir == null ? null : number(body.target_rir, 'target_rir', 0, 10, true) });
			if (!a) throw missing('Advice between sets is switched off', 'PATCH /settings with {"live": true}.');
			return { exercise: row.name, set: a.set, of: a.of, weight: load(a.kg, ctx.units), reps: a.reps || null, target_rir: a.rir, rest_seconds: a.rest_seconds, change: a.change, stop: a.stop, one_more_pays: a.extra, title: a.title, why: a.why, today_percent: percent(a.today), record: a.record ? { weight: load(a.record.kg, ctx.units)!, reps: a.record.reps } : null };
		}
	},
	{
		method: 'GET', path: '/exercises/{exercise}/start', name: 'get_starting_load', group: G, summary: 'A first load for a lift you have not done', about: 'A careful guess from your other lifts. Takes any name from /movements too.', query: [{ name: 'reps', about: 'Reps you want to do', type: 'integer', default: '8' }], returns: 'StartingLoad',
		run: async (ctx) => {
			const v = variationOf({ name: ctx.params.exercise, catalog_key: /^[a-z0-9-]+([|=][a-z0-9-|=]+)?$/.test(ctx.params.exercise) ? ctx.params.exercise : null }), ref = v ? { name: v.name, catalog_key: v.key } : (await exerciseBy(ctx, ctx.params.exercise)).row as { name: string; catalog_key: string | null };
			const reps = ctx.query.reps ? number(ctx.query.reps, 'reps', 1, 30, true) : 8, coach = await coachFor(ctx), s = startingLoad(coach, ref, reps);
			return { exercise: ref.name, catalog_key: ref.catalog_key ?? null, known: !!s, weight: s ? load(s.kg, ctx.units) : null, reps: s?.reps ?? null, from: s?.from ?? [], confidence: s?.sure ?? null, why: s?.why ?? firstTime(variationOf(ref)) };
		}
	},
	{
		method: 'POST', path: '/routines/design', name: 'design_routine', group: G, summary: 'A routine made for you, to look at or to save', about: 'Built from your goal, level, days, time, equipment and the joints you protect, then improved with the same check that scores every routine. Loads come from your own lifts where there are any.',
		body: { about: 'All optional', schema: { type: 'object', properties: { weekdays: { type: 'array', items: { type: 'string', enum: WEEKDAYS }, minItems: 1, maxItems: 6, uniqueItems: true, description: 'Available weekdays. Determines days if omitted.' }, days: { type: 'integer', description: 'Workouts a week, 1 to 6' }, minutes: { type: 'integer', description: 'Per workout' }, name: { type: 'string' }, save: { type: 'boolean', description: 'Keep it as a routine. False only shows it' }, activate: { type: 'boolean', description: 'Follow it from now on. Needs save' } } }, example: { days: 3, minutes: 60, save: false } }, returns: 'RoutineDesign',
		run: async (ctx) => {
			const body = only(ctx.body ?? {}, ['days', 'weekdays', 'minutes', 'name', 'save', 'activate'], '');
			let weekdays: number[] | undefined;
			if (body.weekdays != null) {
				const list = body.weekdays;
				if (!Array.isArray(list) || !list.length || list.length > 6) throw invalid('Choose one to six weekdays', 'weekdays');
				weekdays = list.map((value) => typeof value === 'string' ? WEEKDAYS.findIndex((day) => day.toLowerCase() === value.trim().toLowerCase()) : -1);
				if (weekdays.includes(-1) || new Set(weekdays).size !== weekdays.length || (body.days != null && body.days !== weekdays.length))
					throw invalid('Use unique weekday names matching the requested number of days', 'weekdays');
				weekdays.sort((a, b) => a - b);
			}
			for (const key of ['save', 'activate']) if (body[key] != null && typeof body[key] !== 'boolean') throw invalid(`${key} must be true or false`, key);
			if (body.activate && !body.save) throw invalid('activate needs save', 'activate');
			const coach = await coachFor(ctx);
			const d = coach.design({ weekdays, ...(body.days != null ? { days: number(body.days, 'days', 1, 6, true) } : {}), ...(body.minutes != null ? { minutes: number(body.minutes, 'minutes', 15, 240, true) } : {}), ...(body.name != null ? { name: text(body.name, 'name', 40, true) } : {}) });
			if (weekdays && d.routine.days.length !== weekdays.length) throw invalid('Cannot fill all selected weekdays with the current constraints', 'weekdays');
			if (!d.routine.days.length) throw invalid('Nothing fits your equipment and the joints you protect', undefined, 'PATCH /goals or your gym changes both.');
			const shown = workoutsOut(d.routine, ctx.units);
			if (body.save) { const units = ctx.units; ctx.units = 'kg'; ctx.body = { ...asRequest(d.routine.name, d.routine), activate: body.activate === true }; try { await createRoutine(ctx); } finally { ctx.units = units; } }
			return designOut(d, shown, body.save ? d.routine.name : null, body.activate === true);
		}
	},
	{
		method: 'GET', path: '/body/change', name: 'get_body_change', group: G, summary: 'Trends in weight, measurements and strength', about: 'Weight, waist, body fat and strength read together. Track a metric called Waist in cm or in for additional context. These trends cannot measure tissue changes.', returns: 'BodyChange',
		run: async (ctx) => { const b = (await coachFor(ctx)).body; return { verdict: b.verdict, title: b.title, advice: b.advice, weight_per_week: b.weight == null ? null : round(ctx.units === 'lb' ? b.weight * 2.20462 : b.weight, 2), percent_per_week: b.rate, waist_cm_per_month: b.waist, fat_points_per_month: b.fat, strength_percent_per_month: percent(b.strength), based_on: b.based_on }; }
	},
	{
		method: 'GET', path: '/marks', name: 'list_marks', group: G, summary: 'Small daily numbers a check-in can hold, such as caffeine or motivation', quiet: true, returns: ['Mark'],
		run: async () => Object.entries(MARKS).map(([key, m]) => ({ key, name: m.label, question: m.ask, help: m.help || null, type: m.type, unit: m.unit || null, min: m.min, max: m.max, counts_for: m.lag ? 'the day after' : 'the same day' }))
	}
];
