/** Changes to a form that saves itself: shown at once, sent together a moment after the last one. */
import { onDestroy } from 'svelte';
import { explain } from '$lib/ui/task.svelte';
import { showUndoToast } from '$lib/undo.svelte';

export class Later<T extends object> {
	pending = $state.raw<Partial<T>>({});
	error = $state('');
	state = $state<'' | 'saving' | 'saved'>('');
	private timer: ReturnType<typeof setTimeout> | undefined;
	private running: Promise<void> | null = null;
	private gone = false;
	constructor(private save: (change: Partial<T>) => Promise<unknown>) { onDestroy(() => { this.gone = true; void this.flush(); }); }
	set(change: Partial<T>) {
		this.pending = { ...this.pending, ...change };
		this.state = 'saving';
		clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.flush(), 600);
	}
	flush = async (): Promise<void> => {
		clearTimeout(this.timer);
		if (this.running) await this.running;
		const batch = this.pending;
		if (!Object.keys(batch).length) return;
		this.running = this.save(batch).then(() => {
			// Whatever changed again in the meantime is still to be sent.
			this.pending = Object.fromEntries(Object.entries(this.pending).filter(([key, value]) => value !== batch[key as keyof T])) as Partial<T>;
			this.error = ''; this.state = Object.keys(this.pending).length ? 'saving' : 'saved';
		}, (cause) => {
			this.error = explain(cause); this.state = '';
			if (this.gone) showUndoToast({ label: 'Not saved. ' + this.error, durationMs: 6000 });
		});
		await this.running;
		this.running = null;
	};
}
