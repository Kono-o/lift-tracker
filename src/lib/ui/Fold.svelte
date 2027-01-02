<script lang="ts">
  import Burn from './Burn.svelte';
  import { lightFor } from './Glow.svelte';
  import type { Family } from './heat';
  import { artOf, type Art } from './Instrument.svelte';
  /** One of a stack of cards, each lying over the foot of the one before it: its name, its number, and what it has been doing, burning where the next one begins. */
  let { title, about = '', heat, value = '', unit = '', say = '', art = null, href, label }: { title: string; about?: string; heat: Family; value?: string | number | null; unit?: string; say?: string; art?: Art | null; href: string; label?: string } = $props();
  const has = $derived(value !== '' && value != null);
</script>
<a class="fold" {href} data-heat={heat} aria-label={label} style:--light={lightFor(heat)}>
  <span class="burn"><Burn plot={artOf(art, heat, false)} /></span>
  <span class="head"><b>{title}</b>{#if has}<span class="figure num">{value}{#if unit}<small>{unit}</small>{/if}</span>{/if}</span>
  <span class="about">{has ? about : say || about}</span>
</a>
<style>
  .fold { position: relative; display: flex; flex-direction: column; height: 200px; padding: 15px 20px 0; border-radius: 30px; color: #fff; text-decoration: none; background: var(--grain), linear-gradient(rgb(0 0 0 / .35), transparent 50%), var(--light) 0 0 / 100% 168px no-repeat, #000; isolation: isolate; overflow: hidden; box-shadow: 0 -1px 0 rgb(255 255 255 / .16); transition: transform .35s var(--out); }
  .fold + :global(.fold) { margin-top: -66px; } :global(.fold):last-child { height: 150px; }
  /* Each one is slid up from under the one before it. */
  .fold { animation: stack .7s var(--out) backwards; } :global(.fold):nth-child(2) { animation-delay: 50ms; } :global(.fold):nth-child(3) { animation-delay: 100ms; } :global(.fold):nth-child(n+4) { animation-delay: 150ms; } @keyframes stack { from { opacity: 0; transform: translateY(90px); } }
  .fold:active { transform: translateY(-7px); }
  .head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; } b { font-size: 1.44rem; font-stretch: 125%; font-weight: 430; letter-spacing: -.028em; line-height: 1.1; }
  .figure { font-size: 2.07rem; font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; line-height: .9; white-space: nowrap; } small { margin-left: 3px; font-size: .95rem; font-weight: 500; letter-spacing: 0; opacity: .8; }
  .about { margin-top: 1px; font-size: 1.02rem; font-weight: 530; line-height: 1.2; color: rgb(255 255 255 / .74); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .burn { position: absolute; z-index: -1; left: 0; right: 0; top: 52px; height: 92px; }
</style>
