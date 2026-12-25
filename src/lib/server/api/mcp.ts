/**
 * Model Context Protocol over plain HTTP, so an assistant can read and log training.
 * Stateless: every request carries the key, nothing is kept between calls.
 */
import { ApiError, Context, type Caller } from './core';
import { execute, readQuery } from './handler';
import { paramSchema } from './openapi';
import { pathAbout, ROUTES, type Param, type Route } from './routes';

type Json = Record<string, any>;
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const TOOLS = ROUTES.filter((route) => !route.quiet);
const pathKeys = (route: Route) => [...route.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
const extras = (route: Route): Param[] => [...(route.query ?? []), ...(route.paged ? [{ name: 'limit', about: '1 to 500', default: '20' }] : []), { name: 'units', about: 'kg or lb, for weights both ways', enum: ['kg', 'lb'], default: 'kg' }];

function tool(route: Route) {
	const object = route.body?.schema.oneOf?.[0] ?? route.body?.schema;
	const keys = pathKeys(route);
	return {
		name: route.name, title: route.summary, description: [route.summary + '.', route.about].filter(Boolean).join(' '),
		inputSchema: {
			type: 'object', additionalProperties: false,
			properties: { ...Object.fromEntries(keys.map((key) => [key, { type: 'string', description: pathAbout(key) }])), ...Object.fromEntries(extras(route).map((param) => [param.name, { ...paramSchema(param), description: param.about }])), ...(object?.properties ?? {}) },
			required: [...keys, ...(object?.required ?? [])]
		},
		annotations: { readOnlyHint: route.method === 'GET', destructiveHint: route.method === 'PATCH', idempotentHint: route.method === 'GET', openWorldHint: false }
	};
}

async function callTool(name: unknown, input: unknown, url: URL, caller: Caller, now?: () => Date) {
	const route = TOOLS.find((item) => item.name === name);
	if (!route) return { content: [{ type: 'text', text: `There is no tool called ${name}` }], isError: true };
	const args: Json = { ...(input && typeof input === 'object' ? input : {}) };
	const params: Json = {};
	const target = new URL(url.origin + '/api/v2' + route.path);
	try {
		for (const key of pathKeys(route)) {
			if (args[key] == null) throw new ApiError(422, 'invalid_request', `${key} is required`);
			params[key] = String(args[key]);
			delete args[key];
		}
		for (const param of extras(route)) {
			if (args[param.name] == null || (route.body && param.name in (route.body.schema.properties ?? {}))) continue;
			target.searchParams.set(param.name, String(args[param.name]));
			delete args[param.name];
		}
		if (route.paged && !target.searchParams.has('limit')) target.searchParams.set('limit', '20');
		if (!route.body && Object.keys(args).length) throw new ApiError(400, 'unknown_parameter', `Unknown argument "${Object.keys(args)[0]}"`);
		const ctx = new Context(target, params as Record<string, string>, readQuery(route, target), route.body ? args : undefined, 'json', caller, now);
		const result = await execute(route, ctx);
		return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
	} catch (cause) {
		if (!(cause instanceof ApiError)) { console.error('[mcp]', cause); return { content: [{ type: 'text', text: 'The request failed. Try again in a few seconds.' }], isError: true }; }
		// A bad key is the connection's problem, not the tool's.
		if (cause.status === 401) throw cause;
		return { content: [{ type: 'text', text: [cause.message, cause.hint].filter(Boolean).join('. ') }], isError: true };
	}
}

export async function answerMcp(request: Request, url: URL, caller: Caller, headers: Headers, now?: () => Date): Promise<Response> {
	headers.set('Cache-Control', 'no-store');
	if (request.method !== 'POST') {
		headers.set('Allow', 'POST');
		throw new ApiError(405, 'method_not_allowed', 'This is an MCP endpoint', 'Add the address to an MCP client. It uses POST.');
	}
	let message: Json;
	try { message = await request.json(); } catch { throw new ApiError(400, 'invalid_json', 'The body is not valid JSON'); }
	headers.set('Content-Type', 'application/json; charset=utf-8');
	const reply = (body: Json) => new Response(JSON.stringify({ jsonrpc: '2.0', id: message.id ?? null, ...body }), { headers });
	if (!message || Array.isArray(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return reply({ error: { code: -32600, message: 'Send one JSON-RPC 2.0 message' } });
	// Notifications expect no answer.
	if (message.id === undefined) return new Response(null, { status: 202, headers: (headers.delete('Content-Type'), headers) });
	switch (message.method) {
		case 'initialize': {
			// Fail while connecting, not on the first question.
			await caller('account', {});
			const wanted = message.params?.protocolVersion;
			return reply({ result: {
				protocolVersion: VERSIONS.includes(wanted) ? wanted : VERSIONS[1], capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'lift-tracker', title: 'Lift Tracker', version: '2.0.0' },
				instructions: 'The training log of one person. Weights are in kg unless units is lb; every answer names its units. Ask before logging, editing or replacing anything. To change a routine, edit it instead of creating a second one. Exercise names are matched loosely, so use the person’s own words.'
			} });
		}
		case 'ping': return reply({ result: {} });
		case 'tools/list': return reply({ result: { tools: TOOLS.map(tool) } });
		case 'tools/call': return reply({ result: await callTool(message.params?.name, message.params?.arguments, url, caller, now) });
		default: return reply({ error: { code: -32601, message: `Unknown method ${message.method}` } });
	}
}
