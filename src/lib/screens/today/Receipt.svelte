<script lang="ts">
  import type { WorkoutHistory } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { dateLong, nice, round, timer } from '$lib/app/fmt';
  import { summarize } from '$lib/training/analytics';
  import { training } from '$lib/training/store.svelte';
  import { shares } from '$lib/app/peaks';
  import DotNum from '$lib/ui/DotNum.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import { formatLoad, formatVolume } from '$lib/units';
  /** A finished workout: the field it burned, totals in dots, and every lift on its own line. */
  let { log, children }: { log: WorkoutHistory; children?: import('svelte').Snippet } = $props();
  const app = useApp(), sum = $derived(summarize(log, training.logs)), lifts = $derived(log.workout_snapshot?.exercises ?? []);
  const top = (row: (typeof lifts)[number]) => { const sets = row.sets.filter((s) => s.type !== 'warmup'), kg = Math.max(0, ...sets.map((s) => s.weight ?? row.weight_before ?? 0)); return { load: row.exercise_type === 'time' ? '' : kg ? formatLoad(kg, app.units) : '', did: sets.map((s) => row.exercise_type === 'time' ? timer(s.seconds_completed ?? 0) : s.reps_completed ?? 0).join(', ') }; };
</script>
<article role="group" aria-label={`${nice(log.template_name_snapshot) || 'Workout'}, summary`}>
  <div class="field top"><Glow name={nice(log.template_name_snapshot) || 'Workout'} peaks={shares(lifts.map((row) => row.sets.reduce((n, s) => n + (s.type === 'warmup' ? 0 : row.exercise_type === 'time' ? (s.seconds_completed ?? 0) * 6 : (s.reps_completed ?? 0) * Math.max(10, s.weight ?? row.weight_before ?? 0)), 0)))} />
    <dl><div><dd><DotNum text={timer(log.duration_seconds ?? 0)} size={34} /></dd><dt>time</dt></div><div><dd><DotNum text={round(sum.sets)} size={34} /></dd><dt>sets</dt></div>{#if sum.volume}{@const v = formatVolume(sum.volume, app.units).match(/^([\d.,]+)\s*(.*)$/)}<div><dd><DotNum text={v?.[1] ?? ''} size={34} /></dd><dt>{v?.[2]} lifted</dt></div>{/if}{#if sum.records.length}<div><dd><DotNum text={sum.records.length} size={34} /></dd><dt>{sum.records.length === 1 ? 'record' : 'records'}</dt></div>{/if}</dl>
    <div class="head"><h2>{nice(log.template_name_snapshot) || 'Workout'}</h2><p>{dateLong(log.workout_date)}</p></div></div>
  {@render children?.()}
  <ul class="list">{#each lifts as row (row.exercise_id)}{@const t = top(row)}{#if row.sets.length}<li class="item"><span class="grow b">{nice(row.name)}</span><span class="right num"><span>{t.load}</span><span class="small">{t.did}</span></span></li>{/if}{/each}</ul>
</article>
<style>
  article { display: flex; flex-direction: column; gap: 22px; } .top { display: flex; flex-direction: column; min-height: clamp(360px, 48svh, 440px); padding: 24px; margin-inline: -12px; }
  dl { display: flex; flex-direction: column; align-items: flex-end; gap: 15px; } dl div { display: flex; flex-direction: column; align-items: flex-end; gap: 7px; } dt { font-size: .93rem; line-height: 1; color: rgb(255 255 255 / .84); }
  .head { margin-top: auto; padding-top: 18px; } h2 { font-size: clamp(2.4rem, 11vw, 3.1rem); line-height: 1; font-weight: 460; letter-spacing: -.045em; } p { margin-top: 10px; color: rgb(255 255 255 / .86); } .right { display: flex; flex-direction: column; }
  @media (min-width: 900px) { .top { margin-inline: 0; padding: 34px; border-radius: 40px; min-height: 460px; } }
</style>
