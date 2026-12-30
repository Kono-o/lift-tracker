/** Planned sessions and their start times, discipline, sleep, what the data says, longer statistics and the settings of the coach. */
import { addDays, daysBetween } from '$lib/dates';
import { MUSCLES } from '$lib/catalog/vocab';
import { ACTIVITIES, lateText, plainKind, type AgendaDay, type Item } from '$lib/coach/agenda';
import { packAthlete, readAthlete } from '$lib/coach/athlete';
import type { Coach } from '$lib/coach/coach';
import { AREAS } from '$lib/coach/gaps';
import { EVIDENCE, growthAt, nextSetAdds, SESSION_CAP } from '$lib/coach/science';
import type { Night } from '$lib/coach/sleep';
import { habitsOf, type Period } from '$lib/coach/stats';
import { clockText, DEFAULTS, GROUPS, KNOBS, packTuning, PRESETS, readTuning, type Knob, type Tuning } from '$lib/coach/tuning';
import { muscleName } from '$lib/training/library';
import { invalid, missing, type Context } from './core';
import { closest, minuteOfDay, note, number, only, text } from './input';
import { exerciseBy, plan, routineBy } from './reads';
import type { Param, Route } from './routes';
import { load, total, WEEKDAYS, type Plan } from './shape';

type Json = Record<string, any>;
type CoachFor = (ctx: Context, use?: { plan?: Plan; view?: 'agenda' | 'discipline' | 'sleep' }) => Promise<Coach>;
const round = (n: number, by = 10) => Math.round(n * by) / by;
export const timeOut = (minutes: number | null | undefined) => minutes == null ? null : clockText(minutes);

/* ---- answers ---- */
export function itemOut(item: Item, date = item.date, paused: string | null = null) {
	const p = item.planned, d = item.done;
	return {
		date, state: item.state, name: p?.name ?? d?.name ?? 'Session', kind: p?.day || (!p && d?.log) ? 'workout' : 'activity', activity: p?.activity ?? d?.session?.kind ?? null, workout_id: p?.day?.id ?? d?.log?.template_id ?? null, plan_id: p?.id ?? null, main: p?.main ?? false,
		target: timeOut(d?.log?.planned_minute ?? p?.start), target_kind: d?.log?.planned_minute != null ? 'set' : p?.timed ?? null, started: timeOut(d?.start), late_minutes: item.late == null ? null : Math.round(item.late), punctual: item.punctual, says: lateText(item),
		minutes_planned: p?.minutes ?? null, distance_planned_m: p?.distance_m ?? null, minutes: d?.minutes ?? null, distance_m: d?.distance_m ?? null, share_done: d?.share == null ? null : round(d.share, 100),
		workout: d?.log ? d.key : null, moved_to: item.moved_to, paused, note: p?.note ?? null
	};
}
export const agendaOut = (days: AgendaDay[]) => days.flatMap((day) => day.items.map((item) => itemOut(item, day.date, day.paused)));
export function disciplineOut(coach: Coach) {
	const d = coach.discipline;
	if (!d) return null;
	const { sessions: s } = d;
	return {
		date: coach.facts.today, score: d.score, level: d.level, change: d.change, needs_sessions: d.needs, parts: d.parts.map((p) => ({ part: p.key, name: p.label, score: p.score, weight: p.weight, count: p.count })),
		streak: d.streak, best_streak: d.best_streak, on_time_streak: d.on_time_streak,
		last_28_days: { planned: s.planned, done: s.done, on_time: s.on_time, late: s.late, average_late_minutes: s.average_late, missed: s.missed, caught_up: s.moved, excused: s.excused },
		costs: d.costs, next: d.next, today: { score: d.today.score, sessions: d.today.items.map((item) => itemOut(item, coach.facts.today)) }
	};
}
const nightOut = (n: Night) => ({
	date: n.day, minutes: Math.round(n.minutes), bed: timeOut(n.from), wake: timeOut(n.to), awake_minutes: Math.round(n.awake), wakings: n.wakings, source: n.kind, certainty: round(n.sure, 100), quality: n.quality, late_screen_minutes: n.late_screen
});
const periodOut = (p: Period, ctx: Context) => ({
	from: p.from, to: p.to, days: p.days, sessions: p.sessions, sessions_per_week: p.per_week, minutes: p.minutes, sets: p.sets, reps: p.reps, volume: total(p.volume, ctx.units), records: p.records, average_rir: p.effort, muscles: p.muscles.map((m) => ({ muscle: m.name, sets_per_week: m.sets })),
	steps: p.steps, sleep_hours: p.sleep_hours, body_weight: p.weight == null ? null : total(p.weight, ctx.units), discipline: p.discipline, on_time_percent: p.on_time, cardio_minutes: p.cardio_minutes, distance_m: p.distance_m
});
const settingOut = (key: string, knob: Knob, value: unknown) => ({
	key, group: GROUPS[knob.group], name: knob.label, help: knob.help || null, type: knob.type, value, default: knob.usual, changed: JSON.stringify(value) !== JSON.stringify(knob.usual),
	min: knob.type === 'number' ? knob.min : null, max: knob.type === 'number' ? knob.max : null, step: knob.type === 'number' ? knob.step : null, unit: knob.type === 'number' ? knob.unit || null : null,
	options: 'options' in knob ? Object.entries(knob.options as Record<string, string>).map(([option, name]) => ({ option, name })) : []
});
const settingsOut = (tuning: Tuning) => Object.entries(KNOBS).map(([key, knob]) => settingOut(key, knob, tuning[key as keyof Tuning]));

