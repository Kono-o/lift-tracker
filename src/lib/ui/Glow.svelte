<script lang="ts">
  import { onMount } from 'svelte';
  import { startGlow } from './glow';
  import { FIELDS } from './heat';
  /** Fills its parent with one smooth field of heat. Purely visual: what it stands for is always written on it. */
  let { family = 'ember', warm = 1, flip = family === 'jade' || family === 'iris' }: { family?: keyof typeof FIELDS; /** How far it has warmed up, 0 to 1. */ warm?: number; flip?: boolean } = $props();
  let canvas: HTMLCanvasElement, field = $state.raw<ReturnType<typeof startGlow>>(null), ready = $state(false);
  const shape = $derived({ family, warm, flip });
  onMount(() => { field = startGlow(canvas, shape); ready = !!field; return () => field?.stop(); });
  $effect(() => { field?.show(shape); });
  const ink = $derived(FIELDS[family]);
</script>
<div class="glow" aria-hidden="true" style:background={`radial-gradient(90% 34% at 62% 104%, ${ink[5]}, transparent), radial-gradient(120% 46% at 74% 88%, ${ink[3]}, transparent), radial-gradient(130% 66% at 50% 92%, ${ink[2]}, transparent), #030002`}><canvas bind:this={canvas} class:ready></canvas></div>
<style>
  .glow { position: absolute; inset: 0; z-index: -1; overflow: hidden; border-radius: inherit; pointer-events: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; } .ready { opacity: 1; }
</style>
