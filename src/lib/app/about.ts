import type { Family } from '$lib/ui/heat';
/** What a page is about decides its colours. */
const ABOUT: Record<string, Family> = { body: 'orchid', metrics: 'orchid', metric: 'orchid', recovery: 'jade', muscles: 'ember', history: 'ember', year: 'ember', habits: 'iris' };
export const heatOf = (path: readonly string[]): Family => path[0] === 'plan' ? 'iris' : path[0] === 'you' ? 'silver' : path[0] === 'progress' ? ABOUT[path[1]] ?? 'cobalt' : 'ember';
/** Where a remark of the coach leads. */
import { to } from './nav.svelte';
export const aboutHref = (about: { lift?: string; muscle?: number; date?: string } | null | undefined) =>
	about?.lift ? to('progress', 'lift', about.lift) : about?.muscle != null ? to('progress', 'muscles', about.muscle) : about?.date ? to('progress', 'history', about.date) : undefined;
