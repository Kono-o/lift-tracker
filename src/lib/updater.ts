/** Where the Android app finds newer versions of itself: this project's releases on GitHub. */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { APP_VERSION } from './version';

export interface GitHubReleaseAsset {
	name: string;
	browser_download_url: string;
	size: number;
	content_type: string;
}

export interface GitHubRelease {
	tag_name: string;
	name: string | null;
	body: string | null;
	assets: GitHubReleaseAsset[];
	prerelease: boolean;
	draft: boolean;
	published_at: string;
}

export interface UpdateInfo {
	version: string;
	notes: string;
	downloadUrl: string;      // browser_download_url (good for web <a> and UI)
	size: number;
	tag: string;
}

export interface UpdaterPlugin {
	state(): Promise<{ canInstall: boolean; silent: boolean; metered: boolean; /** A newer version already downloaded, or nothing. */ ready: string }>;
	openSettings(): Promise<void>;
	/** Checks the signature and the size, and reports "downloadProgress" with 0 to 100. */
	downloadUpdate(options: { url: string; expectedSize: number }): Promise<{ path: string }>;
	install(): Promise<void>;
	installWhenAway(options: { on: boolean }): Promise<void>;
	addListener(event: 'downloadProgress', heard: (data: { progress: number }) => void): Promise<PluginListenerHandle>;
}
export const UpdaterNative = registerPlugin<UpdaterPlugin>('Updater');

/** GitHub repo for release checks (public, no auth needed for basic rate limit). */
const GITHUB_OWNER = 'Kono-o';
const GITHUB_REPO = 'lift-tracker';
const GITHUB_RELEASES = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
const API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;

/** Simple semver compare. Returns true if a > b (both 'x.y.z' or 'vX.Y.Z'). */
export function isNewerVersion(a: string, b: string): boolean {
	const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
	const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
	const len = Math.max(pa.length, pb.length);
	for (let i = 0; i < len; i++) {
		const na = pa[i] ?? 0;
		const nb = pb[i] ?? 0;
		if (na > nb) return true;
		if (na < nb) return false;
	}
	return false;
}

async function ask(path: string): Promise<GitHubRelease> {
	const response = await fetch(`${API}/${path}`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', signal: AbortSignal.timeout(10_000) });
	if (!response.ok) throw new Error('GitHub is not answering. Try again in a while.');
	return response.json();
}

/** Only accept the signed Android asset from this repository's stable release. */
export function releaseToUpdateInfo(release: GitHubRelease): UpdateInfo | null {
	if (release.draft || release.prerelease || !/^v\d+\.\d+\.\d+$/.test(release.tag_name) ||
		!Array.isArray(release.assets)) return null;
	const expectedName = 'lift-tracker-' + release.tag_name + '.apk';
	const asset = release.assets.find(a => a?.name === expectedName &&
		a.browser_download_url === GITHUB_RELEASES + '/download/' + release.tag_name + '/' + expectedName &&
		Number.isSafeInteger(a.size) && a.size > 0);
	if (!asset) return null;
	const version = release.tag_name.slice(1);
	return {
		version,
		notes: release.body ?? '',
		downloadUrl: asset.browser_download_url,
		size: asset.size,
		tag: release.tag_name,
	};
}

/** The newest release, if it is newer than this app. */
export async function findUpdate(): Promise<UpdateInfo | null> {
	const info = releaseToUpdateInfo(await ask('latest'));
	if (!info) throw new Error('The release is not ready yet. Try again in a while.');
	return isNewerVersion(info.version, APP_VERSION) ? info : null;
}
export const notesFor = async (version: string): Promise<string> => (await ask(`tags/v${version}`)).body ?? '';
export const RELEASES_URL = GITHUB_RELEASES;
