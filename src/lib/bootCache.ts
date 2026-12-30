/** Last usable routine for a previously signed-in account. Refresh after reconnect. */
const PREFIX = 'lift-tracker:boot-cache:';
const VERSION = 2;
export type BootCacheEntry<T> = { v: number; savedAt: number; todayStr: string; data: T };

export function saveBootCache<T>(userId: string, todayStr: string, data: T): void {
	if (typeof localStorage === 'undefined') return;
	const entry: BootCacheEntry<T> = { v: VERSION, savedAt: Date.now(), todayStr, data };
	try {
		localStorage.setItem(PREFIX + userId, JSON.stringify(entry));
	} catch {
		// A failed replacement must not destroy the last usable routine.
	}
}

export function loadBootCache<T>(userId: string): BootCacheEntry<T> | null {
	if (typeof localStorage === 'undefined') return null;
	try {
		const raw = localStorage.getItem(PREFIX + userId);
		if (!raw) return null;
		const entry = JSON.parse(raw) as BootCacheEntry<T>;
		if (entry?.v !== VERSION || typeof entry.savedAt !== 'number' || !entry.data) return null;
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
