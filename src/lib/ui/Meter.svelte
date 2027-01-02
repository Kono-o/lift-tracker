<script lang="ts">
  import type { Family } from './heat';
  /** A rule of fine ticks from 0 to `max`, lit up to the value, with the useful range marked above it when there is one. */
  let { label, value, max, text = '', low, high, heat }: { label: string; value: number; max: number; text?: string; low?: number; high?: number; heat?: Family } = $props();
  const at = (n: number) => Math.max(0, Math.min(100, n / (max || 1) * 100));
</script>
<div class="meter" data-heat={heat}><div class="row between"><span>{label}</span><span class="num soft">{text || value}</span></div>
  <div class="bar" role="img" aria-label={`${label}: ${text || value}`}><b style:clip-path={`inset(0 ${100 - at(value)}% 0 0)`}></b>{#if low != null && high != null}<i style:left={`${at(low)}%`} style:width={`${at(high) - at(low)}%`}></i>{/if}</div></div>
<style>
  .meter { display: flex; flex-direction: column; gap: 9px; } .soft { color: var(--soft); }
  .bar { --ticks: repeating-linear-gradient(90deg, #000 0 2px, transparent 2px 6px); position: relative; height: 14px; }
  .bar::before, b { content: ''; position: absolute; inset: 0; mask: var(--ticks); }
  .bar::before { background: rgb(255 255 255 / .16); }
  b { background: var(--scale); transition: clip-path .8s var(--out); }
  .meter + :global(p) { margin-top: 7px; }
  i { position: absolute; top: -4px; height: 2px; border-radius: 2px; background: #fff; }
</style>
