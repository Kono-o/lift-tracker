/**
 * What a session records beyond reps: per-set load, set type and effort, extra
 * sets, notes, and changes made for today only (swaps and a shorter plan).
 * It travels with the draft, so every device and a restart see the same session.
 */
import type { Exercise, Template } from '$lib/db';
import { variationOf } from '$lib/training/library';

/** The furthest one set can cover, in metres. The database refuses more. */
export const MAX_DISTANCE = 1_000_000;

export type SetTag = 'warmup' | 'drop' | 'failure';
export type SetDetail = { weight?: number; distance?: number; type?: SetTag; rir?: number; /** Seconds into the workout when it was logged. Stamped by itself; rest times come from it. */ at?: number };
/** What hurt during a lift: 1 to 5, and the joint if named. */
export type LiftPain = { level: number; joint?: string };
/** What one set of a running workout can be changed to. */
export type SetPatch = { reps?: number | null; seconds?: number | null; weight?: number | null; distance?: number | null; type?: SetTag | null; rir?: number | null };
export type SessionDetail = {
	/** Keyed like trackedReps: `<exercise id>-<set index>`. */
	sets: Record<string, SetDetail>;
	/** Sets added after the planned ones, per exercise. */
	extra: Record<string, number>;
	notes: Record<string, string>;
	note: string;
	/** Planned exercise id to the exercise done instead. */
	swaps: Record<string, string>;
	/** Planned exercise id to fewer sets. 0 leaves the exercise out today. */
	trim: Record<string, number>;
	/** Own exercises done on top of the plan. */
	added: string[];
	/** Exercise id to what hurt while doing it. */
	pain?: Record<string, LiftPain>;
	/** What a training block asks for today. Fixed at the start, so the session cannot change under someone's hands. */
	plan?: SessionPlan;
	/** Which session of the day this is. Left out for the first. */
	session?: number;
	start?: SessionStart;
};
/** When it began and when it should have, in minutes after midnight, and the plan it answers. */
export type SessionStart = { at: number; planned: number | null; plan_id: string | null };
export type SessionTarget = { sets: number; reps: number; repsMax: number | null; kg: number | null; rest: number; rir: number | null; /** Today's load is not the new working weight. */ hold: boolean };
export type SessionPlan = { /** Null when only a break or a bad day bends the plan. */ block: { id: string; name: string; week: number; weeks: number; phase: string } | null; targets: Record<string, SessionTarget>; why?: string[] };

export const MAX_SETS_LOGGED = 24;
export const emptyDetail = (): SessionDetail => ({ sets: {}, extra: {}, notes: {}, note: '', swaps: {}, trim: {}, added: [] });
export const setKey = (id: string, index: number) => `${id}-${index}`;

