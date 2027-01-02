<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, many, monthName, percent, round, span } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { formatLoad, formatVolume } from '$lib/units';
  import Chart from '$lib/ui/Chart.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Hero from '$lib/ui/Hero.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Coached from '../shared/Coached.svelte';
  /** One year on one page. */
  let { year }: { year: number } = $props();
  const app = useApp();
</script>
<Page title={`${year} in review`} parent="progress">
  <Coached heat="ember" needs={1}>{#snippet children(coach)}{@const first = Number(coach.facts.logs.reduce((min, log) => log.workout_date < min ? log.workout_date : min, app.REAL_TODAY_STR).slice(0, 4))}{@const r = coach.year(year)}
    <div class="row between" hidden={year <= first && year >= Number(app.REAL_TODAY_STR.slice(0, 4))}><a class="btn" href={to('progress', 'year', year - 1)} hidden={year <= first}>{year - 1}</a><span></span><a class="btn" href={to('progress', 'year', year + 1)} hidden={year >= Number(app.REAL_TODAY_STR.slice(0, 4))}>{year + 1}</a></div>
    {#if !r.period.sessions}<Empty heat="ember" title={`No workouts in ${year}`} />
    {:else}<div data-heat="ember" class="cols half"><div class="stack loose">
      <Hero heat="ember" value={r.period.sessions} unit="workouts" title={String(year)} peaks={r.months.map((m) => .15 + .75 * m.sessions / Math.max(1, ...r.months.map((x) => x.sessions)))} name={`year ${year}`} />
      <Section title="In numbers">{#each r.lines as line}<p>{line}</p>{/each}
        <dl class="tiles"><div><dt>Time</dt><dd>{span(r.period.minutes)}</dd></div><div><dt>Sets</dt><dd>{round(r.period.sets).toLocaleString()}</dd></div><div><dt>Reps</dt><dd>{r.period.reps.toLocaleString()}</dd></div><div><dt>Volume</dt><dd>{formatVolume(r.period.volume, app.units)}</dd></div><div><dt>Records</dt><dd>{r.period.records}</dd></div><div><dt>Longest run</dt><dd>{many(r.longest_streak, 'workout')}</dd><span class="small">two days off at most</span></div>{#if r.early_birds}<div><dt>Before 8 in the morning</dt><dd>{r.early_birds}</dd></div>{/if}{#if r.period.steps != null}<div><dt>Steps a day</dt><dd>{Math.round(r.period.steps).toLocaleString()}</dd></div>{/if}</dl></Section>
      {#if r.heaviest}<Section title="Heaviest set"><p class="big">{formatLoad(r.heaviest.kg, app.units)} × {r.heaviest.reps}</p><p class="small">{r.heaviest.name}, {dateShort(r.heaviest.date)}</p></Section>{/if}
    </div><div class="stack loose">
      <Section title="Months">{#if r.best_month}<p class="small">Best: {monthName(`${r.best_month.month}-01`)} with {many(r.best_month.sessions, 'workout')}.</p>{/if}<Chart family="ember" title={false} chart={{ title: 'Workouts by month', kind: 'bar', unit: 'workouts', x: 'category', series: [{ key: 'n', label: 'Workouts', unit: 'workouts', band: null, points: r.months.map((m) => ({ x: monthName(`${m.month}-01`).slice(0, 3), y: m.sessions })) }] }} /></Section>
      <Section title="Most trained"><ul class="list">{#each r.top_lifts as lift}<Item title={lift.name} sub={many(lift.sessions, 'session')} value={lift.gain == null ? '' : percent(lift.gain, true)} href={to('progress', 'lift', lift.name)} />{/each}</ul></Section>
    </div></div>{/if}
  {/snippet}</Coached>
</Page>
