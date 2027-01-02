import { isNativeApp } from './native';
import { findUpdate, isNewerVersion, notesFor, UpdaterNative, type UpdateInfo } from './updater';
import { APP_VERSION } from './version';

const SEEN = 'lift-tracker:last-seen-version', LATER = 'lift:update-later', AUTO = 'lift:update-auto', NOTES = 'lift:update-notes';
const HOUR = 3_600_000;
/** What Android answers when it will not install something, in words. */
const REASONS: Record<string, string> = {
	corrupt: 'The download was damaged on the way. Try again.',
	missing: 'The download is gone. Try again.',
	storage: 'There is not enough room on this phone. Free some space and try again.',
	conflict: 'This phone has a Lift Tracker that was signed with another key. Uninstall it, then install the new one from GitHub. Your training is in your account.',
	blocked: 'This phone does not allow it.',
	failed: 'Android could not install it. Try again.'
};
/** localStorage throws where it is switched off, and none of this is worth failing over. */
const kept = {
	get: (key: string) => { try { return localStorage.getItem(key); } catch { return null; } },
	set: (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Asked again next time. */ } }
};

/**
 * The Android app keeping itself up to date. On free Wi-Fi a new version is fetched before anyone is told;
 * then it is offered, and where Android allows it, installed by itself once the app is left alone.
 * Never while a workout runs, a sheet is open or someone is typing.
 */
class Updates {
	found = $state.raw<UpdateInfo | null>(null);
	stage = $state<'offered' | 'fetching' | 'ready' | 'permission' | 'installing' | 'failed'>('offered');
	/** 0 to 1. */
	progress = $state(0);
	error = $state('');
	/** The sheet is showing. */
	open = $state(false);
	checking = $state(false);
	auto = $state(kept.get(AUTO) !== 'off');
	/** Android lets it be put in without a question. */
	silent = $state(false);
	/** What changed, after the app has been replaced by a newer one. */
	news = $state.raw<{ version: string; notes: string } | null>(null);
	loadingNotes = $state(false);

