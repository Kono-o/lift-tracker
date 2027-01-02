<script lang="ts" module>
  const files = import.meta.glob<string>('./tiles/*.webp', { eager: true, query: '?url', import: 'default' });
</script>
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Family } from './heat';
  /** One of a stack of cards, each lying over the foot of the one before it: its name, its number, and the top of its instrument. */
  let { title, about = '', heat, value = '', unit = '', say = '', soft = false, href, label, children }: { title: string; about?: string; heat: Family; value?: string | number | null; unit?: string; say?: string; soft?: boolean; href: string; label?: string; children?: Snippet } = $props();
  const has = $derived(value !== '' && value != null);
</script>
<a class="fold" {href} data-heat={heat} aria-label={label} style:--light={`url(${files[`./tiles/${heat}${soft ? '-soft' : ''}.webp`]})`}>
  <span class="head"><b>{title}</b>{#if has}<span class="figure num">{value}{#if unit}<small>{unit}</small>{/if}</span>{/if}</span>
  <span class="about">{has ? about : say || about}</span>
  {#if children}<span class="art">{@render children()}</span>{/if}
</a>
<style>
  .fold { position: relative; display: flex; flex-direction: column; height: 190px; padding: 15px 20px 0; border-radius: 30px; color: #fff; text-decoration: none; background: var(--grain), var(--light) center / 104% 116% no-repeat, #141417; transition: transform .35s var(--out); }
  .fold + :global(.fold) { margin-top: -66px; } :global(.fold):last-child { height: 158px; }
  /* Each one is slid up from under the one before it. */
  .fold { animation: stack .7s var(--out) backwards; } :global(.fold):nth-child(2) { animation-delay: 50ms; } :global(.fold):nth-child(3) { animation-delay: 100ms; } :global(.fold):nth-child(n+4) { animation-delay: 150ms; } @keyframes stack { from { opacity: 0; transform: translateY(90px); } }
  .fold:active { transform: translateY(-7px); }
  .head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; } b { font-size: 1.44rem; font-stretch: 125%; font-weight: 430; letter-spacing: -.028em; line-height: 1.1; }
  .figure { font-size: 2.07rem; font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; line-height: .9; white-space: nowrap; } small { margin-left: 3px; font-size: .95rem; font-weight: 500; letter-spacing: 0; opacity: .8; }
  .about { margin-top: 1px; font-size: 1.02rem; font-weight: 530; line-height: 1.2; color: rgb(255 255 255 / .74); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .art { margin-top: 10px; }
</style>
