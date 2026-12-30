<script lang="ts">
  import { heat } from './heat';
  /** A mirrored 5 by 5 pattern made from the account, so everyone has a picture without uploading one. */
  let { id, seed = null, size = 48 }: { id: string; seed?: string | null; size?: number } = $props();
  const cells = $derived.by(() => {
    let hash = 2166136261;
    for (const c of seed ? `${id}:${seed}` : id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
    const bits = Array.from({ length: 15 }, () => { hash = Math.imul(hash ^ (hash >>> 15), 2246822507) + 0x9e3779b9; return { on: ((hash >>> 16) & 1) === 1, warm: .3 + ((hash >>> 20) & 7) / 7 * .65 }; });
    return bits.flatMap(({ on, warm }, i) => { const x = Math.floor(i / 5), y = i % 5; return on ? x === 2 ? [[2, y, warm]] : [[x, y, warm], [4 - x, y, warm]] : []; });
  });
</script>
<svg width={size} height={size} viewBox="-1 -1 7 7" aria-hidden="true">{#each cells as [x, y, warm]}<rect x={x + .06} y={y + .06} width=".88" height=".88" rx=".16" fill={heat(warm)} />{/each}</svg>
<style>svg { border-radius: 28%; background: var(--plate); }</style>
