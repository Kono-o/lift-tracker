<script lang="ts">
  import type { DayState } from '$lib/app/days.svelte';
  /** What a day was, as a shape, so it reads without colour. */
  let { state, size = 12 }: { state: DayState; size?: number } = $props();
</script>
<svg width={size} height={size} viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true" class={state}>
  {#if state === 'done'}<circle cx="6" cy="6" r="4.6" fill="currentColor" />
  {:else if state === 'partly'}<circle cx="6" cy="6" r="4.6" /><path d="M6 1.4a4.6 4.6 0 0 0 0 9.2z" fill="currentColor" />
  {:else if state === 'skipped'}<path d="M3 3l6 6M9 3l-6 6" />
  {:else if state === 'missed'}<circle cx="6" cy="6" r="4.2" stroke-dasharray="1.6 1.7" />
  {:else if state === 'active'}<circle cx="6" cy="6" r="4.6" /><circle cx="6" cy="6" r="2" fill="currentColor" />
  {:else if state === 'planned'}<circle cx="6" cy="6" r="4.2" />
  {:else if state === 'rest'}<path d="M4.4 6h3.2" />{/if}
</svg>
<style>
  .done, .active { color: var(--h5); filter: drop-shadow(0 0 4px var(--h4)); } .partly { color: var(--h4); } .skipped, .missed, .rest { opacity: .45; } .planned { opacity: .75; }
  .active { animation: pulse 1.4s ease-in-out infinite alternate; } @keyframes pulse { to { opacity: .45; } }
</style>
