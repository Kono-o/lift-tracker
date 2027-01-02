<script lang="ts">
  import type { Snippet } from 'svelte';
  import { clamp } from './heat';
  /** A round instrument: a ring of fine ticks lit up to the value, two yellow strands that run out at the needle, and the number in the middle. Purely visual around what stands in it. */
  let { share, ticks = 90, strands = true, children }: { /** 0 to 1. */ share: number; ticks?: number; strands?: boolean; children?: Snippet } = $props();
  const at = $derived(clamp(share)), n = $derived(Math.round(at * ticks));
  const spot = (r: number, turn: number) => `${(150 + Math.sin(turn * 2 * Math.PI) * r).toFixed(1)} ${(150 - Math.cos(turn * 2 * Math.PI) * r).toFixed(1)}`;
  const line = (from: number, to: number) => { let d = ''; for (let i = from; i < to; i++) d += `M${spot(i % 5 ? 136 : 131, i / ticks)}L${spot(146, i / ticks)}`; return d; };
  /** They wind around the inner ring over the last stretch, and meet where the value is. */
  const strand = (side: number) => { const long = Math.min(at, .3); return Array.from({ length: 49 }, (_, i) => `${i ? 'L' : 'M'}${spot(116 + Math.sin(i / 48 * Math.PI * 2.4) * side * Math.sin(i / 48 * Math.PI) ** .7, at - long + long * i / 48)}`).join(''); };
</script>
<div class="gauge"><svg viewBox="0 0 300 300" fill="none" stroke-linecap="round" aria-hidden="true">
  <path class="off" d={line(n, ticks)} /><path class="on" d={line(0, n)} /><circle class="ring" cx="150" cy="150" r="116" />
  {#if at > .004}<g class="sweep" style:--at={Math.min(at, .5)}>{#if strands}<path class="now thin" d={strand(9)} /><path class="now thin" d={strand(-5)} />{/if}<path class="now" d={`M${spot(124, at)}L${spot(149, at)}`} /></g>{/if}
</svg><div class="in">{@render children?.()}</div></div>
<style>
  .gauge { position: relative; width: 100%; aspect-ratio: 1; } svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .on { stroke: #fff; stroke-width: 1.5; } .off { stroke: rgb(255 255 255 / .3); stroke-width: 1; } .ring { stroke: rgb(255 255 255 / .2); } .now { stroke: var(--now); stroke-width: 2.6; } .thin { stroke-width: 1.3; }
  /* The needle and what is lit run up to the value once. */
  .sweep { transform-origin: 150px 150px; animation: run .95s var(--out) backwards; } @keyframes run { from { transform: rotate(calc(var(--at) * -360deg)); opacity: 0; } } .on { animation: glow .8s .1s ease-out backwards; } @keyframes glow { from { opacity: 0; } }
  .in { position: absolute; inset: 15%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
</style>
