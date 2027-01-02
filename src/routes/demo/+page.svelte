<script lang="ts">
	import { DEMO } from '$lib/demo/mode';
	import Root from '$lib/screens/Root.svelte';
	// Only a page that was opened here is a demo. See mode.ts.
	$effect(() => { if (!DEMO) location.replace('/'); });
</script>

<svelte:head><title>Demo · Lift Tracker</title><meta name="description" content="Try Lift Tracker without an account" /></svelte:head>
{#if DEMO}<Root />{/if}
