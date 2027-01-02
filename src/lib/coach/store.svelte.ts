import { snapshot } from '$lib/offline/storage';
import type { ActiveRoutinePlan, AppPreferences, Exercise, Template, WorkoutHistory } from '$lib/db';
import { toDateStr } from '$lib/dates';
import { toDisplayLoad } from '$lib/units';
import { withoutTwins } from './activity';
import type { TrackedRow } from './body';
import type { MarkKey } from './marks';
import { readAthlete, type Athlete } from './athlete';
import { adjustBlock, buildBlock, readBlock, type Adjustment, type Block } from './block';
import { Coach, readFacts } from './coach';
import * as data from './data';
import type { Item, Plan } from './agenda';
import { mergeDays, nextAlarm, phone, readPhone, setUpPhone, hasPhone, type Access } from './phone';
import { packTuning, type Tuning } from './tuning';
import { tipFor } from './session';
import { kit } from '$lib/training/kit.svelte';
import { fitTip } from '$lib/training/places';
import type { SessionDetail, SessionPlan, SessionStart, SessionTarget } from '$lib/workout/detail';

export type Given = {
	today: string; logs: WorkoutHistory[]; preferences: AppPreferences; routine: ActiveRoutinePlan | null; schedule: { day_of_week: number; template_id: string | null }[];
	templates: Template[]; library: Exercise[]; readings: { measured_at: string; weight_kg: number }[];
	/** Numbers someone tracks. Those that are body measurements are used. */
	stats?: TrackedRow[];
};
const EMPTY: data.CoachRows = { profile: null, blocks: [], days: [], sessions: [], checkIns: [], plans: [] };
const minuteNow = (at = new Date()) => at.getHours() * 60 + at.getMinutes();

class CoachStore {
	private owner: string | null = null;
	private rows = $state.raw<data.CoachRows>(EMPTY);
	private own = $state.raw<Awaited<ReturnType<typeof readPhone>>>({ days: [], sessions: [] });
	private given = $state.raw<() => Given | null>(() => null);
	private alarm = $state.raw<number | null>(null);
	private syncedAt = 0;
	/** Counts own saves, so an answer that was already on its way cannot undo one. */
	private edits = 0;
	private running: Promise<void> | null = null;
	/** The server knows about goals and blocks, and has answered since the app opened. */
	ready = $state(false);
	/** The last answer did not come, so a page without anything to show can say so. */
	failed = $state(false);
	athlete = $derived(readAthlete(this.rows.profile?.training));
	block = $derived(readBlock(this.rows.blocks.find((b) => b.status === 'active')));
	/** Everything the app handed over. That is a copy of the whole account, so it is made once, however many lifts ask. */
	private known = $derived(this.given());
	coach = $derived.by(() => {
		const { rows, own } = this, given = this.known;
		if (!given) return null;
		const units = given.preferences.load_units ?? 'kg', inTemplates = given.templates.flatMap((t) => t.exercises);
		return new Coach(readFacts({
			today: given.today, logs: given.logs, preferences: given.preferences, profile: rows.profile, library: given.library, blocks: rows.blocks, checkIns: rows.checkIns, plans: rows.plans, alarm: this.alarm, readings: given.readings, stats: given.stats,
			plan: given.routine ? { routines: [{ ...given.routine, active: true }], templates: given.templates, week: given.schedule.map((s) => ({ ...s, routine_id: given.routine!.id })), exercises: [...inTemplates, ...given.library] } : null,
			days: mergeDays(rows.days, own.days), sessions: withoutTwins([...new Map([...own.sessions, ...rows.sessions as typeof own.sessions].map((s) => [s.id, s])).values()]), load: (kg) => `${toDisplayLoad(kg, units)} ${units}`
		}));
	});

	/** Read only when an answer is needed, and again after something in it changed. */
	give(given: () => Given | null) { this.given = given; }

