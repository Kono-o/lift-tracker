<script lang="ts">
  import Burn from './Burn.svelte';
  import type { Family } from './heat';
  import { artOf, type Art } from './Instrument.svelte';
  /** One value that leads somewhere: its name, the figure, and under it what it has been doing, burning along the foot. Without a figure the ground lies low and waits. */
  let { title, about = '', heat, value = '', unit = '', say = '', foot = '', end = '', art = null, disabled = false, label, onclick, href }: {
    title: string; /** What is measured, or since when. */ about?: string; heat: Family; value?: string | number | null; unit?: string; /** Words instead of a number. */ say?: string; foot?: string; end?: string; art?: Art | null; disabled?: boolean; label?: string; onclick?: () => void; href?: string;
  } = $props();
</script>
{#snippet inside()}
  <span class="burn"><Burn plot={artOf(art, heat)} /></span>
  <span class="name"><b>{title}</b><span class="about">{foot || about}</span></span>
  {#if value !== '' && value != null}<span class="figure num">{value}{#if unit}<small>&nbsp;{unit}</small>{/if}</span>{:else if say}<span class="say">{say}</span>{/if}
  {#if end}<span class="end num">{end}</span>{/if}
{/snippet}
{#if href}<a class="tile" data-heat={heat} {href} aria-label={label}>{@render inside()}</a>
{:else if onclick}<button type="button" class="tile" data-heat={heat} {disabled} {onclick} aria-label={label}>{@render inside()}</button>
{:else}<div class="tile" data-heat={heat}>{@render inside()}</div>{/if}
<style>
  .tile { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; width: 100%; min-width: 0; min-height: 186px; padding: 14px 16px; border-radius: var(--r); text-align: left; text-decoration: none; color: #fff; background: #0c0c0e; transition: transform .35s var(--spring); } .tile::after { content: ''; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px rgb(255 255 255 / .07); pointer-events: none; }
  :is(a, button).tile:active:not(:disabled) { transform: scale(.965); } .tile:disabled { opacity: 1; } @media (hover: hover) { :is(a, button).tile:hover:not(:disabled)::after { box-shadow: inset 0 0 0 1px rgb(255 255 255 / .2); } }
  .burn { position: absolute; z-index: -1; inset: 46% 0 0; }
  .name { display: flex; flex-direction: column; font-size: 1.06rem; font-stretch: 106%; line-height: 1.22; } .name b { font-weight: 540; } .about { font-size: .9rem; font-stretch: 100%; color: var(--soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .figure, .say { margin-top: 9px; font-stretch: 125%; letter-spacing: -.035em; line-height: 1; } .figure { font-size: 2.3rem; font-weight: 360; white-space: nowrap; } small { font-size: .95rem; font-stretch: 108%; font-weight: 480; letter-spacing: 0; color: var(--soft); } .say { font-size: 1.3rem; font-weight: 430; line-height: 1.08; text-wrap: balance; }
  .end { position: absolute; right: 16px; top: 14px; font-weight: 520; }
</style>
