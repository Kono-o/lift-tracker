import { dailyWeights } from './weigh';
/**
 * One place to ask. Give it what is known about a person and read off analysis, readiness, today's
 * targets, forecasts, insights, notifications and charts. Nothing is worked out until it is asked for,
 * and the app and the API get the same answers from it, online or not.
 */
import type { WorkoutHistory } from '$lib/db';
import { addDays, daysBetween, toDateStr } from '$lib/dates';
import { readPreferences } from '$lib/preferences';
import { allHistories, isFinished, logKey, muscleSets, type ExerciseSession } from '$lib/training/analytics';
import { identityOf, muscleName, musclesFor, variationOf, type ExerciseRef, type Variation } from '$lib/training/library';
import { mean, nextStepGoal, type ActivityDay, type ActivitySession, type NightReading } from './activity';
import { Agenda, startOf, type Plan } from './agenda';
import { analyze, improve, type Analysis, type Improvement, type Setting } from './analyze';
import { levelOf, readAthlete, spanFor, type Athlete, type Level, type LiftTarget } from './athlete';
import { discipline, disciplineSeries, excusedOn, scoreOn, unitsOf, type Discipline, type DisciplineInput, type DisciplineResult, type Unit } from './discipline';
import { planDay, previewBlock, readBlock, weekAt, type Block, type PlannedDay } from './block';
import { comeback, forecast, maxPoints, smoothWeight, stall, type Comeback, type Forecast, type Point, type Stall } from './forecast';
import { designRoutine, type Design } from './design';
import { audit, type Audit } from './gaps';
import { asks, fatigueSigns, nextStep, type Ask, type Step } from './guide';
import { brief, debrief, type Brief, type Debrief } from './session';
import { findInsights, reviewWeek, type Insight, type Review } from './insights';
import { bodyChange, readMeasures, type BodyChange, type Measure, type TrackedRow } from './body';
import { bodyShare, estimate, setLoadFrom, setsBefore, wholeLoad, withBody, type Strength } from './estimate';
import { curveFor, driverEffect, dropOff, findDrivers, formByDay, judgeEffort, recoverySpeed, signalsOf, trustIn, usualReserve, volumeResponse, type Driver, type DriverFacts, type DropOff, type Response } from './learn';
import { readMarks } from './marks';
import { freshness, loadSeries, otherLoads, readiness, type CheckIn, type DayLoad, type Freshness, type LoadPoint, type Readiness, type ReadinessKey, type RecoveryFacts } from './recovery';
import { dayOn, readRoutine, type Day, type Lift, type Routine } from './routine';
import { nightsOf, summarizeSleep, type Night, type SleepSummary } from './sleep';
import { standingOf, type BigLift, type Standing } from './standing';
import { compare, habitsOf, liftProfile, periodOf, yearReview, type Habits } from './stats';
import { dots, maxFrom, snap, STANDARD, type Curve } from './strength';

