import type { HandleClientError } from '@sveltejs/kit/hooks';

/** After a deploy an open tab can ask for a file that is gone. One reload fetches the new version; sets are already saved. */
addEventListener('vite:preloadError', (event) => {
	const key = 'lift-tracker:reloaded-at';
	try {
		if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 60_000) return;
		sessionStorage.setItem(key, String(Date.now()));
	} catch { return; }
	event.preventDefault();
	location.reload();
});

export const handleError: HandleClientError = ({ kind, error }) => {
	console.error('[app]', error);
	if (kind === 'unknown') return { message: 'Something went wrong.' };
};
