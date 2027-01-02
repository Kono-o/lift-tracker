<script lang="ts">
  import Glyph from '$lib/ui/Glyph.svelte';
  import Well from '$lib/ui/Well.svelte';

  import { useApp } from '$lib/app/app.svelte';
  import { aboutHref } from '$lib/app/about';
  import { dateShort, many, near, nice, percent, round, span } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';

  import { isFinished, liftTrends, weeklyTotals, weekStreaks } from '$lib/training/analytics';
  import { training } from '$lib/training/store.svelte';
  import { formatLoad, formatVolume, massUnit, toDisplayMass } from '$lib/units';
  import { addDays, daysBetween } from '$lib/dates';
  import WeeklyChart from './WeeklyChart.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Coached from '../shared/Coached.svelte';
  /** How training is going, in one look, with a way to every page behind it. */
  const app = useApp(), today = $derived(app.REAL_TODAY_STR);
  const first = $derived(training.logs.find((log) => isFinished(log))?.workout_date ?? null);
  let every = $state(false);
  const change = (now: number, before: number) => before ? `${percent((now - before) / before, true)} vs last week` : '';
</script>
<Page title="Progress">
  {#snippet actions()}<a class="btn box" href={to('progress', 'history')}><Glyph name="back" size={16} />History</a>{/snippet}
  <Coached heat="ember" needs={1} text="Finish your first workout and your progress shows up here.">{#snippet children(coach)}
    {@const start = coach.facts.weekStart}{@const weeks = weeklyTotals(coach.facts.logs, today, 12, start)}{@const now = weeks[11]}{@const before = weeks[10]}{@const ever = first ? weeklyTotals(coach.facts.logs, today, Math.ceil(daysBetween(first, today) / 7) + 1, start) : []}{@const lifted = ever.reduce((sum, week) => sum + week.volume, 0)}{@const count = ever.reduce((sum, week) => sum + week.sessions, 0)}{@const goal = coach.facts.weeklyGoal}{@const streak = weekStreaks(coach.facts.logs, today, start, goal)}{@const review = coach.review(addDays(today, -7))}{@const insights = coach.insights}{@const discipline = coach.discipline}
    {@const gain = liftTrends(coach.facts.logs, today, 90).filter((t) => t.sessions > 1).sort((a, b) => b.change - a.change)[0]}{@const tired = coach.freshness.filter((f) => f.fresh < 95).length}{@const weight = [...app.bodyReadings].sort((a, b) => b.measured_at.localeCompare(a.measured_at))[0]}{@const mass = app.preferences.body_units}
    <div class="cols"><div class="stack loose">
      <section class="stack" aria-label="Last 12 weeks"><WeeklyChart {weeks} units={app.units} /></section>
      <Section title="This week" href={to('progress', 'charts')} more="All charts">
        <dl class="tiles"><div><dt>Workouts</dt><dd>{now.sessions} of {goal}</dd></div><div><dt>Sets</dt><dd>{round(now.sets)}</dd></div><div><dt>Volume</dt><dd>{formatVolume(now.volume, app.units)}</dd></div><div><dt>Time</dt><dd>{span(now.minutes)}</dd></div><div><dt>Streak</dt><dd>{many(streak.current, 'week')}</dd><span class="small">best {streak.best}</span></div></dl>
        <p class="small num">{now.volume && before.volume ? `Volume ${change(now.volume, before.volume)} so far. ` : ''}{lifted ? `${formatVolume(lifted, app.units)} lifted in ${many(count, 'workout')} since you started.` : ''}</p>
      </Section>
      {#if insights.length}<Section title="What stands out"><ul class="list">{#each insights.slice(0, every ? undefined : 3) as item (item.id)}<Item title={item.title} sub={item.body} href={aboutHref(item.about)}>{#snippet lead()}<i class="signal" data-heat={item.tone === 'good' ? 'jade' : 'ember'} aria-hidden="true"></i>{/snippet}</Item>{/each}</ul>
        {#if insights.length > 3}<button type="button" class="link small" style="align-self:flex-start" onclick={() => every = !every}>{every ? 'Show fewer' : `Show all ${insights.length}`}</button>{/if}</Section>{/if}
    </div><div class="stack loose">
      <nav class="grid2" aria-label="Progress pages">
        <Well title="Lifts" heat="cobalt" value={gain && gain.change > 0 ? percent(gain.change, true) : ''} say={gain ? 'Holding steady' : 'Strength'} note={gain ? `${nice(gain.name)} in 90 days` : 'Records and where they are heading'} lit={gain ? .5 + Math.min(.5, Math.max(0, gain.change) * 3) : .2} href={to('progress', 'lifts')} />
        <Well title="Recovery" heat="jade" value={Math.round(coach.readiness.score)} unit="of 100" note={coach.readiness.title} lit={.25 + coach.readiness.score / 134} href={to('progress', 'recovery')} />
        <Well title="Muscles" heat="ember" value={tired || ''} say="All fresh" unit={tired ? 'recovering' : ''} note="Weekly sets for each muscle" lit={tired ? .35 + Math.min(.65, tired / 14) : .25} href={to('progress', 'muscles')} />
        <Well title="Body" heat="orchid" value={weight ? round(toDisplayMass(weight.weight_kg, mass)) : ''} unit={weight ? massUnit(mass) : ''} say="Weigh in" note={weight ? near(weight.measured_at.slice(0, 10), today) : 'Weight and what it is made of'} lit={weight ? .7 : .2} href={to('progress', 'body')} />
        {#if discipline?.score != null}<Well title="Habits" heat="iris" value={Math.round(discipline.score)} unit="of 100" note={discipline.level ?? ''} lit={.25 + discipline.score / 134} href={to('progress', 'habits')} />{:else}<Well title="Habits" heat="iris" value={streak.current || ''} unit={streak.current ? 'weeks in a row' : ''} say="Just starting" note={discipline ? `${many(discipline.needs, 'session')} until there is a score` : 'When you train and how steadily'} lit={.35} href={to('progress', 'habits')} />{/if}
        <Well title="Metrics" heat="silver" value={app.trackedStats.length || ''} unit={app.trackedStats.length ? 'followed' : ''} say="Follow a number" note="Waist, protein, anything" lit={app.trackedStats.length ? .6 : .2} href={to('progress', 'metrics')} />
      </nav>
      {#if review.sessions}<Section title="Last week" href={to('progress', 'compare')} more="Compare">
        <p class="big">{review.best}</p><p class="small">{dateShort(review.start)} to {dateShort(review.end)}. {review.next}</p>
        <p class="small num">{[many(review.sessions, 'workout'), many(round(review.sets), 'set'), formatVolume(review.volume, app.units), span(review.minutes)].join(', ')}</p>
        {#if review.records.length}<ul class="list">{#each review.records.slice(0, 4) as record}<Item title={record.name} sub="New record" value={record.kg ? `${formatLoad(record.kg, app.units)} × ${record.reps}` : many(record.reps, 'rep')} />{/each}</ul>{/if}</Section>{/if}
      <Section title="Look closer"><ul class="list">
        <Item icon="target" title="Targets" sub={coach.targets.length ? many(coach.targets.length, 'strength target') : 'A weight to lift or reach by a date'} href={to('progress', 'targets')} />
        <Item icon="sync" title="Compare" sub="Any two stretches of time" href={to('progress', 'compare')} />
        <Item icon="calendar" title={`${today.slice(0, 4)} in review`} sub="The year so far" href={to('progress', 'year', today.slice(0, 4))} />
        <Item icon="progress" title="All charts" sub="Thirty ways to look at it" href={to('progress', 'charts')} />
        <Item icon="pulse" title="What is missing" sub={`The coach has ${Math.round(coach.audit.coverage)}% of what it can use`} href={to('progress', 'data')} />
      </ul></Section>
    </div></div>
  {/snippet}</Coached>
</Page>
<style>
  .signal { align-self: stretch; flex: none; width: 5px; margin-block: 3px; border-radius: 9px; background: linear-gradient(var(--h5), var(--h3)); } .big { text-wrap: balance; }
</style>
