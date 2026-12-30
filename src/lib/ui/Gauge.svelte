<script lang="ts">
  import { heat } from './heat';
  /** A small ring of ticks that fills up to a score, with the number inside. */
  let { value, max = 100, size = 46, cool = true }: { value: number; max?: number; size?: number; /** Blue for rested, heat for work. */ cool?: boolean } = $props();
  const N = 28, on = $derived(Math.round(value / max * N));
</script>
<svg width={size} height={size} viewBox="0 0 46 46" aria-hidden="true">{#each Array.from({ length: N }) as _, i}{@const a = i / N * Math.PI * 2 - Math.PI / 2}<line x1={23 + Math.cos(a) * 17.5} y1={23 + Math.sin(a) * 17.5} x2={23 + Math.cos(a) * 22} y2={23 + Math.sin(a) * 22} stroke={i < on ? cool ? `hsl(${210 - i / N * 12} 36% ${66 + i / N * 16}%)` : heat(.35 + i / N * .55) : 'rgb(255 255 255 / .16)'} style:transition-delay={`${i * 14}ms`} />{/each}<text x="23" y="23.5" text-anchor="middle" dominant-baseline="central">{Math.round(value)}</text></svg>
<style>line { stroke-width: 1.35; stroke-linecap: round; transition: stroke .3s; } text { font: 600 14px var(--sans), sans-serif; letter-spacing: -.04em; fill: var(--fg); }</style>
