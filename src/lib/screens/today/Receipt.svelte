<script lang="ts">
  import type { WorkoutHistory } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { useStage } from '$lib/app/stage.svelte';
  import { dateLong, many, nice, round, shortLift, timer } from '$lib/app/fmt';
  import { exerciseSession, summarize } from '$lib/training/analytics';
  import { training } from '$lib/training/store.svelte';
  import { canShine } from '$lib/ui/alive';
  import Glow, { within } from '$lib/ui/Glow.svelte';
  import Poster from '$lib/ui/Poster.svelte';
  import Ring from '$lib/ui/Ring.svelte';
  import { ringOf, shares, type Lift } from '$lib/ui/ring';
  import Stand from '$lib/ui/Stand.svelte';
  import { formatLoad, formatVolume } from '$lib/units';
  /** A finished workout: every set as it was done on its ring, its totals on the hottest field there is, and every lift on its own line. */
  let { log, tall = true, children }: { log: WorkoutHistory; tall?: boolean; children?: import('svelte').Snippet } = $props();
  const app = useApp(), sum = $derived(summarize(log, training.logs)), lifts = $derived((log.workout_snapshot?.exercises ?? []).filter((row) => exerciseSession(row, log.workout_date).sets.length)), name = $derived(nice(log.template_name_snapshot) || 'Workout');
  const done = (row: (typeof lifts)[number]) => row.sets.filter((s) => s.type !== 'warmup' && (row.exercise_type === 'time' ? s.seconds_completed : s.reps_completed)), kgOf = (row: (typeof lifts)[number], s: (typeof lifts)[number]['sets'][number]) => s.weight ?? row.weight_before ?? 0;
  const top = (row: (typeof lifts)[number]) => { const sets = done(row), kg = Math.max(0, ...sets.map((s) => kgOf(row, s))); return { load: row.exercise_type === 'time' ? '' : kg ? formatLoad(kg, app.units) : '', did: sets.map((s) => row.exercise_type === 'time' ? timer(s.seconds_completed ?? 0) : s.reps_completed ?? 0).join(', ') }; };
  const ring = $derived.by<Lift[]>(() => { const rows = lifts.filter((row) => done(row).length), moved = shares(rows.map((row) => done(row).map((s) => row.exercise_type === 'time' ? 0 : kgOf(row, s) * (s.reps_completed ?? 0)))); return rows.map((row, i) => { const t = top(row); return { id: row.exercise_id, name: nice(row.name), short: shortLift(row.name), load: t.load, goal: t.did, sets: moved[i] }; }); });
  const moved = $derived(sum.volume ? /^([\d.,]+)\s*(.*)$/.exec(formatVolume(sum.volume, app.units)) : null);
  const stats = $derived([{ value: round(sum.sets), label: 'sets' }, ...(moved ? [{ value: moved[1], label: `${moved[2]} lifted` }] : []), ...(sum.records.length ? [{ value: sum.records.length, label: sum.records.length === 1 ? 'record' : 'records' }] : [])]);
  const lit = canShine(); let chosen = $state(-1), node = $state<HTMLElement>();
  const stage = useStage(() => ({ heat: 'done', tall, figure: ringOf(ring, within(node), chosen) }));
</script>
{#snippet body()}<Poster {name} {stats} ink="dark" notes={[dateLong(log.workout_date), many(lifts.length, 'exercise') + ' done']}>{#if ring.length}<Ring lifts={ring} value={timer(log.duration_seconds ?? 0)} label="time" lit={lit && stage.mine} bind:chosen bind:node />{/if}</Poster>{/snippet}
<article role="group" aria-label={`${name}, summary`}>
  {#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{:else}<div class="field"><Glow family="done" />{@render body()}</div>{/if}
  {@render children?.()}
  <ul class="list panel">{#each lifts as row (row.exercise_id)}{@const t = top(row)}<li class="item"><span class="grow b">{nice(row.name)}</span><span class="right num"><span class="b">{t.load || t.did}</span>{#if t.load}<span class="small">{t.did}</span>{/if}</span></li>{/each}</ul>
</article>
<style>article { display: flex; flex-direction: column; gap: 8px; } .field { display: flex; min-height: 560px; } .right { display: flex; flex-direction: column; } .item { min-height: 54px; }</style>