	/** Someone pressed Update, so carry on without asking again. */
	#wanted = $state(false);
	/** Worth a small reminder while the sheet is out of the way. */
	readonly working = $derived(this.#wanted && !this.open && (this.stage === 'fetching' || this.stage === 'ready'));
	#busy: () => boolean = () => false;
	#checked = 0;
	#started = false;
	#paused = false;
	#notesDue = false;
	#pendingNotes: string | null = null;
	#reminder?: ReturnType<typeof setTimeout>;
	#retry?: ReturnType<typeof setTimeout>;
	#later = '';
	#updating = false;

	/** `busy` says when nothing may pop up and nothing may be installed. */
	async start(busy: () => boolean): Promise<void> {
		this.#busy = busy;
		if (!isNativeApp() || this.#started) return;
		this.#started = true;
		this.#later = kept.get(LATER) ?? '';
		const before = kept.get(SEEN);
		this.#notesDue = !!before && isNewerVersion(APP_VERSION, before);
		if (!this.#notesDue) kept.set(SEEN, APP_VERSION);
		const { App } = await import('@capacitor/app');
		await App.addListener('resume', () => { this.#paused = false; void this.#back().catch(() => {}); });
		await App.addListener('pause', () => { this.#paused = true; void this.#away().catch(() => {}); });
		addEventListener('online', () => this.#refresh());
		document.addEventListener('visibilitychange', () => { if (!document.hidden) this.#refresh(); });
		setTimeout(() => this.#refresh(), 1500);
	}

	#refresh(): void {
		if (this.#paused || document.hidden) return;
		if (this.#notesDue && !this.loadingNotes && this.#pendingNotes === null && !this.news) void this.readNews().catch(() => this.#retryLater());
		const elapsed = Date.now() - this.#checked;
		if (!this.open && !this.#wanted && (!this.#checked || elapsed < 0 || elapsed >= 6 * HOUR)) void this.check().catch(() => this.#retryLater());
		this.#present();
	}
	#retryLater(): void { this.#retry ??= setTimeout(() => { this.#retry = undefined; this.#refresh(); }, 5 * 60_000); }

	/** Kept on the device, so the notes can be read again offline. */
	async readNews(manual = false): Promise<void> {
		if (this.loadingNotes || this.news) return;
		this.loadingNotes = true;
		const prefix = `${APP_VERSION}\n`, cached = kept.get(NOTES);
		try {
			const text = cached?.startsWith(prefix) ? cached.slice(prefix.length) : (await notesFor(APP_VERSION)).trim();
			if (!text) { this.finishNews(); if (manual) throw new Error('There are no notes for this version.'); return; }
			kept.set(NOTES, prefix + text);
			if (manual) this.news = { version: APP_VERSION, notes: text };
			else this.#pendingNotes = text;
		} finally { this.loadingNotes = false; this.#present(); }
	}
	finishNews(): void { kept.set(SEEN, APP_VERSION); this.#notesDue = false; this.#pendingNotes = null; this.news = null; this.#present(1500); }

	/** One pending wake-up, even after several resumes. What is going on is checked again when it is time. */
	#present(delay = 0): void {
		clearTimeout(this.#reminder);
		if (this.#paused || document.hidden || this.news || this.open || this.#wanted || this.loadingNotes) return;
		if (this.#pendingNotes === null && (!this.found || this.checking || this.stage === 'fetching')) return;
		if (delay || this.#interrupts()) { this.#reminder = setTimeout(() => this.#present(), delay || 1500); return; }
		if (this.#pendingNotes !== null) { this.news = { version: APP_VERSION, notes: this.#pendingNotes }; return; }
		const [version, until] = this.#later.split(' '), remaining = Number(until) - Date.now();
		if (version === this.found?.version && remaining > 0 && remaining <= 24 * HOUR) { this.#reminder = setTimeout(() => this.#refresh(), remaining); return; }
		this.open = true;
	}
	#interrupts = () => this.#busy() || !!document.querySelector('dialog[open]') || !!document.activeElement?.matches('input, textarea, select');

	/** Returns whether there is a newer one. `asked` is someone pressing a button, who is always answered. */
	async check(asked = false): Promise<boolean> {
		if (this.checking || this.#wanted || this.open || this.stage === 'fetching' || this.#updating) { if (asked && this.found) this.open = true; return !!this.found; }
		this.checking = true;
		let free = false;
		try {
			const [found, state] = await Promise.all([findUpdate(), UpdaterNative.state()]);
			this.#checked = Date.now();
			if (!found) { this.found = null; this.stage = 'offered'; return false; }
			this.silent = state.silent && state.canInstall;
			this.stage = state.ready === found.version ? 'ready' : 'offered';
			this.found = found; this.error = ''; free = !state.metered;
		} catch (error) {
			this.#checked = 0; this.#retryLater();
			if (!this.found) throw error;
			if (asked) this.open = true; else queueMicrotask(() => this.#present(1000));
			return true;
		} finally { this.checking = false; }
		// By itself it is fetched first and offered after, so that there is nothing left to wait for.
		if (!asked && free && this.auto && this.stage === 'offered') await this.#fetch().catch(() => { this.stage = 'offered'; });
		if (asked) this.open = true; else this.#present();
		return true;
	}

	/** The one button: whatever is left to do, up to the new version starting. */
	async update(): Promise<void> {
		const found = this.found;
		if (!found || this.#updating || (this.#wanted && this.stage !== 'ready' && this.stage !== 'permission')) return;
		this.#updating = true; this.#wanted = true; this.error = '';
		try {
			// Without permission there is no point in using up someone's data.
			if (!await this.#allowed()) return;
			if (this.stage === 'fetching' || (await UpdaterNative.state()).ready !== found.version) await this.#fetch();
			else this.stage = 'ready';
			// Put away in the meantime: it waits, and says so, instead of closing the app on someone.
			if (!this.open || this.#paused || document.hidden || !await this.#allowed()) return;
			this.stage = 'installing';
			await UpdaterNative.install();
		} catch (e) {
			const code = (e as { code?: string })?.code ?? '';
			this.#wanted = false;
			if (code === 'cancelled') this.stage = 'ready';
			else { this.stage = 'failed'; this.error = REASONS[code] ?? (e instanceof Error && e.message ? e.message : REASONS.failed); if (!this.open) this.#present(1000); }
		} finally { this.#updating = false; }
	}
	async #allowed(): Promise<boolean> {
		const { silent, canInstall } = await UpdaterNative.state();
		this.silent = silent && canInstall;
		if (!canInstall) this.stage = 'permission';
		return canInstall;
	}
	async allow(): Promise<void> {
		try { await UpdaterNative.openSettings(); }
		catch { this.#wanted = false; this.stage = 'failed'; this.error = 'Android settings could not be opened. Try again.'; }
	}

	/** Out of the way. What is being downloaded goes on; what was only offered waits. */
	hide(later = false): void {
		if (this.stage === 'installing') return;
		this.open = false;
		if (this.stage === 'fetching' && this.#wanted) return;
		this.#wanted = false;
		if (this.stage === 'permission' || this.stage === 'failed') this.stage = 'offered';
		if (!this.found) return;
		// Back, swipe and Close only pause it for an hour. Only Later survives a restart.
		this.#later = `${this.found.version} ${Date.now() + (later ? 24 * HOUR : HOUR)}`;
		if (later) kept.set(LATER, this.#later);
		this.#present();
	}
	setAuto(on: boolean): void { this.auto = on; kept.set(AUTO, on ? 'on' : 'off'); }

	/** The app is being left. If it stays that way, the new version may go in, unless that would cost someone their work. */
	async #away(): Promise<void> {
		if (!this.found || !this.silent) return;
		await UpdaterNative.installWhenAway({ on: this.auto && this.stage === 'ready' && !this.#interrupts() });
	}
	#coming: Promise<void> | null = null;
	/** Asked for twice, it is still one download. */
	#fetch(): Promise<void> {
		return (this.#coming ??= (async () => {
			this.stage = 'fetching'; this.progress = 0;
			const found = this.found!, heard = await UpdaterNative.addListener('downloadProgress', ({ progress }) => { this.progress = progress / 100; });
			try { await UpdaterNative.downloadUpdate({ url: found.downloadUrl, expectedSize: found.size }); } finally { void heard.remove(); }
			this.progress = 1; this.stage = 'ready';
		})().finally(() => { this.#coming = null; }));
	}
	/** Back from Android's settings, or from anywhere else. */
	async #back(): Promise<void> {
		if (this.stage === 'permission' && this.open) { if ((await UpdaterNative.state()).canInstall) await this.update(); }
		else this.#refresh();
	}
}
export const updates = new Updates();

/** Release notes, as safe HTML. */
export async function notesHtml(text: string): Promise<string> {
	const [{ marked }, { default: DOMPurify }] = await Promise.all([import('marked'), import('dompurify')]);
	return DOMPurify.sanitize(marked.parse(text, { breaks: true, gfm: true }) as string, { ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'a', 'code', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote'] });
}