export type Facts = {
	today: string; logs: WorkoutHistory[]; athlete: Athlete; age: number | null; sex: string | null; weekStart: 0 | 1; weeklyGoal: number; gym: string[];
	routine: Routine | null; block: Block | null; days: ActivityDay[]; sessions: ActivitySession[]; checkIns: CheckIn[];
	/** Weigh-ins in kg, oldest first. */
	weights: Point[]; reviewWeights?: string[]; trackedDays?: string[][];
	/** Saved exercises by id, for older logs that do not say which variation they were. */
	saved?: (id: string) => Partial<ExerciseRef> | null | undefined;
	load: (kg: number) => string;
	/** Planned sessions beside the routine, start times and changes to single days. */
	plans: Plan[]; heightCm: number | null;
	/** Minutes after midnight right now, and how to place a time in the person's own day. */
	now: number; dayOf: (time: string) => string; minuteOf: (time: string) => number;
	/** Next alarm set on the phone, in minutes after midnight. */
	alarm: number | null;
	/** Waist, arms and the like, in centimetres. */
	measures?: Measure[];
};
type Rows = Record<string, any>[];
export type RawFacts = {
	today: string; logs: WorkoutHistory[]; preferences: unknown; profile: Record<string, any> | null;
	plan: { routines: Rows; templates: Rows; week: Rows; exercises: any[] } | null; library?: any[];
	blocks: Rows; days: Rows; sessions: Rows; checkIns: Rows; readings: { measured_at: string; weight_kg: number | string }[];
	load: (kg: number) => string; /** The local day and minute of a time. The API passes the caller's time zone. */ dayOf?: (time: string) => string; minuteOf?: (time: string) => number;
	plans?: Rows; alarm?: number | null; now?: number; /** Numbers someone tracks, by name. */ stats?: TrackedRow[];
};
const num = (value: unknown) => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
/** From database rows, however they were loaded. The app and the API both start here, so they agree. */
export function readFacts(raw: RawFacts): Facts {
	const prefs = readPreferences(raw.preferences), born = raw.profile?.date_of_birth, dayOf = raw.dayOf ?? ((time) => toDateStr(new Date(time))), minuteOf = raw.minuteOf ?? ((time) => { const at = new Date(time); return at.getHours() * 60 + at.getMinutes(); });
	const whole = (list: unknown) => Array.isArray(list) ? list.map(Number) : null;
	const { weights, review } = dailyWeights(raw.readings, raw.today, dayOf);
	const saved = new Map([...(raw.plan?.exercises ?? []), ...(raw.library ?? [])].map((ex) => [ex.id, ex]));
	return {
		today: raw.today, logs: raw.logs, athlete: readAthlete(raw.profile?.training), age: born ? Math.floor(daysBetween(born, raw.today) / 365.25) : null, sex: raw.profile?.sex ?? null, weekStart: prefs.week_starts_on, weeklyGoal: prefs.weekly_goal, gym: prefs.gym,
		routine: raw.plan && readRoutine(raw.plan as Parameters<typeof readRoutine>[0]), block: readBlock(raw.blocks.find((b) => b.status === 'active')),
		days: raw.days.map((d) => ({ day: d.day, steps: num(d.steps), distance_m: num(d.distance_m), floors: num(d.floors), active_minutes: num(d.active_minutes), vigorous_minutes: num(d.vigorous_minutes), sleep_minutes: num(d.sleep_minutes), resting_hr: num(d.resting_hr), hrv_ms: num(d.hrv_ms), hours: whole(d.hours),
			night: d.night && Number(d.night.to) > Number(d.night.from) ? d.night as NightReading : null, phone: d.phone ?? null })),
		sessions: raw.sessions as ActivitySession[],
		checkIns: raw.checkIns.map((c) => ({ day: c.day, sleep_hours: num(c.sleep_hours), sleep_quality: num(c.sleep_quality), energy: num(c.energy), stress: num(c.stress), soreness: num(c.soreness), sore: c.sore ?? {}, pain: c.pain ?? {}, note: c.note ?? null, tags: Array.isArray(c.tags) ? c.tags : [], bed: num(c.bed_minute), wake: num(c.wake_minute), marks: readMarks(c.marks) })),
		weights, reviewWeights: review, trackedDays: raw.stats?.map(row => Object.keys(row.values)), saved: (id) => saved.get(id), load: raw.load, heightCm: num(raw.profile?.height_cm), dayOf, minuteOf, now: raw.now ?? minuteOf(new Date().toISOString()), alarm: raw.alarm ?? null, measures: readMeasures(raw.stats ?? []),
		plans: (raw.plans ?? []).map((p): Plan => ({ id: p.id, routine_id: p.routine_id ?? null, days: whole(p.days), cycle_slots: whole(p.cycle_slots), on_date: p.on_date ?? null, main: p.main === true, replaces: p.replaces ?? null, template_id: p.template_id ?? null, activity: p.activity ?? null, name: p.name ?? null, start_minute: num(p.start_minute), minutes: num(p.minutes), distance_m: num(p.distance_m), grace_minutes: num(p.grace_minutes), off: p.off === true, note: p.note ?? null, starts_on: p.starts_on ?? null, ends_on: p.ends_on ?? null, created_at: p.created_at }))
	};
}
export type TargetResult = { target: LiftTarget; name: string; result: Forecast | null };

