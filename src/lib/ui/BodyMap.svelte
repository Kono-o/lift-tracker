<script lang="ts">
  import { ASPECT, atlas, drawing } from './body';
  import Burn from './Burn.svelte';
  import { heat, type Family } from './heat';
  import { canBurn } from './plot';
  /** Front and back of a body under a thermal camera. The more a muscle did, the hotter it is. A list next to it has the numbers, and with `onpick` a muscle can be tapped. */
  let { levels, label = 'Muscles that were trained', family = 'ember', onpick }: { /** Muscle id to a share from 0 to 1. */ levels: ReadonlyMap<number, number>; label?: string; family?: Family; /** Gets the number of the muscle in the drawing. */ onpick?: (muscle: number) => void } = $props();
  const able = canBurn();
  const fill = (n: number) => n <= 0 ? '#222226' : heat(.2 + Math.min(1, n) * .66, family);
  // The drawings are our own files; only the fills are added.
  const paint = (svg: string) => svg.replace(/<g id="muscle-(\d+)" class="muscle-overlay"/g, (_, m) => `<g class="muscle" style="fill:${fill(levels.get(Number(m)) ?? 0)}"`);
  const rows = $derived([Array.from({ length: 32 }, (_, id) => Math.min(1, levels.get(id) ?? 0))]);
  async function tap(e: MouseEvent) { const at = (e.currentTarget as HTMLElement).getBoundingClientRect(), id = (await atlas()).muscle((e.clientX - at.left) / at.width, (e.clientY - at.top) / at.height); if (id) onpick?.(id); }
</script>
{#if able}
  <!-- The buttons around it do the same for keys and readers. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <div class="burning" class:taps={onpick} style:aspect-ratio={ASPECT} role="img" aria-label={label} onclick={onpick ? tap : undefined}>{#await atlas() then { map }}<Burn plot={{ shape: 'body', rows, inks: [family], map }} />{:catch}<!-- The list says the same. -->{/await}</div>
{:else}{#await drawing()}<div class="map" aria-hidden="true"><div class="blank"></div><div class="blank"></div></div>
{:then sides}<div class="map" role="img" aria-label={label}>{#each sides as side}<div>{@html paint(side)}</div>{/each}</div>
{:catch}<!-- The list says the same. -->{/await}{/if}
<style>
  .burning { position: relative; width: 100%; max-width: 420px; margin: 0 auto; } .taps { cursor: pointer; }
  .map { display: flex; justify-content: center; gap: 12%; }
  .map > div { position: relative; flex: 0 1 138px; } .blank { aspect-ratio: 200 / 369; }
  .map :global(svg) { width: 100%; height: auto; position: relative; }
  .map :global(.body-silhouette) { fill: #141416; stroke: rgb(255 255 255 / .14); stroke-width: .5; }
  .map :global(.muscle) { stroke: #000; stroke-width: .5; transition: fill .5s; }
</style>
