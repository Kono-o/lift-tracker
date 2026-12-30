/**
 * Crash-safe local snapshot of an in-progress workout.
 *
 * The server keeps an "in progress" row too, but a gym has bad signal: sets
 * logged offline, a force-killed WebView, or a phone that dies mid-session
 * must never lose work. This snapshot is written on every change and on a
 * heartbeat, and reconciled with the server row on next launch.
 *
 * A session belongs to the calendar day it *started* on. A workout that
 * crosses midnight keeps writing to that day (see `resolveBackup`).
 */
import { addDays, parseDateStr } from '$lib/dates';
import { MAX_SETS_LOGGED, type SessionDetail } from './detail';

export const ACTIVE_SESSION_STORAGE_KEY = 'lift-tracker:active-session';
export const ACTIVE_SESSION_BACKUP_VERSION = 3;

/** A session that crossed midnight is still resumable for this long after its last write. */
export const CROSS_MIDNIGHT_IDLE_MS = 3 * 60 * 60 * 1000;
/** …and only while the session itself is younger than this. */
export const CROSS_MIDNIGHT_MAX_SESSION_MS = 8 * 60 * 60 * 1000;

export type TimedSetResult = { result: string; met: boolean; target?: number };

export type OngoingTimerBackup = {
	exerciseId: string;
	setIndex: number;
	countdownSeconds: number;
	countdownRunning: boolean;
	timerStartTimestamp: number | null;
	/** Target seconds for the timed set (stable across template edits). */
	targetSeconds?: number;
};

export type ActiveRestBackup = {
	exerciseId: string;
	setIndex: number;
	remainingSeconds: number;
	startTimestamp: number | null;
	targetSeconds?: number;
};

export type PendingRestBackup = {
	exerciseId: string;
	setIndex: number;
	targetSeconds: number;
	/** Wall-clock when the rest fade should finish and the rest timer start. */
	startAt: number;
};

export type ActiveSessionBackup = {
	v?: number;
	userId?: string | null;
	/** Local calendar day the session started on (YYYY-MM-DD). */
	date: string;
	templateId: string | null;
	templateName?: string;
	trackedReps: Record<string, number>;
	weights?: Record<string, number>;
	/** Per-set loads, swaps, trims and notes. Read it with `readDetail`. */
	detail?: SessionDetail;
	unsynced?: boolean;
	revision?: number;
	noticeAck?: string;
	stoppedAt?: number;
	completedTimers: Record<string, TimedSetResult>;
	workoutStartedAt: number;
	/** Wall-clock ms when this payload was written (for merge / freshness). */
	savedAt?: number;
	ongoingTimer?: OngoingTimerBackup | null;
	activeRest?: ActiveRestBackup | null;
	/** Rest fade in progress (short delay before rest timer). */
	pendingRest?: PendingRestBackup | null;
};

export type BackupVerdict = 'ok' | 'stale' | 'foreign' | 'invalid';

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const seconds = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;
const timestamp = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0 && Number(value) <= 8.64e15;
function validTimer(value: unknown): value is Record<string, unknown> {
	return isRecord(value) && typeof value.exerciseId === 'string' && !!value.exerciseId &&
		Number.isInteger(value.setIndex) && Number(value.setIndex) >= 0 && Number(value.setIndex) < MAX_SETS_LOGGED &&
		(value.targetSeconds == null || seconds(value.targetSeconds));
}

/** Structural validation — localStorage can hold anything (old versions, manual edits). */
export function parseBackup(raw: string | null): ActiveSessionBackup | null {
	if (!raw) return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!isRecord(parsed)) return null;
	if (parsed.v != null && (!Number.isInteger(parsed.v) || Number(parsed.v) > ACTIVE_SESSION_BACKUP_VERSION)) return null;
	if (parsed.userId != null && typeof parsed.userId !== 'string') return null;
	if (parsed.savedAt != null && !Number.isSafeInteger(parsed.savedAt)) return null;
	if (parsed.revision != null && (!Number.isSafeInteger(parsed.revision) || Number(parsed.revision) < 0)) return null;
	if (typeof parsed.date !== 'string' || !parseDateStr(parsed.date)) return null;
	if (typeof parsed.workoutStartedAt !== 'number' || !Number.isFinite(parsed.workoutStartedAt)) {
		return null;
	}
	if (parsed.templateId != null && typeof parsed.templateId !== 'string') return null;
	const weights: Record<string, number> = {};
	if (isRecord(parsed.weights)) {
		for (const [key, value] of Object.entries(parsed.weights)) {
			if (typeof value === 'number' && value >= 0 && value <= 500) weights[key] = value;
		}
	}
	const reps: Record<string, number> = {};
	if (isRecord(parsed.trackedReps)) {
		for (const [k, v] of Object.entries(parsed.trackedReps)) {
			if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 999) reps[k] = Math.round(v);
		}
	}
	const timers: Record<string, TimedSetResult> = {};
	if (isRecord(parsed.completedTimers)) {
		for (const [k, v] of Object.entries(parsed.completedTimers)) {
			if (isRecord(v) && typeof v.result === 'string' && /^(?:\d{1,6}:[0-5]\d|\d{1,6}m[0-5]?\ds|\d{1,7})$/.test(v.result)) {
				timers[k] = {
					result: v.result,
					met: !!v.met,
					...(typeof v.target === 'number' ? { target: v.target } : {}),
				};
			}
		}
	}
	// A damaged timer should never invalidate the user's logged sets or revive
	// a timed set which has already been completed.
	const ongoing = parsed.ongoingTimer, rest = parsed.activeRest, pending = parsed.pendingRest;
	if (!validTimer(ongoing) || !seconds(ongoing.countdownSeconds) ||
		typeof ongoing.countdownRunning !== 'boolean' ||
		(ongoing.countdownRunning ? !timestamp(ongoing.timerStartTimestamp) : ongoing.timerStartTimestamp != null) ||
		timers[`${ongoing.exerciseId}-${ongoing.setIndex}`]) delete parsed.ongoingTimer;
	if (!validTimer(rest) || !seconds(rest.remainingSeconds) ||
		(rest.startTimestamp != null && !timestamp(rest.startTimestamp))) delete parsed.activeRest;
	if (parsed.activeRest || !validTimer(pending) || !seconds(pending.targetSeconds) || !timestamp(pending.startAt)) delete parsed.pendingRest;
	if (!timestamp(parsed.stoppedAt) || Number(parsed.stoppedAt) < parsed.workoutStartedAt) delete parsed.stoppedAt;
	if (typeof parsed.noticeAck !== 'string') delete parsed.noticeAck;
	return {
		...(parsed as unknown as ActiveSessionBackup),
		trackedReps: reps,
		weights,
		unsynced: parsed.unsynced === true,
		completedTimers: timers,
	};
}