/** Every planned session as someone would describe it. */
export function planOut(p: Json, all: Plan) {
	const name = (id: string | null) => all.templates.find((t) => t.id === id)?.name ?? null;
	return {
		id: p.id, name: p.name ?? name(p.template_id) ?? (p.activity ? ACTIVITIES[p.activity] ?? p.activity : null), main: !!p.main, workout: name(p.template_id), workout_id: p.template_id, activity: p.activity,
		days: (p.days ?? []).map((d: number) => WEEKDAYS[d]), cycle_days: (p.cycle_slots ?? []).map((n: number) => n + 1), date: p.on_date, time: timeOut(p.start_minute), minutes: p.minutes, distance_m: p.distance_m, grace_minutes: p.grace_minutes,
		routine: all.routines.find((r) => r.id === p.routine_id)?.name ?? null, off: !!p.off, changes: p.replaces, note: p.note, from: p.starts_on, until: p.ends_on
	};
}

/* ---- reading what was sent ---- */
const planProps = {
	workout: { type: ['string', 'null'], description: 'Name or id of a workout in your routines' }, activity: { type: ['string', 'null'], enum: [...Object.keys(ACTIVITIES), null], description: 'Instead of a workout. The phone notices most of these by itself' }, name: { type: ['string', 'null'], description: 'Up to 60 characters' },
	days: { type: 'array', items: { type: 'string' }, description: 'Weekdays it repeats on' }, date: { type: 'string', description: 'Or one single day' }, cycle_days: { type: 'array', items: { type: 'integer' }, description: 'Or day numbers of a cycle routine, from 1' },
	time: { type: ['string', 'null'], description: 'Target start, HH:MM. Lateness and the punctuality part of the discipline score count from here' }, minutes: { type: ['integer', 'null'], description: 'How long it should take' }, distance_m: { type: ['integer', 'null'] }, grace_minutes: { type: ['integer', 'null'], description: 'Still on time this long after. Yours from the settings if left out' },
	main: { type: 'boolean', description: 'About the routine’s own workout of the day, not one more session. Use it to give your workouts a start time' }, routine: { type: ['string', 'null'], description: 'Only while you follow this routine' },
	changes: { type: ['string', 'null'], description: 'Id of another planned session this one changes on a single date' }, off: { type: 'boolean', description: 'Called off' }, note: { type: ['string', 'null'] }, from: { type: ['string', 'null'], description: 'First day it counts. Today if left out' }, until: { type: ['string', 'null'], description: 'Last day it counts' }
};
async function readPlan(ctx: Context, all: Plan, held: Json | null): Promise<Json> {
	const body = only(ctx.body, Object.keys(planProps), ''), out: Json = held ? { id: held.id } : {};
	const list = (key: string) => { if (!Array.isArray(body[key]) || !body[key].length || body[key].length > 28) throw invalid(`${key} must be a list`, key); return body[key] as unknown[]; };
	const flag = (key: string) => { if (typeof body[key] !== 'boolean') throw invalid(`${key} must be true or false`, key); return body[key] as boolean; };
	if (body.workout !== undefined) {
		if (body.workout === null) out.template_id = null;
		else {
			const wanted = String(body.workout).trim().toLowerCase(), active = all.routines.find((r) => r.active)?.id, hits = all.templates.filter((t) => t.id === wanted || t.name.trim().toLowerCase() === wanted), hit = hits.find((t) => t.routine_id === active) ?? hits[0];
			if (!hit) { const meant = closest(wanted, all.templates.map((t) => t.name)); throw invalid(`There is no workout called "${body.workout}"`, 'workout', meant ? `Did you mean ${meant}?` : 'GET /routines lists them.'); }
			Object.assign(out, { template_id: hit.id, activity: null });
		}
	}
	if (body.activity !== undefined) {
		const kind = body.activity === null ? null : plainKind(String(body.activity).trim().toLowerCase().replace(/[^a-z]+/g, '_'));
		if (kind && !(kind in ACTIVITIES)) { const meant = closest(kind, Object.keys(ACTIVITIES)); throw invalid(`"${body.activity}" is not a known activity`, 'activity', `${meant ? `Did you mean ${meant}? ` : ''}Use ${Object.keys(ACTIVITIES).join(', ')}.`); }
		out.activity = kind; if (kind) { if (body.workout) throw invalid('Send either workout or activity', 'activity'); out.template_id = null; }
	}
	if (['days', 'date', 'cycle_days'].filter((key) => body[key] !== undefined).length > 1) throw invalid('Send one of days, date and cycle_days', 'days');
	if (body.days !== undefined) out.days = [...new Set(list('days').map((d) => { const at = WEEKDAYS.findIndex((name) => name.toLowerCase().startsWith(String(d).trim().toLowerCase().slice(0, 9)) && String(d).trim().length >= 3); if (at < 0) throw invalid(`"${d}" is not a weekday`, 'days'); return at; }))].sort();
	if (body.cycle_days !== undefined) out.cycle_slots = [...new Set(list('cycle_days').map((d) => number(d, 'cycle_days', 1, 28, true) - 1))];
	if (body.date !== undefined) out.on_date = await ctx.date(String(body.date), 'date');
	if (body.time !== undefined) out.start_minute = body.time === null ? null : minuteOfDay(body.time, 'time');
	for (const [key, max] of [['minutes', 1440], ['distance_m', 1_000_000], ['grace_minutes', 240]] as const) if (body[key] !== undefined) out[key] = body[key] === null ? null : number(body[key], key, key === 'grace_minutes' ? 0 : 1, max, true);
	if (body.main !== undefined) out.main = flag('main');
	if (body.off !== undefined) out.off = flag('off');
	if (body.name !== undefined) out.name = text(body.name, 'name', 60) ?? null;
	if (body.note !== undefined) out.note = note(body.note, 'note', 500);
	if (body.routine !== undefined) out.routine_id = body.routine === null ? null : (await routineBy(ctx, String(body.routine), all)).id;
	if (body.changes !== undefined) out.replaces = body.changes === null ? null : uuid(String(body.changes));
	for (const [key, column] of [['from', 'starts_on'], ['until', 'ends_on']] as const) if (body[key] !== undefined) out[column] = body[key] === null ? null : await ctx.date(String(body[key]), key);
	const next = { ...held, ...out };
	if (next.starts_on && next.ends_on && next.starts_on > next.ends_on) throw invalid('from is after until', 'from');
	if (!held) {
		if (!out.days && !out.on_date && !out.cycle_slots) { if (!out.main) throw invalid('Say when: days, date or cycle_days', 'days', 'For example "days": ["monday", "thursday"].'); out.days = [0, 1, 2, 3, 4, 5, 6]; }
		if (!next.main && !next.template_id && !next.activity && !next.replaces) throw invalid('Send a workout or an activity', 'workout', 'Or "main": true to set the time of the routine’s own workout.');
	}
	if (next.replaces && !next.on_date) throw invalid('A change to another session needs a date', 'date');
	return out;
}
const uuid = (value: string) => { if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw missing('There is nothing with this id'); return value.toLowerCase(); };

