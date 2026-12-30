/** Requests, errors and output formats for /api/v2. */
import { dataClient } from '$lib/server/data';
import { addDays, parseDateStr } from '$lib/dates';
import type { LoadUnits } from '$lib/units';

export class ApiError extends Error {
	constructor(public status: number, public code: string, message: string, public hint?: string, public param?: string, public retryAfter?: number) { super(message); }
}
export const invalid = (message: string, param?: string, hint?: string) => new ApiError(422, 'invalid_request', message, hint, param);
export const missing = (what: string, hint?: string) => new ApiError(404, 'not_found', what, hint);

/** Never let the server's time zone or Date.parse rollover change a measurement. */
export function timestamp(value: unknown, param: string): number {
	const iso = typeof value === 'string' ? value.trim() : '';
	const explicit = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso);
	const time = explicit && parseDateStr(iso.slice(0, 10)) ? Date.parse(iso) : NaN;
	if (!Number.isFinite(time)) throw invalid(`${param} is not a time`, param, 'Use a timestamp with a time zone such as 2026-12-01T07:00:00Z.');
	return time;
}

export type KeyInfo = { id: string; name: string; can_write: boolean; time_zone: string; expires_at: string | null; remaining: number };
export type Caller = (action: string, args: Record<string, unknown>) => Promise<{ data: any; key: KeyInfo | null }>;

const SLUGS: Record<number, string> = { 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 409: 'conflict', 422: 'invalid_request', 429: 'rate_limited' };
const HINTS: Record<string, string> = {
	missing_key: 'Create a key in the app under Settings, API access. Send it as "Authorization: Bearer lt_…".',
	invalid_key: 'Create a new key in the app under Settings, API access.', expired_key: 'Create a new key in the app under Settings, API access.',
	read_only_key: 'Create a key with write access to change data.',
	workout_exists: 'Add ?on_conflict=append to add to it, ?on_conflict=replace to overwrite it, or "another": true to log one more on the same day.',
	day_taken: 'Pick another day, or delete what is there first.', not_owned: 'Copy it in the app to get your own version.',
	workout_in_progress: 'Finish or cancel it in the app first.', workout_changed: 'Send the request again.', rate_limited: 'Wait for the time in Retry-After. Lists return up to 500 rows per call.'
};

const NOT_READY = () => new ApiError(503, 'not_ready', 'This server’s database has not been updated for this yet', 'Apply the latest Supabase migration.');
/** Translate what the database said into something the caller can act on. */
export function fromDatabase(error: { code?: string; message?: string; hint?: string | null; details?: string | null }): ApiError {
	const status = Number(/^PT(\d{3})$/.exec(error.code ?? '')?.[1]);
	if (status) {
		// The site was updated before its database. That is not the caller's mistake.
		if (status === 404 && error.message === 'Unknown action') return NOT_READY();
		const code = error.hint || SLUGS[status] || 'error';
		return new ApiError(status, code, error.message ?? 'Request refused', HINTS[code], undefined, status === 429 ? Number(error.details) || 60 : undefined);
	}
	if (/^PGRST30/.test(error.code ?? '')) return new ApiError(401, 'invalid_key', 'The access token is invalid or expired', HINTS.missing_key);
	if (error.code === 'PGRST202') return NOT_READY();
	if (error.code === 'P0001') return invalid(error.message ?? 'The request was refused');
	if (/^(22|23|54)/.test(error.code ?? '')) return invalid('A value has the wrong format or is out of range');
	return new ApiError(503, 'unavailable', 'Your data is temporarily unavailable', 'Try again in a few seconds.', undefined, 5);
}

/** A key from any place a tool might be able to put one. */
export function readCredential(request: Request, url: URL): { key: string | null; token: string | null; inUrl: boolean } {
	const header = request.headers.get('authorization')?.trim() ?? '';
	let value = request.headers.get('x-api-key')?.trim() || /^(?:Bearer\s+)?(\S+)$/i.exec(header)?.[1] || '';
	const basic = /^Basic\s+(\S+)$/i.exec(header)?.[1];
	if (basic) {
		let pair: string[] = [];
		try { pair = atob(basic).split(':'); } catch { /* not base64, so not a key either */ }
		value = pair.find((part) => part.startsWith('lt_')) ?? '';
	}
	const inUrl = !value && url.searchParams.has('key');
	if (inUrl) value = url.searchParams.get('key')!.trim();
	return value.startsWith('lt_') ? { key: value, token: null, inUrl } : { key: null, token: inUrl ? null : value || null, inUrl };
}

