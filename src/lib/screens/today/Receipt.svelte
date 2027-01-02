<script lang="ts">
  import type { WorkoutHistory } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { useStage } from '$lib/app/stage.svelte';
  import { dateLong, many, nice, round, timer } from '$lib/app/fmt';
  import { exerciseSession, summarize } from '$lib/training/analytics';
  import { training } from '$lib/training/store.svelte';
  import Face from '$lib/ui/Face.svelte';
  import Stand from '$lib/ui/Stand.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import { formatLoad, formatVolume } from '$lib/units';
  /** A finished workout: its totals on the hottest field there is, and every lift on its own line. */
  let { log, tall = true, children }: { log: WorkoutHistory; tall?: boolean; children?: import('svelte').Snippet } = $props();
  const app = useApp(), sum = $derived(summarize(log, training.logs)), lifts = $derived((log.workout_snapshot?.exercises ?? []).filter((row) => exerciseSession(row, log.workout_date).sets.length)), name = $derived(nice(log.template_name_snapshot) || 'Workout');
  const top = (row: (typeof lifts)[number]) => { const sets = row.sets.filter((s) => s.type !== 'warmup' && (row.exercise_type === 'time' ? s.seconds_completed : s.reps_completed)), kg = Math.max(0, ...sets.map((s) => s.weight ?? row.weight_before ?? 0)); return { load: row.exercise_type === 'time' ? '' : kg ? formatLoad(kg, app.units) : '', did: sets.map((s) => row.exercise_type === 'time' ? timer(s.seconds_completed ?? 0) : s.reps_completed ?? 0).join(', ') }; };
  const moved = $derived(sum.volume ? /^([\d.,]+)\s*(.*)$/.exec(formatVolume(sum.volume, app.units)) : null);
  const stats = $derived([{ value: timer(log.duration_seconds ?? 0), label: 'time' }, { value: round(sum.sets), label: 'sets' }, ...(moved ? [{ value: moved[1], label: `${moved[2]} lifted` }] : []), ...(sum.records.length ? [{ value: sum.records.length, label: sum.records.length === 1 ? 'record' : 'records' }] : [])]);
  const stage = useStage(() => ({ heat: 'done', tall }));
</script>
{#snippet body()}<Face {name} {stats} ink="dark" notes={[dateLong(log.workout_date), many(lifts.length, 'exercise') + ' done']} />{/snippet}
<article role="group" aria-label={`${name}, summary`}>
  {#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{:else}<div class="field"><Glow family="done" />{@render body()}</div>{/if}
  {@render children?.()}
  <ul class="list panel">{#each lifts as row (row.exercise_id)}{@const t = top(row)}<li class="item"><span class="grow b">{nice(row.name)}</span><span class="right num"><span class="b">{t.load || t.did}</span>{#if t.load}<span class="small">{t.did}</span>{/if}</span></li>{/each}</ul>
</article>
<style>article { display: flex; flex-direction: column; gap: 8px; } .field { display: flex; min-height: 320px; } .right { display: flex; flex-direction: column; } .item { min-height: 54px; }</style>