export class Coach {
	readonly level: Level;
	readonly savedRef: (id: string) => Partial<ExerciseRef> | null | undefined;
	private held = new Map<string, unknown>();
	constructor(readonly facts: Facts) {
		const seen = new Set<string>();
		this.facts = {
			...facts,
			logs: [...facts.logs].sort((a, b) => logKey(a).localeCompare(logKey(b))),
			weights: [...facts.weights].sort((a, b) => a.date.localeCompare(b.date)),
			sessions: facts.sessions.filter((s) => {
				// Health-store echoes, repeated pages and broken intervals must not change any score.
				if (s.source === 'com.lifttracker.app' || s.id.startsWith('lift-') || seen.has(s.id)
					|| !(Date.parse(s.ended_at) > Date.parse(s.started_at))) return false;
				seen.add(s.id);
				return true;
			})
		};
		this.level = levelOf(facts.athlete, this.facts.logs, facts.today);
		this.savedRef = facts.saved ?? (() => null);
	}
	private once<T>(key: string, make: () => T): T { if (!this.held.has(key)) this.held.set(key, make()); return this.held.get(key) as T; }

	get age() { return this.facts.age; }
	get routine() { return this.facts.routine; }
	/** Every lift with its sessions, oldest first. */
	get histories(): ExerciseSession[][] { return this.once('histories', () => allHistories(this.facts.logs)); }
	private get byLift(): Map<string, ExerciseSession[]> { return this.once('byLift', () => new Map(this.histories.map((h) => [identityOf(h.at(-1)!), h]))); }
	/** Sessions of a lift given by name, id or catalog key. */
	sessionsOf(ref: string | ExerciseRef): ExerciseSession[] {
		if (typeof ref !== 'string') return this.byLift.get(identityOf(ref)) ?? [];
		const wanted = ref.trim().toLowerCase();
		return this.histories.find((h) => h.some((s) => s.id === ref || s.name.toLowerCase() === wanted || s.catalog_key === ref)) ?? this.sessionsOf({ name: ref, catalog_key: variationOf({ name: ref, catalog_key: /[|=]/.test(ref) ? ref : null })?.key });
	}
	/** How reps and load trade on this lift for this person. The standard curve until there is enough to tell. */
	curveOf(sessions: ExerciseSession[]): Curve {
		const last = sessions.at(-1); if (!last) return STANDARD;
		const { tuning } = this.facts.athlete, own = this.effortError;
		return this.once(`curve:${identityOf(last)}`, () => curveFor(this.loaded(sessions), { personal: tuning.max_curve === 'personal', reps: tuning.max_reps, shift: tuning.rir_shift || (own ? Math.max(-2, Math.min(2, own.off * own.n / (own.n + 5))) : 0) }));
	}
	/** Reps someone still had left when they said how many, from sets later taken to the limit. */
	get effortError(): { off: number; n: number } | null { return this.once('effort', () => judgeEffort(this.histories)); }
	/** Body weight on a day, without the daily noise. Do not use future or stale readings for historical sets. */
	bodyAt = (date: string): number | null => {
		const line = this.once('body', () => smoothWeight(this.facts.weights));
		let lo = 0, hi = line.length;
		while (lo < hi) {
			const mid = (lo + hi) >>> 1;
			if (line[mid].date <= date) lo = mid + 1;
			else hi = mid;
		}
		const prior = line[lo - 1];
		return prior && daysBetween(prior.date,date) <= 28 ? prior.value : null;
	};
	/** The part of the body a lift moves today. Zero where the weight is everything, or no weigh-in is known. */
	baseFor(v: Variation | null, date = this.facts.today): number { return this.facts.athlete.tuning.body_loads ? bodyShare(v) * (this.bodyAt(date) ?? 0) : 0; }
	private bodied = new WeakMap<ExerciseSession[], ExerciseSession[]>();
	/** The same sessions with the body counted in, for everything that reasons about strength. */
	loaded(sessions: ExerciseSession[]): ExerciseSession[] {
		const known = this.bodied.get(sessions);
		if (known) return known;
		// Compare belt loads on a consistent basis. A current reference can normalize
		// a lift without writing a fictitious historical measurement into the chart.
		const reference = this.bodyAt(this.facts.today);
		const out = this.facts.athlete.tuning.body_loads && reference != null
			? withBody(sessions, day => this.bodyAt(day) ?? reference) : sessions;
		this.bodied.set(sessions, out);
		this.bodied.set(out, out);
		return out;
	}
	get strong(): ExerciseSession[][] { return this.once('strong', () => this.histories.map((h) => this.loaded(h))); }
	/** How strong someone is on a lift today, and how sure that is. Null without a set of the last year that says something. */
	strengthOf(sessions: ExerciseSession[]): Strength | null {
		const last = sessions.at(-1); if (!last) return null;
		const { today, athlete: { tuning } } = this.facts, make = () => {
			const v = variationOf(last), base = this.baseFor(v);
			// The weight on a belt alone says nothing about a pull-up.
			if (bodyShare(v) && !base) return null;
			return estimate(this.loaded(sessions), today, { curve: this.curveOf(sessions), after: tuning.fade_after, rate: tuning.fade_rate, before: setsBefore, usual: this.usualReserve }, base);
		};
		return this.byLift.get(identityOf(last)) === sessions ? this.once(`strength:${identityOf(last)}`, make) : make();
	}
	/** Everything moved for one rep, body included where the lift moves it. */
	maxOfSessions(sessions: ExerciseSession[]): number { return this.strengthOf(sessions)?.total ?? 0; }
	pointsOf(sessions: ExerciseSession[]): Point[] { return maxPoints(this.loaded(sessions), this.curveOf(sessions)); }
	/** How much is lost from one set to the next, and what resting longer does about it. */
	get dropOff(): DropOff { return this.once('drop', () => dropOff(this.strong, (s) => this.curveOf(s))); }
	get usualReserve(): number { return this.once('usual', () => usualReserve(this.histories)); }
	maxOf(lift: string | ExerciseRef): number { return this.maxOfSessions(this.sessionsOf(lift)); }
	/** Current max of every lift in the routine, by its id. */
	get maxes(): Map<string, number> { return this.once('maxes', () => new Map((this.routine?.days ?? []).flatMap((d) => d.lifts).map((l) => [l.id, this.maxOf(l)]))); }

