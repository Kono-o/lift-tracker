<script lang="ts">
  import type { Routine } from '$lib/coach/routine';
  import { minutesOf } from '$lib/coach/routine';
  import { clip, timer, WEEKDAYS } from '$lib/app/fmt';
  import { formatLoad, type LoadUnits } from '$lib/units';
  /** A routine that is not saved yet, day by day. */
  let { routine, units, open = false }: { routine: Routine; units: LoadUnits; open?: boolean } = $props();
  const when = (id: string) => routine.slots.flatMap((slot, i) => slot === id ? [routine.weekly ? clip(WEEKDAYS[i]) : `Day ${i + 1}`] : []).join(', ');
</script>
<ul class="list">
  {#each routine.days as day (day.id)}
    <li><details {open}><summary class="item"><span class="grow"><span class="b">{day.name}</span><span class="small">{when(day.id) || 'Not scheduled'} · {day.lifts.length} exercises · about {minutesOf(day)} min</span></span></summary>
      <ol class="stack tight small" style="padding:0 0 14px">{#each day.lifts as lift (lift.id)}<li class="row between"><span class="grow">{lift.name}</span><span class="num">{lift.sets} × {lift.timed ? timer(lift.seconds) : `${lift.reps}${lift.repsMax ? `–${lift.repsMax}` : ''}`}{lift.kg ? ` · ${formatLoad(lift.kg, units)}` : ''}</span></li>{/each}</ol></details></li>
  {/each}
</ul>
<style>summary { cursor: pointer; }</style>
