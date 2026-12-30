/** Where someone is in the app, kept in the address after the hash so a reload, a link and the back button all work. */
import { tick } from 'svelte';

const read = () => (typeof location === 'undefined' ? '' : location.hash.replace(/^#\/?/, '')).split('/').map((part) => { try { return decodeURIComponent(part); } catch { return part; } }).filter(Boolean);
const HOME = ['today'];

class Nav {
	path = $state.raw<string[]>(read().length ? read() : HOME);
	/** Addresses visited in this run, to tell going back from going on. */
	private trail: string[] = [];
	private scroll = new Map<string, number>();
	/** Asked before leaving, so an editor can finish saving. Return false to stay. */
	guard: (() => boolean | Promise<boolean>) | null = null;

	get tab() { return ['today', 'plan', 'progress', 'you'].includes(this.path[0]) ? this.path[0] : 'today'; }
	is(...parts: string[]) { return parts.every((part, i) => this.path[i] === part); }

	start() {
		this.trail = [location.hash];
		/** An address set back after someone chose to stay. */
		let restoring = false, asking = false;
		const changed = async () => {
			if (restoring) { restoring = false; return; }
			// The question is still open. Its answer decides about wherever the address is by then.
			if (asking) return;
			if (this.guard && location.hash !== this.trail.at(-1)) {
				asking = true;
				const go = await this.guard();
				asking = false;
				if (!go) {
					const stay = this.trail.at(-1) ?? '#/today';
					if (location.hash !== stay) { restoring = true; if (this.trail.at(-2) === location.hash) history.forward(); else history.back(); }
					return;
				}
			}
			const next = location.hash, back = this.trail.at(-2) === next;
			this.scroll.set(this.trail.at(-1) ?? '', scrollY);
			if (back) this.trail.pop(); else if (this.trail.at(-1) !== next) this.trail.push(next);
			this.path = read().length ? read() : HOME;
			void tick().then(() => scrollTo(0, back ? this.scroll.get(next) ?? 0 : 0));
		};
		addEventListener('hashchange', changed);
		return () => removeEventListener('hashchange', changed);
	}
	go(path: string) { location.hash = '#/' + path; }
	/** Swap the address without adding a step to go back to. */
	replace(path: string) { this.trail.pop(); location.replace('#/' + path); }
	/** The arrow on a page. Without a step to go back to it leads to the page above. */
	back(parent = 'today') { if (this.trail.length > 1) history.back(); else this.replace(parent); }
	get atRoot() { return this.path.length < 2; }
}
export const nav = new Nav();
/** Address of a page, with every part made safe. */
export const to = (...parts: (string | number)[]) => '#/' + parts.map((part) => encodeURIComponent(String(part))).join('/');
