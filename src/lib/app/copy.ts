import { showUndoToast } from '$lib/undo.svelte';
/** Some browsers and embedded views refuse. Then the text is shown to copy by hand. */
export async function copy(text: string, done = 'Copied') {
	try { await navigator.clipboard.writeText(text); showUndoToast({ label: done, durationMs: 3000 }); }
	catch { prompt('Copy this', text); }
}
