<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useStage } from '$lib/app/stage.svelte';
  import Athlete from './Athlete.svelte';
  import Face from './Face.svelte';
  import { canShine } from './alive';
  import Glow, { person, within } from './Glow.svelte';
  import Stand from './Stand.svelte';
  import type { Family } from './heat';
  /** Nothing here yet, and what to do about it. As the only thing on a page it takes the field; inside one it stays small. */
  let { title, text = '', heat = 'silver', who = heat === 'jade' ? 'run' : 'lift', tall = false, here = false, children }: { title: string; text?: string; heat?: Family; who?: 'press' | 'lift' | 'run'; tall?: boolean; /** Only a list came up empty, not the page: stay in it, and leave the field alone. */ here?: boolean; children?: Snippet } = $props();
  let node = $state<HTMLElement>(); const lit = canShine();
  const stage = useStage(() => here ? null : { heat, warm: .9, tall, figure: person(who, within(node), [.8, 0]) });
</script>
{#snippet body()}<div class="body"><div class="who" bind:this={node}>{#if !lit}<Athlete {who} />{/if}</div><Face name={title} notes={[text]} /></div>{/snippet}
{#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{#if children}<div class="next" class:clear={tall}>{@render children()}</div>{/if}
{:else}<div class="field small-one"><Glow family={heat} warm={.5} /><h3>{title}</h3>{#if text}<p>{text}</p>{/if}{#if children}<div class="next">{@render children()}</div>{/if}</div>{/if}
<style>
  .body { position: relative; isolation: isolate; flex: 1; display: flex; min-height: 340px; } .who { position: absolute; z-index: -1; inset: -8px 14px 90px 20%; }
  .next { display: flex; flex-wrap: wrap; gap: 8px; } .next { padding: 12px var(--side) 0; } .small-one .next { padding: 12px 0 0; }
  .small-one { padding: 18px; } p { margin-top: 3px; max-width: 32rem; line-height: 1.35; }
  @media (max-width: 899.98px) { .next.clear { padding-top: 46px; } }
  @media (min-width: 900px) { .body { min-height: 360px; } .who { inset: 6px 60px 0 46%; } }
</style>
