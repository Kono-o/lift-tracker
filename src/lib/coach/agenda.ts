/**
 * What was planned for a day, at what time, and what came of it. A day can hold several sessions: the
 * routine's own workout, a second one, a run in the morning, a walk at night. Lateness starts here.
 */
import type { WorkoutHistory } from '$lib/db';
import { addDays, daysBetween, parseDateStr } from '$lib/dates';
import { exerciseSession, isFinished, logKey } from '$lib/training/analytics';
import { variationOf } from '$lib/training/library';
import { median, type ActivitySession } from './activity';
import { pausedOn, type Athlete } from './athlete';
import { minutesOf, slotOn, type Day, type Routine } from './routine';
import { clockMinutes } from './tuning';

/** A saved plan. Exactly one of `days` (0 is Sunday), `cycle_slots` and `on_date` is set. */
export type Plan = {
	id: string; routine_id: string | null; days: number[] | null; cycle_slots: number[] | null; on_date: string | null;
	/** About the routine's own workout of the day. */
	main: boolean; /** Changes this other plan on one date. */ replaces: string | null;
	template_id: string | null; activity: string | null; name: string | null; start_minute: number | null; minutes: number | null; distance_m: number | null; grace_minutes: number | null;
	off: boolean; note: string | null; starts_on: string | null; ends_on: string | null; created_at?: string;
};
export const ACTIVITIES: Record<string, string> = {
	run: 'Run', walk: 'Walk', hike: 'Hike', cycling: 'Ride', swim: 'Swim', rowing: 'Row', elliptical: 'Elliptical', stairs: 'Stairs', cardio: 'Cardio', hiit: 'Intervals', yoga: 'Yoga', stretching: 'Stretching', mobility: 'Mobility',
	climbing: 'Climbing', dance: 'Dance', martial_arts: 'Martial arts', boxing: 'Boxing', football: 'Football', basketball: 'Basketball', tennis: 'Tennis', table_tennis: 'Table tennis', sport: 'Sport', strength: 'Strength', other: 'Session'
};
/** Phones and other apps have their own words for the same thing. */
const ALIAS: Record<string, string> = { running: 'run', jog: 'run', jogging: 'run', walking: 'walk', hiking: 'hike', biking: 'cycling', bike: 'cycling', ride: 'cycling', swimming: 'swim', intervals: 'hiit', soccer: 'football', table_tennis: 'tennis', boxing: 'martial_arts', dancing: 'dance' };
export const plainKind = (kind: string) => ALIAS[kind] ?? kind;
export const activityName = (kind: string) => ACTIVITIES[kind] ?? ACTIVITIES[plainKind(kind)] ?? kind.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
/** Kinds that fulfil each other: a planned walk that turned into a run still happened. */
const FAMILY: Record<string, string> = { run: 'foot', walk: 'foot', hike: 'foot', stretching: 'loose', yoga: 'loose', mobility: 'loose', hiit: 'any', cardio: 'any', sport: 'any', other: 'any' };
export function sameKind(planned: string, done: string): boolean {
	const a = plainKind(planned), b = plainKind(done);
	return a === b || FAMILY[a] === 'any' || (!!FAMILY[a] && FAMILY[a] === FAMILY[b]);
}

export type Planned = {
	key: string; id: string | null; date: string; main: boolean; name: string; day: Day | null; activity: string | null;
	/** Minutes after midnight. `usual` is only what someone tends to do, so it is shown and never held against them. */
	start: number | null; timed: 'set' | 'usual' | null; grace: number; minutes: number | null; distance_m: number | null; note: string | null;
};
export type Done = { key: string; log: WorkoutHistory | null; session: ActivitySession | null; name: string; start: number | null; minutes: number | null; distance_m: number | null; /** Share of the planned work that was done. */ share: number | null };
export type State = 'done' | 'active' | 'skipped' | 'missed' | 'excused' | 'moved' | 'late' | 'due' | 'ahead' | 'extra';
export type Item = {
	date: string; state: State; planned: Planned | null; done: Done | null;
	/** Minutes after the target start; below zero is early. For a session still to come today, how late it is by now. */
	late: number | null; punctual: 'early' | 'on_time' | 'late' | null; /** Where a missed session was made up. */ moved_to: string | null;
};
export type AgendaDay = { date: string; paused: string | null; items: Item[] };
export type AgendaInput = {
	today: string; /** Minutes after midnight right now. */ now: number; logs: WorkoutHistory[]; sessions: ActivitySession[]; routine: Routine | null; plans: Plan[]; athlete: Athlete;
	dayOf: (time: string) => string; minuteOf: (time: string) => number;
	/** Days on which a missed session is forgiven. */
	excused?: (date: string) => boolean;
};

