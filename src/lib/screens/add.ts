import type { useApp } from '$lib/app/app.svelte';
import { sheets } from '$lib/app/sheets.svelte';
import { coaching } from '$lib/coach/store.svelte';
import type { Family } from '$lib/ui/heat';
import type { GlyphName } from '$lib/ui/icons';
export type Choice = { name: string; about: string; glyph: GlyphName; heat: Family; go: () => void };
/** Everything that can be written down, for the add button on phones and the menu on desktop. */
export function choices(app: ReturnType<typeof useApp>): Choice[] {
	const today = app.REAL_TODAY_STR;
	return [
		{ name: 'Weigh in', about: 'With a scale or by hand', glyph: 'scale', heat: 'orchid', go: () => sheets.open({ kind: 'weigh' }) },
		...(coaching.ready ? [
			{ name: 'Check in', about: 'Sleep, energy, soreness', glyph: 'pulse', heat: 'jade', go: () => sheets.open({ kind: 'check_in', day: today }) },
			{ name: 'Steps', about: 'Steps, sleep and pulse', glyph: 'steps', heat: 'ember', go: () => sheets.open({ kind: 'activity', day: today, numbers: true }) },
			{ name: 'Activity', about: 'A run, a ride, a match', glyph: 'timer', heat: 'cobalt', go: () => sheets.open({ kind: 'activity', day: today }) }
		] satisfies Choice[] : []),
		{ name: 'Past workout', about: 'One you did without the app', glyph: 'back', heat: 'iris', go: () => sheets.open({ kind: 'add_log', date: today, plan: null }) }
	];
}
