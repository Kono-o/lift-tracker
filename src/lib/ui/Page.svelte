<script lang="ts">
  import type { Snippet } from 'svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { heatOf } from '$lib/app/about';
  import { nav } from '$lib/app/nav.svelte';
  import { hosts, openStage } from '$lib/app/stage.svelte';
  import { embedded } from './embed';
  /**
   * A page opens with a field in the colour of its subject. Whatever is big on the page stands in that field (see `useStage`) with the page's name small above it;
   * otherwise the name itself is the big thing. Inside a longer page, such as Settings, only the content is drawn: the section around it has the name.
   */
  let { title, sub = '', parent, actions, top, children }: { title: string; sub?: string; /** Page above this one. Leaves the arrow out on a tab's first page. */ parent?: string; actions?: Snippet; /** Between the name and what stands in the field. */ top?: Snippet; children: Snippet } = $props();
  const inside = embedded(), stage = inside ? null : openStage(), show = $derived(stage?.show ?? null);
</script>

<svelte:head>{#if !inside}<title>{title} · Lift Tracker</title>{/if}</svelte:head>
{#if inside}{#if actions}<div class="row wrap">{@render actions()}</div>{/if}{@render children()}
{:else}
  <header class="sky" class:tall={show?.tall}>
    <Glow live look={show ? show.look ?? 'wave' : 'orb'} family={show?.heat ?? heatOf(nav.path)} warm={show?.warm ?? .86} figure={show?.figure} />
    <div class="sky-top">
      {#if parent}<button type="button" class="round back" aria-label="Back" onclick={() => nav.back(parent)}><Glyph name="arrowLeft" size={20} /></button>{/if}
      <div class="grow">{#if show}<h1>{title}{#if sub}<small>{sub}</small>{/if}</h1>{/if}</div>
      {#if actions}<div class="row acts">{@render actions()}</div>{/if}
    </div>
    {@render top?.()}
    {#if stage}<div class="slot" {@attach hosts(stage)}></div>{/if}{#if !show}<div class="big-name" class:long={title.length > 16}><h1 class="opens">{title}</h1>{#if sub}<p>{sub}</p>{/if}</div>{/if}
  </header>
  {@render children()}
{/if}

<style>
  .slot { display: contents; }
  small { margin-left: 8px; font-size: .96rem; font-weight: 500; letter-spacing: -.01em; opacity: .78; }
  .back { margin-left: -12px; } .acts { flex: none; gap: 8px; }
  .big-name { margin-top: auto; padding: 34px 26px 22px 28px; } .big-name h1 { font-size: clamp(2.07rem, 10.26vw, 2.88rem); font-stretch: 125%; } .big-name.long h1 { font-size: clamp(1.71rem, 8.1vw, 2.34rem); font-stretch: 125%; } .big-name p { margin-top: 7px; max-width: 34rem; font-weight: 500; line-height: 1.3; }
  @media (min-width: 900px) { .sky:has(.big-name) { min-height: 200px; } .big-name { padding: 26px 34px 30px; } .big-name h1, .big-name.long h1 { font-size: 3.42rem; font-stretch: 125%; } .back { margin-left: -14px; } }
</style>