	/** Body weight inside each lift of the routine, by its id. */
	get bases(): Map<string, number> { return this.once('bases', () => new Map((this.routine?.days ?? []).flatMap((d) => d.lifts).map((l) => [l.id, this.baseFor(variationOf(l))]))); }
	get curves(): Map<string, number> { return this.once('curves', () => new Map((this.routine?.days ?? []).flatMap((d) => d.lifts).map((l) => [l.id, this.curveOf(this.sessionsOf(l)).k]))); }
	asLift(s: ExerciseSession): Lift { return { id: s.id, name: s.name, catalog_key: s.catalog_key, setup_label: s.setup_label, muscle_ids: [], timed: s.timed, sets: s.targetSets, reps: s.targetReps, repsMax: null, seconds: 0, kg: s.topKg, rest: 0, increment: 0, linked: false }; }

	get setting(): Setting { return { athlete: this.facts.athlete, level: this.level, gym: this.facts.gym, maxes: this.maxes, bases: this.bases, load: this.facts.load }; }
	get analysis(): Analysis | null { return this.once('analysis', () => this.routine && analyze(this.routine, this.setting)); }
	improve(limit?: number): Improvement | null { return this.routine && improve(this.routine, this.setting, limit); }

	/** The routine's day, with a change made for that one date, before a block bends it. */
	dayOn(date: string): Day | null { const own = this.agenda.plannedOn(date).find((p) => p.main); if (own) return own.day?.lifts.length ? own.day : null; if (this.facts.plans.some((p) => p.main && p.off && p.on_date === date)) return null; const day = this.routine && dayOn(this.routine, date); return day?.lifts.length ? day : null; }
	/** The day as the block wants it. Null without a block on that date. */
	planOn(date: string, day?: Day | null): PlannedDay | null { const { block } = this.facts; return block && this.routine && block.status === 'active' ? planDay({ block, routine: this.routine, maxes: this.maxes, curves: this.curves, bases: this.bases }, date, day === undefined ? this.dayOn(date) : day) : null; }
	preview(from: string, days: number, block = this.facts.block): PlannedDay[] { return block && this.routine ? previewBlock({ block, routine: this.routine, maxes: this.maxes, curves: this.curves, bases: this.bases }, from, days) : []; }

