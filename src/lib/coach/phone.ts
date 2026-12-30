/**
 * The phone's side of activity. Counting runs in Android whether or not the app is open; this only
 * hands over the choices and picks up the result.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$lib/publicConfig';
import type { ActivityDay, ActivitySession } from './activity';
import { keyOf } from '$lib/training/analytics';
import type { Athlete } from './athlete';
import { addPhone } from './data';
import { nightWindow } from './sleep';

export type Week = { status: 'ready'; today: string; totals: Record<string, number>; builtIn: boolean };
export type Access = 'steps' | 'more' | 'background' | 'workouts' | 'motion' | 'usage';
export type PhoneStatus = Record<Access, boolean> & { /** Next alarm, in milliseconds. */ alarm: number | null; health: boolean; sensor: boolean; counting: boolean; scheduled: boolean; sending: boolean; /** Disconnected from another device. */ refused: boolean; ranAt: number; sentAt: number; name: string };
type Plugin = {
	week(options: { ask: boolean }): Promise<Week | { status: 'denied' | 'unsupported' }>;
	settings(): Promise<void>;
	status(): Promise<PhoneStatus>;
	/** Opens Android's permission screens for what is still missing. Call it from a tap. */
	connect(options: { ask?: Access[] }): Promise<PhoneStatus>;
	configure(options: Record<string, unknown>): Promise<void>;
	read(options: { from?: string }): Promise<{ status: 'ready'; days: Partial<ActivityDay>[]; sessions: ActivitySession[] } | { status: 'denied' }>;
	disconnect(): Promise<void>;
	saveWorkout(options: { id: string; title: string; from: number; to: number; notes?: string }): Promise<{ saved: boolean }>;
	removeWorkout(options: { id: string }): Promise<void>;
};
export const phone = registerPlugin<Plugin>('PhoneSteps');
export const hasPhone = () => Capacitor.isPluginAvailable('PhoneSteps');

/** Goal, notification choices and the account to send to. A phone that counts or follows sleep always sends: the database is where everything lives. */
export async function setUpPhone(owner: string, athlete: Athlete, online: boolean, goal = athlete.step_goal): Promise<void> {
	if (!hasPhone()) return;
	const { nudges, tuning } = athlete;
	await phone.configure({ owner, goal, notify: nudges.on, kinds: { steps: nudges.kinds.steps, move: nudges.kinds.move }, from: nudges.from, to: nudges.to, url: PUBLIC_SUPABASE_URL, key: PUBLIC_SUPABASE_ANON_KEY,
		move_after: tuning.move_after, sleep: { on: tuning.sleep_phone, ...nightWindow(athlete), gap: tuning.sleep_gap } });
	if (!online) return;
	const status = await phone.status();
	// A phone removed on purpose stays removed until it is connected again.
	if (!(status.counting || status.usage) || status.sending || status.refused) return;
	const { token } = await addPhone(status.name);
	await phone.configure({ owner, token });
}
/** What this phone counted and may not have sent yet. */
export async function readPhone(from: string): Promise<{ days: Partial<ActivityDay>[]; sessions: ActivitySession[] }> {
	if (!hasPhone()) return { days: [], sessions: [] };
	const found = await phone.read({ from }).catch(() => null);
	return found?.status === 'ready' ? found : { days: [], sessions: [] };
}
/** Account and phone side by side. The one that saw more steps leads, the other fills the gaps. */
export function mergeDays(account: Record<string, any>[], own: Partial<ActivityDay>[]): Record<string, any>[] {
	const out = new Map(account.map((d) => [d.day as string, d]));
	for (const d of own) {
		const held = out.get(d.day!);
		if (!d.day) continue;
		if (!held) { out.set(d.day, d); continue; }
		const [lead, rest] = (d.steps ?? 0) > (held.steps ?? 0) ? [d as Record<string, any>, held] : [held, d as Record<string, any>];
		const merged = { ...rest, ...Object.fromEntries(Object.entries(lead).filter(([, value]) => value != null)) };
		// A higher step count says nothing about which device measured sleep.
		const rank = (row: Record<string, any>) => row.night?.kind === 'typed' ? 3 : row.night?.kind === 'guess' ? 1
			: row.night || row.sleep_minutes != null ? 2 : 0;
		const sleep = rank(d) > rank(held) ? d : held;
		if (rank(sleep)) {
			if (sleep.night) merged.night = sleep.night;
			else delete merged.night;
			merged.sleep_minutes = sleep.sleep_minutes ?? null;
		}
		out.set(d.day, merged);
	}
	return [...out.values()];
}
/** No "stretch your legs" in the middle of a set. */
export const workoutRunning = (on: boolean) => { if (hasPhone()) void phone.configure({ quiet_until: Date.now() + (on ? 4 * 3_600_000 : 3_600_000) }).catch(() => undefined); };
/** For other health apps. Only does something after the person allowed it in Health Connect. */
export function shareWorkout(done: { date: string; startedAt: number; duration: number; template: { name: string }; detail?: { session?: number } }) {
	const { date, startedAt: from, duration, template, detail } = done;
	if (hasPhone() && from > 0 && duration >= 60) void phone.saveWorkout({ id: keyOf(date, detail?.session ?? 1), title: template.name || 'Workout', from, to: Math.min(Date.now(), from + duration * 1000) }).catch(() => undefined);
}
export const unshareWorkout = (key: string) => { if (hasPhone()) void phone.removeWorkout({ id: key }).catch(() => undefined); };
/** The next alarm, as minutes after midnight, if it rings before tomorrow noon. */
export async function nextAlarm(): Promise<number | null> {
	if (!hasPhone()) return null;
	const { alarm } = await phone.status().catch(() => ({ alarm: null })), at = alarm ? new Date(alarm) : null;
	return at && at.getTime() > Date.now() && at.getTime() - Date.now() < 36 * 3_600_000 && at.getHours() < 14 ? at.getHours() * 60 + at.getMinutes() : null;
}
