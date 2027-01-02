<script lang="ts">
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { nice, timer } from '$lib/app/fmt';
  import { targetText } from '$lib/app/routines';
  import type { Brief } from '$lib/coach/session';
  import { peaksOf } from '$lib/app/peaks';
  import { heat } from '$lib/ui/heat';
  import { formatLoad } from '$lib/units';
  import { kit } from '$lib/training/kit.svelte';
  import { fitLift, fitTip } from '$lib/training/places';
  /** The lifts of a workout, a line each: how much, how often, what it was last time and what the coach says about it. */
  let { exercises, brief = null }: { exercises: Exercise[]; brief?: Brief | null } = $props();
  const app = useApp(), lifts = $derived(new Map(brief?.lifts.map((row) => [row.lift.id, row])));
  /** The same shares that raise the ridges of the field above. */
  const peaks = $derived(peaksOf(exercises));
  const goal = (ex: Exercise) => { const l = lifts.get(ex.id)?.lift; return l ? `${l.sets} × ${l.timed ? timer(l.seconds) : `${l.reps}${l.repsMax ? `–${l.repsMax}` : ''}`}` : targetText(ex); };
  const load = (ex: Exercise) => { const l = lifts.get(ex.id)?.lift, kg = fitLift({ ...ex, current_weight: l ? l.kg : ex.current_weight }, kit.place, true).current_weight; return kg ? formatLoad(kg, app.units) : ''; };
</script>
<ul class="list">{#each exercises as ex, index (ex.id)}{@const row = lifts.get(ex.id)}{@const title = row?.advice.title && fitTip(row.advice, ex, kit.place, app.units).title}
  <li><button type="button" class="item" onclick={() => app.openLift = { id: ex.id, name: ex.name, catalog_key: ex.catalog_key, setup_label: ex.setup_label }}><i aria-hidden="true" style:height={`${Math.round(peaks[index] * 38)}px`} style:background={`linear-gradient(${heat(.34 + peaks[index] * .5)}, ${heat(.3)})`}></i>
    <span class="grow"><span class="b">{nice(ex.name)}</span>{#if row?.last}<span class="small num">Last time {row.last.sets.map((s) => s.seconds ? timer(s.seconds) : `${s.kg ? `${formatLoad(s.kg, app.units, false)}×` : ''}${s.reps}`).join(', ')}</span>{/if}
      {#if title}<span class="small tip">{title}</span>{/if}</span>
    <span class="right num"><span class="b">{load(ex) || goal(ex)}</span>{#if load(ex)}<span class="small">{goal(ex)}</span>{/if}{#if row?.rir != null}<span class="small">{row.rir} left in the tank</span>{/if}</span></button></li>{/each}</ul>
<style>
  .item { min-height: 68px; } i { align-self: flex-end; flex: none; width: 4px; margin-bottom: 4px; border-radius: 4px; }
  .right { display: flex; flex-direction: column; flex: none; }
  .tip { color: #fff; }
</style>
