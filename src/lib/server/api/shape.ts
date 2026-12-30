import { toBodyReading } from '$lib/bodySanitize';
/** Stored rows to the shapes documented in schema.ts. */
import type { Exercise, ExerciseOverride, WorkoutHistory, WorkoutSnapshotExercise } from '$lib/db';
import { addDays, daysBetween, parseDateStr } from '$lib/dates';
import { estimated1rm, exerciseSession, logKey, records, restsOf, type ExerciseSession, type LoggedSet } from '$lib/training/analytics';
import { optionsOf, split, type Variation } from '$lib/catalog/engine';
import { EQUIPMENT, FIXTURES, JOINTS, SPORTS } from '$lib/catalog/vocab';
import { muscleName, musclesFor, variationOf } from '$lib/training/library';
import { Agenda, type Planned } from '$lib/coach/agenda';
import { readAthlete } from '$lib/coach/athlete';
import { readRoutine } from '$lib/coach/routine';
import { clockText } from '$lib/coach/tuning';
import { applyExerciseOverride } from '$lib/training/plan';
import { kgToLb, toDisplayLoad, type LoadUnits } from '$lib/units';
import { estimateSeconds } from '$lib/workout/detail';

type Json = Record<string, any>;
const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;
/** Bar loads snap to what was typed. Totals and estimates do not. */
export const load = (kg: number | null | undefined, units: LoadUnits) => kg == null ? null : toDisplayLoad(kg, units);
export const total = (kg: number, units: LoadUnits) => round(units === 'lb' ? kgToLb(kg) : kg);
const some = (kg: number, units: LoadUnits) => kg > 0 ? total(kg, units) : null;
const STATUS = ['completed', 'skipped', 'rest', 'in_progress'] as const;
export const statusName = (status: number) => STATUS[status] ?? 'completed';
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const weekday = (date: string) => WEEKDAYS[parseDateStr(date)!.getDay()];
const iso = (value: unknown) => value ? new Date(value as string | number).toISOString() : null;