const TAGS: readonly unknown[] = ['warmup', 'drop', 'failure'];
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const entries = (value: unknown) => isRecord(value) ? Object.entries(value).slice(0, 2000) : [];
const text = (value: unknown) => typeof value === 'string' ? value.slice(0, 2000) : '';
const whole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/** Drafts come from storage and other app versions. Keep what is valid, drop the rest. */
export function readDetail(raw: unknown): SessionDetail {
	const out = emptyDetail();
	if (!isRecord(raw)) return out;
	for (const [key, value] of entries(raw.sets)) {
		const clean = isRecord(value) ? cleanSet(value) : {};
		if (Object.keys(clean).length) out.sets[key] = clean;
	}
	for (const [id, value] of entries(raw.extra)) if (whole(value, 1, MAX_SETS_LOGGED)) out.extra[id] = value;
	for (const [id, value] of entries(raw.trim)) if (whole(value, 0, 12)) out.trim[id] = value;
	for (const [id, value] of entries(raw.notes)) if (text(value)) out.notes[id] = text(value);
	for (const [id, value] of entries(raw.swaps)) if (typeof value === 'string' && value && value !== id) out.swaps[id] = value;
	if (Array.isArray(raw.added)) out.added = [...new Set(raw.added.filter((id): id is string => typeof id === 'string' && !!id))].slice(0, 20);
	out.note = text(raw.note);
	const pain = entries(raw.pain).flatMap(([id, value]): [string, LiftPain][] => { const clean = cleanPain(value); return clean ? [[id, clean]] : []; });
	if (pain.length) out.pain = Object.fromEntries(pain);
	const plan = readPlan(raw.plan);
	if (plan) out.plan = plan;
	if (whole(raw.session, 2, 9)) out.session = raw.session;
	if (isRecord(raw.start) && whole(raw.start.at, 0, 1439)) out.start = { at: raw.start.at, planned: whole(raw.start.planned, 0, 1439) ? raw.start.planned : null, plan_id: typeof raw.start.plan_id === 'string' ? raw.start.plan_id : null };
	return out;
}
const cleanPain = (value: unknown): LiftPain | null => isRecord(value) && whole(value.level, 1, 5) ? { level: value.level, ...(typeof value.joint === 'string' && /^[a-z]{2,8}$/.test(value.joint) ? { joint: value.joint } : {}) } : null;
function readPlan(raw: unknown): SessionPlan | null {
	if (!isRecord(raw)) return null;
	const { id, name, week, weeks, phase } = isRecord(raw.block) ? raw.block : {} as Record<string, unknown>;
	const block = typeof id === 'string' && whole(week, 1, 52) && whole(weeks, 1, 52) ? { id, name: text(name).slice(0, 60), week, weeks, phase: text(phase).slice(0, 20) } : null;
	if (raw.block && !block) return null;
	const why = Array.isArray(raw.why) ? raw.why.map(text).filter(Boolean).slice(0, 4) : [];
	const targets = entries(raw.targets).flatMap(([key, value]): [string, SessionTarget][] => {
		if (!isRecord(value) || !whole(value.sets, 1, 12) || !whole(value.reps, 0, 999)) return [];
		const kg = typeof value.kg === 'number' && value.kg >= 0 && value.kg <= 500 ? value.kg : null;
		return [[key, { sets: value.sets, reps: value.reps, repsMax: whole(value.repsMax, 1, 999) ? value.repsMax : null, kg, rest: whole(value.rest, 0, 5999) ? value.rest : 0, rir: whole(value.rir, 0, 10) ? value.rir : null, hold: value.hold === true }]];
	}).slice(0, 60);
	return targets.length ? { block, targets: Object.fromEntries(targets), ...(why.length ? { why } : {}) } : null;
}
/** One planned exercise with the block's targets for today. */
function withTarget(ex: Exercise, target: SessionTarget | undefined): Exercise {
	if (!target) return ex;
	return { ...ex, target_sets: target.sets, rest_minutes: Math.floor(target.rest / 60), rest_seconds: target.rest % 60, ...(ex.exercise_type === 'reps' ? { target_reps: target.reps || ex.target_reps, target_reps_max: target.repsMax } : {}), ...(target.kg != null ? { current_weight: target.kg } : {}), ...(target.hold ? { increment: 0 } : {}) };
}

function cleanSet(value: Record<string, unknown>): SetDetail {
	const out: SetDetail = {};
	if (typeof value.weight === 'number' && value.weight >= 0 && value.weight <= 500) out.weight = value.weight;
	if (typeof value.distance === 'number' && value.distance > 0 && value.distance <= MAX_DISTANCE) out.distance = value.distance;
	if (TAGS.includes(value.type)) out.type = value.type as SetTag;
	if (whole(value.rir, 0, 10)) out.rir = value.rir;
	if (whole(value.at, 0, 86_400)) out.at = value.at;
	return out;
}
/** Remember when each set was logged. A set taken back loses its time; one that is only corrected keeps it. */
export function stampSets(detail: SessionDetail, reps: Record<string, number>, times: Record<string, unknown>, now: number): SessionDetail {
	let sets: SessionDetail['sets'] | null = null;
	const done = new Set([...Object.keys(reps).filter((key) => reps[key] > 0), ...Object.keys(times).filter((key) => times[key])]), at = Math.max(0, Math.min(86_400, Math.round(now)));
	for (const key of done) if (detail.sets[key]?.at == null) (sets ??= { ...detail.sets })[key] = { ...detail.sets[key], at };
	for (const [key, { at: held, ...rest }] of Object.entries(detail.sets)) if (held != null && !done.has(key)) { sets ??= { ...detail.sets }; if (Object.keys(rest).length) sets[key] = rest; else delete sets[key]; }
	return sets ? { ...detail, sets } : detail;
}
/** Say what hurt during a lift. Null takes it back. */
export function patchPain(detail: SessionDetail, id: string, pain: LiftPain | null): SessionDetail {
	const { [id]: _, ...others } = detail.pain ?? {}, clean = pain && cleanPain(pain), next = clean ? { ...others, [id]: clean } : others, { pain: _old, ...rest } = detail;
	return Object.keys(next).length ? { ...rest, pain: next } : rest;
}

