/** Remove obsolete cache formats. Leave the current offline database and queues intact. */
const PREFIXES = ['lift:coach:', 'lift:steps:', 'lift-tracker:day-swap:'];
export function dropOldCopies(): void {
	try { for (const key of Object.keys(localStorage)) if (PREFIXES.some((prefix) => key.startsWith(prefix))) localStorage.removeItem(key); } catch { /* Storage is blocked, so there is nothing in it. */ }
	try { globalThis.indexedDB?.deleteDatabase('lift-tracker'); } catch { /* As above. */ }
}
