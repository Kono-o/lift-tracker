<script lang="ts">
	import { onMount } from 'svelte';
	import './layout.css';
	import { initNativeShell } from '$lib/native';
	import { installTapHaptics } from '$lib/haptics';

	let { children } = $props();

	onMount(() => {
		void initNativeShell();
		// Every control gets the same selection tick; handlers can override with stronger kinds.
		return installTapHaptics();
	});
</script>

<svelte:head>
	<title>Lift Tracker</title>
	<meta name="description" content="Track workouts, routines, and logs" />
</svelte:head>
{@render children()}