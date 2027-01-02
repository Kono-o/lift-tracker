<script lang="ts">
  import type { Snippet } from 'svelte';
  import Glyph from './Glyph.svelte';
  import { closeStage } from '$lib/app/stage.svelte';
  import type { Family } from './heat';
  closeStage();
  let { title, about = '', href = '', more = 'See all', heat, bare = false, action, children }: { title: string; about?: string; href?: string; more?: string; /** Colours everything inside by subject. */ heat?: Family; /** Its content reaches the edges of the page, like tiles. */ bare?: boolean; action?: Snippet; children: Snippet } = $props();
</script>
<section class="stack" class:bare aria-label={title} data-heat={heat}>
  <div class="head"><div class="row between"><h2>{title}</h2>{#if href}<a {href} aria-label={`${more}: ${title}`}>{more}<Glyph name="chevronRight" size={15} /></a>{/if}{@render action?.()}</div>
  {#if about}<p class="small">{about}</p>{/if}</div>
  {@render children()}
</section>
<style>
  section { gap: 8px; padding: 14px var(--side) 4px; }
  .bare, :global(dialog) section, :global(.card) section, :global(section) section { padding: 0; } .bare .head { padding: 14px var(--side) 0; }
  .row { min-height: 28px; }
  a { position: relative; display: inline-flex; align-items: center; gap: 2px; min-height: 30px; color: var(--soft); text-decoration: none; font-size: .95rem; transition: color .2s; } a::after { content: ''; position: absolute; inset: -7px; } a:hover { color: var(--fg); }
  p { margin-top: 2px; max-width: 42rem; }
</style>
