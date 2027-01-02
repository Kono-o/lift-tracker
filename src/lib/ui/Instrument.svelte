<script lang="ts" module>
  import type { Plot } from './plot';
  import { ridge } from './plot';
  import { swell } from './swell';
  import { clamp, type Family } from './heat';
  /** A small reading. `line` and `bars` take values from 0 to 1, `swell` and `stairs` a share. Without either the ground lies low and waits. */
  export type Art = { kind: 'line' | 'bars' | 'swell' | 'stairs'; share?: number | null; values?: (number | null)[] };
  const STEPS = 15;
  export function artOf(art: Art | null | undefined, heat: Family, edge = true): Plot {
    const { kind, share = null, values = [] } = art ?? { kind: 'swell' as const }, inks = [heat], inset = [0, 8, 0, edge ? -2 : 0] as const;
    if (kind === 'line' && values.length > 1) return { shape: 'ridge', inks, inset, rows: [ridge(values.map((v, i) => ({ x: i / (values.length - 1), y: .24 + .68 * clamp(v ?? 0) })))] };
    if (kind === 'bars' && values.length) return { shape: 'bars', inks, inset, bed: true, fill: .66, lit: values.length - 1, rows: [values.map((v) => v == null ? 0 : Math.max(.12, clamp(v)))] };
    if (kind === 'stairs' && share != null) return { shape: 'bars', inks, inset, bed: true, fill: .62, rows: [Array.from({ length: STEPS }, (_, i) => i < Math.round(clamp(share) * STEPS) ? .2 + .78 * i / (STEPS - 1) : 0)] };
    return { shape: 'ridge', inks, inset, rows: [swell(share == null ? null : clamp(share, .04, .96), clamp(share ?? 0))] };
  }
</script>
<script lang="ts">
  import Burn from './Burn.svelte';
  /** A small reading that burns. Purely visual: the number it stands for is always written next to it. */
  let { kind, share = null, values = [], height = 44, heat = 'ember' }: Art & { height?: number; heat?: Family } = $props();
</script>
<div style:height={`${height}px`}><Burn plot={artOf({ kind, share, values }, heat, false)} /></div>
<style>div { position: relative; width: 100%; }</style>
