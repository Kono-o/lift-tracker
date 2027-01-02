<script lang="ts" module>
  import type { GlyphName } from './icons';
  /** A small thing at either end of the bar. */
  export type End = { icon?: GlyphName; text?: string; label: string; onclick?: () => void; href?: string; disabled?: boolean; off?: boolean };
</script>
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { bars, wide } from '$lib/app/stage.svelte';
  import Stand from './Stand.svelte';
  import Glyph from './Glyph.svelte';
  /** What to do next, always under the thumb: one flat bar with the action in the middle and a small one at each end. On a phone it stands above the tabs, on a desktop right where it is written. */
  let { label = '', onclick, href, disabled = false, haptics = true, left, right, note = '', here = false, children }: {
    label?: string; onclick?: (e: MouseEvent) => void; href?: string; disabled?: boolean; haptics?: boolean; left?: End; right?: End; /** A word or two after the label. */ note?: string; /** Draw it in place, on phones too. */ here?: boolean; /** Instead of the label. */ children?: Snippet;
  } = $props();
  const below = $derived(!here && !wide.current);
  /** Of several, the newest one is shown. */
  const me = {};
  $effect.pre(() => below ? bars.join(me) : undefined);
</script>
{#snippet end(item: End)}
  {#snippet face()}{#if item.icon}<Glyph name={item.icon} size={25} />{:else}<span class="num">{item.text}</span>{/if}{/snippet}
  {#if item.href}<a class="end" href={item.href} aria-label={item.label}>{@render face()}</a>{:else}<button type="button" class="end" data-haptic={item.off ? 'off' : undefined} disabled={item.disabled} aria-label={item.label} onclick={item.onclick}>{@render face()}</button>{/if}
{/snippet}
{#snippet bar()}
  <div class="bar">
    {#if left}{@render end(left)}{:else}<i></i>{/if}
    {#if children}{@render children()}{:else if href}<a class="go" {href}>{label}{#if note}<span class="num">{note}</span>{/if}</a>{:else}<button type="button" class="go" data-haptic={haptics ? undefined : 'off'} {disabled} {onclick}>{label}{#if note}<span class="num">{note}</span>{/if}</button>{/if}
    {#if right}{@render end(right)}{:else}<i></i>{/if}
  </div>
{/snippet}
{#if !below}{@render bar()}{:else if bars.last === me}<Stand host={bars.host}>{@render bar()}</Stand>{/if}
<style>
  .bar { display: flex; align-items: stretch; height: 72px; border-radius: 36px; background: #151517; overflow: hidden; }
  .end, i { flex: none; width: 76px; display: grid; place-items: center; text-align: center; font-size: 1.14rem; font-weight: 540; text-decoration: none; color: #fff; transition: opacity .2s, transform .25s var(--spring); } .end:active:not(:disabled) { transform: scale(.86); }
  .go { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: center; gap: 9px; font-size: 1.34rem; font-weight: 560; letter-spacing: -.03em; text-align: center; line-height: 1.1; text-decoration: none; transition: transform .25s var(--spring), opacity .2s; } .go:active:not(:disabled) { transform: scale(.96); } .go span { font-weight: 450; opacity: .62; }
  .bar:has(.go:active:not(:disabled)) { background: #222226; } :is(.go, .end):focus-visible { outline-offset: -6px; border-radius: 30px; }
  @media (min-width: 900px) { .bar { background: #232327; } }
  @media (hover: hover) { .bar:has(.go:hover:not(:disabled)) { background: #2a2a2e; } }
</style>
