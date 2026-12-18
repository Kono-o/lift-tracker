import { describe, expect, it, vi } from 'vitest';
import { isNewerVersion, releaseToUpdateInfo, type GitHubRelease } from './updater';

vi.mock('./version', () => ({ APP_VERSION: '0.0.1' }));

const latest: GitHubRelease = {
	tag_name: 'v0.0.2', name: null, body: 'Update notes', prerelease: false, draft: false, published_at: '',
	assets: [{
		name: 'lift-tracker-v0.0.2.apk',
		browser_download_url: 'https://github.com/Kono-o/lift-tracker/releases/download/v0.0.2/lift-tracker-v0.0.2.apk',
		size: 4200000, content_type: 'application/vnd.android.package-archive'
	}]
};

describe('GitHub releases', () => {
	it('discovers the next stable version in the reset series', () => {
		const info = releaseToUpdateInfo(latest);
		expect(info).toMatchObject({ version: '0.0.2', notes: 'Update notes', size: 4200000 });
		expect(isNewerVersion(info!.version, '0.0.1')).toBe(true);
		expect(isNewerVersion(info!.version, '0.0.2')).toBe(false);
	});

	it('rejects drafts, prereleases, unrelated assets and malformed metadata', () => {
		for (const release of [
			{ ...latest, draft: true }, { ...latest, prerelease: true }, { ...latest, assets: [] },
			{ ...latest, tag_name: 'v0.0.2-beta' },
			{ ...latest, assets: [{ ...latest.assets[0], browser_download_url: 'https://example.org/update.apk' }] },
			{ ...latest, assets: [{ ...latest.assets[0], size: 0 }] }
		]) expect(releaseToUpdateInfo(release)).toBeNull();
	});
});