/** A max or a volume means nothing for help, so an assisted set has neither. */
export function setOut(set: LoggedSet, units: LoadUnits, assisted = false, position = set.index + 1, rest: number | null = null) {
	const e1rm = set.reps && !assisted ? estimated1rm(set.kg, set.reps) : 0;
	return {
		number: position, type: set.kind, weight: set.seconds != null && !set.kg ? null : load(set.kg, units), reps: set.reps, seconds: set.seconds, distance: set.distance || null, rir: set.rir,
		estimated_1rm: some(e1rm, units), records: set.prs, at: set.at ?? null, rest_seconds: rest
	};
}
/** Sets in order, each with the rest before it where the times are known. */
function setsOut(s: ExerciseSession, units: LoadUnits) { const rests = restsOf(s); let n = 0; return s.sets.map((set) => setOut(set, units, s.assisted, set.index + 1, set.kind === 'warmup' ? null : rests[n++])); }
const topOf = (s: ExerciseSession, units: LoadUnits) => s.topReps || (s.timed && s.topKg) ? load(s.topKg, units) : null;
function loggedExercise(row: WorkoutSnapshotExercise, date: string, units: LoadUnits, muscles?: number[] | null) {
	const s = exerciseSession(row, date);
	const { primary } = musclesFor({ name: s.name, catalog_key: s.catalog_key, catalog_muscle_ids: muscles });
	return {
		id: s.id ?? '', name: s.name, catalog_key: s.catalog_key, setup: s.setup_label, kind: s.timed ? 'time' : 'reps', note: s.note || null, muscles: primary.map(muscleName),
		target_sets: row.target_sets ?? null, target_reps: s.timed ? null : row.target_reps ?? null, target_reps_max: row.target_reps_max ?? null,
		target_seconds: s.timed ? (row.target_minutes ?? 0) * 60 + (row.target_seconds ?? 0) : null,
		volume: total(s.volume, units), top_weight: topOf(s, units), top_reps: s.topReps || null, estimated_1rm: some(s.e1rm, units),
		assisted: s.assisted, sets: setsOut(s, units), pain: s.pain ? { level: s.pain.level, joint: s.pain.joint ? JOINTS[s.pain.joint] ?? s.pain.joint : null } : null
	};
}
const clockOf = (minutes: number | null | undefined) => minutes == null ? null : clockText(minutes);
/** Minutes after the target start. A session that begins past midnight still belongs to the evening before. */
const lateBy = (log: Json) => { if (log.planned_minute == null || log.started_minute == null) return null; const off = log.started_minute - log.planned_minute; return off < -720 ? off + 1440 : off; };
export function workoutOut(log: WorkoutHistory & Json, units: LoadUnits) {
	const exercises = (log.workout_snapshot?.exercises ?? []).map((row) => loggedExercise(row, log.workout_date, units));
	const work = exercises.flatMap((ex) => ex.sets.filter((set) => set.type !== 'warmup'));
	const live = log.workout_status === 3;
	const progress = (log.performance_snapshot ?? {}) as Json;
	return {
		id: logKey(log), date: log.workout_date, session: log.session_no ?? 1, name: log.template_name_snapshot ?? log.workout_snapshot?.template_name ?? (log.workout_status === 2 ? 'Rest' : 'Workout'),
		status: statusName(log.workout_status), workout_id: log.template_id, duration_seconds: log.duration_seconds ?? null, notes: log.workout_snapshot?.notes ?? null,
		// An open session keeps its sets in a flat map until it is finished.
		sets: live ? Object.values(progress.reps ?? {}).filter((n) => Number(n) > 0).length + Object.keys(progress.times ?? {}).length : work.length,
		volume: total(exercises.reduce((sum, ex) => sum + ex.volume, 0), 'kg'), records: Number(progress.pr_count) || 0, hit_all_targets: !!log.is_perfect_day,
		exercises, target_start: clockOf(log.planned_minute), start_time: clockOf(log.started_minute), late_minutes: lateBy(log), effort: log.effort ?? null, enjoyment: log.enjoyment ?? null, started_at: iso(progress.started_at), created_at: iso(log.created_at)!, updated_at: iso(log.updated_at ?? log.created_at)!
	};
}
export function setRows(log: WorkoutHistory, units: LoadUnits) {
	return (log.workout_snapshot?.exercises ?? []).flatMap((row) => {
		const s = exerciseSession(row, log.workout_date);
		return s.sets.map((set) => ({
			date: log.workout_date, workout: log.template_name_snapshot ?? 'Workout', exercise_id: s.id ?? '', exercise: s.name, set: set.index + 1, type: set.kind,
			weight: set.seconds != null && !set.kg ? null : load(set.kg, units), reps: set.reps, seconds: set.seconds, distance: set.distance || null, rir: set.rir, volume: s.assisted ? 0 : total(set.kg * (set.reps ?? 0), units),
			estimated_1rm: set.reps && !s.assisted ? some(estimated1rm(set.kg, set.reps), units) : null, records: set.prs.join(' '), exercise_note: s.note || null, workout_note: log.workout_snapshot?.notes ?? null, session: log.session_no ?? 1, at: set.at ?? null
		}));
	});
}
export const SET_COLUMNS = ['date', 'workout', 'exercise_id', 'exercise', 'set', 'type', 'weight', 'reps', 'seconds', 'distance', 'rir', 'volume', 'estimated_1rm', 'records', 'exercise_note', 'workout_note', 'session', 'at'];

