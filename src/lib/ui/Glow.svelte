<script lang="ts">
  import { onMount } from 'svelte';
  import { startGlow } from './glow';
  import type { Family } from './heat';
  /** Fills its parent with a field of heat whose ridges follow `peaks`. Purely visual: the numbers are always written next to it. */
  let { family = 'ember', peaks = [], warm = 1, name = '', deep = false }: { /** More shade, for fields with small text all over. */ deep?: boolean; family?: Family; peaks?: number[]; warm?: number; /** The same name always gives the same field. */ name?: string } = $props();
  let canvas: HTMLCanvasElement, field = $state.raw<ReturnType<typeof startGlow>>(null), ready = $state(false);
  const seed = $derived(([...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7)) / 997);
  const shape = $derived({ family, peaks: [...peaks], warm, seed });
  onMount(() => { field = startGlow(canvas, shape); ready = !!field; return () => field?.stop(); });
  $effect(() => { field?.show(shape); });
</script>
<div class="glow" class:deep data-heat={family} aria-hidden="true"><canvas bind:this={canvas} class:ready></canvas></div>
<style>
  .glow { position: absolute; inset: 0; z-index: -1; overflow: hidden; border-radius: inherit; pointer-events: none; background: radial-gradient(120% 70% at 30% 110%, var(--h4), var(--h3) 30%, var(--h2) 58%, #000); }
  .glow::after { content: ''; position: absolute; inset: 0; background: radial-gradient(95% 82% at 0% 100%, rgb(0 0 0 / .52), rgb(0 0 0 / .28) 45%, transparent 78%); }
  .deep::after { background: linear-gradient(90deg, rgb(0 0 0 / .66), rgb(0 0 0 / .4)); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; transition: opacity .7s; } .ready { opacity: 1; }
</style>
