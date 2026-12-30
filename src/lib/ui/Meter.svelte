<script lang="ts">
  /** A row of lamps from 0 to `max`, hotter the further it goes, with an optional useful range bracketed. */
  let { label, value, max, text = '', low, high, cool = false }: { label: string; value: number; max: number; text?: string; low?: number; high?: number; /** More is better rested, not harder worked. */ cool?: boolean } = $props();
  const at = (n: number) => Math.max(0, Math.min(100, n / (max || 1) * 100));
</script>
<div class="stack" style="gap:5px"><div class="row between small"><span class="b" style="color:var(--fg)">{label}</span><span class="num">{text || value}</span></div>
  <div class="bar" class:cool role="img" aria-label={`${label}: ${text || value}`}><b style:clip-path={`inset(0 ${100 - at(value)}% 0 0)`}></b>{#if low != null && high != null}<i style:left={`${at(low)}%`} style:width={`${at(high) - at(low)}%`}></i>{/if}</div></div>
<style>
  .bar { --lamps: repeating-linear-gradient(90deg, #000 0 3px, transparent 3px 5px); position: relative; height: 10px; }
  .bar::before, b { content: ''; position: absolute; inset: 0; mask: var(--lamps); }
  .bar::before { background: rgb(255 255 255 / .13); }
  b { background: var(--scale); transition: clip-path .7s var(--out); }
  .cool b { background: linear-gradient(90deg, #67798c, #b5d0e7); }
  i { position: absolute; inset: -3px auto -3px 0; border-inline: 1.5px solid var(--fg); opacity: .8; }
</style>
