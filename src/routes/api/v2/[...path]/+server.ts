import { handle } from '$lib/server/api/handler';
import type { RequestHandler } from './$types';

const run: RequestHandler = ({ request, url }) => handle(request, url);
export { run as GET, run as HEAD, run as POST, run as PUT, run as PATCH, run as DELETE, run as OPTIONS };
