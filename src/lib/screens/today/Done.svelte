<script lang="ts">
  import type { Template, WorkoutHistory } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { eraseLog } from '$lib/app/logs';
  import { many, nice } from '$lib/app/fmt';
  import { sheets } from '$lib/app/sheets.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import { isFinished, logKey } from '$lib/training/analytics';
  import { confirm } from '$lib/ui/ask.svelte';
  import { foot } from '$lib/app/stage.svelte';
  import Bar from '$lib/ui/Bar.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import Receipt from './Receipt.svelte';
  /** Workouts of a day that are over. Today can always take one more. */
  let { logs, date }: { logs: WorkoutHistory[]; date: string } = $props();
  const app = useApp(), task = new Task(), today = $derived(date === app.REAL_TODAY_STR), coach = $derived(coaching.ready ? coaching.coach : null);
  let more = $state(false);
  const finished = (log: WorkoutHistory): boolean => isFinished(log);
  const skipped = (log: WorkoutHistory) => log.workout_status === 1;
  const rows = $derived(logs.filter((log) => !log.workout_snapshot?.is_rest));
  async function undo(log: WorkoutHistory) { if (await confirm({ title: 'Undo the skip?', body: 'The workout counts as planned again.', yes: 'Undo skip', no: 'Leave it' })) await task.run(() => eraseLog(app, log)); }
  function start(t: Template) { more = false; const problem = app.anotherSession(t.id); if (problem) app.workoutActionError = problem; else app.startWorkout(t); }
</script>
<Notice text={task.error} />
{#each rows as log (logKey(log))}
  {#if finished(log)}{@const after = coach && log.workout_snapshot ? coach.debrief(log) : null}
    <section class="stack" aria-label={nice(log.template_name_snapshot)}>
      <Receipt {log}><div class="told"><div class="row between"><span class="state"><Glyph name={app.isWaiting(log) ? 'sync' : 'check'} size={18} />{app.isWaiting(log) ? 'Done, waiting to sync' : 'Done'}</span><button type="button" class="btn" onclick={() => app.showLog(log)}>See workout</button></div>
        {#if after}<div class="after"><h3>{after.title}</h3>{#each after.lines.slice(0, 2) as line}<p class="small">{line}</p>{/each}</div>{/if}</div></Receipt></section>
  {:else if skipped(log)}
    <section class="card dash"><p class="small">Skipped</p><h2 class="big">{nice(log.template_name_snapshot) || 'Workout'}</h2><div class="grid2"><button type="button" class="btn" disabled={task.busy || app.skipSyncPending} onclick={() => undo(log)}>Undo skip</button>{#if !today}<button type="button" class="btn" onclick={() => sheets.open({ kind: 'add_log', date, plan: app.templates.find((t) => t.id === log.template_id) ?? null })}>I did train</button>{/if}</div></section>
  {/if}
{/each}
<div class="act">{#if today}<Bar label="Train again" onclick={() => more = true} right={{ icon: 'plus', label: 'Add', onclick: () => foot.adding = true }} />
{:else}<Bar label="Add another workout" onclick={() => sheets.open({ kind: 'add_log', date, plan: null })} />{/if}</div>
{#if more}<Sheet title="Another workout" onclose={() => more = false}><ul class="list">{#each app.trainableTemplates as t (t.id)}<Item title={nice(t.name)} sub={many(t.exercises.length, 'exercise')} onclick={() => start(t)} />{/each}<Item title="Empty workout" sub="Add exercises as you go" onclick={() => { more = false; void app.startFree(); }} /></ul></Sheet>{/if}
<style>.told { display: flex; flex-direction: column; gap: 10px; padding: 46px var(--side) 6px; } .act { display: contents; } @media (min-width: 900px) { .told { padding-top: 12px; } .act { display: block; max-width: 480px; } } .after { display: flex; flex-direction: column; gap: 2px; } .state { display: flex; align-items: center; gap: 8px; font-weight: 520; }</style>