	checkIn(date = this.facts.today): CheckIn | null { return this.facts.checkIns.find((c) => c.day === date) ?? null; }
	/** Runs, rides, games and long walks, which tire muscles as well. */
	get others(): DayLoad[] { return this.once('others', () => otherLoads({ logs: this.facts.logs, sessions: this.facts.sessions, days: this.facts.days, dayOf: this.facts.dayOf, minuteOf: this.facts.minuteOf, startOf: (log) => this.startOf(log) })); }
	/** Minute of the day training is planned for, if that is still ahead. */
	get nextStart(): number | null { return this.once('next', () => { const at = this.agenda.on(this.facts.today).items.find((i) => i.planned?.day && !i.done && i.planned.start != null)?.planned?.start ?? null; return at != null && at > this.facts.now ? at : null; }); }
	private recoveryAt(now: number): RecoveryFacts { return { now, startOf: (log) => this.startOf(log), others: this.others, speeds: this.speeds }; }
	get readiness(): Readiness {
		return this.once('readiness', () => {
			const { today, athlete, logs, days, checkIns } = this.facts, { read, has } = this.signals, own = athlete.tuning.learn_readiness ? driverEffect(this.drivers, (key) => key in read ? read[key](today) : has[key]?.known(today) ? has[key].is(today) : null) : null;
			return readiness({ logs: logs.filter(isFinished), days, checkIn: this.checkIn(), checkIns, athlete, today, speed: this.speed, planned: this.planOn(today)?.day ?? this.dayOn(today), recovery: this.recoveryAt(this.nextStart ?? this.facts.now), trust: this.trust, own: own && { change: own.change, why: own.why, sleep: own.keys.some((k) => ['sleep', 'debt', 'bed', 'late', 'wakings'].includes(k)) } });
		});
	}
	/** Readiness as it would have read on an earlier morning. */
	readinessOn(date: string): Readiness {
		const { athlete, logs, days, checkIns } = this.facts;
		return readiness({ logs: logs.filter((log) => isFinished(log) && log.workout_date < date && log.workout_date > addDays(date, -100)), days: days.filter((n) => n.day <= date && n.day > addDays(date, -60)), checkIns: checkIns.filter((c) => c.day <= date && c.day > addDays(date, -60)), checkIn: this.checkIn(date), athlete, today: date, speed: this.speed, recovery: { others: this.others } });
	}
	/** How well each signal has told this person's good days from bad ones. */
	get trust(): Partial<Record<ReadinessKey, number>> {
		return this.once('trust', () => {
			if (!this.facts.athlete.tuning.learn_readiness) return {};
			const known = new Set([...this.facts.checkIns.map((c) => c.day), ...this.nights.map((n) => n.day)]), dates = [...this.form].filter(([d]) => d < this.facts.today && known.has(d)).sort((a, b) => a[0].localeCompare(b[0])).slice(-60);
			return dates.length < 20 ? {} : trustIn(dates.map(([d, form]) => ({ form, parts: this.readinessOn(d).parts })));
		});
	}
	get freshness(): Freshness[] { return this.once('freshness', () => freshness(this.facts.logs, this.facts.today, this.checkIn(), this.speed, this.facts.athlete.tuning.ready_from, this.recoveryAt(this.facts.now))); }
	/** How fast this body recovers next to the model: the setting, times what soreness has shown. */
	get speed(): number { return this.once('speed', () => { const { tuning } = this.facts.athlete; return Math.round(tuning.recovery_speed * (tuning.learn_recovery ? this.learnedSpeed.speed : 1) * 100) / 100; }); }
	get learnedSpeed() { return this.once('learned', () => recoverySpeed(this.facts.logs.filter(isFinished), this.facts.checkIns, this.facts.today, { others: this.others, startOf: (log) => this.startOf(log) })); }
	/** Muscles known to recover slower or faster than the rest. */
	private get speeds(): Map<number, number> { return this.once('speeds', () => this.facts.athlete.tuning.learn_recovery ? new Map([...this.learnedSpeed.muscles].map(([id, by]) => [id, Math.round(this.speed * by * 100) / 100])) : new Map()); }
	get load(): LoadPoint[] { return this.once('load', () => loadSeries(this.facts.logs, this.facts.today, 90, this.others)); }

