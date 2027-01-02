<script lang="ts">
  import type { Week } from '$lib/training/analytics';
  import { dateShort, many, span } from '$lib/app/fmt';
  import { formatVolume, type LoadUnits } from '$lib/units';
  import { haptic } from '$lib/haptics';
  import DotNum from '$lib/ui/DotNum.svelte';
  import { heat } from '$lib/ui/heat';
  import Tabs from '$lib/ui/Tabs.svelte';
  /** Twelve weeks as pillars. Slide a finger along them to read any week. */
  let { weeks, units }: { weeks: Week[]; units: LoadUnits } = $props();
  const modes = [['volume', 'Volume'], ['sets', 'Sets'], ['minutes', 'Time'], ['sessions', 'Workouts']] as const;
  let mode = $state<typeof modes[number][0]>('volume'), at = $state(11);
  const values = $derived(weeks.map((w) => w[mode])), high = $derived(Math.max(1, ...values));
  const reading = $derived(mode === 'volume' ? formatVolume(values[at], units) : mode === 'minutes' ? span(values[at]) : many(Math.round(values[at]), mode === 'sets' ? 'set' : 'workout'));
  const figure = $derived(/^([\d.,]+) ([^\d]+)$/.exec(reading));
</script>
<div class="weeks">
  <div class="read">{#if figure}<DotNum text={figure[1]} size={58} label="" /><span aria-hidden="true">{figure[2]}</span><span class="sr">{reading}</span>{:else}<b>{reading}</b>{/if}</div>
  <p class="small">{at === 11 ? 'This week so far' : `Week of ${dateShort(weeks[at].start)}`}</p>
  <div class="plot">
    {#each values as v, i (weeks[i].start)}<i class:at={i === at} style:height={v ? `${Math.max(9, v / high * 100)}%` : '8px'} style:background={v ? i === at ? `linear-gradient(${heat(.9)}, ${heat(.68)} 30%, ${heat(.4)})` : `linear-gradient(${heat(.2 + v / high * .36)}, ${heat(.14 + v / high * .1)})` : 'var(--control)'}></i>{/each}
    <input type="range" aria-label="Training week" aria-valuetext={`${dateShort(weeks[at].start)}, ${reading}`} min="0" max="11" step="1" bind:value={at} oninput={() => haptic('select')} />
  </div>
  <div class="dates small"><span>{dateShort(weeks[0].start)}</span><span>{dateShort(weeks[11].start)}</span></div>
  <div role="group" aria-label="Training measure"><Tabs names={modes.map((m) => m[1])} value={modes.find((m) => m[0] === mode)![1]} onpick={(name) => mode = modes.find((m) => m[1] === name)![0]} label="Measure" /></div>
</div>
<style>
  .weeks { display: flex; flex-direction: column; gap: 8px; } .read { display: flex; align-items: flex-end; gap: 12px; min-height: 58px; font-size: 1.2rem; line-height: 1; } b { font-size: 3.6rem; font-weight: 440; letter-spacing: -.055em; line-height: .95; }
  .plot { position: relative; display: grid; grid-template-columns: repeat(12, 1fr); gap: 5px; align-items: end; height: clamp(180px, 25svh, 250px); margin-top: 18px; } i { border-radius: 14px; transition: height .6s var(--out), box-shadow .2s; } .at { box-shadow: 0 0 0 2px #000, 0 0 0 4px #fff; }
  input { position: absolute; inset: -4px 0; width: 100%; height: calc(100% + 8px); opacity: 0; margin: 0; cursor: ew-resize; touch-action: pan-y; } .plot:focus-within:has(:focus-visible) { outline: 2px solid #fff; outline-offset: 8px; border-radius: 14px; }
  .dates { display: flex; justify-content: space-between; }
</style>
