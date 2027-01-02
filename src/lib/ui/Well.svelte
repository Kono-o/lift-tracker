<script lang="ts">
  import type { Snippet } from 'svelte';
  import DotNum from './DotNum.svelte';
  import type { Family } from './heat';
  /** A tile that glows from its rim inwards. The fuller it is, the brighter the rim. */
  let { title, heat, value = '', unit = '', say, note = '', lit = .6, disabled = false, wide = false, onclick, href, children }: {
    title: string; heat: Family; /** A number, drawn in dots. */ value?: string | number | null; unit?: string; /** Words instead of a number. */ say?: string; note?: string; /** How bright, 0 to 1. */ lit?: number; disabled?: boolean; wide?: boolean; onclick?: () => void; href?: string; children?: Snippet;
  } = $props();
</script>
{#snippet inside()}
  <span class="title">{title}</span>
  <span class="value">{#if value !== '' && value != null}<DotNum text={value} size={34} label={`${value} ${unit}`} />{#if unit}<span class="unit" aria-hidden="true">{unit}</span>{/if}{:else}<span class="say">{say}</span>{/if}</span>
  {#if note}<span class="note">{note}</span>{/if}
  {#if children}<span class="art">{@render children()}</span>{/if}
{/snippet}
{#if href}<a class="well" class:wide data-heat={heat} style:--lit={lit} {href}>{@render inside()}</a>
{:else}<button type="button" class="well" class:wide data-heat={heat} style:--lit={lit} {disabled} {onclick}>{@render inside()}</button>{/if}
<style>
  .well { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; width: 100%; min-height: 172px; padding: 18px 20px; border-radius: 30px; text-align: left; text-decoration: none; color: #fff; background: var(--h1); transition: transform .3s var(--out); }
  .well::before { content: ''; position: absolute; inset: 0; z-index: -1; opacity: calc(.38 + .62 * var(--lit)); transition: opacity .8s; background: radial-gradient(98% 88% at 50% 42%, #000 24%, var(--h1) 44%, var(--h2) 66%, var(--h3) 92%, var(--h4) 116%); }
  .well:active:not(:disabled) { transform: scale(.97); } .well:disabled { opacity: 1; }
  .title { font-weight: 520; } .value { display: flex; align-items: flex-end; gap: 7px; margin-top: 14px; min-height: 34px; } .unit { font-size: .95rem; line-height: 1; } .say { font-size: 1.4rem; font-weight: 480; letter-spacing: -.03em; line-height: 1.15; }
  .note { margin-top: 8px; font-size: .9rem; line-height: 1.3; color: rgb(255 255 255 / .72); } .art { display: block; width: 100%; margin-top: auto; padding-top: 14px; }
</style>
