<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useStage } from '$lib/app/stage.svelte';
  import Face from './Face.svelte';
  import Glow from './Glow.svelte';
  import Stand from './Stand.svelte';
  import type { Family } from './heat';
  /** The one number a page is about. It stands in the page's own field, or brings a field of its own where there is none. */
  let { heat, value, unit = '', title = '', text = '', warm = 1, stats = [], children }: { heat: Family; value: string | number; unit?: string; title?: string; text?: string; warm?: number; stats?: { value: string | number; label: string; href?: string }[]; children?: Snippet } = $props();
  const number = $derived(/^[\d.,:+×%/−-]/.test(String(value))), name = $derived(number && unit ? `${value} ${unit}` : String(value));
  const stage = useStage(() => ({ heat, warm }));
</script>
{#snippet body()}<Face {name} figure={number} {stats} notes={[title, text]}>{#if children}<div class="more">{@render children()}</div>{/if}</Face>{/snippet}
{#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{:else}<section class="field"><Glow family={heat} {warm} />{@render body()}</section>{/if}
<style>.field { display: flex; flex-direction: column; min-height: 230px; } .more { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 10px; }</style>