/** When a session began, from whatever the row still knows. */
export function startOf(log: WorkoutHistory, input: Pick<AgendaInput, 'dayOf' | 'minuteOf'>): number | null {
	if (log.started_minute != null) return log.started_minute;
	const began = Number(log.performance_snapshot?.started_at), time = began > 0 && began <= 8.64e15 ? new Date(began).toISOString() : log.created_at;
	return time && input.dayOf(time) === log.workout_date ? input.minuteOf(time) : null;
}
/** The usual start of one kind of session, or null with too few to say. */
export function usualStart(starts: (number | null)[]): number | null {
	const known = starts.filter((n): n is number => n != null).slice(-20);
	return known.length >= 4 ? Math.round(median(known) / 15) * 15 % 1440 : null;
}

/** Sets done against sets planned. Extra sets on one lift do not make up for a lift left out. */
export function shareDone(log: WorkoutHistory): number | null {
	let want = 0, got = 0;
	for (const row of log.workout_snapshot?.exercises ?? []) {
		const goal = Number(row.target_sets) || 0; if (!goal) continue;
		want += goal; got += Math.min(goal, exerciseSession(row, log.workout_date).sets.filter((set) => set.kind !== 'warmup').length);
	}
	return want ? got / want : null;
}

export class Agenda {
	private byDate = new Map<string, WorkoutHistory[]>();
	private moves = new Map<string, Done[]>();
	private held = new Map<string, AgendaDay>();
	private usual = new Map<string, number | null>();
	/** From here on the routine counts. Nobody misses a workout of a routine they had not started. */
	readonly since: string;
	constructor(private input: AgendaInput) {
		for (const log of [...input.logs].sort((a, b) => logKey(a).localeCompare(logKey(b)))) this.byDate.set(log.workout_date, [...(this.byDate.get(log.workout_date) ?? []), log]);
		for (const s of input.sessions) {
			// Workouts this app wrote to the phone's health store come back as someone else's.
			if (s.source === 'com.lifttracker.app' || s.id.startsWith('lift-')) continue;
			const date = input.dayOf(s.started_at);
			this.moves.set(date, [...(this.moves.get(date) ?? []), { key: s.id, log: null, session: s, name: activityName(s.kind), start: input.minuteOf(s.started_at), minutes: Math.round((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60_000), distance_m: s.distance_m, share: null }]);
		}
		const own = new Set(input.routine?.days.map((d) => d.id));
		this.since = input.logs.reduce((min, log) => log.template_id && own.has(log.template_id) && log.workout_date < min ? log.workout_date : min, input.today);
	}
	private usualFor(template: string | null): number | null {
		const key = template ?? '';
		if (!this.usual.has(key)) {
			const of = (logs: WorkoutHistory[]) => usualStart(logs.filter(isFinished).slice(-30).map((log) => startOf(log, this.input)));
			this.usual.set(key, (template ? of(this.input.logs.filter((log) => log.template_id === template)) : null) ?? of(this.input.logs));
		}
		return this.usual.get(key)!;
	}

	/** The sessions of a day in order of time, before looking at what was done. */
	plannedOn(date: string): Planned[] {
		const { routine, plans, athlete, today, dayOf } = this.input, { tuning } = athlete, weekday = parseDateStr(date)?.getDay() ?? 0, slot = routine && slotOn(routine, date);
		const from = (p: Plan) => p.starts_on ?? (p.created_at ? dayOf(p.created_at) : '');
		const fits = plans.filter((p) => (!p.routine_id || p.routine_id === routine?.id) && (p.on_date ? p.on_date === date
			: date >= from(p) && (!p.ends_on || date <= p.ends_on) && (p.days ? p.days.includes(weekday) : !!routine && !routine.weekly && slot != null && !!p.cycle_slots?.includes(slot))));
		const once = (test: (p: Plan) => boolean) => fits.find((p) => p.on_date && test(p)), out: Planned[] = [];
		const add = (base: Plan | null, change: Plan | undefined, day: Day | null, main: boolean) => {
			if ((change ?? base)?.off) return;
			const pick = <K extends keyof Plan>(key: K) => change?.[key] ?? base?.[key] ?? null, activity = pick('activity') as string | null;
			const set = (pick('start_minute') as number | null) ?? (activity && !day ? null : tuning.start_time ? clockMinutes(tuning.start_time) : null), usual = set == null && day ? this.usualFor(day.id) : null;
			out.push({
				key: `${date}/${main ? 'main' : base?.id ?? change!.id}`, id: base?.id ?? change?.id ?? null, date, main, day, activity: day ? null : activity, name: (pick('name') as string | null) ?? day?.name ?? activityName(activity ?? 'other'),
				start: set ?? usual, timed: set != null ? 'set' : usual != null ? 'usual' : null, grace: (pick('grace_minutes') as number | null) ?? tuning.grace, minutes: (pick('minutes') as number | null) ?? (day?.lifts.length ? minutesOf(day) : null), distance_m: pick('distance_m') as number | null, note: pick('note') as string | null
			});
		};
		const template = (p: Plan | null | undefined) => p?.template_id ? routine?.days.find((d) => d.id === p.template_id) ?? { id: p.template_id, name: p.name ?? 'Workout', lifts: [] } : null;
		const mainPlan = fits.find((p) => p.main && !p.on_date) ?? null, mainOnce = once((p) => p.main), held = routine?.moved && date < routine.moved ? this.byDate.get(date) ?? [] : null;
		const scheduled = held ? routine!.days.find((d) => held.some((log) => log.template_id === d.id)) ?? null : routine && slot != null ? routine.days.find((d) => d.id === routine.slots[slot]) ?? null : null;
		const day = template(mainOnce) ?? template(mainPlan) ?? scheduled;
		if (day && (day.lifts.length || mainOnce?.template_id) && (date >= this.since || date >= today || mainOnce)) add(mainPlan, mainOnce, day, true);
		for (const p of fits) if (!p.main && !p.replaces) { const change = p.on_date ? undefined : once((c) => c.replaces === p.id); add(p, change, template(change) ?? template(p), false); }
		return out.sort((a, b) => (a.start ?? 1440) - (b.start ?? 1440) || Number(b.main) - Number(a.main));
	}

	/** Planned against done, without looking at other days. */
	private match(date: string): AgendaDay {
		const known = this.held.get(date);
		if (known) return known;
		const day = this.matchDay(date);
		this.held.set(date, day);
		return day;
	}
	private matchDay(date: string): AgendaDay {
		const { today, now, athlete, excused } = this.input, { tuning } = athlete, pause = pausedOn(athlete, date);
		const logs = (this.byDate.get(date) ?? []).filter((log) => log.workout_status !== 2), left = new Set(logs), moves = [...(this.moves.get(date) ?? [])];
		const doneOf = (log: WorkoutHistory): Done => ({ key: logKey(log), log, session: null, name: log.template_name_snapshot ?? log.workout_snapshot?.template_name ?? 'Workout', start: log.workout_status === 1 ? null : startOf(log, this.input), minutes: log.duration_seconds ? Math.round(log.duration_seconds / 60) : null, distance_m: null, share: isFinished(log) ? shareDone(log) : null });
		const cardio = (log: WorkoutHistory) => { const rows = log.workout_snapshot?.exercises ?? []; return rows.length > 0 && rows.every((row) => variationOf({ name: row.name ?? '', catalog_key: row.catalog_key })?.record.k === 'cardio'); };
		const planned = this.plannedOn(date), found = new Map<Planned, Done>();
		const take = (p: Planned, log: WorkoutHistory | undefined) => { if (log && !found.has(p)) { found.set(p, doneOf(log)); left.delete(log); } };
		// Surest first: the log names its plan, then the same workout, then anything that fits.
		for (const p of planned) if (p.id) take(p, [...left].find((log) => log.plan_id === p.id));
		// Match across the day, so an empty morning slot cannot steal an evening session.
		const distance = (p: Planned, done: Done) => {
			if (p.timed !== 'set' || p.start == null || done.start == null) return 1440;
			const delta = done.start - p.start;
			return Math.abs(delta < -720 ? delta + 1440 : delta);
		};
		const assign = (candidates: Done[], fits: (p: Planned, d: Done) => boolean) => {
			const pairs = planned.filter((p) => !found.has(p)).flatMap((p) =>
				candidates.filter((d) => fits(p, d)).map((d) => ({ p, d, gap: distance(p, d) })));
			for (const { p, d } of pairs.sort((a, b) => a.gap - b.gap || a.d.key.localeCompare(b.d.key))) {
				if (found.has(p)) continue;
				if (d.log) {
					if (left.delete(d.log)) found.set(p, d);
				} else {
					const index = moves.indexOf(d);
					if (index < 0) continue;
					moves.splice(index, 1);
					found.set(p, { ...d, share: Math.min(1, Math.max(p.minutes ? (d.minutes ?? 0) / p.minutes : 0, p.distance_m ? (d.distance_m ?? 0) / p.distance_m : 0) || 1) });
				}
			}
		};
		const recorded = [...left].map(doneOf);
		assign(recorded, (p, d) => !!p.day && d.log!.template_id === p.day.id);
		const enough = (p: Planned, d: Done) => !!p.activity && ((d.minutes ?? 0) >= (p.minutes ?? 20) * 0.4 || (!!p.distance_m && (d.distance_m ?? 0) >= p.distance_m * 0.4));
		assign(moves, (p, d) => enough(p, d) && plainKind(p.activity!) === plainKind(d.session!.kind));
		assign(moves, (p, d) => enough(p, d) && sameKind(p.activity!, d.session!.kind));
		assign(recorded.filter((d) => left.has(d.log!) && d.log!.workout_status !== 1),
			(p, d) => cardio(d.log!) ? !!p.activity : !!p.day);
		for (const p of planned) if (p.main) take(p, [...left].find((log) => log.workout_status === 1));
		const items = planned.map((p): Item => {
			const done = found.get(p) ?? null, target = done?.log?.planned_minute ?? (p.timed === 'set' ? p.start : null), at = done?.start ?? (date === today && !done ? now : null);
			let late = target != null && at != null ? at - target : null;
			// A session that starts after midnight belongs to the evening before.
			if (late != null && late < -720 && done) late += 1440;
			const status = done?.log?.workout_status, open = date > today ? 'ahead' : date < today ? 'missed' : late != null && late > p.grace ? 'late' : 'due';
			const state: State = !done ? (open === 'missed' && (pause || excused?.(date)) ? 'excused' : open) : status === 1 ? (pause || excused?.(date) ? 'excused' : 'skipped') : status === 3 ? 'active' : 'done';
			return { date, state, planned: p, done, late: state === 'missed' || state === 'skipped' || state === 'ahead' ? null : late, punctual: !done || status === 1 || late == null ? null : late > p.grace ? 'late' : late < -tuning.early ? 'early' : 'on_time', moved_to: null };
		});
		const extra = [...recorded.filter((d) => left.has(d.log!) && d.log!.workout_status !== 1), ...moves.filter((m) => !m.key.startsWith('auto-'))];
		return { date, paused: pause ? pause.why ?? 'Break' : null, items: [...items, ...extra.map((done): Item => ({ date, state: done.log?.workout_status === 3 ? 'active' : 'extra', planned: null, done, late: null, punctual: null, moved_to: null }))] };
	}
	// Allocate each spare once, in chronological order independent of which report was opened first.
	// Only days with actual sessions can supply a makeup. Never scan a multi-year gap day by day.
	private dates?: string[];
	private cursor = 0;
	private allocateThrough(until: string, window: number) {
		this.dates ??= [...new Set([...this.byDate.keys(), ...this.moves.keys()])].sort();
		while (this.cursor < this.dates.length && this.dates[this.cursor] <= until) {
			const date = this.dates[this.cursor++];
			for (const spare of this.match(date).items) {
				if (spare.state !== 'extra' || !spare.done) continue;
				const done = spare.done;
				let best: Item | undefined;
				for (let i = window; i >= 1; i--) {
					for (const item of this.match(addDays(date, -i)).items) {
						if (item.state !== 'missed' && item.state !== 'skipped') continue;
						const p = item.planned!;
						if (p.activity ? !done.session || !sameKind(p.activity, done.session.kind)
							|| ((done.minutes ?? 0) < (p.minutes ?? 20) * 0.4 && (!p.distance_m || (done.distance_m ?? 0) < p.distance_m * 0.4))
							: !done.log || (done.log.template_id && done.log.template_id !== p.day?.id)) continue;
						best ??= item;
					}
					if (best) break;
				}
				if (best) { best.state = 'moved'; best.moved_to = date; best.done = done; }
			}
		}
	}
	on(date: string): AgendaDay {
		const day = this.match(date), { makeup_days } = this.input.athlete.tuning;
		if (makeup_days && date < this.input.today && day.items.some((i) => i.state === 'missed' || i.state === 'skipped')) {
			const end = addDays(date, makeup_days);
			this.allocateThrough(end > this.input.today ? this.input.today : end, makeup_days);
		}
		return day;
	}
	range(from: string, to: string): AgendaDay[] { return Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => this.on(addDays(from, i))); }
	/** The next session to start: late ones first, then the rest of today, then the days after. */
	next(days = 14): Item | null {
		for (let i = 0; i <= days; i++) { const day = this.on(addDays(this.input.today, i)); const open = day.paused ? null : day.items.find((i) => i.state === 'late' || i.state === 'due' || i.state === 'ahead'); if (open) return open; }
		return null;
	}
}
const pretty = (minutes: number) => minutes < 60 ? `${Math.round(minutes)} min` : `${Math.floor(minutes / 60)} h${Math.round(minutes % 60) ? ` ${Math.round(minutes % 60)} min` : ''}`;
/** "12 min late", "on time", "1 h 5 min early". */
export const lateText = (item: Pick<Item, 'late' | 'punctual' | 'state'>): string | null => item.late == null ? null : item.state === 'late' || item.punctual === 'late' ? `${pretty(item.late)} late` : item.punctual === 'on_time' || Math.abs(item.late) <= 5 ? (item.state === 'due' && item.late < -5 ? `in ${pretty(-item.late)}` : 'on time') : item.late < 0 ? (item.state === 'due' ? `in ${pretty(-item.late)}` : `${pretty(-item.late)} early`) : `${pretty(item.late)} late`;
