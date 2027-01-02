/**
 * Haptics engine.
 *
 * Silence is the rule: taps, tabs, pages, swipes and sheets do not vibrate. Only four things do:
 *
 *   select   – a notch under a moving finger: the weight wheel, sliding the reps
 *   impact, medium – something was written down: a set, a rest made longer
 *   heavy    – a workout starts
 *   success, warning, error – how something ended that took a moment
 *
 * Calls in the same task are coalesced: only the strongest fires. Android plays the effects its maker tuned (`FeelPlugin`),
 * around ten milliseconds long; Android browsers fall back to `navigator.vibrate`; everything else is a silent no-op.
 */
import { registerPlugin } from '@capacitor/core';
import { isNativeApp } from '$lib/native';

export type HapticKind = 'select' | 'impact' | 'medium' | 'heavy' | 'success' | 'warning' | 'error';

const PRIORITY: Record<HapticKind, number> = {
	select: 0,
	impact: 1,
	medium: 2,
	heavy: 3,
	warning: 4,
	success: 5,
	error: 6,
};

/** Fallback vibration patterns (ms) for the Web Vibration API. Kept very short — long buzzes feel cheap. */
const WEB_PATTERN: Record<HapticKind, number | number[]> = {
	select: 5,
	impact: 9,
	medium: 12,
	heavy: 18,
	success: [10, 60, 14],
	warning: [14, 70, 14],
	error: [18, 70, 18],
};

/** Ignore a same-or-weaker haptic this soon after the previous one (rapid repeats feel muddy). */
const MIN_GAP_MS = 45;

const Feel = registerPlugin<{ tick(options: { kind: 'tick' | 'click' | 'heavy' | 'double' }): Promise<void> }>('Feel');
const NATIVE = { select: 'tick', impact: 'tick', medium: 'click', heavy: 'heavy', success: 'click', warning: 'double', error: 'double' } as const;

let enabled = true;
let pending: HapticKind | null = null;
let lastKind: HapticKind | null = null;
let lastAt = 0;

function canVibrateWeb(): boolean {
	return (
		typeof navigator !== 'undefined' &&
		typeof navigator.vibrate === 'function' &&
		typeof matchMedia === 'function' &&
		matchMedia('(pointer: coarse)').matches
	);
}

async function fire(kind: HapticKind): Promise<void> {
	try {
		if (isNativeApp()) await Feel.tick({ kind: NATIVE[kind] });
		else if (canVibrateWeb()) navigator.vibrate(WEB_PATTERN[kind]);
	} catch {
		/* haptics unavailable — never let feedback break an action */
	}
}

function flush() {
	const kind = pending;
	pending = null;
	if (!kind || !enabled) return;
	const now = Date.now();
	if (lastKind && now - lastAt < MIN_GAP_MS && PRIORITY[kind] <= PRIORITY[lastKind]) return;
	lastKind = kind;
	lastAt = now;
	void fire(kind);
}

/** Request a haptic. Coalesced per task; the strongest request wins. */
export function haptic(kind: HapticKind = 'select'): void {
	if (!enabled) return;
	if (pending == null) {
		pending = kind;
		queueMicrotask(flush);
	} else if (PRIORITY[kind] > PRIORITY[pending]) {
		pending = kind;
	}
}

/** Global preference gate — set once preferences load. */
export function setHapticsEnabled(on: boolean): void {
	enabled = !!on;
}

export function hapticsEnabled(): boolean {
	return enabled;
}

// ---------------------------------------------------------------------------
// Legacy names (existing call sites). Prefer `haptic(kind)` in new code.
// ---------------------------------------------------------------------------

/** Light tap — selections, tab switches, small confirmations. */
export async function hapticLight(): Promise<void> {
	haptic('impact');
}

/** Medium tap — deletions, reorder engagements, mid-weight actions. */
export async function hapticMedium(): Promise<void> {
	haptic('medium');
}

/** Success — completing a workout, creating an item. */
export async function hapticSuccess(): Promise<void> {
	haptic('success');
}

/** Warning — destructive confirmations, blocked actions. */
export async function hapticWarning(): Promise<void> {
	haptic('warning');
}

/** Error — a save or sync failed. */
export async function hapticError(): Promise<void> {
	haptic('error');
}

/** Reorder drop — firm "placed" tick. */
export async function hapticPlace(): Promise<void> {
	haptic('heavy');
}