	async open(userId: string): Promise<void> {
		if (this.owner !== userId) {
			this.reset();
			this.owner = userId;
			const edits = this.edits;
			void snapshot.load<data.CoachRows>('coach:' + userId).then(rows => {
				if (rows && this.owner === userId && !this.ready && edits === this.edits) {
					this.rows = rows;
					this.ready = true;
				}
			});
		}
		await this.sync();
	}
	/** Skipped when the last answer is a minute old, unless something is known to have changed. */
	sync(force = false): Promise<void> {
		if (!force && Date.now() - this.syncedAt < 60_000) return Promise.resolve();
		if (this.running && !force) return this.running;
		const request = this.fetch().finally(() => { if (this.running === request) this.running = null; });
		return this.running = request;
	}
	private async fetch(): Promise<void> {
		const { owner, edits } = this, today = toDateStr(new Date());
		if (!owner) return;
		this.failed = false;
		const [rows, own, alarm] = await Promise.all([data.loadCoach(owner, today).catch((error) => { console.warn('coach sync failed', error); return null; }), readPhone(toDateStr(new Date(Date.now() - 60 * 86_400_000))), nextAlarm()]);
		if (owner !== this.owner) return;
		this.own = own; this.alarm = alarm;
		if (rows && edits !== this.edits) return this.fetch();
		this.failed = !rows;
		if (rows) { void snapshot.save('coach:' + owner, rows); this.rows = rows; this.ready = true; this.syncedAt = Date.now(); }
		if (this.ready) await setUpPhone(owner, this.athlete, !!rows, this.coach?.stepGoal).catch((error) => console.warn('phone activity setup failed', error));
	}
	private put(change: Partial<data.CoachRows>) { this.edits++; this.rows = { ...this.rows, ...change }; }

	/** Today's workout as the running block wants it, lighter after a break or on a bad day. Carried by the session. */
	planFor(templateId: string, date: string): SessionPlan | null {
		const { coach, block } = this, day = coach?.routine?.days.find((d) => d.id === templateId) ?? null;
		if (!this.ready || !coach || !day) return null;
		const planned = block?.id ? coach.planOn(date, day) : null, why = new Set<string>(), bend = date === coach.facts.today && planned?.week.phase !== 'deload';
		const targets = (planned?.targets ?? day.lifts.map((lift) => ({ lift, rir: null, hold: false }))).map((t): [string, SessionTarget] => {
			const { lift, why: reasons, rir } = bend ? coach.ease(t.lift) : { lift: t.lift, why: [], rir: 0 }; reasons.forEach((r) => why.add(r));
			// An eased load is for today. The working weight stays what it was.
			return [t.lift.id, { sets: lift.sets, reps: lift.reps, repsMax: lift.repsMax, kg: lift.kg, rest: lift.rest, rir: t.rir == null ? null : Math.min(5, t.rir + rir), hold: t.hold || reasons.length > 0 }];
		});
		return !planned && !why.size ? null : {
			block: planned && block?.id ? { id: block.id, name: block.name, week: planned.week.n, weeks: block.weeks.length, phase: planned.week.phase } : null,
			targets: Object.fromEntries(targets), ...(why.size ? { why: [...why] } : {})
		};
	}

	/** Advice for a lift at this moment. Null until the coach knows enough, or for a day that is not today. */
	tipFor(ex: Exercise, detail: SessionDetail, reps: Record<string, number>, day: string, running: boolean) { const { coach } = this, tip = this.ready && coach && day === coach.facts.today ? tipFor(coach, ex, detail, reps, running) : null; return tip && fitTip(tip, ex, kit.place, this.known?.preferences.load_units ?? 'kg'); }

	/* ---- several sessions a day, and when they start ---- */
	/** Workouts of today still to do, in order. Runs and walks are not among them: the phone notices those by itself. */
	get todo(): Item[] { const { coach } = this; return this.ready && coach ? coach.agenda.on(coach.facts.today).items.filter((i) => i.planned?.day && !i.done && (i.state === 'due' || i.state === 'late')) : []; }
	/** What a workout starting now carries along: the time, the time it should have been, and the plan it belongs to. */
	startOf(templateId: string, at = new Date()): SessionStart {
		const item = this.todo.find((i) => i.planned!.day!.id === templateId) ?? this.todo.find((i) => i.planned!.main), p = item?.planned;
		return { at: minuteNow(at), planned: p?.timed === 'set' ? p.start : null, plan_id: p && this.rows.plans.some((row) => row.id === p.id) ? p.id : null };
	}
	/** Another workout chosen for one day. */
	swapOn(date: string): string | null { return (this.rows.plans.find((p) => p.main && p.on_date === date && p.template_id && !p.off)?.template_id as string | undefined) ?? null; }
	/** The day's own workout where a plan changes it. Null when the schedule simply applies. `id` is null on a day called off. */
	mainOn(date: string): { id: string | null } | null {
		const { coach } = this;
		if (!this.ready || !coach || !this.rows.plans.some((p) => p.main && (p.on_date === date || (!p.on_date && (p.template_id || p.off))))) return null;
		return { id: coach.agenda.plannedOn(date).find((p) => p.main)?.day?.id ?? null };
	}
	/** Train something else on one day. Null goes back to the schedule. */
	async swap(date: string, templateId: string | null): Promise<void> {
		const held = this.rows.plans.find((p) => p.main && p.on_date === date);
		if (templateId) await this.savePlan({ ...(held ? { id: held.id } : {}), on_date: date, main: true, template_id: templateId, off: false });
		else if (held && held.start_minute == null && !held.note) await this.removePlan(held.id);
		else if (held) await this.savePlan({ id: held.id, template_id: null });
	}
	async savePlan(plan: Partial<Plan>): Promise<Plan> {
		const saved = await data.savePlan(plan);
		// The server keeps one answer per day, so an older one for the same day is gone there too.
		const gone = (p: Record<string, any>) => p.id === saved.id || (!!saved.on_date && p.on_date === saved.on_date && ((saved.main && p.main) || (!!saved.replaces && p.replaces === saved.replaces)));
		this.put({ plans: [...this.rows.plans.filter((p) => !gone(p)), saved] });
		return saved as unknown as Plan;
	}
	async removePlan(id: string): Promise<void> { await data.removePlan(id); this.put({ plans: this.rows.plans.filter((p) => p.id !== id && p.replaces !== id) }); }
	/** How hard a finished session was, and how much fun. The page passes the answer on to its history. */
	rate(...entry: Parameters<typeof data.rateWorkout>) { return data.rateWorkout(...entry); }