async function editSettings(ctx: Context) {
	const keys = Object.keys(KNOBS), body = only(ctx.body, ['preset', 'reset', ...keys], ''), next = readAthlete((await ctx.account())?.profile?.training);
	let tuning: Partial<Tuning> = next.tuning;
	if (body.preset !== undefined) { const set = PRESETS[String(body.preset)]; if (!set) throw invalid(`There is no preset called "${body.preset}"`, 'preset', `Use ${Object.keys(PRESETS).join(', ')}.`); tuning = { ...DEFAULTS, ...set.set }; }
	if (body.reset !== undefined) {
		if (body.reset === true) tuning = { ...DEFAULTS };
		else { if (!Array.isArray(body.reset) || body.reset.some((key: unknown) => !keys.includes(String(key)))) throw invalid('reset is true, or a list of settings', 'reset'); tuning = { ...tuning, ...Object.fromEntries(body.reset.map((key: keyof Tuning) => [key, DEFAULTS[key]])) }; }
	}
	for (const [key, value] of Object.entries(body)) if (key in KNOBS) {
		const knob = KNOBS[key as keyof Tuning] as Knob;
		if (JSON.stringify(readTuning({ [key]: value })[key as keyof Tuning]) !== JSON.stringify(value) && !(key === 'ease_below' || key === 'rest_below')) throw invalid(`${key} does not take this value`, key, knob.type === 'number' ? `A number from ${knob.min} to ${knob.max}.` : knob.type === 'switch' ? 'true or false.' : knob.type === 'time' ? `A time such as 18:00${knob.usual === null ? ', or null' : ''}.` : `${knob.type === 'list' ? 'A list of' : 'One of'} ${Object.keys(knob.options).join(', ')}.`);
		if (knob.type === 'number') number(value, key, knob.min, knob.max);
		tuning = { ...tuning, [key]: value };
	}
	const read = readTuning(tuning);
	for (const key of ['push_from', 'ease_below', 'rest_below'] as const) if (body[key] !== undefined && read[key] !== body[key]) throw invalid('push_from, ease_below and rest_below must go down in this order', key);
	next.tuning = read;
	await ctx.call('save_athlete', { training: { ...packAthlete(next), tuning: packTuning(read) } });
	ctx.forgetAccount();
	return settingsOut(read);
}
const knobSchema = (knob: Knob): Json => ({
	...(knob.type === 'number' ? { type: 'number', minimum: knob.min, maximum: knob.max } : knob.type === 'switch' ? { type: 'boolean' } : knob.type === 'time' ? { type: knob.usual === null ? ['string', 'null'] : 'string' } : knob.type === 'choice' ? { type: 'string', enum: Object.keys(knob.options) } : { type: 'array', items: { type: 'string', enum: Object.keys(knob.options) } }), description: [knob.label, knob.help].filter(Boolean).join('. ')
});
const muscleBy = (ref: string): number => {
	const wanted = ref.trim().toLowerCase(), ids = Object.keys(MUSCLES).map(Number), hit = ids.find((id) => muscleName(id).toLowerCase() === wanted);
	if (!hit) { const meant = closest(wanted, ids.map(muscleName)); throw missing(`There is no muscle called "${ref}"`, `${meant ? `Did you mean ${meant}? ` : ''}Use ${ids.map(muscleName).join(', ')}.`); }
	return hit;
};

