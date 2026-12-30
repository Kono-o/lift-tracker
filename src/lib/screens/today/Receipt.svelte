<script lang="ts">
  import type { WorkoutHistory } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { dateLong, nice, round, timer } from '$lib/app/fmt';
  import { summarize } from '$lib/training/analytics';
  import { training } from '$lib/training/store.svelte';
  import Logo from '$lib/ui/Logo.svelte';
  import { formatLoad, formatVolume } from '$lib/units';
  /** A finished workout as a printed slip: every lift on its own line, totals underneath. */
  let { log, children }: { log: WorkoutHistory; children?: import('svelte').Snippet } = $props();
  const app = useApp(), sum = $derived(summarize(log, training.logs)), lifts = $derived(log.workout_snapshot?.exercises ?? []);
  const top = (row: (typeof lifts)[number]) => { const sets = row.sets.filter((s) => s.type !== 'warmup'), kg = Math.max(0, ...sets.map((s) => s.weight ?? row.weight_before ?? 0)); return { load: row.exercise_type === 'time' ? '' : kg ? formatLoad(kg, app.units) : '', did: sets.map((s) => row.exercise_type === 'time' ? timer(s.seconds_completed ?? 0) : s.reps_completed ?? 0).join(' ') }; };
</script>
<div class="slip" role="group" aria-label={`${nice(log.template_name_snapshot) || 'Workout'}, summary`}>
  <div class="art"><Logo size={40} /></div>
  <div class="head"><h2>{nice(log.template_name_snapshot) || 'Workout'}</h2><p>{dateLong(log.workout_date)}</p></div>
  <table><tbody>{#each lifts as row (row.exercise_id)}{@const t = top(row)}{#if row.sets.length}<tr><td>{nice(row.name)}</td><td>{t.load}</td><td>{t.did}</td></tr>{/if}{/each}</tbody></table>
  <dl><div><dt>Time</dt><dd>{timer(log.duration_seconds ?? 0)}</dd></div><div><dt>Sets</dt><dd>{round(sum.sets)}</dd></div>{#if sum.volume}<div><dt>Lifted</dt><dd>{formatVolume(sum.volume, app.units)}</dd></div>{/if}{#if sum.records.length}<div class="best"><dt>{sum.records.length === 1 ? 'Record' : 'Records'}</dt><dd>{sum.records.length}</dd></div>{/if}</dl>
  {@render children?.()}
</div>
<style>
  .slip { position: relative; isolation: isolate; padding: 18px 16px 24px; font-family: var(--mono); letter-spacing: 0; font-size: .92rem; background: #101012; animation: print .7s cubic-bezier(.3, .9, .3, 1);
    /* Torn off along the teeth of the printer. */
    --cut: conic-gradient(from 135deg at top, transparent 90deg, #000 0) 0 100% / 12px 7px repeat-x; mask: var(--cut), linear-gradient(#000 0 0) top / 100% calc(100% - 7px) no-repeat; border-radius: 22px 22px 0 0; }
  @keyframes print { from { clip-path: inset(0 0 100%); } to { clip-path: inset(0); } }
  .art { height: 56px; color: var(--h5); }
  .head h2 { font: 560 1.7rem/1.05 var(--sans), sans-serif; letter-spacing: -.035em; } .head p { color: var(--soft); margin: 3px 0 10px; }
  table { border-top: 1px dashed rgb(225 239 255 / .3); } td { padding: 5px 0; vertical-align: top; } tr:first-child td { padding-top: 10px; } td:nth-child(n + 2) { text-align: right; padding-left: 10px; white-space: nowrap; color: var(--soft); }
  dl { margin-top: 8px; padding-top: 10px; border-top: 1px dashed rgb(225 239 255 / .3); display: flex; flex-wrap: wrap; gap: 8px 22px; } dt { color: var(--soft); font-size: .84rem; } dd { font-size: 1.15rem; } .best dd { color: var(--h5); }
</style>
