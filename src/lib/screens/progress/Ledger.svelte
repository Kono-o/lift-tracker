<script lang="ts">
  import { addDays, parseDateStr } from '$lib/dates';
  import { useStage, wide } from '$lib/app/stage.svelte';
  import Burn from '$lib/ui/Burn.svelte';
  import { canBurn } from '$lib/ui/plot';
  import Glow from '$lib/ui/Glow.svelte';
  import Stand from '$lib/ui/Stand.svelte';
  /** What the history opens with: every day of the past months as an ember, the heavier the day the hotter, and how many there have been. */
  let { today, startsOn, loads, count, since }: { today: string; startsOn: 0 | 1; /** How much was lifted on a day. */ loads: Map<string, number>; count: number; since: string } = $props();
  const stage = useStage(() => ({ heat: 'ember' as const, look: 'wave' as const, warm: .5 })), weeks = $derived(wide.current ? Math.max(26, Math.min(44, Math.ceil((Date.parse(today) - Date.parse([...loads.keys()].reduce((a, b) => a < b ? a : b, today))) / 6048e5) + 3)) : 19), STEP = 19;
  const first = $derived(addDays(today, -((parseDateStr(today)!.getDay() - startsOn + 7) % 7) - (weeks - 1) * 7)), high = $derived(Math.max(1, ...loads.values()));
  const points = $derived(Array.from({ length: weeks * 7 }, (_, i) => { const date = addDays(first, i), load = loads.get(date); return { date, x: 9.5 + Math.floor(i / 7) * STEP, y: 9.5 + (i % 7) * STEP, size: load == null ? 0 : 1 + Math.min(3, Math.floor(load / high * 4)) }; }).filter((p) => p.date <= today));
  /** Points of one size are one line to draw. A line without length and with round ends is a disc. */
  const sizes = $derived([0, 1, 2, 3, 4].map((size) => points.filter((p) => p.size === size && p.date !== today).map((p) => `M${p.x} ${p.y}h0`).join('')));
  const able = canBurn(), rows = $derived(Array.from({ length: 7 }, (_, d) => Array.from({ length: weeks }, (_, w) => { const load = loads.get(addDays(first, w * 7 + d)); return load == null ? 0 : .34 + .66 * load / high; })));
  const now = $derived(points.at(-1)!), WIDTH = [2.4, 8, 11, 13.5, 16];
</script>
{#snippet body()}<div class="ledger">
  <div class="embers" style:aspect-ratio={weeks / 7}>{#if able}<Burn plot={{ shape: 'cells', rows, inks: ['ember'], fill: .62 }} />{/if}<svg viewBox={`0 0 ${weeks * STEP} ${7 * STEP}`} stroke-linecap="round" aria-hidden="true">{#each sizes as d, i}{#if d && (!i || !able)}<path {d} stroke="#fff" stroke-width={WIDTH[i]} opacity={i ? .62 + i * .095 : .34} />{/if}{/each}<path d={`M${now.x} ${now.y}h0`} stroke="var(--now)" stroke-width={able ? 6 : Math.max(7, WIDTH[now.size])} /></svg></div>
  <p class="opens"><b>{count}</b><span>{count === 1 ? 'workout' : 'workouts'}{since ? ` since ${since}` : ''}</span></p>
</div>{/snippet}
{#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{:else}<section class="field"><Glow family="ember" />{@render body()}</section>{/if}
<style>
  .ledger { flex: 1; display: flex; flex-direction: column; gap: 24px; padding: 16px 26px 24px 28px; } .embers { position: relative; width: 100%; } svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  p { display: flex; flex-direction: column; gap: 6px; } b { font-size: 4.5rem; font-stretch: 125%; font-weight: 340; letter-spacing: -.012em; line-height: .86; } span { font-size: 1.05rem; font-weight: 500; }
  @media (min-width: 900px) { .ledger { flex-direction: row-reverse; align-items: flex-end; justify-content: space-between; gap: 50px; padding: 10px 40px 34px 34px; } .embers { width: auto; max-width: 74%; height: 190px; } b { font-size: 5.6rem; } }
</style>
