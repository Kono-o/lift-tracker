// A cancelled draft can have an autosave in flight. Keep the operation until its
// owner receives an acknowledgement, including across an offline app restart.
type Cancel = (day: string, start: number) => Promise<void>;
export class DraftCancellations {
	private pending = new Map<string, number>();
	private inFlight: Promise<void> | null = null;
	private readonly key: string;
	constructor(owner: string, private send: Cancel, private isCurrent: () => boolean) {
		this.key = 'lift:cancel:1:' + owner;
		try {
			for (const [date,start] of JSON.parse(localStorage.getItem(this.key) ?? '[]')) {
				if (/^\d{4}-\d\d-\d\d$/.test(date) && Number.isSafeInteger(start) && start > 0)
					this.pending.set(date + '/' + start, start);
			}
		} catch { /* Storage may be unavailable. Keep this session's queue in memory. */ }
	}
	has(day: string, start: number) { return this.pending.has(day + '/' + start); }
	private persist() {
		try {
			if (!this.pending.size) localStorage.removeItem(this.key);
			else localStorage.setItem(this.key, JSON.stringify(Array.from(this.pending, ([k,v])=>[k.slice(0,10),v])));
		} catch { /* Keep pending requests in memory. */ }
	}
	cancel(day: string, start: number) {
		this.pending.set(day + '/' + start,start);
		this.persist();
		return this.flush();
	}
	flush() {
		if (this.inFlight) return this.inFlight;
		if (!this.pending.size) return Promise.resolve();
		this.inFlight = this.drain().finally(()=>{this.inFlight = null;});
		return this.inFlight;
	}
	private async drain() {
		for (const [key,start] of this.pending) {
			if (!this.isCurrent()) return;
			await this.send(key.slice(0,10),start);
			if (!this.isCurrent()) return;
			this.pending.delete(key);
			this.persist();
		}
	}
}
