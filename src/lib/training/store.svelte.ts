import { snapshot } from '$lib/offline/storage';
import { pendingFinishes, pendingLog } from '$lib/workout/outbox';
import { db, type WorkoutHistory } from '$lib/db';
import { addDays, toDateStr } from '$lib/dates';
import { logKey } from './analytics';
import { unpackLogs, type PackedLog } from './packed';

const RECENT_DAYS = 28;
const FULL_SYNC_MS = 6 * 60 * 60 * 1000;
const PAGE = 200;
const PACKED_PAGE = 500;

/** Oldest first. Everything from `since` on is replaced by the fresh rows. */
export function mergeLogs(cached: WorkoutHistory[], fresh: WorkoutHistory[], since: string): WorkoutHistory[] {
	const byKey = new Map<string, WorkoutHistory>();
	for (const log of cached) if (log.workout_date < since) byKey.set(logKey(log), log);
	for (const log of fresh) byKey.set(logKey(log), log);
	return [...byKey].sort(([a], [b]) => a.localeCompare(b)).map(([, log]) => log);
}

class TrainingLog {
	/** Oldest first, all statuses. A day can have several. */
	logs = $state.raw<WorkoutHistory[]>([]);
	ready = $state(false);
	syncing = $state(false);
	/** The last sync failed, so this may miss work from other devices. */
	stale = $state(false);
	/** Everything the server has is here. */
	get fresh() { return this.ready && !this.stale; }
	private owner: string | null = null;
	private fullAt = 0;
	/** The database's own clock at the last compact answer. */
	private since: string | null = null;
	private inFlight: Promise<void> | null = null;
	/** Edits made while a sync is in the air must survive its older answer. */
	private touched = new Map<string, WorkoutHistory | null>();

	async open(userId: string): Promise<void> {
		if (this.owner !== userId) {
			this.reset();
			this.owner = userId;
			void snapshot.load<WorkoutHistory[]>('history:' + userId).then(rows => {
				if (this.owner !== userId || this.ready || !Array.isArray(rows)) return;
				this.logs = this.withTouched(mergeLogs(rows, pendingFinishes(userId).map(pendingLog), '9999'));
				this.ready = this.stale = true;
			});
		}
		await this.sync();
	}

	sync(full = false): Promise<void> {
		if (full) { this.fullAt = 0; this.since = null; }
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
			const since = addDays(toDateStr(new Date()), -RECENT_DAYS), packed = await db.getPackedLogs(this.since ? { since: this.since } : { limit: PACKED_PAGE });
			if (this.owner !== owner) return;
			let next: WorkoutHistory[] | null = packed && await this.unpack(packed);
			if (this.owner !== owner) return;
			if (!next && this.fullAt && Date.now() - this.fullAt < FULL_SYNC_MS) {
				const [fresh, older] = await Promise.all([db.getTrainingLogs({ since, limit: (RECENT_DAYS + 5) * 9 }), db.countLogsBefore(since)]);
				if (older === this.logs.filter((log) => log.workout_date < since).length) next = mergeLogs(this.logs, fresh, since);
			}
			if (!next) {
				const all: WorkoutHistory[] = [];
				for (let before: string | undefined; ;) {
					const page = await db.getTrainingLogs({ before, limit: PAGE });
					if (this.owner !== owner) return;
					all.push(...page);
					if (page.length < PAGE) break;
					before = logKey(page[page.length - 1]);
				}
				next = mergeLogs([], all, '');
				this.fullAt = Date.now();
			}
			if (this.owner !== owner) return;
			if (!packed || packed.rows.length || !this.ready || this.stale || this.touched.size || next.length !== this.logs.length)
				void snapshot.save('history:' + owner, next);
			const queued = pendingFinishes(owner).filter(item => !item.refused);
			this.logs = this.withTouched(queued.length ? mergeLogs(next, queued.map(pendingLog), '9999') : next);
			this.ready = true;
			this.stale = false;
		} catch (error) {
			if (this.owner === owner) this.stale = true;
			console.warn('training history sync failed', error);
		} finally {
			if (owner === this.owner) this.syncing = false;
		}
	}

	/** Everything known, brought up to date with a compact answer. */
	private async unpack(first: PackedLog): Promise<WorkoutHistory[]> {
		const owner = this.owner;
		if (this.since) {
			const next = mergeLogs(this.logs, unpackLogs(first), '9999');
			if (next.length === first.count && first.rows.length < PACKED_PAGE) { this.since = first.at; return next; }
			// Something was deleted elsewhere, or a lot changed.
			first = (await db.getPackedLogs({ limit: PACKED_PAGE }))!;
		}
		const all = unpackLogs(first);
		for (let page = first; page.rows.length === PACKED_PAGE && this.owner === owner;) {
			page = (await db.getPackedLogs({ before: logKey(all[all.length - 1]), limit: PACKED_PAGE }))!;
			all.push(...unpackLogs(page));
		}
		if (this.owner === owner) this.since = first.at;
		return mergeLogs([], all, '');
	}

	private withTouched(logs: WorkoutHistory[]): WorkoutHistory[] {
		if (!this.touched.size) return logs;
		const kept = logs.filter((log) => !this.touched.has(logKey(log)));
		return mergeLogs(kept, [...this.touched.values()].filter((log) => log != null), '9999');
	}

	/** Reflect a finish, correction or deletion at once. `key` is a day, or a day and session such as `2026-12-29.2`. */
	put(key: string, log: WorkoutHistory | null) {
		if (!this.owner) return;
		this.touched.set(key, log);
		this.logs = this.withTouched(this.logs);
	}

	/** Leave the account. */
	forget() { this.reset(); }

	private reset() {
		this.owner = null;
		this.syncing = false;
		this.fullAt = 0;
		this.since = null;
		this.inFlight = null;
		this.touched.clear();
		this.logs = [];
		this.ready = false;
		this.stale = false;
	}
}

export const training = new TrainingLog();
