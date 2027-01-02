<script lang="ts" module>
  import { FAMILIES, type Family } from './heat';
  const NAMES = (Object.keys(FAMILIES) as Family[]).filter((name) => name !== 'silver');
  /** The colour that belongs to someone's picture. */
  export const familyOf = (id: string, seed: string | null = null): Family => NAMES[[...`${id}${seed ?? ''}`].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % NAMES.length];
</script>
<script lang="ts">
  import { heat } from './heat';
  /** A mirrored 5 by 5 pattern of dots made from the account, so everyone has a picture without uploading one. */
  let { id, seed = null, size = 48 }: { id: string; seed?: string | null; size?: number } = $props();
  const cells = $derived.by(() => {
    let hash = 2166136261;
    for (const c of seed ? `${id}:${seed}` : id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
    const bits = Array.from({ length: 15 }, () => { hash = Math.imul(hash ^ (hash >>> 15), 2246822507) + 0x9e3779b9; return { on: ((hash >>> 16) & 1) === 1, warm: .3 + ((hash >>> 20) & 7) / 7 * .65 }; });
    return bits.flatMap(({ on, warm }, i) => { const x = Math.floor(i / 5), y = i % 5; return on ? x === 2 ? [[2, y, warm]] : [[x, y, warm], [4 - x, y, warm]] : []; });
  });
  const family = $derived(familyOf(id, seed));
</script>
<svg width={size} height={size} viewBox="-1.4 -1.4 7.8 7.8" aria-hidden="true" style:background={heat(.13, family)}>{#each cells as [x, y, warm]}<circle cx={x + .5} cy={y + .5} r=".45" fill={heat(warm, family)} />{/each}</svg>
<style>svg { border-radius: 50%; }</style>

