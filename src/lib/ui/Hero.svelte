<script lang="ts">
  import type { Snippet } from 'svelte';
  import DotNum from './DotNum.svelte';
  import Glow from './Glow.svelte';
  import type { Family } from './heat';
  /** The one number a page is about, on a field of its own heat. */
  let { heat, value, unit = '', title = '', text = '', peaks = [.4, .8, .55], warm = .8, name = '', children }: { heat: Family; value: string | number; unit?: string; title?: string; text?: string; peaks?: number[]; warm?: number; name?: string; children?: Snippet } = $props();
  // Words such as "12 reps" keep their word in type: the dots are for figures only.
  const parts = $derived.by(() => { const m = /^([\d.,:+×%/−-]+)\s*(.*)$/.exec(String(value)); return m ? { n: m[1], unit: m[2] || unit } : null; });
</script>
<section class="field hero-number"><Glow family={heat} {peaks} {warm} {name} />
  {#if parts}<p class="figure"><DotNum text={parts.n} size={72} label={`${parts.n} ${parts.unit}`} />{#if parts.unit}<span aria-hidden="true">{parts.unit}</span>{/if}</p>{:else}<p class="words">{value}</p>{/if}
  <div class="foot">{#if title}<h2>{title}</h2>{/if}{#if text}<p>{text}</p>{/if}{#if children}<div class="more">{@render children()}</div>{/if}</div>
</section>
<style>
  .hero-number { min-height: 290px; display: flex; flex-direction: column; gap: 30px; padding: 28px 26px 26px; }
  .figure { display: flex; align-items: flex-end; gap: 12px; } .figure span { font-size: 1.25rem; line-height: 1; } .words { font-size: 2.9rem; font-weight: 460; letter-spacing: -.045em; line-height: 1; }
  .foot { margin-top: auto; display: flex; flex-direction: column; gap: 5px; } .foot p { max-width: 34rem; } h2 { font-size: 1.9rem; font-weight: 480; letter-spacing: -.035em; line-height: 1.1; } .more { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  @media (min-width: 900px) { .hero-number { min-height: 330px; padding: 34px 34px 32px; } }
</style>