export function exerciseOut(row: Exercise & Json, units: LoadUnits) {
	const timed = row.exercise_type === 'time';
	const { primary, secondary } = musclesFor(row);
	return {
		id: row.id, name: row.name, catalog_key: row.catalog_key ?? null, setup: row.setup_label ?? null, kind: row.exercise_type as string, assisted: variationOf(row)?.counts === 'assist', weight: load(row.current_weight, units), sets: row.target_sets, reps: timed ? null : row.target_reps ?? null,
		reps_max: row.target_reps_max || null, seconds: timed ? (row.target_minutes ?? 0) * 60 + (row.target_seconds ?? 0) : null,
		increment: timed ? row.increment ?? 0 : load(row.increment ?? 0, units)!, rest_seconds: (row.rest_minutes ?? 0) * 60 + (row.rest_seconds ?? 0), note: row.notes || null,
		muscles: primary.map(muscleName), supporting_muscles: secondary.map(muscleName)
	};
}
export function sessionOut(s: ExerciseSession, units: LoadUnits) {
	return {
		date: s.date, sets: setsOut(s, units), volume: total(s.volume, units), top_weight: topOf(s, units), top_reps: s.topReps || null,
		estimated_1rm: some(s.e1rm, units), best_seconds: s.seconds || null, best_distance: s.distance || null, note: s.note || null
	};
}
export function recordsOut(sessions: ExerciseSession[], units: LoadUnits) {
	const best = records(sessions);
	const last = sessions[sessions.length - 1];
	return {
		exercise_id: last.id ?? '', exercise: last.name, assisted: last.assisted, top_weight: best.topReps || best.topKg ? load(best.topKg, units) : null, top_reps: best.topReps || null, estimated_1rm: some(best.e1rm, units),
		best_volume: total(best.volume, units), best_seconds: best.seconds || null, best_distance: best.distance || null, rep_maxes: best.repMax.map((row) => ({ reps: row.reps, weight: load(row.kg, units)!, date: row.date })),
		sessions: sessions.length, last_date: last.date
	};
}
export type Plan = { routines: Json[]; templates: Json[]; week: Json[]; schedule: Json[]; exercises: Exercise[]; /** Start times, extra sessions and changes to single days. */ plans: Json[] };
export function plannedWorkout(template: Json, exercises: Map<string, Exercise>, units: LoadUnits) {
	const rows = (template.exercise_ids ?? []).flatMap((id: string) => {
		const row = exercises.get(id);
		return row ? [applyExerciseOverride(row, (template.exercise_overrides as Record<string, ExerciseOverride>)?.[id])] : [];
	}) as Exercise[];
	return {
		id: template.id as string, name: template.name as string, estimated_minutes: Math.round(rows.reduce((sum, row) => sum + estimateSeconds(row), 0) / 60),
		exercises: rows.map((row) => {
			const { increment: _, muscles: __, supporting_muscles: ___, ...ex } = exerciseOut(row, units);
			return { ...ex, superset_with_next: (template.superset_with_next ?? []).includes(row.id), target_rir: null as number | null, why: null as string | null };
		})
	};
}
export function routineOut(routine: Json, plan: Plan, units: LoadUnits) {
	const library = new Map(plan.exercises.map((row) => [row.id, row]));
	const templates = plan.templates.filter((row) => row.routine_id === routine.id);
	const name = (id: string | null | undefined) => templates.find((row) => row.id === id)?.name ?? null;
	const cycle = routine.schedule_mode === 'cycle';
	const week = plan.week.filter((row) => row.routine_id === routine.id);
	return {
		id: routine.id as string, name: routine.name as string, active: !!routine.active, owned: !!routine.owned, mode: cycle ? 'cycle' : 'weekly',
		cycle_length: cycle ? routine.cycle_length : null, cycle_start: cycle ? routine.cycle_anchor_date : null,
		days: cycle ? Array.from({ length: routine.cycle_length }, (_, i) => ({ day: String(i + 1), workout: name(routine.cycle_slots?.[i]) }))
			: [1, 2, 3, 4, 5, 6, 0].map((day) => ({ day: WEEKDAYS[day], workout: name(week.find((row) => row.day_of_week === day)?.template_id) })),
		workouts: templates.map((row) => plannedWorkout(row, library, units))
	};
}
const agendas = new WeakMap<Plan, Agenda>();
/** What is planned on a day, whatever was done: the routine's workout with changes to this day, and extra sessions. In order of time. */
export function plannedOn(plan: Plan, date: string): Planned[] {
	let agenda = agendas.get(plan);
	if (!agenda) agendas.set(plan, agenda = new Agenda({ today: '', now: 0, logs: [], sessions: [], routine: readRoutine(plan as any), plans: plan.plans as any, athlete: readAthlete(null), dayOf: (time) => time.slice(0, 10), minuteOf: () => 0 }));
	return agenda.plannedOn(date);
}
/** The workout the active routine puts on a day, or null for rest. */
export function templateOn(plan: Plan, date: string): Json | null {
	const id = plannedOn(plan, date).find((p) => p.main)?.day?.id;
	return plan.templates.find((row) => row.id === id && (row.exercise_ids ?? []).length) ?? null;
}
export function nextPlanned(plan: Plan, from: string): { date: string; name: string } | null {
	for (let i = 0; i < 28; i++) {
		const date = addDays(from, i);
		const template = templateOn(plan, date);
		if (template) return { date, name: template.name };
	}
	return null;
}

