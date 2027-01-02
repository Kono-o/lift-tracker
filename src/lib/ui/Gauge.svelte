<script lang="ts">
  import type { Snippet } from 'svelte';
  import Burn from './Burn.svelte';
  import { clamp, type Family } from './heat';
  import { canBurn } from './plot';
  /** A round instrument: a wreath of bars that burns up to the value, the further round the hotter, a yellow needle where it ends, and the number in the middle. Purely visual around what stands in it. */
  let { share, ticks = 90, heat = 'ember', children }: { /** 0 to 1. */ share: number; ticks?: number; heat?: Family; children?: Snippet } = $props();
  const able = canBurn(), BARS = 32, INNER = .7;
  const at = $derived(clamp(share)), n = $derived(Math.round(at * ticks));
  const spot = (r: number, turn: number) => `${(150 + Math.sin(turn * 2 * Math.PI) * r).toFixed(1)} ${(150 - Math.cos(turn * 2 * Math.PI) * r).toFixed(1)}`;
  const line = (from: number, to: number) => { let d = ''; for (let i = from; i < to; i++) d += `M${spot(i % 5 ? 136 : 131, i / ticks)}L${spot(146, i / ticks)}`; return d; };
  /** Every bar is a little longer than the one before it, and the last one only as far as the value has come into it. */
  const bars = $derived(Array.from({ length: BARS }, (_, i) => { const full = .5 + .4 * i / BARS + .1 * Math.sin(i * 1.9), into = clamp(at * BARS - i); return into <= 0 ? 0 : full * (.3 + .7 * into); }));
</script>
<div class="gauge">{#if able}<Burn plot={{ shape: 'petals', rows: [bars], inks: [heat], bed: true, inner: INNER, inset: [5, 5, 5, 5] }} />{/if}<svg viewBox="0 0 300 300" fill="none" stroke-linecap="round" aria-hidden="true">
  {#if !able}<path class="off" d={line(n, ticks)} /><path class="on" d={line(0, n)} />{/if}<circle class="ring" cx="150" cy="150" r="98" />
  {#if at > .004}<g class="sweep" style:--at={Math.min(at, .5)}><path class="now" d={`M${spot(92, at)}L${spot(104, at)}`} /></g>{/if}
</svg><div class="in">{@render children?.()}</div></div>
<style>
  .gauge { position: relative; width: 100%; aspect-ratio: 1; } svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .on { stroke: #fff; stroke-width: 1.5; } .off { stroke: rgb(255 255 255 / .3); stroke-width: 1; } .ring { stroke: rgb(255 255 255 / .2); } .now { stroke: var(--now); stroke-width: 3; }
  /* The needle and what is lit run up to the value once. */
  .sweep { transform-origin: 150px 150px; animation: run .95s var(--out) backwards; } @keyframes run { from { transform: rotate(calc(var(--at) * -360deg)); opacity: 0; } } .on { animation: glow .8s .1s ease-out backwards; } @keyframes glow { from { opacity: 0; } }
  .in { position: absolute; inset: 17%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
</style>
