<script lang="ts">
  import type { Week } from '$lib/training/analytics';
  import { dateShort, many, percent, round } from '$lib/app/fmt';
  import Burn from '$lib/ui/Burn.svelte';
  import { canBurn } from '$lib/ui/plot';
  import Stand from '$lib/ui/Stand.svelte';
  import { useStage } from '$lib/app/stage.svelte';
  import { toDisplayLoad, type LoadUnits } from '$lib/units';
  /** Twelve weeks as pillars of heat in the page's field. Slide a finger along them to read any week. */
  let { weeks, units }: { weeks: Week[]; units: LoadUnits } = $props();
  const modes = [['volume', 'Volume'], ['sets', 'Sets'], ['minutes', 'Time'], ['sessions', 'Workouts']] as const;
  let mode = $state<typeof modes[number][0]>('volume'), at = $state(11);
  const values = $derived(weeks.map((w) => w[mode])), high = $derived(Math.max(1, ...values));
  const figure = $derived.by((): [string, string] => {
    const v = values[at];
    if (mode === 'volume') { const n = toDisplayLoad(v, units); return n >= 1000 ? [(n / 1000).toFixed(1), units === 'lb' ? 'thousand lb' : 'tonnes'] : [String(round(n)), units]; }
    if (mode === 'minutes') return v >= 60 ? [`${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`, 'hours'] : [String(Math.round(v)), 'minutes'];
    return [String(Math.round(v)), many(Math.round(v), mode === 'sets' ? 'set' : 'workout').replace(/^\S+ /, '')];
  });
  /** A week that is still going is not compared: it would always look worse. */
  const change = $derived(at > 0 && at < 11 && values[at - 1] && values[at] ? (values[at] - values[at - 1]) / values[at - 1] : 0);
  const when = $derived(at === 11 ? 'this week so far' : `in the week of ${dateShort(weeks[at].start)}${Math.abs(change) >= .01 ? `, ${change > 0 ? 'up' : 'down'} ${percent(Math.abs(change))}` : ''}`);
  const able = canBurn();
  const stage = useStage(() => ({ heat: 'cobalt' }));
</script>
{#snippet body()}<div class="weeks">
  <p class="read"><b class="num">{figure[0]}</b><span>{figure[1]} {when}</span></p>
  <div class="plot">
    {#if able}<Burn plot={{ shape: 'bars', rows: [values.map((v) => v ? Math.max(.1, v / high) : 0)], inks: ['cobalt'], bed: true, lit: at, fill: .66, inset: [0, 18, 0, 0] }} /><b class="needle" style:left={`${(at + .5) / 12 * 100}%`}></b>
    {:else}{#each values as v, i (weeks[i].start)}<span class:at={i === at}><i style:height={`${v ? Math.max(12, v / high * 100) : 6}%`}></i></span>{/each}{/if}
    <input type="range" aria-label="Training week" aria-valuetext={`${dateShort(weeks[at].start)}, ${figure.join(' ')}`} min="0" max="11" step="1" bind:value={at} />
  </div>
</div>{/snippet}
{#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{:else}<div class="field">{@render body()}</div>{/if}
<div class="words" role="group" aria-label="Training measure">{#each modes as [key, name] (key)}<button type="button" aria-pressed={mode === key} onclick={() => mode = key}>{name}</button>{/each}</div>
<style>
  .weeks { flex: 1; display: flex; flex-direction: column; gap: 20px; padding: 8px 26px 26px 28px; } .read { display: flex; flex-direction: column; gap: 6px; } b { font-size: 4.68rem; font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; line-height: .92; } .read span { font-size: 1.07rem; font-weight: 500; }
  .plot { position: relative; display: grid; grid-template-columns: repeat(12, 1fr); gap: clamp(7px, 2.6vw, 16px); height: clamp(160px, 25svh, 250px); margin-top: auto; padding-top: 18px; } .plot span { position: relative; display: flex; align-items: flex-end; }
  .needle { position: absolute; top: 2px; margin-left: -5.5px; border: 5.5px solid transparent; border-top: 8px solid var(--now); border-bottom: 0; transition: left .3s var(--out); }
  i { position: relative; width: 100%; border-radius: 99px; background: linear-gradient(rgb(255 255 255 / .62), rgb(255 255 255 / .14)); transition: height .6s var(--out); } .at i { background: linear-gradient(#fff, rgb(255 255 255 / .5)); } .at i::before { content: ''; position: absolute; left: 50%; top: -15px; margin-left: -6px; border: 6px solid transparent; border-top: 9px solid var(--now); border-bottom: 0; }
  input { position: absolute; inset: -4px 0; width: 100%; height: calc(100% + 8px); opacity: 0; margin: 0; cursor: ew-resize; touch-action: pan-y; } .plot:focus-within:has(:focus-visible) { outline: 2px solid #fff; outline-offset: 8px; border-radius: 14px; }
  @media (min-width: 900px) { .weeks { flex-direction: row; align-items: flex-end; gap: 60px; padding: 10px 40px 36px 34px; } .read { width: 300px; } b { font-size: 5.94rem; font-stretch: 125%; } .plot { flex: 1; height: 260px; gap: 20px; } i { max-width: 54px; margin-inline: auto; } }
</style>
