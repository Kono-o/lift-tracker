/**
 * Gyms, backups and cycles that wait. Kept in a private record of the account and on this device, so a
 * workout in a basement knows them too. The newest version wins when two devices changed it.
 */
import { loadState, saveState } from '$lib/coach/data';
import type { Exercise } from '$lib/db';
import { variationOf, identityOf, type ExerciseRef, type Variation } from './library';
import { MAX_PLACES, readPlace, type Place } from './places';
import { readWaiting, type Waiting } from './waiting';

const MAX_BACKUPS = 300;
/** `id:` and an own exercise, or a catalog key. */
type Backup = string;
export type Kit = { at: number; places: Place[]; place: string | null; backups: Record<string, Backup>; waiting: Record<string, Waiting> };
const EMPTY: Kit = { at: 0, places: [], place: null, backups: {}, waiting: {} };
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
export function readKit(raw: unknown): Kit {
	const row = record(raw), places = (Array.isArray(row.places) ? row.places : []).map(readPlace).filter((p): p is Place => !!p).slice(0, MAX_PLACES);
	return {
		at: typeof row.at === 'number' && Number.isFinite(row.at) ? row.at : 0, places, place: places.find((p) => p.id === row.place)?.id ?? null,
		backups: Object.fromEntries(Object.entries(record(row.backups)).filter((e): e is [string, string] => typeof e[1] === 'string' && !!e[1] && e[0].length <= 250 && e[1].length <= 250).slice(-MAX_BACKUPS)),
		waiting: Object.fromEntries(Object.entries(record(row.waiting)).flatMap(([id, value]) => { const w = readWaiting(value); return w ? [[id, w]] : []; }).slice(-50))
	};
}

class KitStore {
	private owner: string | null = null;
	private online = false;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private synced = 0;
	private held = $state.raw<Kit>(EMPTY);
	get places() { return this.held.places; }
	get place() { return this.held.places.find((p) => p.id === this.held.place) ?? null; }
	get waiting() { return this.held.waiting; }
	get changedAt() { return this.held.at; }

	/** What this device knows is there at once; the account's version follows. `server` is off when it has nowhere to keep it. */
	open(userId: string, server: boolean) {
		if (this.owner !== userId) { clearTimeout(this.timer); this.owner = userId; this.synced = 0; try { this.held = readKit(JSON.parse(localStorage.getItem('lift:kit:' + userId) ?? 'null')); } catch { this.held = EMPTY; } }
		this.online = server;
		if (server) void this.pull();
	}
	private async pull() {
		const owner = this.owner;
		if (!owner) return;
		try {
			const theirs = readKit(await loadState(owner, 'kit'));
			if (owner !== this.owner) return;
			if (theirs.at > this.held.at) { this.held = theirs; this.synced = theirs.at; this.keep(); }
			else if (theirs.at < this.held.at) await this.push();
			else this.synced = theirs.at;
		} catch { /* Read again with the next sync. */ }
	}
	private async push() {
		const { owner, held } = this;
		if (!owner || !this.online || held.at === this.synced) return;
		try { await saveState(owner, 'kit', held); if (owner === this.owner) this.synced = Math.max(this.synced, held.at); } catch { /* Sent with the next sync. */ }
	}
	private keep() { try { if (this.owner) localStorage.setItem('lift:kit:' + this.owner, JSON.stringify(this.held)); } catch { /* The account still has it. */ } }
	private put(change: Partial<Kit>) {
		if (!this.owner) return;
		// A clock set back must not make this change look older than the last one.
		this.held = { ...this.held, ...change, at: Math.max(Date.now(), this.held.at + 1) };
		this.keep();
		clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.push(), 500);
	}

	savePlace(place: Place) { const clean = readPlace(place); if (!clean) return; const known = this.held.places.some((p) => p.id === clean.id); if (!known && this.held.places.length >= MAX_PLACES) return; this.put({ places: known ? this.held.places.map((p) => p.id === clean.id ? clean : p) : [...this.held.places, clean], ...(known ? {} : { place: clean.id }) }); }
	dropPlace(id: string) { const places = this.held.places.filter((p) => p.id !== id); this.put({ places, place: this.held.place === id ? null : this.held.place }); }
	goTo(id: string | null) { if (id !== this.held.place) this.put({ place: id }); }
	/** The weights a machine has in the gym someone is in. An empty list forgets them. */
	setStack(lift: ExerciseRef, list: number[]) { const { place } = this; if (!place) return; const { [identityOf(lift)]: _, ...stacks } = place.stacks; this.savePlace({ ...place, stacks: list.length > 1 ? { ...stacks, [identityOf(lift)]: list } : stacks }); }

	/** What to do when this lift's equipment is taken: an own exercise, or one from the catalog. */
	backupFor(lift: ExerciseRef, library: Exercise[]): Exercise | Variation | null {
		const held = this.held.backups[identityOf(lift)];
		if (!held) return null;
		return held.startsWith('id:') ? library.find((ex) => ex.id === held.slice(3)) ?? null : variationOf({ name: '', catalog_key: held });
	}
	setBackup(lift: ExerciseRef, to: Exercise | Variation | null) {
		const key = identityOf(lift), { [key]: _, ...others } = this.held.backups;
		this.put({ backups: to ? Object.fromEntries([...Object.entries(others), [key, 'exercise_type' in to ? `id:${to.id}` : to.key]].slice(-MAX_BACKUPS)) : others });
	}
	setWaiting(routineId: string, value: Waiting | null) { const { [routineId]: _, ...others } = this.held.waiting; this.put({ waiting: value ? { ...others, [routineId]: value } : others }); }
	/** The account was deleted or left. `erase` also clears this device. */
	forget(erase = false) { clearTimeout(this.timer); if (erase && this.owner) try { localStorage.removeItem('lift:kit:' + this.owner); } catch { /* Nothing was kept. */ } this.owner = null; this.synced = 0; this.held = EMPTY; }
}
export const kit = new KitStore();