const from: Param = { name: 'from', about: 'First day', example: '-30d' }, to: Param = { name: 'to', about: 'Last day, included', example: 'today' };
const G = 'Sessions and discipline', S = 'Statistics', C = 'Coach settings';
export const dayRoutes = (coachFor: CoachFor): Route[] => [
	{
		method: 'GET', path: '/agenda', name: 'get_agenda', group: G, summary: 'Every session of a day or a span: when it should start, when it did, and how late that was', csv: true, about: 'A day can hold several sessions: a run in the morning, lifting in the evening. Planned ones are matched with what was logged and with walks and runs the phone noticed. state is due, late, active, done, skipped, missed, moved, excused, ahead or extra.',
		query: [{ ...from, default: 'today' }, { ...to, default: 'the first day' }], returns: ['AgendaItem'],
		run: async (ctx) => {
			const start = await ctx.date(ctx.query.from ?? 'today', 'from'), end = ctx.query.to ? await ctx.date(ctx.query.to, 'to') : start;
			if (start > end || daysBetween(start, end) > 400) throw invalid('Ask for between a day and 400 days', 'to');
			return agendaOut((await coachFor(ctx, { view: 'agenda' })).agenda.range(start, end));
		}
	},
	{ method: 'GET', path: '/plans', name: 'list_plans', group: G, summary: 'Start times, extra sessions and changes to single days', returns: ['PlannedSession'], run: async (ctx) => { const all = await plan(ctx, false); return all.plans.map((p: Json) => planOut(p, all)); } },
	{
		method: 'POST', path: '/plans', name: 'plan_session', group: G, summary: 'Plan one more session, set a target start time, or change a single day', status: 201,
		about: 'Another session: {"activity": "run", "days": ["tue"], "time": "06:30", "minutes": 30}. A start time for the routine’s own workouts: {"main": true, "time": "18:00"}, on every day unless you name some. Another workout on one day: {"main": true, "date": "tomorrow", "workout": "Legs"}. A day off: {"main": true, "date": "tomorrow", "off": true}.',
		body: { about: 'What and when', schema: { type: 'object', properties: planProps }, example: { activity: 'run', days: ['tuesday', 'friday'], time: '06:30', minutes: 30 } }, returns: 'PlannedSession',
		run: async (ctx) => { const all = await plan(ctx, false); return planOut(await ctx.call('save_plan', await readPlan(ctx, all, null)), all); }
	},
	{
		method: 'PATCH', path: '/plans/{id}', name: 'edit_plan', group: G, summary: 'Change a planned session', body: { about: 'Only what changes', schema: { type: 'object', properties: planProps }, example: { time: '07:00' } }, returns: 'PlannedSession',
		run: async (ctx) => {
			const id = uuid(ctx.params.id), all = await plan(ctx, false), held = all.plans.find((p: Json) => p.id === id); if (!held) throw missing('There is no planned session with this id', 'GET /plans lists them.');
			return planOut(await ctx.call('save_plan', await readPlan(ctx, all, held)), all);
		}
	},
	{ method: 'DELETE', path: '/plans/{id}', name: 'delete_plan', group: G, summary: 'Take a planned session out', about: 'What was logged for it stays.', returns: 'Deleted', run: (ctx) => ctx.call('delete_plan', { id: uuid(ctx.params.id) }) },
	{
		method: 'GET', path: '/discipline', name: 'get_discipline', group: G, summary: 'How well you stick to your plan, from 0 to 100', about: 'Showing up, starting on time, finishing the plan and daily habits, recent days counting more. Illness, travel and breaks never count against you, and a session caught up within two days keeps most of its value. The weights are in /settings, the course over time in /charts/discipline.', returns: 'Discipline',
		run: async (ctx) => { const out = disciplineOut(await coachFor(ctx, { view: 'discipline' })); if (!out) throw missing('The discipline score is switched off', 'PATCH /settings with {"discipline": true}.'); return out; }
	},
	{
		method: 'GET', path: '/sleep', name: 'get_sleep', group: G, summary: 'Nights, sleep debt, regularity and when to go to bed', about: 'A night you typed in beats a measured one, and that beats one worked out from when the phone lay still. source says which it was.', query: [{ ...from, default: '-14d' }], returns: 'Sleep',
		run: async (ctx) => {
			const coach = await coachFor(ctx, { view: 'sleep' }), s = coach.sleep, start = await ctx.date(ctx.query.from ?? '-14d', 'from');
			return {
				need_minutes: s.need, last: s.last ? nightOut(s.last) : null, average_minutes: s.average, average_before_minutes: s.before, nights_counted: s.nights, nights_guessed: s.guessed, debt_minutes: Math.round(s.debt), regularity: s.regular, usual_bed: timeOut(s.bedtime), usual_wake: timeOut(s.wake), bed_spread_minutes: s.bedtime_spread,
				weekend_shift_minutes: s.weekend_shift, efficiency: s.efficiency, late_screen_minutes: s.late_screen, score: s.score, streak: s.streak, tonight: s.tonight ? { bed: timeOut(s.tonight.bed)!, minutes: Math.round(s.tonight.minutes), why: s.tonight.why } : null, nights: coach.nights.filter((n) => n.day >= start).reverse().map(nightOut)
			};
		}
	},
	{
		method: 'GET', path: '/audit', name: 'get_audit', group: S, summary: 'What is missing or going wrong, found in your own data', about: 'Holes in what you log and what filling them would unlock, lifts that do not move, muscles left out, plans not kept, short nights. Most useful first.', returns: 'Audit',
		run: async (ctx) => { const a = (await coachFor(ctx)).audit; return { coverage: Math.round(a.coverage), sources: a.sources.map((s) => ({ source: s.key, name: s.label, share: round(s.share, 100), unlocks: s.unlocks })), gaps: a.gaps.map((g) => ({ id: g.id, area: AREAS[g.area], severity: g.level, title: g.title, why: g.why, fix: g.fix, based_on: g.based_on, exercise: g.about?.lift ?? null, muscle: g.about?.muscle ? muscleName(g.about.muscle) : null })) }; }
	},
	{
		method: 'GET', path: '/drivers', name: 'list_drivers', group: S, summary: 'What goes together with your strong and weak days', about: 'Sleep, rest days, time of day, steps, stress and more, compared with how strong you were against your own trend. sure is true only when chance is an unlikely explanation, also after looking at many things at once. It shows what goes together, not what causes it.', csv: true, returns: ['Driver'],
		run: async (ctx) => (await coachFor(ctx)).drivers.map((d) => ({ key: d.key, name: d.label, better: d.better, effect_percent: round(d.effect * 100), sessions: d.n, chance: round(d.p, 1000), sure: d.sure }))
	},
	{
		method: 'GET', path: '/exercises/{exercise}/profile', name: 'get_exercise_profile', group: S, summary: 'Everything about one lift: records, your own rep curve, best rest and time of day', returns: 'ExerciseProfile',
		run: async (ctx) => {
			const { row } = await exerciseBy(ctx, ctx.params.exercise), p = (await coachFor(ctx)).profile(row.name); if (!p) throw missing(`${row.name} has not been logged yet`);
			const w = (kg: number) => total(kg, ctx.units);
			return {
				exercise: p.name, catalog_key: p.catalog_key, first: p.first, last: p.last, sessions: p.sessions, sets: p.sets, reps: p.reps, volume: w(p.volume), sessions_per_week: round(p.per_week), estimated_max: p.max ? { now: w(p.max.now), best: w(p.max.best), best_on: p.max.best_on, per_week: p.max.per_week == null ? null : round(p.max.per_week * (ctx.units === 'lb' ? 2.20462 : 1), 100), low: w(p.max.low), high: w(p.max.high), body_weight_included: p.max.body ? w(p.max.body) : null } : null,
				records: p.records.map((r) => ({ reps: r.reps, weight: load(r.kg, ctx.units)!, date: r.date, expected: r.expected == null ? null : w(r.expected) })), rep_curve: p.curve ? { k: round(p.curve.k), personal: p.curve.own, sessions: p.curve.sessions, reps_at_80_percent: round(p.curve.at_80) } : null,
				average_rest_days: p.rest_days == null ? null : round(p.rest_days), best_rest_days: p.best_rest_days, top_set_percent: p.top_share, average_rir: p.effort == null ? null : round(p.effort), time_of_day: p.time_of_day.map((t) => ({ part: t.part, sessions: t.sessions, form_percent: t.form == null ? null : round(t.form * 100) })),
				muscles: p.muscles.map((m) => ({ muscle: m.name, share: round(m.share, 100) })), notes: p.notes
			};
		}
	},
	{
		method: 'GET', path: '/muscles/{muscle}/response', name: 'get_muscle_response', group: S, summary: 'How many weekly sets of a muscle have worked best for you', about: 'Each month’s sets against the strength gained in it, next to what studies found on average.', returns: 'MuscleResponse',
		run: async (ctx) => {
			const id = muscleBy(ctx.params.muscle), r = (await coachFor(ctx)).responseOf(id), last = r.months.at(-1)?.sets ?? 0;
			return { muscle: muscleName(id), months: r.months.map((m) => ({ sets_per_week: round(m.sets), gain_percent: round(m.gain * 100) })), best: r.best ? { low: round(r.best.low), high: round(r.best.high) } : null, enough_data: !!r.best, sets_now: round(last), average_growth_percent: growthAt(last), one_more_set_adds: nextSetAdds(last), most_per_session: SESSION_CAP };
		}
	},
	{
		method: 'GET', path: '/compare', name: 'compare_periods', group: S, summary: 'Two spans of time side by side', about: 'Training, sleep, steps, body weight, discipline and each lift. Without before_from it takes the same number of days just before.', query: [{ ...from, default: '-28d' }, { ...to, default: 'today' }, { name: 'before_from', about: 'Start of the span to compare with', example: '-1y' }, { name: 'before_to', about: 'Its last day' }], returns: 'Comparison',
		run: async (ctx) => {
			const start = await ctx.date(ctx.query.from ?? '-28d', 'from'), end = await ctx.date(ctx.query.to ?? 'today', 'to'); if (start > end || daysBetween(start, end) > 1100) throw invalid('Ask for between a day and three years', 'from');
			const early = ctx.query.before_from ? await ctx.date(ctx.query.before_from, 'before_from') : undefined, late = ctx.query.before_to ? await ctx.date(ctx.query.before_to, 'before_to') : early && addDays(early, daysBetween(start, end)); if (early && late && early > late) throw invalid('before_from is after before_to', 'before_from');
			const c = (await coachFor(ctx)).compare(start, end, early, late), own = (key: string, n: number) => key === 'volume' || key === 'weight' ? total(n, ctx.units) : n;
			return { now: periodOut(c.now, ctx), before: periodOut(c.before, ctx), changes: c.changes.map((x) => ({ key: x.key, name: x.label, now: own(x.key, x.now), before: own(x.key, x.before), change: x.change == null ? null : round(x.change, 1000) })), lifts: c.lifts.map((l) => ({ exercise: l.name, now: total(l.now, ctx.units), before: total(l.before, ctx.units), change: round(l.change, 1000) })) };
		}
	},
	{
		method: 'GET', path: '/years/{year}', name: 'get_year', group: S, summary: 'A year in review', returns: 'YearReview',
		run: async (ctx) => {
			const year = number(ctx.params.year === 'this' ? (await ctx.today()).slice(0, 4) : ctx.params.year, 'year', 2000, 2100, true), y = (await coachFor(ctx)).year(year); if (!y.period.sessions) throw missing(`Nothing is logged in ${year}`);
			return {
				year, period: periodOut(y.period, ctx), best_month: y.best_month, months: y.months.map((m) => ({ ...m, volume: total(m.volume, ctx.units) })), top_lifts: y.top_lifts.map((l) => ({ exercise: l.name, sessions: l.sessions, gain_percent: l.gain == null ? null : round(l.gain * 100) })),
				heaviest: y.heaviest ? { exercise: y.heaviest.name, weight: load(y.heaviest.kg, ctx.units)!, reps: y.heaviest.reps, date: y.heaviest.date } : null, longest_run: y.longest_streak, early_sessions: y.early_birds, highlights: y.lines
			};
		}
	},
	{
		method: 'GET', path: '/habits', name: 'get_habits', group: S, summary: 'When, how often and how long you train', query: [{ name: 'days', about: 'How far back, 28 to 730', type: 'integer', default: '182' }], returns: 'Habits',
		run: async (ctx) => {
			const coach = await coachFor(ctx), days = ctx.query.days ? number(ctx.query.days, 'days', 28, 730, true) : 182, h = habitsOf(coach, days);
			return { sessions: h.sessions, sessions_per_week: round(h.per_week), week_streak: h.week_streak, best_week_streak: h.best_week_streak, longest_gap_days: h.longest_gap, usual_start: timeOut(h.usual_start), start_spread_minutes: h.start_spread == null ? null : Math.round(h.start_spread), usual_minutes: h.usual_minutes == null ? null : Math.round(h.usual_minutes),
				weekdays: h.weekdays.map((d) => ({ weekday: d.name, sessions: d.sessions, planned: d.planned, kept_percent: d.kept })), hours: h.hours, days_with_two: h.two_a_day, sets_per_hour: h.density == null ? null : round(h.density) };
		}
	},
	{
		method: 'GET', path: '/standing', name: 'get_standing', group: S, summary: 'Squat, bench and deadlift next to people of your sex, age and size who compete', about: 'Competitors are far stronger than the average gym-goer, so 20 is already strong. Needs a weigh-in and a sex in your profile.', returns: ['Standing'],
		run: async (ctx) => { const list = (await coachFor(ctx)).standings; if (!list.length) throw missing('This needs a recent squat, bench press or deadlift, a weigh-in, and a sex in your profile', 'PATCH /me sets the profile, POST /body logs a weigh-in.'); return list.map((s) => ({ lift: s.lift, weight: total(s.kg, ctx.units), body_weights: round(s.ratio, 100), percentile: Math.round(s.percentile), typical: total(s.middle_kg, ctx.units), next: s.next ? { percentile: s.next.percentile, weight: total(s.next.kg, ctx.units) } : null })); }
	},
	{ method: 'GET', path: '/evidence', name: 'list_evidence', group: S, summary: 'The studies behind the rules, and what each one is used for', quiet: true, returns: ['Evidence'], run: async () => EVIDENCE.map((e) => ({ id: e.id, topic: e.topic, finding: e.finding, used_for: e.used, strength: e.strength, source: e.source, url: e.url })) },
	{ method: 'GET', path: '/settings', name: 'list_settings', group: C, summary: 'Every rule of the coach you can change, with its range and default', about: 'Start times, discipline, readiness, recovery, sleep, strength estimates, deloads, steps and messages.', returns: ['Setting'], run: async (ctx) => settingsOut(readAthlete((await ctx.account())?.profile?.training).tuning) },
	{
		method: 'PATCH', path: '/settings', name: 'edit_settings', group: C, summary: 'Change how the coach judges you', about: 'Send settings by key. preset starts from a ready-made set, reset takes true or a list of keys.',
		body: { about: 'Only what changes', schema: { type: 'object', properties: { preset: { type: 'string', enum: Object.keys(PRESETS), description: Object.entries(PRESETS).map(([key, p]) => `${key}: ${p.about}`).join(' ') }, reset: { description: 'true for everything, or a list of keys', oneOf: [{ type: 'boolean' }, { type: 'array', items: { type: 'string' } }] }, ...Object.fromEntries(Object.entries(KNOBS).map(([key, knob]) => [key, knobSchema(knob)])) } }, example: { start_time: '18:00', grace: 15 } }, returns: ['Setting'], run: editSettings
	},
	{ method: 'GET', path: '/settings/presets', name: 'list_presets', group: C, summary: 'Ready-made sets of settings', quiet: true, returns: ['Preset'], run: async () => Object.entries(PRESETS).map(([key, p]) => ({ key, name: p.name, about: p.about, settings: p.set })) }
];
