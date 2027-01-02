<script lang="ts">
  import Glyph from '$lib/ui/Glyph.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';

  import { useApp } from '$lib/app/app.svelte';
  import { aboutHref } from '$lib/app/about';
  import { dateShort, many, percent, round, span } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';

  import { isFinished, weeklyTotals, weekStreaks } from '$lib/training/analytics';
  import { training } from '$lib/training/store.svelte';
  import { formatLoad, formatVolume } from '$lib/units';
  import { addDays, daysBetween } from '$lib/dates';
  import WeeklyChart from './WeeklyChart.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Coached from '../shared/Coached.svelte';
  /** How training is going, in one look, with a way to every page behind it. */
  const app = useApp(), today = $derived(app.REAL_TODAY_STR);
  const first = $derived(training.logs.find((log) => isFinished(log))?.workout_date ?? null);
  let every = $state(false), browsing = $state(false);
  const PAGES = [
    ['history','History','back'], ['lifts','Lifts','bar'], ['muscles','Muscles','run'],
    ['body','Body','scale'], ['recovery','Recovery','pulse'], ['habits','Habits','calendar'],
    ['metrics','Metrics','filters'], ['targets','Targets','target'], ['charts','Charts','progress']
  ] as const;
  const change = (now: number, before: number) => before ? `${percent((now - before) / before, true)} vs last week` : '';