	/* ---- sessions, times and discipline ---- */
	startOf(log: WorkoutHistory): number | null { return startOf(log, this.facts); }
	/** Start of the first workout of each day. */
	get startByDate(): Map<string, number> { return this.once('starts', () => new Map([...this.facts.logs].reverse().filter(isFinished).flatMap((log) => { const at = this.startOf(log); return at == null ? [] : [[log.workout_date, at] as const]; }))); }
	get agenda(): Agenda { return this.once('agenda', () => new Agenda({ ...this.facts, excused: excusedOn(this.facts.checkIns, this.facts.athlete) })); }
	private get habitFacts(): DisciplineInput { return { agenda: this.agenda, athlete: this.athleteNow, days: this.facts.days, checkIns: this.facts.checkIns, weighed: this.facts.weights.map((w) => w.date), today: this.facts.today, nights: this.nights }; }
	get stepGoal(): number { return this.once('steps', () => { const { athlete, days, today } = this.facts; return athlete.tuning.step_mode === 'adaptive' ? nextStepGoal(days, today, athlete.step_goal) ?? athlete.step_goal : athlete.step_goal; }); }
	private get athleteNow(): Athlete { return { ...this.facts.athlete, step_goal: this.stepGoal }; }
	/** Null when switched off. */
	get discipline(): Discipline | null { return this.once('discipline', () => this.facts.athlete.tuning.discipline ? discipline(this.habitFacts) : null); }
	private get units(): Unit[] { return this.once('units', () => unitsOf(this.habitFacts, addDays(this.facts.today, -430))); }
	disciplineOn(date: string): DisciplineResult { return scoreOn(this.units, this.facts.athlete, date); }
	disciplineSince(from: string) { return disciplineSeries(this.habitFacts, from); }

