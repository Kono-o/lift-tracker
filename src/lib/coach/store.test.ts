import { beforeEach, expect, test, vi } from 'vitest';
import { addDays, toDateStr } from '$lib/dates';
import { readPreferences } from '$lib/preferences';

type Rows = Record<string, any>;
const server = vi.hoisted(() => ({ rows: null as Rows | null, during: null as null | (() => Promise<void>), loads: 0 }));
const device = vi.hoisted(() => ({ here: true, config: {} as Rows, status: { counting: true, sending: false, refused: false, name: 'Phone', alarm: null } as Rows, days: [] as Rows[], added: 0 }));
vi.mock('$lib/publicConfig', () => ({ PUBLIC_SUPABASE_URL: 'https://db', PUBLIC_SUPABASE_ANON_KEY: 'anon' }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isPluginAvailable: () => device.here }, registerPlugin: () => ({
	configure: async (change: Rows) => { for (const [key, value] of Object.entries(change)) { if (key === 'token') device.status.refused = false; if (value === null) delete device.config[key]; else device.config[key] = value; } },
	status: async () => ({ ...device.status, sending: !!device.config.token }), connect: async () => ({ ...device.status, sending: !!device.config.token }),
	read: async () => ({ status: 'ready', days: device.days, sessions: [] })
}) }));
vi.mock('./data', () => ({
	forgetCoach: () => {},
	loadCoach: async () => { server.loads++; const answer = structuredClone(server.rows); const { during } = server; server.during = null; await during?.(); if (!answer) throw new Error('offline'); return answer; },
	saveAthlete: async (training: Rows) => { server.rows!.profile.training = training; return training; },
	saveCheckIn: async (entry: Rows) => { server.rows!.checkIns.push(entry); return entry; },
	saveBlock: async (block: Rows) => { const saved = { ...server.rows!.blocks.find((b: Rows) => b.id === block.id), id: 'b1', status: 'active', ...block }; server.rows!.blocks = [saved]; return saved; },
	savePlan: async (plan: Rows) => { const saved = { ...server.rows!.plans.find((p: Rows) => p.id === plan.id), id: plan.id ?? `p${++plans}`, ...plan }; server.rows!.plans = [...server.rows!.plans.filter((p: Rows) => p.id !== saved.id), saved]; return saved; },
	removePlan: async (id: string) => { server.rows!.plans = server.rows!.plans.filter((p: Rows) => p.id !== id); },
	addPhone: async () => ({ id: 'd', token: `ld_${++device.added}` }), saveActivity: async () => 1
}));
import { mergeDays } from './phone';
import { coaching } from './store.svelte';

let plans = 0;
const today = toDateStr(new Date()), kept = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
const squat = { id: 'squat', user_id: 'u', name: 'Back squat', catalog_key: 'back-squat', exercise_type: 'reps' as const, target_sets: 4, target_reps: 6, target_minutes: 0, target_seconds: 0, rest_minutes: 3, rest_seconds: 0, increment: 2.5, current_weight: 100 };
const given = () => ({
	today, logs: [], preferences: readPreferences({}), readings: [], library: [squat], schedule: [0, 1, 2, 3, 4, 5, 6].map((day_of_week) => ({ day_of_week, template_id: 't' })),
	routine: { id: 'r', name: 'Mine', schedule_mode: 'weekly', cycle_length: null, cycle_anchor_date: null, cycle_slots: null } as any, templates: [{ id: 't', routine_id: 'r', name: 'Legs', exercise_ids: ['squat'], exercises: [squat], superset_with_next: [] } as any]
});
beforeEach(async () => {
	await coaching.forget();
	kept.clear(); plans = 0;
	Object.assign(server, { rows: { profile: { training: {} }, blocks: [], days: [], sessions: [], checkIns: [], plans: [] }, during: null, loads: 0 });
	Object.assign(device, { here: true, config: {}, days: [], added: 0 });
	Object.assign(device.status, { refused: false, counting: true });
	coaching.give(given);
});

test('a block bends today’s session, and nothing of it stays on the device', async () => {
	await coaching.open('u');
	expect(coaching.planFor('t', today)).toBeNull();
	const draft = coaching.draftBlock({ weeks: 6, starts_on: today })!;
	expect(coaching.block).toBeNull();
	await coaching.startBlock(draft);
	const plan = coaching.planFor('t', today)!;
	expect(plan.block).toMatchObject({ id: 'b1', week: 1, weeks: 6 });
	expect(plan.targets.squat.sets).toBeGreaterThan(0);
	expect(coaching.planFor('other', today)).toBeNull();
	await coaching.changeBlock('deload_now');
	expect(coaching.planFor('t', today)!.block!.phase).toBe('deload');

	expect(kept.size).toBe(0);
	await coaching.forget();
	expect(coaching.block).toBeNull();
	server.rows = null;
	await coaching.open('u');
	expect(coaching.ready).toBe(false);
});

