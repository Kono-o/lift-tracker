/** What the coach keeps on the server, read and written as the signed-in person. */
import { db, SESSION_SCHEMA, SMART_SCHEMA, supabase, type WorkoutHistory } from '$lib/db';
import { addDays } from '$lib/dates';
import { readKey } from '$lib/training/analytics';
import type { Plan } from './agenda';
import { packAthlete, type Athlete } from './athlete';
import type { Block } from './block';

type Row = Record<string, any>;
export type CoachRows = { profile: Row | null; blocks: Row[]; days: Row[]; sessions: Row[]; checkIns: Row[]; plans: Row[] };
const must = <T>({ data, error }: { data: T; error: unknown }): T => { if (error) throw error; return data; };
const call = async <T = any>(name: string, args: Row): Promise<T> => must(await supabase.rpc(name, args)) as T;

/** Steps by the hour are most of a day's size and only matter for the last weeks, so older days come without them. */
const HOURS_BACK = 60, FULL_MS = 6 * 60 * 60 * 1000;
type Held = { user: string; at: number; since: string; rows: CoachRows };
let held: Held | null = null;
/** Read again from the start next time: after a deletion, or when an account is left. */
export const forgetCoach = () => { held = null; };
const newer = (rows: Row[], fresh: Row[], key: string, order: string) => { const own = new Map(rows.map((r) => [r[key], r])); for (const r of fresh) own.set(r[key], r); return [...own.values()].sort((a, b) => String(b[order]).localeCompare(String(a[order]))); };
/** Everything once, then only the days and check-ins that changed. */
export async function loadCoach(userId: string, today: string): Promise<CoachRows> {
	const known = held?.user === userId && Date.now() - held.at < FULL_MS ? held : null;
	const { rows, since } = await readRows(userId, today, known?.since ?? null);
	if (known) { rows.days = newer(known.rows.days, rows.days, 'day', 'day'); rows.checkIns = newer(known.rows.checkIns, rows.checkIns, 'day', 'day'); rows.sessions = newer(known.rows.sessions, rows.sessions, 'id', 'started_at'); }
	held = { user: userId, at: known?.at ?? Date.now(), since, rows };
	return rows;
}
async function readRows(userId: string, today: string, since: string | null): Promise<{ rows: CoachRows; since: string }> {
	// An older server does not know nights and planned sessions yet.
	const version = await db.getSchemaVersion(), full = version >= SESSION_SCHEMA, asked = Date.now();
	const own = (table: string, columns: string) => supabase.from(table).select(columns).eq('user_id', userId);
	const DAY = `day, steps, distance_m, floors, active_minutes, vigorous_minutes, sleep_minutes, resting_hr, hrv_ms, updated_at${full ? ', night, phone' : ''}`, back = addDays(today, -400), hoursFrom = addDays(today, -HOURS_BACK);
	const changed = <Q extends { gt: (column: string, value: string) => Q }>(query: Q) => since ? query.gt('updated_at', since) : query;
	const [profile, blocks, days, older, sessions, checkIns, plans] = await Promise.all([
		own('profiles', 'height_cm, sex, date_of_birth, training').maybeSingle(), own('training_blocks', '*').order('created_at', { ascending: false }).limit(20),
		changed(own('activity_days', `${DAY}, hours`).gte('day', hoursFrom)).order('day', { ascending: false }).limit(100),
		changed(own('activity_days', DAY).gte('day', back).lt('day', hoursFrom)).order('day', { ascending: false }).limit(400),
		// Walks have no time of change. The last days hold all the ones that can still move.
		own('activity_sessions', 'id, kind, started_at, ended_at, steps, distance_m, source').gte('started_at', since ? addDays(today, -4) : back).order('started_at', { ascending: false }).limit(1000),
		changed(own('check_ins', `day, sleep_hours, sleep_quality, energy, stress, soreness, sore, pain, note, updated_at${full ? ', tags, bed_minute, wake_minute' : ''}${version >= SMART_SCHEMA ? ', marks' : ''}`).gte('day', back)).order('day', { ascending: false }).limit(500),
		full ? own('planned_sessions', '*').order('created_at').limit(500) : { data: [], error: null }
	]);
	const rows: CoachRows = { profile: must(profile) as Row | null, blocks: must(blocks) as Row[], days: [...must(days) as unknown as Row[], ...must(older) as unknown as Row[]], sessions: must(sessions) as unknown as Row[], checkIns: must(checkIns) as unknown as Row[], plans: must(plans) as Row[] };
	// The server's own clock where it said one, with some overlap. Clocks on phones can be wrong.
	const stamps = [...rows.days, ...rows.checkIns].map((r) => String(r.updated_at ?? '')).filter(Boolean).sort(), last = stamps.at(-1) ?? since;
	return { rows, since: last ? new Date(Date.parse(last) - 5 * 60_000).toISOString() : new Date(asked - 24 * 60 * 60_000).toISOString() };
}
export const saveAthlete = (athlete: Athlete) => call<Row>('save_athlete', { p_training: packAthlete(athlete) });
export const saveCheckIn = (entry: Row & { day: string }) => call<Row>('save_check_in', { p_entry: entry });
/** A start time, one more session, or a change to one day. With an id it changes that plan. */
export const savePlan = (plan: Partial<Plan>) => call<Row>('save_plan', { p_plan: plan });
export const removePlan = (id: string) => remove('planned_sessions', { id });
/** How hard a finished session was, and when it began. `key` is a day, or a day and session such as `2026-12-29.2`. */
export const rateWorkout = (key: string, details: { effort?: number | null; enjoyment?: number | null; started_minute?: number | null; planned_minute?: number | null }) => { const { date, session } = readKey(key); return call<WorkoutHistory>('rate_workout', { p_workout_date: date, p_session: session, p_details: details }); };
/** Small unfinished things, such as a routine still being written. Kept with the account, not on the device. */
export async function loadState<T>(user_id: string, key: string): Promise<T | null> { const row = must(await supabase.from('user_state').select('value').match({ user_id, key }).maybeSingle()) as { value: T } | null; return row?.value ?? null; }
export async function saveState(user_id: string, key: string, value: unknown): Promise<void> { must(await supabase.from('user_state').upsert({ user_id, key, value, updated_at: new Date().toISOString() })); }
export const saveBlock = (block: Partial<Block>) => call<Row>('save_training_block', { p_block: block });
/** Typed in by hand. Phones send their own days. */
export const saveActivity = (days: (Row & { day: string })[], sessions: Row[] = []) => call<number>('save_activity', { p_source: 'manual', p_days: days, p_sessions: sessions });
export const addPhone = (name: string) => call<{ id: string; token: string }>('add_activity_device', { p_name: name });
export const phones = async () => must(await supabase.from('activity_devices').select('id, name, created_at, last_seen_at').order('created_at')) as Row[];
const remove = async (table: string, key: Row) => { must(await supabase.from(table).delete().match(key)); };
export const removePhone = (id: string) => remove('activity_devices', { id });
export const removeBlock = (id: string) => remove('training_blocks', { id });
export const removeCheckIn = (user_id: string, day: string) => { forgetCoach(); return remove('check_ins', { user_id, day }); };
export const removeActivity = (user_id: string, day: string) => { forgetCoach(); return remove('activity_days', { user_id, day }); };
