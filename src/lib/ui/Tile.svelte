<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Family } from './heat';
  /** A tile with a bright rim and a deep middle. Name and subject on top, one figure, one small instrument, a word or two at the foot. */
  let { title, about = '', heat, value = '', unit = '', say = '', foot = '', end = '', soft = false, disabled = false, label, onclick, href, children }: {
    title: string; /** What is measured, under the title. */ about?: string; heat: Family; value?: string | number | null; unit?: string; /** Words instead of a number. */ say?: string; foot?: string; end?: string; /** Dimmed, for tiles without a figure yet. */ soft?: boolean; disabled?: boolean; label?: string; onclick?: () => void; href?: string; /** An instrument. */ children?: Snippet;
  } = $props();
</script>
{#snippet inside()}
  <span class="name"><b>{title}</b>{#if about}<span class="about">{about}</span>{/if}</span>
  {#if value !== '' && value != null}<span class="figure num">{value}{#if unit}<sup><span class="sr">&nbsp;</span>{unit}</sup>{/if}</span>{:else if say}<span class="say">{say}</span>{/if}
  {#if children}<span class="art">{@render children()}</span>{/if}
  {#if foot || end}<span class="foot"><span>{foot}</span><span>{end}</span></span>{/if}
{/snippet}
{#if href}<a class="tile" class:soft data-heat={heat} {href} aria-label={label}>{@render inside()}</a>
{:else if onclick}<button type="button" class="tile" class:soft data-heat={heat} {disabled} {onclick} aria-label={label}>{@render inside()}</button>
{:else}<div class="tile" class:soft data-heat={heat}>{@render inside()}</div>{/if}
<style>
  .tile { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; width: 100%; min-width: 0; min-height: 180px; padding: 14px 17px; border-radius: var(--r); text-align: left; text-decoration: none; color: #fff; background: var(--t-rim); transition: transform .35s var(--spring), filter .25s; }
  /* Bright at the rim, and two soft blocks that fall away towards the middle. */
  .tile::before, .tile::after { content: ''; position: absolute; z-index: -1; transform: translateZ(0); } .tile::before { inset: 12%; border-radius: 36px; background: var(--t-mid); filter: blur(18px); } .tile::after { inset: 26% 22%; border-radius: 40px; background: var(--t-core); filter: blur(20px); }
  /* Nothing measured yet: the same tile with its light turned down. */
  .soft { background: #141417; } .soft::before { background: var(--t-mid); opacity: .42; inset: 34% 20%; } .soft::after { opacity: 0; }
  :is(a, button).tile:active:not(:disabled) { transform: scale(.965); } .tile:disabled { opacity: 1; }
  @media (hover: hover) { :is(a, button).tile:hover:not(:disabled) { filter: brightness(1.1); } }
  .name { display: flex; flex-direction: column; font-size: 1.04rem; line-height: 1.2; } .name b { font-weight: 600; } .about { color: rgb(255 255 255 / .66); font-weight: 530; }
  .figure { position: relative; align-self: center; margin: auto 0 0; padding-top: 8px; font-size: 2.3rem; font-weight: 400; line-height: 1; letter-spacing: -.05em; white-space: nowrap; } .figure:last-child, .figure:has(+ .foot) { margin-bottom: auto; } sup { position: absolute; left: calc(100% + 3px); top: 9px; font-size: .88rem; line-height: 1; font-weight: 500; letter-spacing: 0; color: rgb(255 255 255 / .72); }
  .say { align-self: center; margin: auto 0; padding: 6px 0; font-size: 1.24rem; font-weight: 520; line-height: 1.15; text-align: center; letter-spacing: -.03em; text-wrap: balance; }
  .art { display: grid; place-items: center; flex: 1; width: 100%; min-height: 40px; padding: 6px 0; } .art :global(svg) { max-width: 100%; }
  .foot { display: flex; justify-content: space-between; gap: 8px; font-size: .9rem; font-weight: 500; line-height: 1.2; color: rgb(255 255 255 / .8); } .foot span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .foot span:last-child { flex: none; }
</style>