/**
 * Decide whether a stored snapshot may be resumed.
 * - `foreign`: written by another account on this device.
 * - `ok`: started today, or started yesterday and still being actively used
 *   (a workout that crossed midnight).
 * - `stale`: anything older — must be discarded so it cannot revive later.
 */
export function judgeBackup(
	backup: ActiveSessionBackup,
	ctx: { today: string; now: number; userId: string | null | undefined },
): BackupVerdict {
	if (ctx.userId && backup.userId !== ctx.userId) return 'foreign';
	if (backup.workoutStartedAt <= 0 || backup.workoutStartedAt > ctx.now + 60000) return 'invalid';
	if (backup.date === ctx.today) return 'ok';
	if (backup.date === addDays(ctx.today, -1)) {
		const lastWrite = backup.savedAt ?? backup.workoutStartedAt;
		const idle = ctx.now - lastWrite;
		const age = ctx.now - backup.workoutStartedAt;
		if (idle >= 0 && idle <= CROSS_MIDNIGHT_IDLE_MS && age <= CROSS_MIDNIGHT_MAX_SESSION_MS) {
			return 'ok';
		}
	}
	return 'stale';
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function storage(name: 'localStorage' | 'sessionStorage'): StorageLike | null {
	try { return globalThis[name] ?? null; } catch { return null; }
}

function read(store: StorageLike | null) {
	try { return parseBackup(store?.getItem(ACTIVE_SESSION_STORAGE_KEY) ?? null); }
	catch { return null; }
}

function remove(store: StorageLike | null) {
	try { store?.removeItem(ACTIVE_SESSION_STORAGE_KEY); } catch { /* blocked */ }
}

function newest(local: ActiveSessionBackup | null, tab: ActiveSessionBackup | null) {
	if (!local || !tab) return local ?? tab;
	if (local.userId === tab.userId && local.workoutStartedAt === tab.workoutStartedAt &&
		local.revision != null && tab.revision != null && local.revision !== tab.revision) {
		return local.revision > tab.revision ? local : tab;
	}
	return (tab.savedAt ?? 0) > (local.savedAt ?? 0) ? tab : local;
}

export function loadBackupRaw(): ActiveSessionBackup | null {
	return newest(read(storage('localStorage')), read(storage('sessionStorage')));
}

export function saveBackup(backup: ActiveSessionBackup): boolean {
	const raw = JSON.stringify({ ...backup, v: ACTIVE_SESSION_BACKUP_VERSION, savedAt: Date.now() });
	const local = storage('localStorage');
	const tab = storage('sessionStorage');
	try {
		if (local) {
			local.setItem(ACTIVE_SESSION_STORAGE_KEY, raw);
			remove(tab);
			return true;
		}
	} catch { /* Try the current tab when persistent storage is full. */ }
	try { tab?.setItem(ACTIVE_SESSION_STORAGE_KEY, raw); } catch { return false; }
	// A tab-only copy cannot survive closing the app.
	return false;
}

export function clearBackup(): void {
	remove(storage('localStorage'));
	remove(storage('sessionStorage'));
}

export function preferLocalDraft(backup: ActiveSessionBackup, server: { revision?: number } | null | undefined,
	reps: Record<string, number>, times: Record<string, unknown>): boolean {
	if (backup.revision != null || server?.revision != null) {
		const delta = (backup.revision ?? 0) - (server?.revision ?? 0);
		return delta > 0 || (delta === 0 && !!backup.unsynced);
	}
	return !!backup.unsynced || countLoggedSets(backup.trackedReps, backup.completedTimers) > countLoggedSets(reps, times);
}

/**
 * Read + judge in one step. Stale snapshots are deleted; foreign ones are
 * left alone (the other account may sign back in) but not returned.
 */
export function resolveBackup(ctx: {
	today: string;
	now?: number;
	userId: string | null | undefined;
}): ActiveSessionBackup | null {
	const now = ctx.now ?? Date.now();
	function candidate(store: StorageLike | null) {
		const backup = read(store);
		if (!backup || (backup.userId ?? null) !== (ctx.userId ?? null)) return null;
		const verdict = judgeBackup(backup, { ...ctx, now });
		if (verdict === 'ok') return backup;
		if (verdict === 'stale' || verdict === 'invalid') remove(store);
		return null;
	}
	return newest(candidate(storage('localStorage')), candidate(storage('sessionStorage')));
}

export function countLoggedSets(
	reps: Record<string, number>,
	times: Record<string, unknown>,
): number {
	return Object.keys(reps).length + Object.keys(times).length;
}