export function databaseCaller(request: Request, url: URL): Caller {
	const { key, token, inUrl } = readCredential(request, url);
	const client = dataClient(token ?? undefined);
	const ask = async (action: string, args: Record<string, unknown>) => {
		const { data, error } = await client.rpc('api', { p_action: action, p_args: args, p_key: key }).abortSignal(request.signal);
		if (error) throw fromDatabase(error);
		// URLs end up in logs, spreadsheets and chat history. A key there must not be able to change anything.
		if (inUrl && data.key?.can_write) throw new ApiError(403, 'write_key_in_url', 'A key with write access cannot be used in a URL', 'Create a read-only key for links and spreadsheets, or send this one in a header.');
		return data;
	};
	// A request that could change something must have its key checked before it runs, not after.
	let checked = !inUrl || ['GET', 'HEAD'].includes(request.method);
	return async (action, args) => {
		if (!key && !token) throw new ApiError(401, 'missing_key', 'Send an API key', HINTS.missing_key);
		if (!checked) { await ask('account', {}); checked = true; }
		return ask(action, args);
	};
}

export type Format = 'json' | 'csv' | 'ndjson';
export type Params = Record<string, string>;

export class Context {
	units: LoadUnits;
	key: KeyInfo | null = null;
	private zone: string | null;
	private accountData: any = null;
	/** Set by list handlers so a client can follow it without building a URL. */
	next: string | null = null;
	meta: Record<string, unknown> = {};
	constructor(public url: URL, public params: Params, public query: Record<string, string>, public body: any, public format: Format,
		private readonly caller: Caller, private readonly now: () => Date = () => new Date(), public idempotencyKey: string | null = null) {
		this.units = (query.units ?? 'kg') as LoadUnits;
		this.zone = query.tz ?? null;
		if (this.zone) checkZone(this.zone);
	}
	async call(action: string, args: Record<string, unknown> = {}): Promise<any> {
		const { data, key } = await this.caller(action, args);
		if (key) this.key = key;
		return data;
	}
	clock(): number { return this.now().getTime(); }
	forgetAccount() { this.accountData = null; }
	async account(): Promise<any> { return this.accountData ??= await this.call('account'); }
	async timeZone(): Promise<string> {
		if (this.zone) return this.zone;
		if (!this.key) await this.account();
		return this.key?.time_zone ?? 'UTC';
	}
	/** The caller's calendar day, not the server's. */
	async today(): Promise<string> { return dayIn(await this.timeZone(), this.now()); }
	/** The caller's calendar day of a time. */
	async dayOf(): Promise<(time: string) => string> { const format = calendar(await this.timeZone()); return (time) => format(new Date(time)); }
	/** Minutes after the caller's midnight, of a time or of right now. */
	async minuteOf(): Promise<(time: string | number) => number> {
		const clock = new Intl.DateTimeFormat('en-GB', { timeZone: await this.timeZone(), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
		return (time) => { const p = Object.fromEntries(clock.formatToParts(new Date(time)).map((part) => [part.type, part.value])); return Number(p.hour) * 60 + Number(p.minute); };
	}
	/** A workout is named by its day, and from the second one of a day on by day and number: 2026-12-29.2, today.2. */
	async session(value: string, param = 'date'): Promise<{ date: string; session: number | null }> {
		const [, day, n] = /^(.+)\.([1-9])$/.exec(value.trim()) ?? [];
		return n ? { date: await this.date(day, param), session: Number(n) } : { date: await this.date(value, param), session: null };
	}
	async date(value: string, param: string): Promise<string> {
		const text = value.trim().toLowerCase();
		if (parseDateStr(text)) return text;
		if (text === 'today' || text === 'now') return this.today();
		if (text === 'yesterday') return addDays(await this.today(), -1);
		if (text === 'tomorrow') return addDays(await this.today(), 1);
		const relative = /^([+-]?)(\d{1,4})([dwmy])$/.exec(text);
		if (relative) {
			const amount = Number(relative[2]) * (relative[1] === '+' ? 1 : -1);
			const today = await this.today();
			if (relative[3] === 'd' || relative[3] === 'w') return addDays(today, amount * (relative[3] === 'w' ? 7 : 1));
			return addMonths(today, amount * (relative[3] === 'y' ? 12 : 1));
		}
		// A full timestamp means the day it was in the caller's time zone.
		if (/^\d{4}-\d{2}-\d{2}t/.test(text) && parseDateStr(text.slice(0, 10)) && !Number.isNaN(Date.parse(value))) {
			return /z$|[+-]\d{2}:?\d{2}$/.test(text) ? dayIn(await this.timeZone(), new Date(value)) : text.slice(0, 10);
		}
		throw invalid(`${param} is not a date`, param, 'Use YYYY-MM-DD, today, yesterday, or a span such as -30d, -12w, -6m or -1y.');
	}
	async range(fallbackFrom?: string): Promise<{ from?: string; to?: string }> {
		const from = this.query.from ? await this.date(this.query.from, 'from') : fallbackFrom ? await this.date(fallbackFrom, 'from') : undefined;
		const to = this.query.to ? await this.date(this.query.to, 'to') : undefined;
		if (from && to && from > to) throw invalid('from is after to', 'from');
		return { ...(from ? { from } : {}), ...(to ? { to } : {}) };
	}
	/**
	 * One page as JSON, everything as CSV or NDJSON. `after` is the last row's sort value,
	 * so rows added while paging are never skipped or repeated.
	 */
	async list(action: string, args: Record<string, unknown>, cursor: (row: any) => string): Promise<any[]> {
		const everything = this.format !== 'json' || this.query.limit === 'all';
		const ascending = this.query.order === 'asc';
		let after = this.query.after;
		const size = everything ? 500 : Number(this.query.limit ?? 50);
		const out: any[] = [];
		const timed = action === 'readings' || action === 'activity_sessions';
		for (;;) {
			// Split only once. Activity IDs can contain punctuation, including '~'.
			const split = timed && after ? after.indexOf('~') : -1;
			const position = split < 0 ? { after } : { after: after.slice(0, split), after_id: after.slice(split + 1) };
			const rows: any[] = await this.call(action, { ...args, ascending, limit: size + 1, ...(after ? position : {}) });
			out.push(...rows.slice(0, size));
			if (rows.length <= size) return out;
			const last = rows[size - 1];
			const nextPosition = cursor(last) + (timed ? '~' + last.id : '');
			if (!nextPosition || nextPosition === after) throw new ApiError(503, 'invalid_page', 'The database did not advance to the next page');
			after = nextPosition;
			if (!everything) {
				const next = new URL(this.url);
				next.searchParams.delete('key');
				next.searchParams.set('after', after);
				this.next = next.toString();
				return out;
			}
		}
	}
}

export function checkZone(zone: string) {
	try { new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { throw invalid(`Unknown time zone "${zone}"`, 'tz', 'Use a name such as Europe/Berlin or America/New_York.'); }
}
function calendar(zone: string) {
	const formatter = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
	return (at: Date) => {
		const parts = Object.fromEntries(formatter.formatToParts(at).map((p) => [p.type, p.value]));
		return `${parts.year}-${parts.month}-${parts.day}`;
	};
}
export function dayIn(zone: string, at: Date): string { return calendar(zone)(at); }
// First instant of the requested local day. In a midnight gap the first
// clock reading can be 01:00. A skipped date gets an empty half-open range.
export function dayStart(zone: string, date: string): string {
	const utc = Date.parse(date + 'T00:00:00Z');
	if (!Number.isFinite(utc)) throw invalid('Invalid calendar date', 'date');
	const formatter = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23',
		year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
	const wall = (at: number) => {
		const p = Object.fromEntries(formatter.formatToParts(at).map(part => [part.type, part.value]));
		return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
	};
	const guess = utc - (wall(utc) - utc);
	if (wall(guess) === utc && wall(guess - 1) < utc) return new Date(guess).toISOString();
	let low = utc - 86400000, high = utc + 86400000;
	while (high - low > 1) {
		const mid = low + Math.floor((high - low) / 2);
		if (wall(mid) < utc) low = mid;
		else high = mid;
	}
	return new Date(high).toISOString();
}
export function addMonths(date: string, months: number): string {
	const [y, m, d] = date.split('-').map(Number);
	const target = new Date(Date.UTC(y, m - 1 + months, 1));
	const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
	return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}

const cell = (value: unknown) => {
	let text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
	// A leading = + - @ would run as a formula in a spreadsheet.
	if (typeof value === 'string' && /^\s*[=+\-@]|^[\t\r\n]/.test(text)) text = `'${text}`;
	return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
/** Nested objects become dotted columns and lists of words become one cell. */
export function flatten(row: Record<string, any>, prefix = ''): Record<string, unknown> {
	const out: Record<string, unknown> = Object.create(null);
	for (const [key, value] of Object.entries(row)) {
		if (Array.isArray(value)) out[prefix + key] = value.every((item) => typeof item !== 'object') ? value.join('; ') : value;
		else if (value && typeof value === 'object') Object.assign(out, flatten(value, prefix + key + '.'));
		else out[prefix + key] = value;
	}
	return out;
}
export function toCsv(rows: Record<string, any>[], columns: string[] = []): string {
	const flat = rows.map((row) => flatten(row));
	const fields = new Set(columns);
	for (const row of flat) for (const key of Object.keys(row)) fields.add(key);
	const names = [...fields];
	return [names, ...flat.map((row) => names.map((name) => row[name]))].map((line) => line.map(cell).join(',')).join('\r\n') + '\r\n';
}
