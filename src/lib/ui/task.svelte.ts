/** Something that goes over the network: whether it is running and what went wrong. */
import { formatDbError } from '$lib/db';
import { isRetryable } from '$lib/workout/outbox';
import { showUndoToast } from '$lib/undo.svelte';

export class Task {
	busy = $state(false);
	error = $state('');
	/** True when it worked. A second tap while it runs does nothing. */
	async run(work: () => unknown, done = ''): Promise<boolean> {
		if (this.busy) return false;
		this.busy = true; this.error = '';
		try { await work(); if (done) showUndoToast({ label: done, durationMs: 4000 }); return true; }
		catch (cause) { console.warn('[task]', cause); this.error = explain(cause); return false; }
		finally { this.busy = false; }
	}
}
export const explain = (cause: unknown) => isRetryable(cause) ? 'No connection to the server. Try again when you are online.' : formatDbError(cause);