</script>
<Page title="Progress">
  {#snippet actions()}<a class="btn" href={to('progress','history')}><Glyph name="back" size={16} />History</a>{/snippet}
  <nav class="index phone-only" aria-label="Progress pages">
    {#each PAGES.slice(1,5) as [page, name, icon]}<a href={to('progress',page)}><Glyph name={icon} size={19} />{name}</a>{/each}
    <button type="button" onclick={() => browsing = true}><Glyph name="more" size={19} />More</button>
  </nav>
  <Coached needs={1} text="Finish your first workout and your progress shows up here.">{#snippet children(coach)}
    {@const start = coach.facts.weekStart}{@const weeks = weeklyTotals(coach.facts.logs, today, 12, start)}{@const now = weeks[11]}{@const before = weeks[10]}{@const ever = first ? weeklyTotals(coach.facts.logs, today, Math.ceil(daysBetween(first, today) / 7) + 1, start) : []}{@const lifted = ever.reduce((sum, week) => sum + week.volume, 0)}{@const count = ever.reduce((sum, week) => sum + week.sessions, 0)}{@const goal = coach.facts.weeklyGoal}{@const streak = weekStreaks(coach.facts.logs, today, start, goal)}{@const review = coach.review(addDays(today, -7))}{@const insights = coach.insights}{@const discipline = coach.discipline}
    <div class="cols"><div class="stack loose">
      <Section title="Last 12 weeks" href={to('progress', 'charts')} more="All charts"><WeeklyChart {weeks} units={app.units} />{#if lifted}<p class="small num">{formatVolume(lifted, app.units)} lifted in {many(count, 'workout')} so far.</p>{/if}</Section>
      <Section title="This week">
        <div class="week"><div class="total"><b>{now.sessions}</b> / {goal}<span>Workouts</span></div><dl class="tiles"><div><dt>Sets</dt><dd>{round(now.sets)}</dd></div><div><dt>Volume</dt><dd>{formatVolume(now.volume, app.units)}</dd></div><div><dt>Time</dt><dd>{span(now.minutes)}</dd></div><div><dt>Streak</dt><dd>{many(streak.current, 'week')}</dd><span class="small">best {streak.best}</span></div></dl></div>
        {#if now.volume && before.volume}<p class="small">Volume {change(now.volume, before.volume)} so far.</p>{/if}
      </Section>

      {#if insights.length}<Section title="Training insights"><ul class="list">{#each insights.slice(0, every ? undefined : 2) as item (item.id)}<Item title={item.title} sub={item.body} href={aboutHref(item.about)}>{#snippet lead()}<span class="signal" class:positive={item.tone === 'good'}><Glyph name={item.tone === 'good' ? 'check' : 'pulse'} size={17} /></span>{/snippet}</Item>{/each}</ul>
        {#if insights.length > 2}<button type="button" class="btn wide" onclick={() => every = !every}>{every ? 'Show fewer' : `Show all ${insights.length}`}</button>{/if}</Section>{/if}

    </div><div class="stack loose">
      {#if review.sessions}<Section title="Last week" href={to('progress', 'compare')} more="Compare">
        <p class="small">{dateShort(review.start)} to {dateShort(review.end)}</p><p class="b">{review.best}</p><p>{review.next}</p>
        <p class="small num">{[many(review.sessions, 'workout'), many(round(review.sets), 'set'), formatVolume(review.volume, app.units), span(review.minutes)].join(' · ')}</p>
        {#if review.records.length}<ul class="list">{#each review.records.slice(0, 4) as record}<Item title={record.name} sub="New record" value={record.kg ? `${formatLoad(record.kg, app.units)} × ${record.reps}` : many(record.reps, 'rep')} />{/each}</ul>{/if}</Section>{/if}
      {#if discipline}<Section title="Discipline" href={to('progress', 'habits')} more="Details">{#if discipline.score != null}<Meter label={discipline.level ?? 'Score'} value={discipline.score} max={100} text={`${Math.round(discipline.score)} of 100`} />{:else}<p class="small">{many(discipline.needs, 'more planned session')} until there is a score.</p>{/if}{#if discipline.next}<p class="small">{discipline.next.text}</p>{/if}</Section>{/if}
      <Section title="Explore"><ul class="list">
        <Item title="History" sub="Every workout, by day or by name" href={to('progress', 'history')} />
        <Item title="Lifts" sub="Strength, records and where it is heading" href={to('progress', 'lifts')} />
        <Item title="Muscles" sub="Weekly sets and what is recovered" href={to('progress', 'muscles')} />
        <Item title="Body" sub="Weight and body composition" href={to('progress', 'body')} />
        <Item title="Recovery" sub="Readiness, sleep and training load" href={to('progress', 'recovery')} />
        <Item title="Habits" sub="When you train and how steadily" href={to('progress', 'habits')} />
        <Item title="Metrics" sub="Waist, protein or anything you count" href={to('progress', 'metrics')} />
        <Item title="Targets" sub={coach.targets.length ? many(coach.targets.length, 'strength target') : 'A weight to lift or reach by a date'} href={to('progress', 'targets')} />
        <Item title="Compare" sub="Any two stretches of time" href={to('progress', 'compare')} />
        <Item title={`${today.slice(0, 4)} in review`} sub="The year so far" href={to('progress', 'year', today.slice(0, 4))} />
        <Item title="All charts" sub="Thirty ways to look at it" href={to('progress', 'charts')} />
        <Item title="What is missing" sub={`The coach has ${Math.round(coach.audit.coverage)}% of what it can use`} href={to('progress', 'data')} />
      </ul></Section>
    </div></div>
  {/snippet}</Coached>
</Page>
{#if browsing}
  <Sheet title="Progress" onclose={() => browsing = false}>
    <ul class="list">
      {#each PAGES as [page,name,icon]}<Item {icon} title={name} href={to('progress',page)} />{/each}
      <Item title="Compare periods" icon="sync" href={to('progress','compare')} />
      <Item title="Year in review" icon="calendar" href={to('progress','year',today.slice(0,4))} />
    </ul>
  </Sheet>
{/if}
<style>
  .index { display:grid; grid-template-columns:repeat(5,1fr); border-bottom:var(--line); margin-bottom:6px; }
  .index a, .index button { display:flex; flex-direction:column; gap:7px; align-items:center; padding:6px 0 16px; font-size:.82rem; text-decoration:none; color:var(--soft); }
  .index :global(svg), .signal { color:var(--h5); }
  .signal.positive { color:#7fe6c9; }
  .index :is(button,a):active { color:var(--h5); }
  .total { color:var(--soft); }
  .total b { font-size:3.25rem; line-height:1; color:var(--fg); font-weight:440; letter-spacing:-.07em; }
  .total span { display:block; font-size:.88rem; }
  .week { display: grid; grid-template-columns: 36% 1fr; align-items: center; gap: 8px; padding: 4px 0; }
  .week .tiles { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 16px 8px; }
  .week .tiles > div { background: none; box-shadow: none; padding: 0; }
  .week dd { font-size: 1.26rem; font-weight:520; letter-spacing:-.035em; }
  @media (max-width: 365px) { .week { padding: 8px; } .week dd { font-size: .96rem; } }
</style>
