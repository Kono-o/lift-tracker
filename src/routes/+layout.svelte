<script lang="ts">
	import { onMount } from 'svelte';
	import '../app.css';
	import Failure from '$lib/ui/Failure.svelte';
	import { DEMO } from '$lib/demo/mode';
	import { watchScreen } from '$lib/app/screen.svelte';
	import { initNativeShell, isNativeApp } from '$lib/native';

	let { children } = $props();

	onMount(() => {
		void initNativeShell();
		const unwatch = watchScreen();
		// The Android app carries its own files.
		if (import.meta.env.PROD && !isNativeApp() && !DEMO) navigator.serviceWorker?.register('/service-worker.js').catch((error) => console.warn('[offline]', error));
		return unwatch;
	});
</script>

<svelte:head>
	<title>Lift Tracker</title>
	<meta name="description" content="Track workouts, routines, and logs" />
</svelte:head>
<svelte:boundary onerror={(error: unknown) => console.error('[app]', error)}>
	{@render children()}
	{#snippet failed()}<Failure message="Something went wrong." />{/snippet}
</svelte:boundary>
