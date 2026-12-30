/** Where a remark of the coach leads. */
import { to } from './nav.svelte';
export const aboutHref = (about: { lift?: string; muscle?: number; date?: string } | null | undefined) =>
	about?.lift ? to('progress', 'lift', about.lift) : about?.muscle != null ? to('progress', 'muscles', about.muscle) : about?.date ? to('progress', 'history', about.date) : undefined;