export const readingOut = (row: Json, units: LoadUnits) => {
	const safe = toBodyReading(row);
	return {
		id: row.id, measured_at: iso(row.measured_at)!,
		weight: round(units === 'lb' ? kgToLb(Number(row.weight_kg)) : Number(row.weight_kg), 2),
		heart_rate: safe?.heart_rate ?? null, source: row.source, device: row.device_label ?? null,
		impedance_ohms: safe?.impedance_ohms ?? null, impedance_source: safe?.impedance_source ?? null,
		captured_version: safe?.captured_version ?? null, capture: safe?.capture ?? null
	};
};
export const metricOut = (row: Json) => ({ id: row.id, name: row.name, unit: row.unit, target: row.has_target ? row.target_value : null, lower_is_better: !!row.target_prefers_lower, latest: row.latest ?? null });
export const entryOut = (row: Json) => ({ date: row.log_date, value: row.value, metric: row.stat_name_snapshot, metric_id: row.stat_id, unit: row.stat_unit_snapshot });
/** How the number typed as the weight counts. */
export const WEIGHT_COUNTS = { total: 'total', hand: 'per_hand', added: 'added_to_bodyweight', assist: 'assistance', none: 'not_counted' } as const;
export const movementOut = (v: Variation) => {
	const { primary, secondary } = split(v.muscles);
	const row = v.record;
	return {
		key: v.key, name: v.name, muscles: primary.map(muscleName), supporting_muscles: secondary.map(muscleName),
		equipment: (row.o.equipment ?? []).map((kit) => EQUIPMENT[kit]), needs: v.needs.map((need) => FIXTURES[need]).filter(Boolean),
		kind: v.timed ? 'time' : 'reps', weight_counts: WEIGHT_COUNTS[v.counts], tip: row.c || null, sports: Object.keys(row.s ?? {}).map((code) => SPORTS[code]), also_called: row.q ?? [],
		scores: { muscles: Object.fromEntries([...v.muscles].sort((a, b) => b[1] - a[1]).map(([id, score]) => [muscleName(id), score])), ...v.traits }, options: optionsOf(row)
	};
};
export const daysAgo = (date: string, today: string) => daysBetween(date, today);

const ics = (value: string) => value.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n');
/** RFC 5545: lines end in CRLF and fold at 75 octets. */
export type CalendarEvent = { uid: string; date: string; title: string; text: string; /** Minutes after midnight. Without it the event takes the whole day. */ start?: number | null; minutes?: number | null };
export function calendar(events: CalendarEvent[], stamp: Date): string {
	const at = stamp.toISOString().replace(/[-:]|\.\d{3}/g, '');
	const plain = (date: string) => date.replaceAll('-', ''), local = (date: string, minutes: number) => `${plain(addDays(date, Math.floor(minutes / 1440)))}T${clockText(minutes).replace(':', '')}00`;
	// Times carry no zone, so they stay at the same hour of the day wherever the calendar is read.
	const span = (e: CalendarEvent) => e.start == null ? [`DTSTART;VALUE=DATE:${plain(e.date)}`, `DTEND;VALUE=DATE:${plain(addDays(e.date, 1))}`] : [`DTSTART:${local(e.date, e.start)}`, `DTEND:${local(e.date, e.start + Math.max(5, e.minutes ?? 60))}`];
	const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lift Tracker//API//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Workouts', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H',
		...events.flatMap((e) => ['BEGIN:VEVENT', `UID:${e.uid}@lift-tracker`, `DTSTAMP:${at}`, ...span(e),
			`SUMMARY:${ics(e.title)}`, ...(e.text ? [`DESCRIPTION:${ics(e.text)}`] : []), 'TRANSP:TRANSPARENT', 'END:VEVENT']), 'END:VCALENDAR'];
	const fold = (line: string) => {
		const out: string[] = [];
		let part = '';
		let size = 0;
		for (const char of line) {
			const bytes = new TextEncoder().encode(char).length;
			if (size + bytes > (out.length ? 74 : 75)) { out.push(part); part = ''; size = 0; }
			part += char; size += bytes;
		}
		return [...out, part].join('\r\n ');
	};
	return lines.map(fold).join('\r\n') + '\r\n';
}
