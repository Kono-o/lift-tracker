/** Finds the route, checks the request, formats the answer. */
import { ApiError, Context, databaseCaller, invalid, missing, toCsv, type Caller, type Format } from './core';
import { closest } from './input';
import { limitOf, ROUTES, type Param, type Route } from './routes';
import { openapi } from './openapi';
import { answerMcp } from './mcp';

export const BASE = '/api/v2';
const CORS = {
	'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-API-Key, Idempotency-Key, If-None-Match, Mcp-Protocol-Version, Mcp-Session-Id',
	'Access-Control-Expose-Headers': 'ETag, Retry-After, X-RateLimit-Remaining, Link', 'Access-Control-Max-Age': '86400'
};
const LIMIT_BODY = 1024 * 1024;
const COMMON: Param[] = [
	{ name: 'units', about: 'Unit for weights, both ways', enum: ['kg', 'lb'], default: 'kg' },
	{ name: 'tz', about: 'Time zone for today and other relative dates. Defaults to the one your key was made in', example: 'Europe/Berlin' }
];
const FORMAT: Param = { name: 'format', about: 'Also works as a suffix: /workouts.csv', enum: ['json', 'csv', 'ndjson'], default: 'json' };
const PAGING: Param[] = [
	{ name: 'limit', about: '1 to 500, or all', default: '50' }, { name: 'order', about: 'desc is newest first', enum: ['desc', 'asc'], default: 'desc' }, { name: 'after', about: 'Continue after this value. The next link already has it' }
];
export const paramsOf = (route: Route): Param[] => [...(route.query ?? []), ...(route.paged ? PAGING : []), ...(route.csv ? [FORMAT] : []), ...COMMON];

export function match(method: string, segments: string[]): { route: Route; params: Record<string, string> } {
	const allowed = new Set<string>();
	for (const route of ROUTES) {
		const parts = route.path.slice(1).split('/');
		if (parts.length !== segments.length || !parts.every((part, i) => part.startsWith('{') ? segments[i] : part === segments[i])) continue;
		if (route.method === method) return { route, params: Object.fromEntries(parts.flatMap((part, i) => part.startsWith('{') ? [[part.slice(1, -1), segments[i]]] : [])) };
		allowed.add(route.method);
	}
	if (allowed.size) throw new ApiError(405, 'method_not_allowed', `${method} is not available here`, `Use ${[...allowed].join(', ')}.`);
	const known = [...new Set(ROUTES.map((route) => route.path.split('/')[1]))];
	const meant = closest(segments[0], known);
	throw missing(`There is nothing at /${segments.join('/')}`, `${meant && meant !== segments[0] ? `Did you mean /${meant}? ` : ''}Try ${known.map((name) => '/' + name).join(', ')}.`);
}

/** Unknown parameters are refused, because a misspelled filter would silently return everything. */
export function readQuery(route: Route, url: URL): Record<string, string> {
	const params = paramsOf(route);
	const out: Record<string, string> = {};
	for (const key of new Set(url.searchParams.keys())) {
		if (key === 'key') continue;
		const param = params.find((item) => item.name === key);
		if (!param) {
			const meant = closest(key, params.map((item) => item.name));
			throw new ApiError(400, 'unknown_parameter', `Unknown parameter "${key}"`, `${meant ? `Did you mean ${meant}? ` : ''}Available: ${params.map((item) => item.name).join(', ')}.`, key);
		}
		const values = url.searchParams.getAll(key);
		if (values.length > 1) throw new ApiError(400, 'duplicate_parameter', `"${key}" was sent more than once`, undefined, key);
		// A plus sign arrives as a space unless it was encoded, and +4w is a natural thing to type.
		const value = values[0].replace(/^ (?=\d)/, '+').trim();
		if (!value) continue;
		if (param.enum && !param.enum.includes(value)) throw new ApiError(400, 'invalid_parameter', `"${value}" is not a valid ${key}`, `Use ${param.enum.join(', ')}.`, key);
		out[key] = value;
	}
	if (route.paged && out.limit !== undefined && out.limit !== 'all') limitOf(out.limit);
	return out;
}

async function readBody(request: Request): Promise<unknown> {
	const raw = await request.text();
	if (raw.length > LIMIT_BODY) throw new ApiError(413, 'too_large', 'The body can be at most 1 MB');
	if (!raw.trim()) throw invalid('This request needs a JSON body');
	try { return JSON.parse(raw); } catch { throw new ApiError(400, 'invalid_json', 'The body is not valid JSON'); }
}

export type Options = { caller?: Caller; now?: () => Date };
/** Runs one endpoint without HTTP. Shared with the MCP tools. */
export async function execute(route: Route, ctx: Context): Promise<{ data: unknown; units: string; next?: string | null } & Record<string, unknown>> {
	const data = await route.run(ctx);
	return { data, ...(Array.isArray(data) && (route.paged || route.name === 'list_events') ? { next: ctx.next } : {}), units: ctx.units, ...ctx.meta };
}

