<script lang="ts">
	import { Dumbbell } from '@lucide/svelte';
	let { version = '' }: { version?: string } = $props();
</script>

<div class="brand">
	<span class="mark"><Dumbbell size={17} aria-hidden="true" /></span>
	<b>LIFT<span>TRACKER</span></b>
	{#if version}<small>v{version}</small>{/if}
</div>

<style>
	.brand { display: flex; align-items: center; gap: 10px; min-width: 0; color: var(--app-fg-primary); font-size: 13px; letter-spacing: 0.18em; }
	.mark { flex: none; display: grid; place-items: center; width: 2rem; height: 2rem; border: 1px solid rgb(101 230 172 / 0.25); border-radius: var(--app-radius-card); background: rgb(101 230 172 / 0.09); color: var(--app-accent); }
	b { font-weight: 800; }
	b span { margin-left: 6px; font-weight: 400; color: var(--app-fg-secondary); }
	small { margin-left: auto; font: var(--type-micro) var(--font-mono); letter-spacing: 0.04em; color: var(--app-fg-muted); }
</style>
