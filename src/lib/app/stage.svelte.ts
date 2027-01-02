import { getContext, setContext } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import type { Figure } from '$lib/ui/alive';
import type { FIELDS } from '$lib/ui/heat';
/** What stands in the field on top of a page. Whoever has the page's one big thing hands it over, and the page draws it. */
/** How the light falls: over the page like heat, in from its rim, from a lamp low on the right, or mostly dark. */
export type Look = 'wave' | 'rim' | 'orb' | 'dark' | 'side';
export type Show = { heat?: keyof typeof FIELDS; look?: Look; warm?: number; /** A whole phone screen high. */ tall?: boolean; /** Heat with a shape that lies in the field. */ figure?: Figure | null };
type Entry = { show: Show | null };
/** Things standing in line. While something is taken down Svelte hands out old state, so the line itself is a plain list and only what comes out of it is state. */
class Line<T> {
	private all: T[] = [];
	first = $state.raw<T | null>(null);
	last = $state.raw<T | null>(null);
	/** The element they are drawn in, see `Stand`. */
	host = $state.raw<HTMLElement | null>(null);
	private tell() { this.first = this.all[0] ?? null; this.last = this.all[this.all.length - 1] ?? null; }
	join(one: T) { this.all.push(one); this.tell(); return () => { this.all = this.all.filter((other) => other !== one); this.tell(); }; }
}
class Stage extends Line<Entry> { get show() { return this.first?.show ?? null; } }
const KEY = 'stage';
export const openStage = () => setContext(KEY, new Stage());
/** Inside a sheet or a section there is no field to stand in. */
export const closeStage = () => setContext(KEY, null);
/** Hands something to the page around it. `mine` is false when there is no page or its field is taken: then draw it in place. */
export function useStage(make: () => Show | null) {
	const stage = getContext<Stage | null>(KEY) ?? null;
	const entry: Entry = $state({ show: null }), stands = $derived(!!make());
	$effect.pre(() => { entry.show = make(); });
	// With nothing to show it must not stand in line either, or whoever comes after it never gets the field.
	$effect.pre(() => stands ? stage?.join(entry) : undefined);
	return { get mine() { return !!stage && stage.first === entry; }, get host() { return stage?.host ?? null; } };
}
/** From here on there is room for two columns and a mouse. */
export const wide = new MediaQuery('min-width: 900px', false);
/** The bar at the foot of the screen, above the tabs. A page puts one thing there: what to do next. */
export const bars = new Line<object>();
/** Which of the two sheets that belong to no page are open: things to write down, and the search. */
/** Marks the element things are drawn in. */
export const hosts = (line: { host: HTMLElement | null }) => (node: HTMLElement) => { line.host = node; return () => { if (line.host === node) line.host = null; }; };
export const foot = $state({ adding: false, finding: false });
