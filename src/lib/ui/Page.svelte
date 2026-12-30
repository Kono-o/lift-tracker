<script lang="ts">
  import type { Snippet } from 'svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { nav } from '$lib/app/nav.svelte';
  let { title, sub = '', parent, actions, children }: { title: string; sub?: string; /** Page above this one. Leaves the arrow out on a tab's first page. */ parent?: string; actions?: Snippet; children: Snippet } = $props();
</script>

<svelte:head><title>{title} · Lift Tracker</title></svelte:head>
<header class="row" class:detail={!!parent}>
  {#if parent}<button type="button" class="btn icon back" aria-label="Back" onclick={() => nav.back(parent)}><Glyph name="arrowLeft" size={19} /></button>{/if}
  <div class="grow"><h1>{title}</h1>{#if sub}<p class="small">{sub}</p>{/if}</div>
  {@render actions?.()}
</header>
{@render children()}

<style>
  header { min-height: 50px; gap: 12px; margin-bottom:4px; }
  header:not(.detail) h1 { font:600 2.55rem/.98 var(--display); text-transform:uppercase; letter-spacing:-.024em; }
  .detail { min-height:48px; padding-bottom:10px; border-bottom:var(--line); }
  .detail h1 { font-size:1.48rem; letter-spacing:-.035em; font-weight:590; }
  .back { flex:none; background:var(--control); border-radius:50%; }
  header p { margin-top:4px; }
  @media(min-width:900px) { header { margin-bottom:12px; } .detail h1 { font-size:1.75rem; } }
</style>
