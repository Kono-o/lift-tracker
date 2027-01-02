<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useStage } from '$lib/app/stage.svelte';
  import Gauge from './Gauge.svelte';
  import Glow from './Glow.svelte';
  import Stand from './Stand.svelte';
  import { clamp, type Family } from './heat';
  /** A score as an instrument: the page lit from its edges, a dial in the middle, and what the score is made of in glass under it. */
  let { heat, value, unit = '', share, title = '', text = '', parts = [], children }: { heat: Family; value: string | number; unit?: string; /** 0 to 1. */ share: number; title?: string; text?: string; parts?: { label: string; value: string | number; share?: number | null }[]; children?: Snippet } = $props();
  const stage = useStage(() => ({ heat, look: 'rim' as const }));
</script>
{#snippet body()}<div class="console">
  <div class="dial"><Gauge {share} {heat}><p class="figure num">{value}</p>{#if unit}<p class="unit">{unit}</p>{/if}</Gauge></div>
  <div class="say">{#if title}<h2 class="comes">{title}</h2>{/if}{#if text}<p>{text}</p>{/if}{#if children}<div class="more">{@render children()}</div>{/if}</div>
  {#if parts.length}<dl class="parts" style:--n={parts.length > 4 ? 3 : parts.length}>{#each parts as p (p.label)}<div class="glass"><dt>{p.label}</dt><dd class="num">{p.value}</dd>{#if p.share != null}<svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><path d="M0 5H100" class="rail" /><path d={`M0 5H${clamp(p.share) * 100}`} class="run" /></svg>{/if}</div>{/each}</dl>{/if}
</div>{/snippet}
{#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{:else}<section class="field"><Glow family={heat} look="rim" />{@render body()}</section>{/if}
<style>
  .console { position: relative; display: flex; flex-direction: column; align-items: center; gap: 18px; padding: 2px 14px 16px; text-align: center; }
  .dial { width: min(70vw, 290px); } .figure { font-size: 5.04rem; font-stretch: 125%; font-weight: 360; line-height: .9; letter-spacing: -.012em; } .unit { margin-top: 8px; font-size: 1.05rem; font-weight: 500; opacity: .8; }
  .say { max-width: 21rem; } h2 { font-size: 1.58rem; font-stretch: 125%; font-weight: 430; letter-spacing: -.028em; line-height: 1.05; } .say p { margin-top: 6px; font-size: 1.02rem; font-weight: 500; line-height: 1.3; text-wrap: balance; } .more { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 14px; }
  .parts { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 6px; width: 100%; text-align: left; }
  .glass { position: relative; min-width: 0; min-height: 96px; display: flex; flex-direction: column; padding: 11px 13px 20px; border-radius: 22px; background: rgb(0 0 0 / .5); box-shadow: inset 0 0 0 1px rgb(255 255 255 / .17); } dt { font-size: .9rem; font-weight: 560; line-height: 1.15; } dd { margin-top: auto; font-size: 1.63rem; font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; line-height: 1.1; }
  .glass svg { position: absolute; left: 13px; right: 13px; bottom: 11px; width: calc(100% - 26px); height: 4px; } .rail { stroke: rgb(255 255 255 / .28); stroke-width: 1.6; } .run { stroke: #fff; stroke-width: 2.4; }
  @media (max-width: 359px) { .parts[style*=': 4'] { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (min-width: 900px) { .console { display: grid; grid-template-columns: 300px minmax(0, 1fr); grid-template-rows: 1fr auto; gap: 0 44px; align-items: end; padding: 0 34px 30px; text-align: left; } .dial { grid-row: span 2; width: 300px; } .say { max-width: 34rem; align-self: center; } h2 { font-size: 2.61rem; font-stretch: 125%; } .say p { text-wrap: pretty; } .more { justify-content: flex-start; } .parts { gap: 10px; } }
</style>
