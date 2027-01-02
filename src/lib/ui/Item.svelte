<script lang="ts">
  import type { Snippet } from 'svelte';
  import Glyph, { type GlyphName } from '$lib/ui/Glyph.svelte';
  /** One line of a list. With `href` or `onclick` the whole line can be tapped. */
  let { icon, title, sub = '', value = '', href, onclick, disabled = false, current, lead, end }: {
    icon?: GlyphName; title: string; sub?: string | null; value?: string | number | null; href?: string; onclick?: () => void; disabled?: boolean; current?: boolean; lead?: Snippet; end?: Snippet;
  } = $props();
</script>
{#snippet inside()}
  {#if icon}<span class="symbol"><Glyph name={icon} size={20} /></span>{/if}
  {@render lead?.()}
  <span class="grow"><span class="title">{title}</span>{#if sub}<span class="small">{sub}</span>{/if}</span>
  {#if value !== '' && value != null}<span class="num value">{value}</span>{/if}
  {@render end?.()}
{/snippet}
<li>
  {#if href}<a class="item" {href} aria-current={current ? 'true' : undefined}>{@render inside()}<Glyph name="chevronRight" size={17} /></a>
  {:else if onclick}<button type="button" class="item" {disabled} {onclick} aria-pressed={current}>{@render inside()}{#if current}<Glyph name="check" size={18} />{:else if !end}<Glyph name="chevronRight" size={17} />{/if}</button>
  {:else}<div class="item">{@render inside()}</div>{/if}
</li>
<style>
  .symbol { display: grid; place-items: center; width: 24px; flex: none; color: var(--soft); }
  .title { font-weight: 520; } .value { color: var(--soft); max-width: 55%; text-align: right; }
  [aria-pressed='true'] > :global(svg:last-child) { opacity: 1; }
</style>
