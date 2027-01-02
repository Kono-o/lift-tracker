<script lang="ts">
  import type { WorkoutHistory } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { useDays, STATE_NAMES } from '$lib/app/days.svelte';
  import { dateLong, dateShort, many, monthName, nice, round, span } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { sheets } from '$lib/app/sheets.svelte';
  import { parseDateStr } from '$lib/dates';
  import { exerciseSession, isFinished, logKey } from '$lib/training/analytics';
  import { training } from '$lib/training/store.svelte';
  import { formatVolume } from '$lib/units';
  import Amount from '$lib/ui/Amount.svelte';
  import DateMark from '$lib/ui/DateMark.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Month from '$lib/ui/Month.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Ledger from './Ledger.svelte';
  /** Every workout ever: jump to a day in the calendar, or search by workout, exercise or note. */
  let { day }: { day: string } = $props();
  const app = useApp(), days = useDays();
  let calendar = $derived(!!day);
  const date = $derived(/^\d{4}-\d\d-\d\d$/.test(day) && parseDateStr(day) ? day : app.REAL_TODAY_STR);
  let query = $state(''), what = $state<'all' | 'done' | 'skipped' | 'records'>('all'), year = $state(''), count = $state(30);
  // A plain yes or no: as a type guard it would rule out every other status.
  const finished = (log: WorkoutHistory): boolean => isFinished(log);
  const text = (log: WorkoutHistory) => [log.template_name_snapshot, log.workout_snapshot?.notes, ...(log.workout_snapshot?.exercises ?? []).map((ex) => ex.name)].join(' ').toLowerCase();
  const kept = $derived(training.logs.filter((log) => !log.workout_snapshot?.is_rest && (finished(log) || log.workout_status === 1)));
  const years = $derived([...new Set(kept.map((log) => log.workout_date.slice(0, 4)))].sort().reverse());
  const hasRecord = (log: WorkoutHistory) => (log.workout_snapshot?.exercises ?? []).some((ex) => ex.exercise_is_pr || ex.prs?.length || ex.sets?.some((set) => set?.is_pr || set?.prs?.length));
  const found = $derived.by(() => { const parts = query.trim().toLowerCase().split(/\s+/).filter(Boolean); return kept.filter((log) => (what === 'all' || (what === 'done' ? finished(log) : what === 'skipped' ? log.workout_status === 1 : hasRecord(log))) && (!year || log.workout_date.startsWith(year)) && (!parts.length || parts.every((part) => text(log).includes(part)))).sort((a, b) => logKey(b).localeCompare(logKey(a), undefined, { numeric: true })); });
  $effect(() => { void query; void what; void year; count = 30; });
  const months = $derived.by(() => { const map = new Map<string, WorkoutHistory[]>(); for (const log of found.slice(0, count)) { const key = log.workout_date.slice(0, 7), row = map.get(key); if (row) row.push(log); else map.set(key, [log]); } return [...map]; });
  const volumeOf = (log: WorkoutHistory) => (log.workout_snapshot?.exercises ?? []).reduce((sum, ex) => sum + exerciseSession(ex, log.workout_date).volume, 0);
  /** How heavy each day was, for the points on top. */
  const loads = $derived.by(() => { const map = new Map<string, number>(); for (const log of kept) if (finished(log)) map.set(log.workout_date, (map.get(log.workout_date) ?? 0) + volumeOf(log)); return map; });
  const trained = $derived(kept.filter(finished));
  const facts = (log: WorkoutHistory, heavy = true) => { if (log.workout_status === 1) return 'Skipped'; const rows = (log.workout_snapshot?.exercises ?? []).map((ex) => exerciseSession(ex, log.workout_date)), sets = rows.reduce((sum, s) => sum + s.sets.filter((set) => set.kind !== 'warmup').length, 0), volume = rows.reduce((sum, s) => sum + s.volume, 0); return [span(Math.max(1, (log.duration_seconds ?? 0) / 60)), sets ? many(round(sets), 'set') : '', volume && heavy ? formatVolume(volume, app.units) : ''].filter(Boolean).join(', '); };
  const onday = $derived(days.logs(date).filter((log) => !log.workout_snapshot?.is_rest && log.workout_status !== 2 && (finished(log) || log.workout_status === 1)));
  const openDay = () => { const at = parseDateStr(date); if (at) { app.selectDate(at); nav.go('today'); } };
