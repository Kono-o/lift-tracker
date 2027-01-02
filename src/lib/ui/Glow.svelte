<script lang="ts" module>
  const files = import.meta.glob<string>('./fields/*.webp', { eager: true, query: '?url', import: 'default' });
  const tiles = import.meta.glob<string>('./tiles/*.webp', { eager: true, query: '?url', import: 'default' });
  const looks = import.meta.glob<string>('./looks/*.webp', { eager: true, query: '?url', import: 'default' });
  const url = (family: string) => files[`./fields/${family}.webp`], look_ = (name: string) => looks[`./looks/${name}.webp`];
  export const lightOf = (name: string) => `url(${look_(name)})`;
  /** Kept so that every colour, and the light in every tile, is there, decoded, before the page that needs it. */
  const kept = new Map<string, HTMLImageElement>();
  const keep = (src: string) => { let pic = kept.get(src); if (!pic) { pic = new Image(); pic.src = src; void pic.decode().catch(() => undefined); kept.set(src, pic); } return pic; };
  export function readyFields() { for (const src of [...Object.values(files), ...Object.values(looks), ...Object.values(tiles)]) keep(src); }
  /** How the pictures lie in a field: width and height as shares of it, and which part shows. */
  const LIE: Record<Exclude<Look, 'wave' | 'orb'>, [number, number, number, number]> = { rim: [1, 1, 0, 0], /* The same rim, pulled so far out that only part of it shows. */ dark: [1.18, 1.38, .5, 0], side: [1.5, 1.28, 1, 0] };
</script>
<script lang="ts">
  import { onMount } from 'svelte';
  import type { FIELDS } from './heat';
  import type { Look } from '$lib/app/stage.svelte';
  import { alive, type Light } from './alive';
  /**
   * Fills its parent with one smooth field of heat: a small still picture (`scripts/build-fields.mjs`) that costs nothing to show or scroll, with film grain over it.
   * The field in front moves as well (see alive.ts). Less warm is the same picture lower and dimmer. Purely visual: what it stands for is always written on it.
   */
  let { family = 'ember', look = 'wave', warm = 1, flip = family === 'jade' || family === 'iris', live = false }: { family?: keyof typeof FIELDS; /** How the light falls. Everything but a wave is from `scripts/build-looks.mjs`. */ look?: Look; /** How far it has warmed up, 0 to 1. */ warm?: number; flip?: boolean; /** Moves while someone is around. For the one big field of a page. */ live?: boolean } = $props();
  const heat = $derived(Math.max(0, Math.min(1, warm || 0))), still = $derived(`${look === 'orb' ? 'orb' : 'rim'}-${family === 'done' ? 'ember' : family}`);
  /** The colour before this one stays underneath until the new one has come up. */
  // svelte-ignore state_referenced_locally
  let under = $state(family), first = true;
  const fade = (node: HTMLElement) => { if (first) { first = false; return; } node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }).onfinish = () => { under = family; }; };
  /** The same picture in the same place, in numbers. */
  function light(): Light {
    if (look === 'wave') { const top = -.3144 + (1 - heat) * .2392 * 1.3144; return { src: keep(url(family)), at: () => [0, top, 1, 1.3144], flip, dim: .55 + .45 * heat }; }
    const src = keep(look_(still));
    if (look === 'orb') return { src, at: (w, h) => { const wide = h * 260 / 120 / w; return [1 - wide, 0, wide, 1]; }, flip: false, dim: 1 };
    const [w, h, x, y] = LIE[look]; return { src, at: () => [(1 - w) * x, (1 - h) * y, w, h], flip: false, dim: 1 };
  }
  let moving: ReturnType<typeof alive> | null = null;
  const move = (node: HTMLElement) => { const mine = moving = alive(node, light); return () => { mine.stop(); if (moving === mine) moving = null; }; };
  $effect(() => { void [family, look, heat, flip]; moving?.change(); });
  onMount(readyFields);
</script>
{#snippet picture(name: string, turned: boolean)}<img src={url(name)} alt="" decoding="sync" draggable="false" style:transform={`translateY(${((1 - heat) * 23.92).toFixed(2)}%)${turned ? ' scaleX(-1)' : ''}`} />{/snippet}
<div class="glow" aria-hidden="true" {@attach live ? move : undefined}>
  {#if look !== 'wave'}<div class={`still ${look}`} style:background-image={lightOf(still)}></div>
  {:else}<div class="heat" style:opacity={.55 + .45 * heat}>
    {#if under !== family}{@render picture(under, under === 'jade' || under === 'iris')}{/if}
    {#key family}<div class="top" {@attach fade}>{@render picture(family, flip)}</div>{/key}
  </div>{/if}
</div>
<style>
  .glow { position: absolute; inset: 0; z-index: -1; overflow: hidden; border-radius: inherit; pointer-events: none; background: #030002; }
  .glow::after { content: ''; position: absolute; inset: 0; z-index: 2; background: var(--grain); }
  .glow :global(.alive) { position: absolute; inset: 0; width: 100%; height: 100%; }
  .still { position: absolute; inset: 0; background: 0 0 / 100% 100% no-repeat #000; } .orb { background-position: 100% 0; background-size: auto 100%; } .dark { background-size: 118% 138%; background-position: 50% 0; } .side { background-size: 150% 128%; background-position: 100% 0; }
  .heat, .top { position: absolute; inset: 0; } .heat { transition: opacity .6s var(--out); }
  /* 210 of the 878 rows of the picture wait above the field. */
  img { position: absolute; left: 0; top: -31.44%; width: 100%; height: 131.44%; transition: transform .6s var(--out); user-select: none; }
</style>
