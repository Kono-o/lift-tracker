<script lang="ts" module>
  const files = import.meta.glob<string>('./fields/*.webp', { eager: true, query: '?url', import: 'default' });
  const tiles = import.meta.glob<string>('./tiles/*.webp', { eager: true, query: '?url', import: 'default' });
  const looks = import.meta.glob<string>('./looks/*.webp', { eager: true, query: '?url', import: 'default' });
  const url = (family: string) => files[`./fields/${family}.webp`];
  export const lightOf = (name: string) => `url(${looks[`./looks/${name}.webp`]})`;
  /** Kept so that every colour, and the light in every tile, is there, decoded, before the page that needs it. */
  const kept: HTMLImageElement[] = [];
  export function readyFields() { if (!kept.length) for (const src of [...Object.values(files), ...Object.values(looks), ...Object.values(tiles)]) { const pic = new Image(); pic.src = src; void pic.decode().catch(() => undefined); kept.push(pic); } }
</script>
<script lang="ts">
  import { onMount } from 'svelte';
  import type { FIELDS } from './heat';
  import type { Look } from '$lib/app/stage.svelte';
  /**
   * Fills its parent with one smooth field of heat: a small still picture (`scripts/build-fields.mjs`), so it costs nothing to show, scroll or come back to.
   * Less warm is the same picture lower and dimmer. Purely visual: what it stands for is always written on it.
   */
  let { family = 'ember', look = 'wave', warm = 1, flip = family === 'jade' || family === 'iris' }: { family?: keyof typeof FIELDS; /** How the light falls. Everything but a wave is from `scripts/build-looks.mjs`. */ look?: Look; /** How far it has warmed up, 0 to 1. */ warm?: number; flip?: boolean } = $props();
  const heat = $derived(Math.max(0, Math.min(1, warm || 0)));
  /** The colour before this one stays underneath until the new one has come up. */
  // svelte-ignore state_referenced_locally
  let under = $state(family), first = true;
  const fade = (node: HTMLElement) => { if (first) { first = false; return; } node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }).onfinish = () => { under = family; }; };
  onMount(readyFields);
</script>
{#snippet picture(name: string, turned: boolean)}<img src={url(name)} alt="" decoding="sync" draggable="false" style:transform={`translateY(${((1 - heat) * 23.92).toFixed(2)}%)${turned ? ' scaleX(-1)' : ''}`} />{/snippet}
{#if look !== 'wave'}{@const name = family === 'done' ? 'ember' : family}<div class={`glow still ${look}`} style:background-image={lightOf(`${look === 'orb' ? 'orb' : 'rim'}-${name}`)} aria-hidden="true"></div>
{:else}<div class="glow" aria-hidden="true"><div class="heat" style:opacity={.55 + .45 * heat}>
  {#if under !== family}{@render picture(under, under === 'jade' || under === 'iris')}{/if}
  {#key family}<div class="top" {@attach fade}>{@render picture(family, flip)}</div>{/key}
</div></div>{/if}
<style>
  .glow { position: absolute; inset: 0; z-index: -1; overflow: hidden; border-radius: inherit; pointer-events: none; background: #030002; }
  .still { background: 0 0 / 100% 100% no-repeat #000; } .orb { background-position: 100% 0; background-size: auto 100%; } /* The same rim, pulled so far out that only part of it shows. */ .dark { background-size: 118% 138%; background-position: 50% 0; } .side { background-size: 150% 128%; background-position: 100% 0; }
  .heat, .top { position: absolute; inset: 0; } .heat { transition: opacity .6s var(--out); }
  /* 210 of the 878 rows of the picture wait above the field. */
  img { position: absolute; left: 0; top: -31.44%; width: 100%; height: 131.44%; transition: transform .6s var(--out); user-select: none; }
</style>