	/* ---- sleep, and what this person's data says ---- */
	get nights(): Night[] { return this.once('nights', () => nightsOf(this.facts.days, this.facts.checkIns, this.facts.athlete)); }
	get sleep(): SleepSummary { return this.once('sleep', () => summarizeSleep(this.nights, this.facts.athlete, this.facts.today, this.facts.alarm)); }
	get form(): Map<string, number> { return this.once('form', () => formByDay(this.strong, (s) => this.curveOf(s))); }
	private get driverFacts(): DriverFacts { return { histories: this.strong, logs: this.facts.logs, days: this.facts.days, checkIns: this.facts.checkIns, nights: this.nights, sessions: this.facts.sessions, dayOf: this.facts.dayOf, startOf: (log) => this.startOf(log), curveOf: (s) => this.curveOf(s), sleepGoal: this.facts.athlete.sleep_goal, today: this.facts.today, start: this.nextStart }; }
	private get signals() { return this.once('signals', () => signalsOf(this.driverFacts)); }
	get drivers(): Driver[] { return this.once('drivers', () => findDrivers(this.driverFacts)); }
	/** What is being gained or lost: weight, waist and strength read together. */
	get body(): BodyChange { return this.once('change', () => bodyChange(this)); }
	responseOf(muscle: number): Response { return volumeResponse(muscle, this.strong, this.facts.logs, this.facts.today, this.savedRef, (s) => { const v = variationOf(s.at(-1)!); return v ? [...v.muscles].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null : null; }, (s) => this.curveOf(s)); }
	/** Set while easing in after ten or more days without a workout. */
	get back(): Comeback | null { return this.once('back', () => { const { athlete, logs, today } = this.facts; return athlete.tuning.comeback ? comeback(logs.filter(isFinished).map((log) => log.workout_date), today, athlete.tuning.fade_after, athlete.tuning.fade_rate) : null; }); }
	/** A lift as it should be done today: lighter after a break, and with fewer sets on a bad day if that is switched on. */
	ease(lift: Lift, step = lift.increment || 2.5): { lift: Lift; why: string[]; /** Reps more to leave than planned. */ rir: number } {
		const { back, readiness: ready } = this, adapt = this.facts.athlete.tuning.readiness === 'adapt' && ready.certain, why: string[] = [], next = { ...lift }, v = variationOf(next), base = this.baseFor(v), helped = v?.counts === 'assist'; let rir = 0;
		if (back) { next.sets = Math.max(1, Math.round(next.sets * back.sets)); if (next.kg && (base || !helped)) next.kg = snap(setLoadFrom(wholeLoad(next.kg, base, helped) * back.load, base, helped), step, !helped); why.push(`Week ${back.week} of ${back.weeks} back: ${Math.round(back.load * 100)}% of the load.`); }
		if (adapt && ready.sets < 1) { next.sets = Math.max(1, Math.round(next.sets * ready.sets)); rir = ready.rir; why.push(`${ready.title}: fewer sets today.`); }
		if (adapt && ready.sets === 1 && ready.avoid.length) { const share = musclesFor(next).share, sore = ready.avoid.find((id) => (share.get(id) ?? 0) >= 0.75); if (sore) { next.sets = Math.max(1, Math.round(next.sets / 2)); rir = 1; why.push(`${muscleName(sore)} still recovering: half the sets.`); } }
		return { lift: next, why, rir };
	}
	get audit(): Audit { return this.once('audit', () => audit(this)); }
	/* ---- at someone's side ---- */
	/** The one next step, and the answers that would help most. */
	get next(): Step { return this.once('step', () => nextStep(this)); }
	get asks(): Ask[] { return this.once('asks', () => asks(this)); }
	get fatigue(): string[] { return this.once('fatigue', () => fatigueSigns(this)); }
	brief(date?: string, day?: Day | null): Brief | null { return brief(this, date, day); }
	debrief(log: WorkoutHistory): Debrief { return debrief(this, log); }
	/** A new routine for what someone wants and has. Not saved. */
	design(want?: Parameters<typeof designRoutine>[1]): Design { return this.once(`design:${JSON.stringify(want ?? {})}`, () => designRoutine(this, want)); }
	get habits(): Habits { return this.once('habits', () => habitsOf(this)); }
	profile(lift: string) { return liftProfile(this, lift); }
	period(from: string, to: string) { return periodOf(this, from, to); }
	compare(from: string, to: string, beforeFrom?: string, beforeTo?: string) { return compare(this, from, to, beforeFrom, beforeTo); }
	year(year: number) { return yearReview(this, year); }

