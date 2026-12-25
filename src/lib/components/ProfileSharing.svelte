<script lang="ts">
	import { onMount } from 'svelte';
	import { supabase } from '$lib/db';
	import { isNativeApp } from '$lib/native';
	let { username, userId }: { username: string; userId: string } = $props();
	let shared = $state(false), busy = $state(true), ready = $state(false), message = $state('');
	const link = $derived((isNativeApp() ? (import.meta.env.VITE_PUBLIC_SITE_URL || 'https://lift-tracker-self.vercel.app').replace(/\/$/, '') : location.origin) + '/u/' + username);
	onMount(() => { void read(); });
	async function read() {
		busy = true;
		const { data, error } = await supabase.from('profile_shares').select('user_id').eq('user_id', userId).maybeSingle();
		shared = !!data;
		ready = !error;
		busy = false;
	}
	async function toggle() {
		if (!ready) return read();
		busy = true;
		message = '';
		const table = supabase.from('profile_shares');
		const { error } = shared ? await table.delete().eq('user_id', userId) : await table.insert({ user_id: userId });
		if (error) message = 'Could not change sharing. Try again.';
		else shared = !shared;
		busy = false;
	}
	async function share() {
		try {
			if (navigator.share) await navigator.share({ url: link });
			else { await navigator.clipboard.writeText(link); message = 'Link copied'; }
		} catch (e) { if ((e as Error).name !== 'AbortError') message = link; }
	}
</script>
<section>
	<h3>Public profile</h3>
	<p>Anyone with the link can see your username and lifetime workouts, sets and minutes. Shared previews may stay cached after you unpublish.</p>
	<div>
		<button disabled={busy} onclick={toggle}>{busy ? 'Checking…' : !ready ? 'Retry profile connection' : shared ? 'Unpublish' : 'Publish profile'}</button>
		{#if shared}
			<a href={link} target="_blank" rel="noreferrer">View ↗</a>
			<button onclick={share}>Share</button>
		{/if}
	</div>
	{#if message}<p role="status">{message}</p>{/if}
</section>
<style>
	section{padding:14px;border:1px solid var(--app-outline);border-radius:var(--app-radius-card);font-size:14px}
	p{font-size:13px;color:var(--app-fg-secondary);margin:6px 0;overflow-wrap:anywhere;user-select:text}
	div{display:flex;gap:8px;flex-wrap:wrap}button,a{display:grid;place-items:center;min-height:44px;padding:0 12px;background:var(--app-surface-3);border-radius:var(--app-radius-card)}
</style>
