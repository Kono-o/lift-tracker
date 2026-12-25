import { paramsOf } from './handler';
import { eventTypes, pathAbout, ROUTES, type Param, type Route } from './routes';
import { SCHEMAS, toJsonSchema } from './schema';

const inPath = (route: Route) => [...route.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
export const paramSchema = (param: Param) => ({ type: param.type ?? 'string', ...(param.enum ? { enum: param.enum } : {}), ...(param.default !== undefined ? { default: param.type === 'integer' ? Number(param.default) : param.default } : {}) });

export function openapi(server: string) {
	const error = (description: string) => ({ description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } });
	const paths: Record<string, Record<string, unknown>> = {};
	for (const route of ROUTES) {
		const list = Array.isArray(route.returns);
		const name = list ? route.returns![0] : route.returns as string | null;
		const data = name ? { $ref: '#/components/schemas/' + name } : { type: 'object' };
		const envelope = route.name === 'export_all' ? { type: 'object' } : {
			type: 'object', required: ['data', 'units'], properties: {
				data: list ? { type: 'array', items: data } : route.name === 'log_workout' ? { description: 'A list when a list was sent', oneOf: [data, { type: 'array', items: data }] } : data,
				...(route.paged || route.name === 'list_events' ? { next: { type: ['string', 'null'], description: 'Address of the next page, or null' } } : {}), units: { type: 'string', enum: ['kg', 'lb'] },
				...(route.name === 'list_events' ? { cursor: { type: 'integer', description: 'Pass as after next time' } } : {}), ...(route.name === 'create_webhook' ? { secret: { type: 'string', description: 'Shown once. Verifies signatures' } } : {}),
				...(['log_workout', 'log_sets', 'edit_workout', 'replace_workout'].includes(route.name) ? { created_exercises: { type: 'array', items: { type: 'string' }, description: 'Exercises that were new' } } : {})
			}
		};
		paths[route.path] ??= {};
		paths[route.path][route.method.toLowerCase()] = {
			operationId: route.name, tags: [route.group], summary: route.summary, ...(route.about ? { description: route.about } : {}),
			parameters: [
				...inPath(route).map((key) => ({ name: key, in: 'path', required: true, description: pathAbout(key), schema: { type: 'string' } })),
				...paramsOf(route).map((param) => ({ name: param.name, in: 'query', description: param.about, schema: paramSchema(param), ...(param.example ? { example: param.example } : {}) }))
			],
			...(route.body ? { requestBody: { required: true, description: route.body.about, content: { 'application/json': { schema: route.body.schema, example: route.body.example } } } } : {}),
			responses: {
				[route.status ?? 200]: { description: 'OK', content: route.name === 'get_calendar' ? { 'text/calendar': { schema: { type: 'string' } } } : { 'application/json': { schema: envelope }, ...(route.csv ? { 'text/csv': { schema: { type: 'string' } } } : {}) } },
				400: error('A parameter is unknown or malformed'), 401: error('The key is missing, wrong or expired'), ...(route.method !== 'GET' ? { 403: error('The key can only read'), 409: error('It conflicts with what is stored'), 422: error('A value in the body is wrong') } : {}),
				404: error('Not found'), 429: error('Too many requests. Wait for Retry-After')
			}
		};
	}
	return {
		openapi: '3.1.0', info: { title: 'Lift Tracker API', version: '2.0.0', description: 'Your training data, in and out. Create a key in the app under Settings, API access.' },
		servers: [{ url: server }], security: [{ key: [] }], tags: [...new Set(ROUTES.map((route) => route.group))].map((name) => ({ name })), paths,
		webhooks: Object.fromEntries(eventTypes().map((type) => [type, { post: { summary: type, requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Event' } } } }, responses: { 200: { description: 'Any 2xx answer means it arrived' } } } }])),
		components: {
			securitySchemes: { key: { type: 'http', scheme: 'bearer', description: 'An API key starting with lt_' } },
			schemas: Object.fromEntries(Object.entries(SCHEMAS).map(([name, node]) => [name, toJsonSchema(node, name)]))
		}
	};
}
