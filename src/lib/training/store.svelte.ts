/**
 * Every log this account has, kept on the device. Charts, records and "last
 * time" then work with no signal and open without a wait.
 *
 * Recent days are refetched on every sync. Older days rarely change, so a count
 * detects additions and deletions there, and a weekly full pass catches edits
 * made on another device.
 */
import { db, type WorkoutHistory } from '$lib/db';
import { addDays, toDateStr } from '$lib/dates';

const DB_NAME = 'lift-tracker';
const STORE = 'training';
const RECENT_DAYS = 28;
const FULL_SYNC_MS = 7 * 24 * 60 * 60 * 1000;
const PAGE = 200;
type Saved = { v: 1; fullAt: number; logs: WorkoutHistory[] };

function openStore(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
		request.onblocked = () => reject(new Error('Storage is busy'));
	});
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest): Promise<T | null> {
	try {
		const database = await openStore();
		try {
			return await new Promise<T>((resolve, reject) => {
				const tx = database.transaction(STORE, mode);
				const request = action(tx.objectStore(STORE));
				tx.oncomplete = () => resolve(request.result as T);
				tx.onerror = tx.onabort = () => reject(tx.error);
			});
		} finally { database.close(); }
	} catch {
		// Private windows and full disks: memory still holds this session's copy.
		return null;
	}
}

/** Oldest first. Everything from `since` on is replaced by the fresh rows. */
export function mergeLogs(cached: WorkoutHistory[], fresh: WorkoutHistory[], since: string): WorkoutHistory[] {
	const byDate = new Map<string, WorkoutHistory>();
	for (const log of cached) if (log.workout_date < since) byDate.set(log.workout_date, log);
	for (const log of fresh) byDate.set(log.workout_date, log);
	return [...byDate.values()].sort((a, b) => a.workout_date.localeCompare(b.workout_date));
}

class TrainingLog {
	/** Oldest first, all statuses. */
	logs = $state.raw<WorkoutHistory[]>([]);
	ready = $state(false);
	syncing = $state(false);
	/** The last sync failed, so this may miss work from other devices. */
	stale = $state(false);
	private owner: string | null = null;
	private fullAt = 0;
	private inFlight: Promise<void> | null = null;
	/** Edits made while a sync is in the air must survive its older answer. */
	private touched = new Map<string, WorkoutHistory | null>();

	async open(userId: string): Promise<void> {
		if (this.owner !== userId) {
			this.reset();
			this.owner = userId;
			const saved = await run<Saved>('readonly', (store) => store.get(userId));
			if (this.owner !== userId) return;
			if (saved?.v === 1 && Array.isArray(saved.logs)) {
				this.logs = this.withTouched(saved.logs);
				this.fullAt = saved.fullAt;
				this.ready = true;
			}
		}
		await this.sync();
	}

	sync(full = false): Promise<void> {
		if (full) this.fullAt = 0;
		if (this.inFlight) return this.inFlight;
		const task: Promise<void> = this.pull().finally(() => { if (this.inFlight === task) this.inFlight = null; });
		return this.inFlight = task;
	}

	private async pull(): Promise<void> {
		const owner = this.owner;
		if (!owner) return;
		this.syncing = true;
		this.touched.clear();
		try {
			const since = addDays(toDateStr(new Date()), -RECENT_DAYS);
			let next: WorkoutHistory[] | null = null;
			if (this.fullAt && Date.now() - this.fullAt < FULL_SYNC_MS) {
				const [fresh, older] = await Promise.all([db.getTrainingLogs({ since, limit: RECENT_DAYS + 5 }), db.countLogsBefore(since)]);
				if (older === this.logs.filter((log) => log.workout_date < since).length) next = mergeLogs(this.logs, fresh, since);
			}
			if (!next) {
				const all: WorkoutHistory[] = [];
				for (let before: string | undefined; ;) {
					const page = await db.getTrainingLogs({ before, limit: PAGE });
					if (this.owner !== owner) return;
					all.push(...page);
					if (page.length < PAGE) break;
					before = page[page.length - 1].workout_date;
				}
				next = mergeLogs([], all, '');
				this.fullAt = Date.now();
			}
			if (this.owner !== owner) return;
			this.logs = this.withTouched(next);
			this.ready = true;
			this.stale = false;
			await this.save();
		} catch (error) {
			if (this.owner === owner) this.stale = true;
			console.warn('training history sync failed', error);
		} finally {
			this.syncing = false;
		}
	}

	private withTouched(logs: WorkoutHistory[]): WorkoutHistory[] {
		if (!this.touched.size) return logs;
		const kept = logs.filter((log) => !this.touched.has(log.workout_date));
		return mergeLogs(kept, [...this.touched.values()].filter((log) => log != null), '9999');
	}

	private async save() {
		const owner = this.owner;
		if (!owner) return;
		const value: Saved = { v: 1, fullAt: this.fullAt, logs: this.logs };
		await run('readwrite', (store) => store.put(value, owner));
	}

	/** Reflect a finish, correction or deletion at once. */
	put(date: string, log: WorkoutHistory | null) {
		if (!this.owner) return;
		this.touched.set(date, log);
		this.logs = this.withTouched(this.logs);
		void this.save();
	}

	/** Leave the account. The device copy goes too, so the next user cannot read it. */
	async forget() {
		const owner = this.owner;
		this.reset();
		if (owner) await run('readwrite', (store) => store.delete(owner));
	}

	private reset() {
		this.owner = null;
		this.inFlight = null;
		this.logs = [];
		this.ready = false;
		this.stale = false;
		this.fullAt = 0;
		this.touched.clear();
	}
}

export const training = new TrainingLog();