export function patchSet(detail: SessionDetail, key: string, patch: { [K in keyof SetDetail]?: SetDetail[K] | null }): SessionDetail {
	const next = cleanSet({ ...detail.sets[key], ...patch });
	const sets = { ...detail.sets };
	if (Object.keys(next).length) sets[key] = next;
	else delete sets[key];
	return { ...detail, sets };
}

/** The plan with today's swaps, trims and loads applied. The saved routine is not touched. */
export function applySession(template: Template, library: Exercise[], detail: SessionDetail, weights?: Record<string, number>): Template {
	const used = new Set(template.exercises.map((ex) => ex.id));
	const renamed = new Map<string, string>();
	const dropped = new Set<string>();
	const exercises = template.exercises.flatMap((stored): Exercise[] => {
		const planned = withTarget(stored, detail.plan?.targets[stored.id]);
		let ex = planned;
		const swap = detail.swaps[planned.id];
		const other = swap && !used.has(swap) ? library.find((item) => item.id === swap) : undefined;
		if (other) {
			used.add(other.id);
			renamed.set(planned.id, other.id);
			// Keep today's set count and rest; load and targets belong to the new movement.
			ex = { ...other, override: undefined, target_sets: planned.target_sets, rest_minutes: planned.rest_minutes, rest_seconds: planned.rest_seconds };
		}
		const trim = detail.trim[planned.id];
		if (trim === 0) { dropped.add(planned.id); return []; }
		// Fewer sets must not count as beating the full plan, so the load holds.
		if (trim != null && trim < ex.target_sets) ex = { ...ex, target_sets: trim, increment: 0 };
		const kg = weights?.[ex.id];
		if ((ex.exercise_type === 'reps' || kg) && typeof kg === 'number' && kg >= 0 && kg <= 500) ex = { ...ex, current_weight: kg };
		return [ex];
	});
	for (const id of detail.added) {
		const extra = used.has(id) ? undefined : library.find((item) => item.id === id);
		if (!extra) continue;
		used.add(id);
		const sets = Math.max(1, detail.trim[id] ?? extra.target_sets);
		if (detail.trim[id] === 0) continue;
		const kg = weights?.[id];
		exercises.push({ ...extra, override: undefined, target_sets: sets, ...(sets < extra.target_sets ? { increment: 0 } : {}), ...((extra.exercise_type === 'reps' || kg) && kg != null ? { current_weight: kg } : {}) });
	}
	const links = (template.superset_with_next ?? []).filter((id) => !dropped.has(id)).map((id) => renamed.get(id) ?? id);
	const kept = exercises.filter((ex) => !detail.added.includes(ex.id));
	const last = kept[kept.length - 1]?.id;
	return { ...template, exercises, superset_with_next: links.filter((id) => id !== last) };
}

export const plannedIdFor = (detail: SessionDetail, id: string) =>
	Object.keys(detail.swaps).find((planned) => detail.swaps[planned] === id) ?? id;

export const setTotal = (detail: SessionDetail, ex: Pick<Exercise, 'id' | 'target_sets'>) =>
	Math.min(MAX_SETS_LOGGED, ex.target_sets + (detail.extra[ex.id] ?? 0));

/** The load for a set: its own, else the last earlier working set's, else the plan's. */
export function setLoad(detail: SessionDetail, ex: Pick<Exercise, 'id' | 'current_weight'>, index: number): number | null {
	const own = detail.sets[setKey(ex.id, index)]?.weight;
	if (own != null) return own;
	for (let i = index - 1; i >= 0; i--) {
		const before = detail.sets[setKey(ex.id, i)];
		if (before?.type === 'warmup' || before?.type === 'drop') continue;
		if (before?.weight != null) return before.weight;
	}
	return ex.current_weight;
}

/** Counts toward the target: enough reps, at the working load or more, and not a warm-up. */
export function meetsTarget(detail: SessionDetail, ex: Exercise, index: number, reps: number | undefined): boolean {
	const set = detail.sets[setKey(ex.id, index)];
	const load = setLoad(detail, ex, index) ?? 0, planned = ex.current_weight ?? 0;
	// Help from a machine or band: using less of it is more than was asked.
	const enough = ex.catalog_key && variationOf(ex)?.counts === 'assist' ? load <= planned : load >= planned;
	return (reps ?? 0) > 0 && (reps ?? 0) >= ex.target_reps && set?.type !== 'warmup' && enough;
}

