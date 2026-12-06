/**
 * Haptics engine.
 *
 * One vocabulary for the whole app, so every surface feels the same:
 *
 *   select   – lightest tick: taps on any control, tab/segment/date changes, toggles
 *   impact   – light physical bump: opening sheets, starting a set or timer
 *   medium   – firmer bump: reorder pickup, hold-to-confirm engaging
 *   heavy    – drop/commit: reorder placed, hold completed
 *   success  – workout finished, item created, save confirmed
 *   warning  – destructive confirm, validation blocked
 *   error    – operation failed
 *
 * Calls in the same task are coalesced: only the strongest fires. That lets the
 * app-wide tap delegate (`installTapHaptics`) give every button a selection tick
 * while specific handlers (e.g. FINISH → success) override it without a double
 * buzz. Native uses Capacitor Haptics; Android browsers fall back to
 * `navigator.vibrate`; everything else is a silent no-op.
 */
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
	select: 6,
	impact: 10,
	medium: 16,
	heavy: 24,
	success: [12, 60, 18],
	warning: [20, 80, 20],
	error: [30, 60, 30, 60, 30],
};

/** Ignore a same-or-weaker haptic this soon after the previous one (rapid repeats feel muddy). */
const MIN_GAP_MS = 45;

type CapHaptics = typeof import('@capacitor/haptics');

let enabled = true;
let plugin: CapHaptics | null = null;
let pluginLoad: Promise<CapHaptics | null> | null = null;
let pending: HapticKind | null = null;
let lastKind: HapticKind | null = null;
let lastAt = 0;

function loadPlugin(): Promise<CapHaptics | null> {
	if (plugin) return Promise.resolve(plugin);
	if (!isNativeApp()) return Promise.resolve(null);
	pluginLoad ??= import('@capacitor/haptics')
		.then((m) => (plugin = m))
		.catch(() => null);
	return pluginLoad;
}

function canVibrateWeb(): boolean {
	return (
		typeof navigator !== 'undefined' &&
		typeof navigator.vibrate === 'function' &&
		typeof matchMedia === 'function' &&
		matchMedia('(pointer: coarse)').matches
	);
}

async function fire(kind: HapticKind): Promise<void> {
	const h = plugin ?? (await loadPlugin());
	try {
		if (h) {
			const { Haptics, ImpactStyle, NotificationType } = h;
			switch (kind) {
				case 'select':
					await Haptics.selectionStart();
					await Haptics.selectionChanged();
					await Haptics.selectionEnd();
					return;
				case 'impact':
					return await Haptics.impact({ style: ImpactStyle.Light });
				case 'medium':
					return await Haptics.impact({ style: ImpactStyle.Medium });
				case 'heavy':
					return await Haptics.impact({ style: ImpactStyle.Heavy });
				case 'success':
					return await Haptics.notification({ type: NotificationType.Success });
				case 'warning':
					return await Haptics.notification({ type: NotificationType.Warning });
				case 'error':
					return await Haptics.notification({ type: NotificationType.Error });
			}
		}
		if (canVibrateWeb()) navigator.vibrate(WEB_PATTERN[kind]);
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
	if (enabled) void loadPlugin();
}

export function hapticsEnabled(): boolean {
	return enabled;
}

const TAP_SELECTOR =
	'button, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], [role="option"], a[href], summary, label:has(> input[type="checkbox"]), input[type="checkbox"], input[type="radio"], select';

/**
 * App-wide tap feedback: every enabled control gets a selection tick on click.
 * Opt out per element with `data-haptic="off"`, or pick a stronger kind with
 * `data-haptic="impact|medium|heavy|success|warning|error"`.
 */
export function installTapHaptics(root: Document | HTMLElement = document): () => void {
	const onClick = (e: Event) => {
		const target = e.target as Element | null;
		const el = target?.closest?.(TAP_SELECTOR) as HTMLElement | null;
		if (!el) return;
		if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
		const optOut = el.closest('[data-haptic="off"]');
		if (optOut) return;
		const requested = el.dataset.haptic as HapticKind | undefined;
		haptic(requested && requested in PRIORITY ? requested : 'select');
	};
	root.addEventListener('click', onClick, { capture: true });
	return () => root.removeEventListener('click', onClick, { capture: true });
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
