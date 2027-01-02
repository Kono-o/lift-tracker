<script lang="ts" module>
  /** Both drawings, read once and kept for every map. */
  let drawings: Promise<[string, string]> | null = null;
  const load = () => drawings ??= Promise.all(['front', 'back'].map((side) => fetch(`/svg/${side}.svg`).then((res) => { if (!res.ok) throw new Error(`No ${side} drawing`); return res.text(); }))).catch((cause) => { drawings = null; throw cause; }) as Promise<[string, string]>;
</script>
<script lang="ts">
  import { heat, type Family } from './heat';
  /** Front and back of a body under a thermal camera. The more a muscle did, the hotter it is. A list next to it has the numbers. */
  let { levels, label = 'Muscles that were trained', family = 'ember' }: { /** Muscle id to a share from 0 to 1. */ levels: ReadonlyMap<number, number>; label?: string; family?: Family } = $props();
  const fill = (n: number) => n <= 0 ? '#222226' : heat(.2 + Math.min(1, n) * .66, family);
  // The drawings are our own files; only the fills are added.
  const paint = (svg: string) => svg.replace(/<g id="muscle-(\d+)" class="muscle-overlay"/g, (_, m) => `<g class="muscle" style="fill:${fill(levels.get(Number(m)) ?? 0)}"`);
</script>
{#await load()}<div class="map" aria-hidden="true"><div class="blank"></div><div class="blank"></div></div>
{:then sides}
  <div class="map" role="img" aria-label={label}>
    {#each sides as side}<div><span class="glow" aria-hidden="true">{@html paint(side)}</span>{@html paint(side)}</div>{/each}
  </div>
{:catch}<!-- The list says the same. -->{/await}
<style>
  .map { display: flex; justify-content: center; gap: 12%; }
  .map > div { position: relative; flex: 0 1 138px; } .blank { aspect-ratio: 200 / 369; }
  /* The same drawing out of focus underneath: warmth spreading past the skin. */
  .glow { position: absolute; inset: 0; filter: blur(14px) saturate(1.3); opacity: .75; pointer-events: none; } .glow :global(.body-silhouette) { opacity: 0; }
  .map :global(svg) { width: 100%; height: auto; position: relative; }
  .map :global(.body-silhouette) { fill: #141416; stroke: rgb(255 255 255 / .14); stroke-width: .5; }
  .map :global(.muscle) { stroke: #000; stroke-width: .5; transition: fill .5s; }
</style>