test('a long break lightens today without touching the working weight', async () => {
	coaching.give(() => ({ ...given(), logs: [{ workout_date: addDays(today, -42), workout_status: 0, is_skipped: false, performance_snapshot: {}, workout_snapshot: { exercises: [] } } as any] }));
	await coaching.open('u');
	const plan = coaching.planFor('t', today)!;
	expect(plan.block).toBeNull(); expect(plan.why![0]).toContain('back');
	expect(plan.targets.squat).toMatchObject({ sets: 3, hold: true }); expect(plan.targets.squat.kg!).toBeLessThan(100);
});

test('another workout for one day is a row in the database, and a start carries its target time', async () => {
	await coaching.open('u');
	expect(coaching.startOf('t')).toMatchObject({ planned: null, plan_id: null });
	await coaching.savePlan({ main: true, days: [0, 1, 2, 3, 4, 5, 6], start_minute: 1080, starts_on: today });
	expect(coaching.startOf('t', new Date(`${today}T18:12:00`))).toEqual({ at: 1092, planned: 1080, plan_id: 'p1' });
	expect(coaching.todo.map((i) => i.planned!.name)).toEqual(['Legs']);
	await coaching.swap(today, 'other');
	expect(coaching.swapOn(today)).toBe('other'); expect(server.rows!.plans).toHaveLength(2);
	await coaching.swap(today, null);
	expect(coaching.swapOn(today)).toBeNull(); expect(server.rows!.plans).toHaveLength(1);
});

test('an answer that was already on its way does not undo a save', async () => {
	server.during = () => coaching.checkIn({ day: today, energy: 4 });
	await coaching.open('u');
	expect(coaching.coach!.checkIn()?.energy).toBe(4);
	expect(server.loads).toBe(2);
	await coaching.open('u');
	expect(server.loads).toBe(2);
});

test('a connected phone sends to the account, and a removed one stays removed', async () => {
	device.days = [{ day: addDays(today, -1), steps: 9000 }];
	await coaching.open('u');
	expect(device.config).toMatchObject({ owner: 'u', goal: 8000, token: 'ld_1', url: 'https://db', sleep: { on: true, from: 1200, until: 780, gap: 5 } });
	expect(coaching.coach!.facts.days[0].steps).toBe(9000);
	await coaching.setGoals({ step_goal: 10000 });
	await coaching.setTuning({ sleep_phone: false });
	expect(device.config).toMatchObject({ goal: 10000, sleep: { on: false } });
	expect(coaching.athlete.tuning.sleep_phone).toBe(false);
	await coaching.sync(true);
	expect(device.added).toBe(1);

	delete device.config.token;
	device.status.refused = true;
	await coaching.sync(true);
	expect(device.config.token).toBeUndefined();
	await coaching.connectPhone();
	expect(device.config.token).toBe('ld_2');
	await coaching.forget();
	expect(device.config).toMatchObject({ notify: false });
	expect(device.config.token).toBeUndefined();
	expect(device.config.owner).toBeUndefined();
});

test('phone and account fill each other’s gaps', () => {
	const merged = mergeDays([{ day: 'a', steps: 500, sleep_minutes: 400 }, { day: 'b', steps: 900 }], [{ day: 'a', steps: 700, sleep_minutes: null }, { day: 'b', steps: 100, floors: 3 }, { day: 'c', steps: 1 }]);
	expect(merged).toEqual([{ day: 'a', steps: 700, sleep_minutes: 400 }, { day: 'b', steps: 900, floors: 3 }, { day: 'c', steps: 1 }]);
});

test('sleep source priority is independent of the device with the most steps', () => {
	const guess = { from: -45, to: 420, kind: 'guess' as const };
	const measured = { from: -30, to: 390, kind: 'measured' as const };
	const account = [{ day: 'a', steps: 100, sleep_minutes: 370 }, { day: 'b', steps: 900, night: guess, sleep_minutes: 465 }];
	const phone = [{ day: 'a', steps: 500, night: guess, sleep_minutes: 465 }, { day: 'b', steps: 100, night: measured, sleep_minutes: 420 }];
	expect(mergeDays(account, phone)).toEqual([{ day: 'a', steps: 500, sleep_minutes: 370 }, { day: 'b', steps: 900, night: measured, sleep_minutes: 420 }]);
});