	stallOf(raw: ExerciseSession[]): Stall | null {
		const sessions = this.loaded(raw), last = sessions.at(-1);
		if (!last) return null;
		const { today, logs, athlete, block } = this.facts, v = variationOf(last);
		const muscle = v ? [...v.muscles].sort((a, b) => b[1] - a[1])[0]?.[0] : undefined;
		const curve = this.curveOf(raw), after = athlete.tuning.stall_weeks;
		if (!muscle) return stall(sessions, today, null, after, curve);
		const span = spanFor(muscle, athlete, this.level), month = this.once('month', () => muscleSets(logs, addDays(today, -27), today, this.savedRef));
		const sleep = this.nights.filter((n) => n.day > addDays(today, -28)).map((n) => n.minutes);
		return stall(sessions, today, {
			sets: (month.get(muscle) ?? 0) / 4, low: span.low, high: span.max, muscle: muscleName(muscle), perWeek: sessions.filter((s) => s.date > addDays(today, -28)).length / 4,
			sleep: sleep.length >= 7 ? mean(sleep) / 60 : null, sleepGoal: athlete.sleep_goal, weightPerWeek: this.body.weight, bodyKg: this.bodyAt(today),
			deload: !!block && [today, addDays(today, -7)].some((d) => weekAt(block, d)?.phase === 'deload')
		}, after, curve);
	}
	get stalls(): { sessions: ExerciseSession[]; stall: Stall }[] { return this.once('stalls', () => this.histories.flatMap((sessions) => { const found = this.stallOf(sessions); return found ? [{ sessions, stall: found }] : []; }).sort((a, b) => b.sessions.length - a.sessions.length)); }
	get targets(): TargetResult[] {
		return this.once('targets', () => this.facts.athlete.targets.map(target => {
			const own = this.sessionsOf(target), v = variationOf(target);
			const total = wholeLoad(target.kg, this.baseFor(v), v?.counts === 'assist');
			const goal = total > 0 ? { value: maxFrom(total, Math.min(12, target.reps)), by: target.by } : null;
			return { target, name: own.at(-1)?.name ?? target.name, result: forecast(this.pointsOf(own), this.facts.today, goal) };
		}));
	}

	/** Squat, bench and deadlift added up, and what that is worth at this body weight. */
	get total(): { squat: number; bench: number; deadlift: number; total: number; dots: number | null } | null {
		return this.once('total', () => {
			const best = (keys: string[]) => Math.max(0, ...keys.map((key) => this.maxOfSessions(this.sessionsOf({ name: '', catalog_key: key }))));
			const squat = best(['back-squat', 'back-squat|bar=low']), bench = best(['bench-press', 'bench-press|style=paused']), deadlift = best(['deadlift', 'sumo-deadlift']), body = this.bodyAt(this.facts.today) ?? 0;
			if (!squat || !bench || !deadlift) return null;
			const sum = squat + bench + deadlift;
			return { squat, bench, deadlift, total: sum, dots: dots(sum, body, this.facts.sex) };
		});
	}
	/** Each of the three next to people of the same sex, age and size who compete. */
	get standings(): Standing[] {
		return this.once('standings', () => {
			const body = this.bodyAt(this.facts.today) ?? 0, of = (keys: string[]) => Math.max(0, ...keys.map((key) => this.maxOfSessions(this.sessionsOf({ name: '', catalog_key: key }))));
			return ([['squat', ['back-squat', 'back-squat|bar=low']], ['bench', ['bench-press', 'bench-press|style=paused']], ['deadlift', ['deadlift', 'sumo-deadlift']]] as [BigLift, string[]][]).flatMap(([lift, keys]) => standingOf(lift, of(keys), body, this.facts.sex, this.facts.age) ?? []);
		});
	}
	get insights(): Insight[] { return this.once('insights', () => findInsights(this)); }
	review(date?: string): Review { return reviewWeek(this, date); }
}
export type { Lift };
