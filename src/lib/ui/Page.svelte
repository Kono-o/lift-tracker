<script lang="ts">
  import type { Snippet } from 'svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { nav } from '$lib/app/nav.svelte';
  import { embedded } from './embed';
  /** A page with its name on top. Inside a longer page, such as Settings, it draws only its content: the section around it has the name. */
  let { title, sub = '', parent, actions, children }: { title: string; sub?: string; /** Page above this one. Leaves the arrow out on a tab's first page. */ parent?: string; actions?: Snippet; children: Snippet } = $props();
  const inside = embedded();
</script>

<svelte:head>{#if !inside}<title>{title} · Lift Tracker</title>{/if}</svelte:head>
{#if inside}{#if actions}<div class="row wrap">{@render actions()}</div>{/if}{@render children()}
{:else}
  <header class:detail={!!parent}>
    {#if parent}<button type="button" class="btn icon box back" aria-label="Back" onclick={() => nav.back(parent)}><Glyph name="arrowLeft" size={19} /></button>{/if}
    <div class="grow"><h1>{title}</h1>{#if sub}<p class="small">{sub}</p>{/if}</div>
    {#if actions}<div class="row acts">{@render actions()}</div>{/if}
  </header>
  {@render children()}
{/if}

<style>
  header { display: flex; align-items: center; flex-wrap: wrap; gap: 12px 14px; min-height: 52px; margin-bottom: 0; }
  header p { margin-top: 6px; max-width: 38rem; }
  .detail h1 { font-size: 1.62rem; letter-spacing: -.03em; font-weight: 500; }
  .back { margin-left: -2px; }
  .acts { flex: none; }
  @media (min-width: 900px) { header { margin-bottom: 10px; } .detail h1 { font-size: 2.2rem; letter-spacing: -.035em; font-weight: 480; } }
</style>
