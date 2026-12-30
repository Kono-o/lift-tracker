/** Reads several endpoints share. */
import { logKey } from '$lib/training/analytics';
import { unpackLogs, type PackedLog } from '$lib/training/packed';
import { ApiError, missing, type Context } from './core';
import { findExercise } from './input';
import type { Plan } from './shape';

type Json = Record<string, any>;
/** The site can be newer than its database. These extras then stay out of answers that do not depend on them. */
export const optional = async <T>(ask: Promise<T>, otherwise: T): Promise<T> => { try { return await ask; } catch (cause) { if (cause instanceof ApiError && cause.code === 'not_ready') return otherwise; throw cause; } };
/** Routines with their workouts, and what is planned beside them. */
export async function plan(ctx: Context, active = true): Promise<Plan> {
	const [own, plans] = await Promise.all([ctx.call('routines', active ? { active: true } : {}), optional(ctx.call('plans'), [] as Json[])]);
	// A single day can borrow a workout from a routine that is not the active one.
	const known = new Set(own.templates.map((t: Json) => t.id)), borrowed = active && plans.some((p: Json) => p.template_id && !known.has(p.template_id));
	return { ...(borrowed ? await ctx.call('routines') : own), plans };
}
/** Every finished workout. The whole history comes in its compact form where the database knows it. */
export const allLogs = async (ctx: Context, args: Json = {}, includeOpen = false): Promise<Json[]> => {
	const out: Json[] = [];
	if (!Object.keys(args).some((key) => key !== 'from')) for (let before: string | undefined; ;) {
		const page: PackedLog | null = await optional(ctx.call('training_log', { ...args, limit: 1000, ...(before ? { before } : {}) }), null);
		if (!page) break;
		const rows = unpackLogs(page);
		for (const row of rows) if (includeOpen || row.workout_status === 0) out.push(row);
		if (rows.length < 1000) return out;
		before = logKey(rows[rows.length - 1]);
	}
	out.length = 0;
	for (let after: string | undefined; ;) {
		const rows: Json[] = await ctx.call('workouts', { statuses: includeOpen ? [0, 1, 2, 3] : [0], limit: 1000, ...args, ...(after ? { after } : {}) });
		out.push(...rows);
		if (rows.length < 1000) return out;
		after = logKey(rows[rows.length - 1] as any);
	}
};
export async function logOn(ctx: Context, value: string): Promise<Json> {
	if (value === 'latest') {
		const [row] = await ctx.call('workouts', { statuses: [0], limit: 1 });
		if (!row) throw missing('No workouts have been logged yet');
		return row;
	}
	const { date, session } = await ctx.session(value), row = pickLog(await logsOn(ctx, date), session);
	if (!row) throw missing(session ? `There is no workout ${session} on ${date}` : `Nothing is logged on ${date}`);
	return row;
}
/** Every log of a day, first session first. */
export const logsOn = async (ctx: Context, date: string): Promise<Json[]> => (await ctx.call('workouts', { from: date, to: date, limit: 20 })).reverse();
/** A day alone means its first real workout. */
export const pickLog = (rows: Json[], session: number | null): Json | null => (session ? rows.find((row) => (row.session_no ?? 1) === session) : rows.find((row) => row.workout_status === 0 || row.workout_status === 3) ?? rows[0]) ?? null;
export async function exerciseBy(ctx: Context, ref: string): Promise<{ row: Json; library: Json[] }> {
	const library: Json[] = await ctx.call('exercises');
	const row = findExercise(ref, library as { id: string; name: string }[]);
	if (!row) {
		const close = library.filter((item) => ref.toLowerCase().split(/\W+/).some((word) => word.length > 2 && item.name.toLowerCase().includes(word))).slice(0, 5).map((item) => item.name);
		throw missing(`There is no exercise called "${ref}"`, close.length ? `Did you mean ${close.join(', ')}?` : 'GET /exercises lists the names.');
	}
	return { row, library };
}
export async function routineBy(ctx: Context, ref: string, all: Plan): Promise<Json> {
	const wanted = ref.trim().toLowerCase();
	const row = wanted === 'active' ? all.routines.find((item) => item.active) : all.routines.find((item) => item.id === wanted) ?? all.routines.find((item) => item.name.trim().toLowerCase() === wanted);
	if (!row) throw missing(wanted === 'active' ? 'No routine is active' : `There is no routine called "${ref}"`, 'GET /routines lists them.');
	return row;
}
