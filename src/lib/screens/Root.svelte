<script lang="ts">
	import { onMount } from 'svelte';
	import { App } from '@capacitor/app';
	import { provideApp } from '$lib/app/app.svelte';
	import { provideDays } from '$lib/app/days.svelte';
	import { nav } from '$lib/app/nav.svelte';
	import { loadState, saveState } from '$lib/coach/data';
	import { DEMO } from '$lib/demo/mode';
	import { isNativeApp } from '$lib/native';
	import { training } from '$lib/training/store.svelte';
	import Auth from '$lib/screens/Auth.svelte';
	import Loading from '$lib/screens/Loading.svelte';
	import Onboarding from '$lib/screens/Onboarding.svelte';
	import Shell from '$lib/screens/Shell.svelte';
	import UpdateSheets from '$lib/screens/UpdateSheets.svelte';

	/** Which of the four faces of the app to show: signed out, loading, first run, or the app itself. */
	const app = provideApp();
	provideDays(app);

	const user = $derived(app.currentUser?.id as string | undefined);
	const isNew = $derived(app.hasInitialLoad && !app.activeRoutineId && !app.templates.length && !training.logs.length && !app.offlineMode);
	const KEY = (id: string) => `lift:onboarded:${id}`;
	const read = (id: string) => { try { return localStorage.getItem(KEY(id)) === '1'; } catch { return false; } };
	const mark = (id: string) => { try { localStorage.setItem(KEY(id), '1'); } catch { /* The account remembers it too. */ } };
	let finished = $state<Record<string, boolean>>({});
	/** Null while it is not known yet. Another device may have finished the setup already. */
	const done = $derived(user ? finished[user] ?? (read(user) ? true : null) : null);
	/** Once the setup is on screen it stays there, though saving the first routine makes the account look used. */
	let running = $state<string | null>(null);
	$effect(() => {
		if (!user || !isNew || done !== null) return;
		const id = user;
		void loadState<{ done: boolean }>(id, 'onboarding').catch(() => null).then((state) => {
			if (finished[id] !== undefined) return;
			finished[id] = !!state?.done;
			if (state?.done) mark(id);
		});
	});
	$effect(() => { if (user && isNew && done === false) running = user; });
	function finish() {
		if (!user) return;
		const id = user;
		finished[id] = true; running = null; mark(id);
		void saveState(id, 'onboarding', { done: true }).catch(() => undefined);
	}

	// Signing out of the demo leaves it.
	$effect(() => { if (DEMO && !user && !app.isAuthLoading) location.replace('/'); });

	onMount(() => {
		const stop = nav.start();
		if (!isNativeApp()) return stop;
		/** Android back: the top sheet first, then the last page, then out of the app. */
		const back = App.addListener('backButton', () => {
			const sheet = [...document.querySelectorAll<HTMLDialogElement>('dialog[data-sheet][open]')].at(-1);
			if (sheet) sheet.dispatchEvent(new Event('cancel', { cancelable: true }));
			else if (user && !nav.atRoot) nav.back(nav.tab);
			else if (user && nav.tab !== 'today') nav.replace('today');
			else void App.minimizeApp();
		});
		return () => { stop(); void back.then((listener) => listener.remove()); };
	});
</script>

{#if !user}
	{#if app.isAuthLoading || DEMO}<Loading />{:else}<Auth />{/if}
{:else if !app.hasInitialLoad}<Loading />
{:else if running === user}<Onboarding onfinish={finish} />
{:else if isNew && done === null}<Loading />
{:else}{#key user}<Shell />{/key}{/if}
<UpdateSheets />