</script>
<Page title="History" parent="progress">
  {#snippet actions()}{#if years[0]}<a class="btn" href={to('progress', 'year', years[0])}>{years[0]} in review</a>{/if}{/snippet}
  {#if trained.length}<Ledger today={app.REAL_TODAY_STR} startsOn={app.preferences.week_starts_on ?? 0} {loads} count={trained.length} since={dateShort(trained.reduce((a, log) => log.workout_date < a ? log.workout_date : a, app.REAL_TODAY_STR))} />{/if}
  {#if training.stale}<Notice text="This may be missing your newest workouts." retry={() => void training.sync(true)} />{/if}
  <div class="phone-only">
    <Pick label="History view" hide options={[['list','Workouts'],['calendar','Calendar']]} value={calendar ? 'calendar' : 'list'} onpick={(key) => calendar = key === 'calendar'} />
  </div>
  <div class="cols half history" class:calendar>
    <div class="stack month">
    <Month selected={date} onpick={(d) => nav.replace(`progress/history/${d}`)} />
    <section class="chosen" aria-label={dateLong(date)}><div class="row between"><div class="grow"><h2>{dateLong(date)}{date.slice(0, 4) !== app.REAL_TODAY_STR.slice(0, 4) ? `, ${date.slice(0, 4)}` : ''}</h2><p class="small">{STATE_NAMES[days.state(date)]}{!onday.length && days.plan(date) ? `: ${nice(days.plan(date))}` : ''}</p></div><button type="button" class="btn" onclick={openDay}>Open day</button></div>
      {#if onday.length}<ul class="list">{#each onday as log (logKey(log))}<Item title={nice(log.template_name_snapshot) || 'Workout'} sub={facts(log)} onclick={() => app.showLog(log)} />{/each}</ul>
      {:else if date < app.REAL_TODAY_STR}<button type="button" class="btn" onclick={() => sheets.open({ kind: 'add_log', date, plan: null })}>Add a workout</button>{/if}</section>
  </div>
  <div class="stack records">
    <input type="search" placeholder="Workout, exercise or note" aria-label="Search workouts" autocomplete="off" bind:value={query} />
    <div class="grid2"><select aria-label="Show" bind:value={what}><option value="all">Everything</option><option value="done">Done</option><option value="records">With a record</option><option value="skipped">Skipped</option></select><select aria-label="Year" bind:value={year}><option value="">Every year</option>{#each years as y}<option>{y}</option>{/each}</select></div>
    {#if kept.length}<p class={found.length === kept.length ? 'sr' : 'small'} role="status">{found.length === kept.length ? many(kept.length, 'workout') : `${found.length} of ${many(kept.length, 'workout')}`}</p>{/if}
    {#each months as [month, logs] (month)}<div class="stack tight"><h3>{monthName(month + '-01')}</h3><ul class="list">{#each logs as log (logKey(log))}<Item title={nice(log.template_name_snapshot) || 'Workout'} sub={facts(log, false)} onclick={() => app.showLog(log)}>{#snippet end()}<DateMark date={log.workout_date} />{@const volume = finished(log) ? formatVolume(volumeOf(log), app.units) : ''}{#if volume && volumeOf(log)}<Amount text={volume} />{/if}{/snippet}</Item>{/each}</ul></div>
    {:else}{#if training.ready || kept.length}<Empty here={!!kept.length} heat="ember" title={kept.length ? 'Nothing matches' : 'No workouts yet'} text={kept.length ? 'Try fewer words or another year.' : 'They show up here once you finish one. You can also bring them over from another app.'}>{#if !kept.length}<a class="btn" href="#/you/data">Import workouts</a>{:else}<button type="button" class="btn" onclick={() => { query = ''; what = 'all'; year = ''; }}>Clear search</button>{/if}</Empty>{:else}<p role="status">Loading your workouts…</p>{/if}{/each}
    {#if found.length > count}<button type="button" class="btn" style="align-self:flex-start" onclick={() => count += 60}>Show more</button>{/if}
  </div></div>
</Page>
<style>
  .chosen { display: flex; flex-direction: column; gap: 10px; padding-top: 18px; border-top: var(--line); } .chosen > .btn { align-self: flex-start; } h3 { margin-top: 14px; } .records :global(.item) { min-height: 64px; }
  @media (max-width:899px) {
    .history:not(.calendar) .month, .calendar .records { display:none; }
  }
  @media(min-width:900px) {
    .history { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.2fr); align-items:start; }
    .month { position:sticky; top:124px; }
  }
</style>
