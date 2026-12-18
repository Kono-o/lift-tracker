// Bounded, process-local diagnostics. Never store payloads, identifiers, URLs or tokens.
export const operations = ['read','write','autosave','finish','import','export'] as const;
type Operation = typeof operations[number];
type Sample = { elapsed: number; outcome: 'ok' | 'error' | 'timeout' | 'cancelled' };
export const budgets: Record<Operation, number> = {
	read: 1500, write: 2000, autosave: 1500, finish: 3000, import: 5000, export: 3000
};

export class Diagnostics {
	private readonly buckets = new Map<Operation, Sample[]>();
	record(op: Operation, sample: Sample) {
		const bucket = this.buckets.get(op) ?? [];
		if (bucket.length >= 100) bucket.shift();
		bucket.push(sample);
		this.buckets.set(op, bucket);
	}
	clear() { this.buckets.clear(); }
	snapshot() {
		return operations.map(op => {
			const rows = this.buckets.get(op) ?? [];
			const times = rows.filter(r => r.outcome === 'ok').map(r => r.elapsed).sort((a,b) => a-b);
			return {
				op, requests: rows.length, ok: times.length, budget: budgets[op],
				timeouts: rows.filter(r => r.outcome === 'timeout').length,
				cancelled: rows.filter(r => r.outcome === 'cancelled').length,
				failures: rows.filter(r => r.outcome === 'error').length,
				p95: times.length ? Math.round(times[Math.ceil(times.length * .95) - 1]) : null
			};
		});
	}
}
export const diagnostics = new Diagnostics();

export function boundedFetch(base: typeof fetch, timeoutMs = 15000, metrics = diagnostics): typeof fetch {
	return async (input, init) => {
		const req = input instanceof Request ? input : undefined;
		const source = init?.signal ?? req?.signal;
		const path = new URL(req?.url ?? String(input), 'http://localhost').pathname;
		const method = init?.method ?? req?.method ?? 'GET';
		const op = path.endsWith('/save_workout_progress') ? 'autosave'
			: path.endsWith('/complete_workout_session') ? 'finish'
			: path.endsWith('/import_workout_program') ? 'import'
			: path.startsWith('/api/v1/') ? 'export' : ['GET','HEAD'].includes(method) ? 'read' : 'write';
		const controller = new AbortController();
		const abort = () => controller.abort(source?.reason);
		if (source?.aborted) abort();
		else source?.addEventListener('abort', abort, { once: true });
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			controller.abort(new DOMException('Request timed out', 'TimeoutError'));
		}, timeoutMs);
		const start = performance.now();
		let outcome: Sample['outcome'] = 'error';
		try {
			const response = await base(input, { ...init, signal: controller.signal });
			outcome = response.ok ? 'ok' : 'error';
			return response;
		} finally {
			clearTimeout(timer);
			source?.removeEventListener('abort', abort);
			metrics.record(op, { elapsed: performance.now() - start,
				outcome: timedOut ? 'timeout' : source?.aborted ? 'cancelled' : outcome });
		}
	};
}