/** Remove one extra set and close the gap, keeping later sets with their details. */
export function removeExtra<T>(detail: SessionDetail, ex: Pick<Exercise, 'id' | 'target_sets'>, index: number, logged: Record<string, T>) {
	const total = setTotal(detail, ex);
	if (index < ex.target_sets || index >= total) return { detail, logged };
	const sets = { ...detail.sets };
	const next = { ...logged };
	for (let i = index; i < total; i++) {
		const from = setKey(ex.id, i + 1), to = setKey(ex.id, i);
		if (i + 1 < total && sets[from]) sets[to] = sets[from]; else delete sets[to];
		if (i + 1 < total && from in next) next[to] = next[from]; else delete next[to];
	}
	const extra = { ...detail.extra };
	if (extra[ex.id] > 1) extra[ex.id]--; else delete extra[ex.id];
	return { detail: { ...detail, sets, extra }, logged: next };
}

/** Swapping away from an exercise clears what was entered for it. */
export function forget<T>(id: string, logged: Record<string, T>): Record<string, T> {
	const prefix = id + '-';
	return Object.fromEntries(Object.entries(logged).filter(([key]) =>
		!key.startsWith(prefix) || !/^\d+$/.test(key.slice(prefix.length))));
}

/** Drop the sets, extra sets and note entered for an exercise that leaves the session. */
export function clearLift(detail: SessionDetail, id: string): SessionDetail {
	const extra = { ...detail.extra }, notes = { ...detail.notes };
	delete extra[id];
	delete notes[id];
	return { ...patchPain(detail, id, null), sets: forget(id, detail.sets), extra, notes };
}

/** Extra fields for complete_workout_session. Carried loads are written out per set. An older server refuses load and distance on timed sets. */
export function finishFields(detail: SessionDetail, ex: Exercise, reps: Record<string, number>, timedLoads = true, smart = false) {
	const details: Record<string, SetDetail> = {};
	const total = setTotal(detail, ex);
	for (let i = 0; i < total; i++) {
		const own = { ...detail.sets[setKey(ex.id, i)] };
		const timed = ex.exercise_type === 'time';
		if (!timed || !timedLoads) delete own.distance;
		if (!smart) delete own.at;
		if (timed ? timedLoads : reps[setKey(ex.id, i)]) {
			const kg = setLoad(detail, ex, i);
			if (kg != null && kg !== ex.current_weight) own.weight = kg;
			else delete own.weight;
		} else delete own.weight;
		if (Object.keys(own).length) details[i] = own;
	}
	const note = detail.notes[ex.id]?.trim(), target = detail.plan?.targets[ex.id];
	return { set_count: total, set_details: details, ...(note ? { exercise_note: note } : {}), ...(smart && detail.pain?.[ex.id] ? { pain: detail.pain[ex.id] } : {}), ...(target?.hold ? { hold: true } : {}), ...(target?.rir != null ? { target_rir: target.rir } : {}) };
}

export function estimateSeconds(ex: Exercise): number {
	const work = ex.exercise_type === 'time' ? (ex.target_minutes || 0) * 60 + (ex.target_seconds || 0) : (ex.target_reps || 0) * 4;
	return ex.target_sets * (work + (ex.rest_minutes || 0) * 60 + (ex.rest_seconds || 0) + 15) + 45;
}

/**
 * Fit a session into the time available. Sets come off the end first, so the
 * main lifts at the start stay whole; an exercise is dropped only at one set.
 */
export function trimToFit(exercises: Exercise[], minutes: number, started: Set<string> = new Set()): Record<string, number> {
	const left = new Map(exercises.map((ex) => [ex.id, ex.target_sets]));
	const total = () => exercises.reduce((sum, ex) => {
		const sets = left.get(ex.id) ?? 0;
		return sum + (sets ? estimateSeconds({ ...ex, target_sets: sets }) : 0);
	}, 0);
	const cut = (ex: Exercise, floor: number) => {
		while (!started.has(ex.id) && total() > minutes * 60 && (left.get(ex.id) ?? 0) > floor) left.set(ex.id, (left.get(ex.id) ?? 0) - 1);
	};
	const [first, ...rest] = exercises;
	for (const floor of [2, 1, 0]) for (const ex of [...rest].reverse()) cut(ex, floor);
	// The first lift is the reason for the session. Shorten it last and never drop it.
	if (first) cut(first, 1);
	return Object.fromEntries(exercises.filter((ex) => left.get(ex.id) !== ex.target_sets).map((ex) => [ex.id, left.get(ex.id) ?? 0]));
}
