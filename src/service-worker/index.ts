/**
 * Opens the app without a connection and delivers pending uploads on background sync.
 *
 * A new version waits until every tab of the old one is closed, so a page
 * never loses the files it was built with.
 */
import { immutable, assets } from '$app/manifest';
import { self } from '$app/service-worker';

const PREFIX = 'lift-shell-';
const files = immutable.map(({ path }) => '/' + path.replace(/^\//, '')).filter((path) => !path.endsWith('.woff'));
const CACHE = PREFIX + fingerprint(files.join());
const built = new Set(files);
/** Too large to fetch up front. Kept once they have been seen. */
const fixed = new Set(assets.map(({ path }) => '/' + path.replace(/^\//, '')));

/** Any changed file changes its hashed name, so the list identifies the version. */
function fingerprint(text: string): string {
	let hash = 5381;
	for (let i = 0; i < text.length; i++) hash = (hash * 33 + text.charCodeAt(i)) >>> 0;
	return hash.toString(36);
}

self.addEventListener('install', (event) => {
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(['/', '/icon.svg', '/manifest.webmanifest', ...files])));
});
self.addEventListener('activate', (event) => {
	event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)))));
});
self.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== location.origin) return;
	if (built.has(url.pathname) || fixed.has(url.pathname)) event.respondWith(fromCache(request, url.pathname));
	else if (request.mode === 'navigate' && url.pathname === '/') event.respondWith(shell(request));
});

async function fromCache(request: Request, path: string): Promise<Response> {
	const cache = await caches.open(CACHE);
	const hit = await cache.match(path);
	if (hit) return hit;
	const response = await fetch(request);
	if (response.status === 200) await cache.put(path, response.clone()).catch(() => {});
	return response;
}

/** The newest page when the network answers soon, otherwise the installed one. */
async function shell(request: Request): Promise<Response> {
	const saved = await (await caches.open(CACHE)).match('/');
	if (!saved) return fetch(request);
	if (!self.navigator.onLine) return saved;
	try {
		const response = await fetch(request, { signal: AbortSignal.timeout(4000) });
		return response.ok && !response.redirected && response.headers.get('content-type')?.includes('text/html') ? response : saved;
	} catch {
		return saved;
	}
}

import { deliver, tag } from '../lib/offline/storage';
self.addEventListener('sync', ((event: ExtendableEvent & { tag: string }) => {
	if (event.tag === tag) event.waitUntil(deliver());
}) as EventListener);
