/**
 * Last-known-good copy of the session bootstrap, per user.
 *
 * Lets the app open (and a workout be logged) with no signal: the UI hydrates
 * from this cache, writes go to the local session snapshot, and a background
 * retry reconciles with the server once it is reachable.
 */
const PREFIX = 'lift-tracker:boot-cache:';
const VERSION = 1;
/** Don't hydrate from a cache older than this — schedule/templates may be badly out of date. */
export const BOOT_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export type BootCacheEntry<T> = { v: number; savedAt: number; todayStr: string; data: T };

export function saveBootCache<T>(userId: string, todayStr: string, data: T): void {
	if (typeof localStorage === 'undefined') return;
	const entry: BootCacheEntry<T> = { v: VERSION, savedAt: Date.now(), todayStr, data };
	try {
		localStorage.setItem(PREFIX + userId, JSON.stringify(entry));
	} catch {
		// Quota exceeded: drop the stale copy rather than keep an inconsistent one.
		try {
			localStorage.removeItem(PREFIX + userId);
		} catch {
			/* ignore */
		}
	}
}

export function loadBootCache<T>(userId: string, now = Date.now()): BootCacheEntry<T> | null {
	if (typeof localStorage === 'undefined') return null;
	try {
		const raw = localStorage.getItem(PREFIX + userId);
		if (!raw) return null;
		const entry = JSON.parse(raw) as BootCacheEntry<T>;
		if (entry?.v !== VERSION || typeof entry.savedAt !== 'number' || !entry.data) return null;
		if (now - entry.savedAt > BOOT_CACHE_MAX_AGE_MS) return null;
		return entry;
	} catch {
		return null;
	}
}

export function clearBootCache(userId?: string | null): void {
	if (typeof localStorage === 'undefined') return;
	try {
		if (userId) {
			localStorage.removeItem(PREFIX + userId);
			return;
		}
		for (let i = localStorage.length - 1; i >= 0; i--) {
			const key = localStorage.key(i);
			if (key?.startsWith(PREFIX)) localStorage.removeItem(key);
		}
	} catch {
		/* ignore */
	}
}