	/* ---- what a screen can ask for ---- */
	async setGoals(change: Partial<Athlete>) {
		const training = readAthlete({ ...this.athlete, ...change });
		await data.saveAthlete(training);
		this.put({ profile: { ...this.rows.profile, training } });
		if (this.owner) await setUpPhone(this.owner, training, true, this.coach?.stepGoal).catch(() => undefined);
	}
	/** Change single settings of the coach. Leaves the others alone. */
	setTuning(change: Partial<Tuning>) { return this.setGoals({ tuning: { ...this.athlete.tuning, ...change } }); }
	/** Back to the defaults, or to one of the presets. */
	useTuning(set: Partial<Tuning>) { return this.setGoals({ tuning: packTuning(set) as Tuning }); }
	async checkIn(entry: Parameters<typeof data.saveCheckIn>[0]) { const saved = await data.saveCheckIn(entry); this.put({ checkIns: [saved, ...this.rows.checkIns.filter((c) => c.day !== saved.day)] }); }
	/** One small number of a day, such as motivation or caffeine. Null takes it back. */
	mark(day: string, key: MarkKey, value: number | null) { return this.checkIn({ day, marks: { [key]: value } }); }
	/** Not saved yet, so it can be looked at first with `coach.preview`. */
	draftBlock(order: { weeks: number; starts_on: string } & Partial<Parameters<typeof buildBlock>[0]>): Block | null { const { coach } = this; return coach?.routine ? buildBlock({ athlete: this.athlete, level: coach.level, age: coach.age, routine_id: coach.routine.id, ...order }) : null; }
	async startBlock(block: Block) { const saved = await data.saveBlock(block); this.put({ blocks: [saved, ...this.rows.blocks.map((b) => b.status === 'active' ? { ...b, status: 'stopped' } : b).filter((b) => b.id !== saved.id)] }); }
	async changeBlock(change: Adjustment | 'done' | 'stopped') {
		const { block } = this, today = this.coach?.facts.today;
		if (!block?.id || !today) return;
		const next = change === 'done' || change === 'stopped' ? { id: block.id, status: change } : (({ weeks, settings }) => ({ id: block.id, weeks, settings }))(adjustBlock(block, change, today));
		const saved = await data.saveBlock(next as Partial<Block>);
		this.put({ blocks: this.rows.blocks.map((b) => b.id === saved.id ? saved : b) });
	}
	/** From a tap: Android asks for each kind of data, then counting starts. */
	async connectPhone(ask?: Access[]) { if (!hasPhone()) return null; const status = await phone.connect(ask ? { ask } : {}); if (status.refused) await phone.configure({ token: null }); await this.sync(true); return status; }
	/** Stop counting on this phone. What the account already has stays. */
	async disconnectPhone() { if (hasPhone()) await phone.disconnect(); this.own = { days: [], sessions: [] }; }
	/** Steps, sleep or a walk typed in by hand. */
	async logActivity(...entry: Parameters<typeof data.saveActivity>) { await data.saveActivity(...entry); this.edits++; await this.sync(true); }

	/** Leave the account: the phone stops sending and notifying for it. */
	async forget() {
		const { owner } = this;
		this.reset();
		if (owner && hasPhone()) await phone.configure({ owner: null, token: null, notify: false }).catch(() => undefined);
	}
	private reset() { data.forgetCoach(); this.owner = null; this.rows = EMPTY; this.own = { days: [], sessions: [] }; this.alarm = null; this.ready = this.failed = false; this.syncedAt = 0; this.edits++; this.running = null; }
}
export const coaching = new CoachStore();
