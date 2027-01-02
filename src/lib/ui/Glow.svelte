<script lang="ts" module>
  import type { Look } from '$lib/app/stage.svelte';
  import type { Box, Figure } from './alive';
  const files = import.meta.glob<string>('./fields/*.webp', { eager: true, query: '?url', import: 'default' });
  const people = import.meta.glob<string>('./figures/*.webp', { eager: true, query: '?url', import: 'default' });
  const tiles = import.meta.glob<string>('./tiles/*.webp', { eager: true, query: '?url', import: 'default' });
  const looks = import.meta.glob<string>('./looks/*.webp', { eager: true, query: '?url', import: 'default' });
  const url = (family: string) => files[`./fields/${family}.webp`], look_ = (name: string) => looks[`./looks/${name}.webp`];
  export const lightOf = (name: string) => `url(${look_(name)})`;
  /** Kept so that every colour, and the light in every tile, is there, decoded, before the page that needs it. */
  const kept = new Map<string, HTMLImageElement>();
  const keep = (src: string) => { let pic = kept.get(src); if (!pic) { pic = new Image(); pic.src = src; void pic.decode().catch(() => undefined); kept.set(src, pic); } return pic; };
  export function readyFields() { for (const src of [...Object.values(files), ...Object.values(looks), ...Object.values(tiles), ...Object.values(people)]) keep(src); }
  export type Who = 'press' | 'lift' | 'run';
  /** Somebody at work, to lie in a field as heat. `box` is where there is room, `aim` which part of it is taken, and `cover` fills all of it. */
  export function person(who: Who, box: (field: HTMLElement) => Box | null, aim: readonly [number, number] = [1, 0], cover = false): Figure {
    const image = keep(people[`./figures/${who}.webp`]);
    return { key: who, image, gamma: who === 'press' ? .8 : .72, at(field) { const room = box(field); if (!room || !image.naturalWidth) return room; const [x, y, w, h] = room, k = Math[cover ? 'max' : 'min'](w / image.naturalWidth, h / image.naturalHeight), wide = image.naturalWidth * k, high = image.naturalHeight * k; return [x + (w - wide) * aim[0], y + (h - high) * aim[1], wide, high]; } };
  }
  /** Where an element lies in a field. */
  export const within = (node: HTMLElement | undefined) => (field: HTMLElement): Box | null => { if (!node) return null; const a = node.getBoundingClientRect(), b = field.getBoundingClientRect(); return a.width ? [a.left - b.left, a.top - b.top, a.width, a.height] : null; };
  /** How the pictures lie in a field: width and height as shares of it, and which part shows. */
  const LIE: Record<Exclude<Look, 'wave' | 'orb'>, [number, number, number, number]> = { rim: [1, 1, 0, 0], /* The same rim, pulled so far out that only part of it shows. */ dark: [1.18, 1.38, .5, 0], side: [1.5, 1.28, 1, 0] };
</script>
<script lang="ts">
  import { onMount } from 'svelte';
  
  import { alive, type Light } from './alive';
  import { FOOT, type FIELDS } from './heat';
  /**
   * Fills its parent with one smooth field of heat: a small still picture (`scripts/build-fields.mjs`) that costs nothing to show or scroll, with film grain over it.
   * The field in front moves as well, and can carry a shape of its own (see alive.ts). Less warm is the same picture lower and dimmer. Purely visual: what it stands for is always written on it.
   */
  let { family = 'ember', look = 'wave', warm = 1, live = false, figure = null }: { family?: keyof typeof FIELDS; /** How the light falls. Everything but a wave is from `scripts/build-looks.mjs`. */ look?: Look; /** How far it has warmed up, 0 to 1. */ warm?: number; /** Moves while someone is around. For the one big field of a page. */ live?: boolean; /** Heat with a shape that lies in the field. Only a living wave shows it. */ figure?: Figure | null } = $props();
  const heat = $derived(Math.max(0, Math.min(1, warm || 0))), still = $derived(`${look === 'orb' ? 'orb' : 'rim'}-${family === 'done' ? 'ember' : family}`), low = $derived((1 - heat) * .24), dim = $derived(.6 + .4 * heat);
  /** The colour before this one stays underneath until the new one has come up. */
  // svelte-ignore state_referenced_locally
  let under = $state(family), first = true;
  const fade = (node: HTMLElement) => { if (first) { first = false; return; } node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }).onfinish = () => { under = family; }; };
  /** The same light in the same place, in numbers. */
  function light(): Light {
    if (look === 'wave') return { kind: 'heat', ink: family, foot: family === 'done' ? FOOT.done : FOOT.other, low, dim, figure };
    const src = keep(look_(still));
    if (look === 'orb') return { kind: 'picture', src, at: (w, h) => { const wide = h * 260 / 120 / w; return [1 - wide, 0, wide, 1]; } };
    const [w, h, x, y] = LIE[look]; return { kind: 'picture', src, at: () => [(1 - w) * x, (1 - h) * y, w, h] };
  }
  let moving: ReturnType<typeof alive> | null = null;
  const move = (node: HTMLElement) => { const mine = moving = alive(node, light); return () => { mine.stop(); if (moving === mine) moving = null; }; };
  $effect(() => { void [family, look, heat, figure]; moving?.change(); });
  onMount(readyFields);
</script>
{#snippet picture(name: string)}<img src={url(name)} alt="" decoding="sync" draggable="false" style:transform={`translateY(${(low * 100).toFixed(2)}%)`} />{/snippet}
<div class="glow" aria-hidden="true" {@attach live ? move : undefined}>
  {#if look !== 'wave'}<div class={`still ${look}`} style:background-image={lightOf(still)}></div>
  {:else}<div class="heat" style:opacity={dim}>
    {#if under !== family}{@render picture(under)}{/if}
    {#key family}<div class="top" {@attach fade}>{@render picture(family)}</div>{/key}
  </div>{/if}
</div>
<style>
  .glow { position: absolute; inset: 0; z-index: -1; overflow: hidden; border-radius: inherit; pointer-events: none; background: #000; }
  .glow::after { content: ''; position: absolute; inset: 0; z-index: 2; background: var(--grain); }
  .glow :global(.alive) { position: absolute; inset: 0; width: 100%; height: 100%; }
  .still { position: absolute; inset: 0; background: 0 0 / 100% 100% no-repeat #000; } .orb { background-position: 100% 0; background-size: auto 100%; } .dark { background-size: 118% 138%; background-position: 50% 0; } .side { background-size: 150% 128%; background-position: 100% 0; }
  .heat, .top { position: absolute; inset: 0; } .heat { transition: opacity .6s var(--out); }
  img { position: absolute; left: 0; top: 0; width: 100%; height: 100%; transition: transform .6s var(--out); user-select: none; }
</style>
