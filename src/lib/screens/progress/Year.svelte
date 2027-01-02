<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, many, monthName, percent, round, span } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { formatLoad, formatVolume } from '$lib/units';
  import Chart from '$lib/ui/Chart.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Petals from '$lib/ui/Petals.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Coached from '../shared/Coached.svelte';
  /** One year on one page. */
  let { year }: { year: number } = $props();
  const app = useApp(), MONTHS = Array.from({ length: 12 }, (_, i) => monthName(`2026-${String(i + 1).padStart(2, '0')}-01`).slice(0, 3));
</script>
<Page title={`${year} in review`} parent="progress">
  <Coached heat="ember" needs={1}>{#snippet children(coach)}{@const first = Number(coach.facts.logs.reduce((min, log) => log.workout_date < min ? log.workout_date : min, app.REAL_TODAY_STR).slice(0, 4))}{@const r = coach.year(year)}
    <div class="row between" hidden={year <= first && year >= Number(app.REAL_TODAY_STR.slice(0, 4))}><a class="btn" href={to('progress', 'year', year - 1)} hidden={year <= first}>{year - 1}</a><span></span><a class="btn" href={to('progress', 'year', year + 1)} hidden={year >= Number(app.REAL_TODAY_STR.slice(0, 4))}>{year + 1}</a></div>
    {#if !r.period.sessions}<Empty heat="ember" title={`No workouts in ${year}`} />
    {:else}<div data-heat="ember" class="cols half"><div class="stack loose">
      <Petals heat="ember" label="Workouts in each month" middle={r.period.sessions} petals={MONTHS.map((m, i) => { const n = r.months.find((one) => Number(one.month.slice(-2)) === i + 1)?.sessions ?? 0; return { name: m, value: n || '', share: n / Math.max(1, ...r.months.map((one) => one.sessions)), say: `${m}, ${many(n, 'workout')}` }; })} title={many(r.period.sessions, 'workout')} text={r.best_month ? `Most of them in ${monthName(`${r.best_month.month}-01`)}.` : ''} />
      <Section title="In numbers">{#each r.lines as line}<p>{line}</p>{/each}
        <dl class="tiles"><div><dt>Time</dt><dd>{span(r.period.minutes)}</dd></div><div><dt>Sets</dt><dd>{round(r.period.sets).toLocaleString()}</dd></div><div><dt>Reps</dt><dd>{r.period.reps.toLocaleString()}</dd></div><div><dt>Volume</dt><dd>{formatVolume(r.period.volume, app.units)}</dd></div><div><dt>Records</dt><dd>{r.period.records}</dd></div><div><dt>Longest run</dt><dd>{many(r.longest_streak, 'workout')}</dd><span class="small">two days off at most</span></div>{#if r.early_birds}<div><dt>Before 8 in the morning</dt><dd>{r.early_birds}</dd></div>{/if}{#if r.period.steps != null}<div><dt>Steps a day</dt><dd>{Math.round(r.period.steps).toLocaleString()}</dd></div>{/if}</dl></Section>
      {#if r.heaviest}<Section title="Heaviest set"><p class="big">{formatLoad(r.heaviest.kg, app.units)} × {r.heaviest.reps}</p><p class="small">{r.heaviest.name}, {dateShort(r.heaviest.date)}</p></Section>{/if}
    </div><div class="stack loose">
      <Section title="Months">{#if r.best_month}<p class="small">Best: {monthName(`${r.best_month.month}-01`)} with {many(r.best_month.sessions, 'workout')}.</p>{/if}<Chart family="ember" title={false} chart={{ title: 'Workouts by month', kind: 'bar', unit: 'workouts', x: 'category', series: [{ key: 'n', label: 'Workouts', unit: 'workouts', band: null, points: r.months.map((m) => ({ x: monthName(`${m.month}-01`).slice(0, 3), y: m.sessions })) }] }} /></Section>
      <Section title="Most trained"><ul class="list">{#each r.top_lifts as lift}<Item title={lift.name} sub={many(lift.sessions, 'session')} value={lift.gain == null ? '' : percent(lift.gain, true)} href={to('progress', 'lift', lift.name)} />{/each}</ul></Section>
    </div></div>{/if}
  {/snippet}</Coached>
</Page>
