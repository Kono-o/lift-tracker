<script lang="ts">
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { nice } from '$lib/app/fmt';
  import { distanceUnit, fromDisplayDistance, fromDisplayLoad, toDisplayDistance, toDisplayLoad } from '$lib/units';
  import { MAX_DISTANCE, setKey, setLoad, type SetTag } from '$lib/workout/detail';
  import Num from '$lib/ui/Num.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { fieldsOf, TAG_NAMES } from './set';
  /** One set of the running workout, with big controls. Every change is saved as it is made. */
  let { exercise, index, onclose, onmore }: { exercise: Exercise; index: number; onclose: () => void; onmore: () => void } = $props();
  const app = useApp();
  const key = $derived(setKey(exercise.id, index)), row = $derived(app.sessionDetail.sets[key]), has = $derived(fieldsOf(exercise, app.withCatalog));
  const kg = $derived(setLoad(app.sessionDetail, exercise, index)), value = $derived(has.timed ? app.liveSeconds[key] : app.trackedReps[key]);
  const step = $derived(app.units === 'lb' ? 5 : 2.5);
  const patch = (change: Parameters<typeof app.patchLiveSet>[2]) => app.patchLiveSet(exercise, index, change);
  const extra = $derived(index >= exercise.target_sets);
</script>
<Sheet title={`Set ${index + 1}`} subtitle={nice(exercise.name)} {onclose}>
  {#if has.timed}<Num label="Seconds" value={value ?? null} empty whole max={5999} step={5} placeholder={String(exercise.target_minutes * 60 + exercise.target_seconds)} onchange={(seconds) => patch({ seconds: seconds || null })} />
  {:else}<Num label="Reps" value={value ?? null} empty whole max={999} placeholder={String(exercise.target_reps)} onchange={(reps) => patch({ reps: reps || null })} />{/if}
  {#if has.loads}<Num label="Weight" unit={app.units} value={toDisplayLoad(kg ?? 0, app.units)} max={toDisplayLoad(500, app.units)} {step} disabled={!app.detailed} onchange={(n) => patch({ weight: n == null ? null : Math.min(500, fromDisplayLoad(n, app.units)) })} />{/if}
  {#if has.covers}<Num label="Distance" unit={distanceUnit(app.units, has.long)} empty value={row?.distance ? toDisplayDistance(row.distance, app.units, has.long) : null} step={has.long ? .1 : 5} onchange={(n) => patch({ distance: n ? Math.min(MAX_DISTANCE, fromDisplayDistance(n, app.units, has.long)) : null })} />{/if}
  {#if app.detailed}
    {#if !has.timed}<Pick label="Reps you had left" options={[[null, '–'], [0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5+']]} value={row?.rir ?? null} onpick={(rir) => patch({ rir })} />{/if}
    <Pick label="Kind of set" options={Object.entries(TAG_NAMES).filter(([tag]) => tag !== 'warmup' || extra) as [string, string][]} value={row?.type ?? ''} onpick={(type) => patch({ type: (type || null) as SetTag | null })} />
  {/if}
  <div class="grid2">
    <button type="button" class="btn" disabled={!value} onclick={() => { app.clearLiveSet(exercise, index); onclose(); }}>Clear set</button>
    {#if extra}<button type="button" class="btn" onclick={() => { app.removeLiveSet(exercise, index); onclose(); }}>Remove set</button>{:else}<button type="button" class="btn" onclick={onmore}>All sets</button>{/if}
  </div>
  {#snippet footer()}<button type="button" class="btn solid big" onclick={onclose}>Done</button>{/snippet}
</Sheet>