export async function handle(request: Request, url: URL, options: Options = {}): Promise<Response> {
	const started = performance.now();
	const headers = new Headers({ ...CORS, 'Cache-Control': 'private, no-cache', Vary: 'Authorization, X-API-Key, Accept', 'X-Content-Type-Options': 'nosniff' });
	let ctx: Context | undefined;
	try {
		if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
		let segments: string[];
		try { segments = url.pathname.slice(BASE.length).split('/').filter(Boolean).map(decodeURIComponent); } catch { throw invalid('The address is not encoded correctly'); }
		const last = segments.length - 1;
		if (!segments.length || segments[0] === 'openapi.json') {
			if (!['GET', 'HEAD'].includes(request.method)) throw new ApiError(405, 'method_not_allowed', 'Use GET here');
			headers.set('Cache-Control', 'public, max-age=300');
			return send(request, headers, JSON.stringify(segments.length ? openapi(url.origin + BASE) : index(url.origin)), 'application/json');
		}
		const caller = options.caller ?? databaseCaller(request, url);
		if (segments[0] === 'mcp' && segments.length === 1) return await answerMcp(request, url, caller, headers, options.now);

		let format: Format | undefined;
		const suffix = /^(.+)\.(csv|json|ndjson)$/.exec(segments[last]);
		if (suffix) { segments[last] = suffix[1]; format = suffix[2] as Format; }
		const { route, params } = match(request.method === 'HEAD' ? 'GET' : request.method, segments);
		const query = readQuery(route, url);
		const accept = request.headers.get('accept') ?? '';
		format ??= (query.format as Format | undefined) ?? (route.csv && /text\/csv/.test(accept) ? 'csv' : route.csv && /ndjson/.test(accept) ? 'ndjson' : 'json');
		if (format !== 'json' && !route.csv) throw new ApiError(406, 'format_not_available', `${route.path} is only available as JSON`);
		if (query.format && format !== query.format && suffix) throw new ApiError(400, 'invalid_parameter', 'The suffix and format disagree', undefined, 'format');
		const body = route.body ? await readBody(request) : undefined;
		const idempotency = request.headers.get('idempotency-key');
		if (idempotency && idempotency.length > 200) throw invalid('Idempotency-Key can have at most 200 characters');
		ctx = new Context(url, params, query, body, format, caller, options.now, idempotency);

		let text: string;
		let type = 'application/json';
		if (format === 'csv') {
			const { rows, columns } = route.rows ? await route.rows(ctx) : { rows: [await route.run(ctx)].flat() as Record<string, unknown>[], columns: undefined };
			text = toCsv(rows, columns);
			type = 'text/csv';
			headers.set('Content-Disposition', `inline; filename="lift-tracker-${segments[0]}.csv"`);
		} else if (format === 'ndjson') {
			text = ([await route.run(ctx)].flat() as unknown[]).map((row) => JSON.stringify(row) + '\n').join('');
			type = 'application/x-ndjson';
		} else {
			const result = await execute(route, ctx);
			if (result.data instanceof Response) {
				text = await result.data.text();
				type = result.data.headers.get('content-type')!.split(';')[0];
			} else text = JSON.stringify(route.name === 'export_all' ? result.data : result);
			if (ctx.next) headers.set('Link', `<${ctx.next}>; rel="next"`);
		}
		if (ctx.key) headers.set('X-RateLimit-Remaining', String(ctx.key.remaining));
		headers.set('Server-Timing', `total;dur=${Math.round(performance.now() - started)}`);
		return send(request, headers, text, type, route.status ?? 200);
	} catch (cause) {
		if (request.signal.aborted) return new Response(null, { status: 499, headers });
		const error = cause instanceof ApiError ? cause : new ApiError(503, 'unavailable', 'Something went wrong on our side', 'Try again in a few seconds.', undefined, 5);
		if (!(cause instanceof ApiError)) console.error('[api]', cause);
		if (error.retryAfter) headers.set('Retry-After', String(error.retryAfter));
		if (error.status === 401) headers.set('WWW-Authenticate', 'Bearer realm="Lift Tracker"');
		headers.set('Cache-Control', 'no-store');
		headers.set('Content-Type', 'application/json; charset=utf-8');
		return new Response(JSON.stringify({ error: { code: error.code, message: error.message, hint: error.hint ?? null, param: error.param ?? null } }), { status: error.status, headers });
	}
}

async function send(request: Request, headers: Headers, text: string, type: string, status = 200): Promise<Response> {
	headers.set('Content-Type', `${type}; charset=utf-8`);
	if (status === 200 && ['GET', 'HEAD'].includes(request.method)) {
		const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)));
		const tag = `W/"${btoa(String.fromCharCode(...hash)).slice(0, 27)}"`;
		headers.set('ETag', tag);
		if (request.headers.get('if-none-match')?.split(/,\s*/).includes(tag)) { headers.delete('Content-Type'); return new Response(null, { status: 304, headers }); }
	}
	// The host caps a buffered answer at 4.5 MB. A streamed one has no such limit.
	if (text.length < 2_000_000) return new Response(text, { status, headers });
	let at = 0;
	const encoder = new TextEncoder();
	return new Response(new ReadableStream({
		pull(controller) {
			if (at >= text.length) return controller.close();
			let end = Math.min(text.length, at + 262_144);
			// Never split a surrogate pair between chunks.
			if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
			controller.enqueue(encoder.encode(text.slice(at, end)));
			at = end;
		}
	}), { status, headers });
}

function index(origin: string) {
	return {
		name: 'Lift Tracker API', version: 2, docs: origin + '/api', openapi: origin + BASE + '/openapi.json', mcp: origin + BASE + '/mcp', authentication: 'Authorization: Bearer lt_… Create a key in the app under Settings, API access.',
		endpoints: ROUTES.map((route) => ({ method: route.method, url: origin + BASE + route.path, summary: route.summary }))
	};
}
