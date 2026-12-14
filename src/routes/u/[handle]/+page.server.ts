import { publicProfile } from '$lib/server/data';
import type { PageServerLoad } from './$types';

export const prerender = false;
export const ssr = true;
export const load: PageServerLoad = async ({ params, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	return { profile: await publicProfile(params.handle), image: url.origin + '/u/' + params.handle + '/card.png' };
};
