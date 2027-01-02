<script lang="ts">
  import type { Family } from './heat';
  /** A row of dots from 0 to `max`, swollen and lit up to the value. The range that is useful is the part where the dots are white when there is one. */
  let { label, value, max, text = '', low, high, heat }: { label: string; value: number; max: number; text?: string; low?: number; high?: number; heat?: Family } = $props();
  const at = (n: number) => Math.max(0, Math.min(100, n / (max || 1) * 100));
</script>
<div class="meter" data-heat={heat}><div class="row between"><span>{label}</span><span class="num soft">{text || value}</span></div>
  <div class="bar" role="img" aria-label={`${label}: ${text || value}`}><i class="bed"></i>{#if low != null && high != null}<i class="range" style:clip-path={`inset(0 ${100 - at(high)}% 0 ${at(low)}%)`}></i>{/if}<b style:clip-path={`inset(-4px ${100 - at(value)}% -4px 0)`}></b></div></div>
<style>
  .meter { display: flex; flex-direction: column; gap: 7px; } .soft { color: var(--soft); }
  .bar { position: relative; height: 15px; } i, b { position: absolute; inset: 0; }
  /* Two grids of dots, one between the other: a halftone that is as wide as it needs to be. */
  .bed, .range { background: radial-gradient(circle, rgb(255 255 255 / .2) 0 .8px, transparent 1.3px) 0 0 / 5px 5px, radial-gradient(circle, rgb(255 255 255 / .2) 0 .8px, transparent 1.3px) 2.5px 2.5px / 5px 5px; }
  .range { background: radial-gradient(circle, rgb(255 255 255 / .75) 0 1px, transparent 1.5px) 0 0 / 5px 5px, radial-gradient(circle, rgb(255 255 255 / .75) 0 1px, transparent 1.5px) 2.5px 2.5px / 5px 5px; }
  b { background: radial-gradient(circle, transparent 0 1.6px, rgb(0 0 0 / .62) 2.3px) 0 0 / 5px 5px, linear-gradient(90deg, var(--h3), var(--h4) 45%, var(--h5) 85%, var(--h6)); border-radius: 5px; transition: clip-path .9s var(--out); }
  .meter + :global(p) { margin-top: 7px; }
</style>
