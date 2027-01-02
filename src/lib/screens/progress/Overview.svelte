<script lang="ts">
  import Glyph from '$lib/ui/Glyph.svelte';
  import Fold from '$lib/ui/Fold.svelte';
  import type { Family } from '$lib/ui/heat';
  import Instrument, { type Kind } from '$lib/ui/Instrument.svelte';
  import Tile from '$lib/ui/Tile.svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { aboutHref } from '$lib/app/about';
  import { dateShort, many, near, nice, percent, round, span } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { foot, wide } from '$lib/app/stage.svelte';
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
  type Card = { title: string; about: string; heat: Family; value: string | number; unit?: string; say?: string; foot: string; end?: string; soft?: boolean; path: string; /** What the folded card says under its name. */ line: string; art: { kind: Kind; share?: number; values?: number[]; height: number } | null };
  /** Numbers as places between their lowest and highest. */
  const spread = (list: number[]) => { const low = Math.min(...list), high = Math.max(...list); return list.map((n) => .06 + (n - low) / (high - low || 1) * .88); };
  const change = (now: number, before: number) => before ? `${percent((now - before) / before, true)} vs last week` : '';
</script>
<Page title="Progress">
  {#snippet actions()}<button type="button" class="round phone-only" aria-label="Find anything" onclick={() => foot.finding = true}><Glyph name="find" size={21} /></button><a class="round" href={to('progress', 'history')} aria-label="History"><Glyph name="back" size={22} /></a>{/snippet}
  <Coached heat="ember" needs={1} text="Finish your first workout and your progress shows up here.">{#snippet children(coach)}
    {@const start = coach.facts.weekStart}{@const weeks = weeklyTotals(coach.facts.logs, today, 12, start)}{@const now = weeks[11]}{@const before = weeks[10]}{@const ever = first ? weeklyTotals(coach.facts.logs, today, Math.ceil(daysBetween(first, today) / 7) + 1, start) : []}{@const lifted = ever.reduce((sum, week) => sum + week.volume, 0)}{@const count = ever.reduce((sum, week) => sum + week.sessions, 0)}{@const goal = coach.facts.weeklyGoal}{@const streak = weekStreaks(coach.facts.logs, today, start, goal)}{@const review = coach.review(addDays(today, -7))}{@const insights = coach.insights}{@const discipline = coach.discipline}
    {@const gain = liftTrends(coach.facts.logs, today, 90).filter((t) => t.sessions > 1).sort((a, b) => b.change - a.change)[0]}{@const tired = coach.freshness.filter((f) => f.fresh < 95).length}{@const weight = [...app.bodyReadings].sort((a, b) => b.measured_at.localeCompare(a.measured_at))[0]}{@const mass = app.preferences.body_units}
    <WeeklyChart {weeks} units={app.units} />
    {@const grown = gain ? spread((coach.histories.find((list) => list.at(-1)?.name === gain.name && list.at(-1)?.setup_label === gain.setup_label) ?? []).filter((one) => one.e1rm > 0).slice(-26).map((one) => one.e1rm)) : []}{@const kilos = spread([...app.bodyReadings].sort((a, b) => a.measured_at.localeCompare(b.measured_at)).slice(-24).map((r) => r.weight_kg))}
    {@const cards = [
      { title: 'Lifts', about: '90 days', heat: 'cobalt', value: grown.length > 2 && !wide.current ? (gain.change > 0 ? percent(gain.change, true) : '') : grown.length > 2 ? '' : gain && gain.change > 0 ? percent(gain.change, true) : '', say: grown.length > 2 ? '' : 'Strength', foot: gain ? nice(gain.name) : 'Records and trends', end: gain && gain.change > 0 && grown.length > 2 ? percent(gain.change, true) : '', soft: !gain, path: 'lifts', line: gain ? nice(gain.name) : 'Records and trends', art: grown.length > 2 ? { kind: 'scatter', values: grown, height: 88 } : null },
      { title: 'Recovery', about: 'Today', heat: 'jade', value: Math.round(coach.readiness.score), foot: coach.readiness.title, path: 'recovery', line: coach.readiness.title, art: { kind: 'wave', share: coach.readiness.score / 100, height: 38 } },
      { title: 'Muscles', about: 'This week', heat: 'ember', value: tired || '', say: 'All fresh', foot: tired ? 'still recovering' : 'Sets for each muscle', path: 'muscles', line: tired ? 'still recovering' : 'All fresh', art: { kind: 'ticks', share: tired / 14, height: 40 } },
      { title: 'Body', about: 'Weight', heat: 'iris', value: weight ? round(toDisplayMass(weight.weight_kg, mass)) : '', unit: weight ? massUnit(mass) : '', say: 'Weigh in', foot: weight ? near(weight.measured_at.slice(0, 10), today) : 'And what it is made of', soft: !weight, path: 'body', line: weight ? near(weight.measured_at.slice(0, 10), today) : 'Weigh in', art: kilos.length > 2 ? { kind: 'line', values: kilos, height: 40 } : null },
      discipline?.score != null ? { title: 'Habits', about: 'Discipline', heat: 'orchid', value: Math.round(discipline.score), foot: discipline.level ?? '', path: 'habits', line: discipline.level ?? 'Discipline', art: { kind: 'ticks', share: discipline.score / 100, height: 40 } } : { title: 'Habits', about: 'In a row', heat: 'orchid', value: streak.current || '', unit: streak.current ? 'wk' : '', say: 'Just starting', foot: discipline ? `Score after ${many(discipline.needs, 'session')}` : 'When you train', soft: !streak.current, path: 'habits', line: streak.current ? 'in a row' : 'Just starting', art: null },
      { title: 'Metrics', about: 'Your own', heat: 'silver', value: app.trackedStats.length || '', unit: app.trackedStats.length ? 'kept' : '', say: 'Follow a number', foot: 'Waist, protein, anything', soft: !app.trackedStats.length, path: 'metrics', line: app.trackedStats.length ? 'Your own numbers' : 'Waist, protein, anything', art: null }
    ] as Card[]}
    <nav class="pages" aria-label="Progress pages">{#each cards as c (c.title)}
      {#if wide.current}<Tile title={c.title} about={c.about} heat={c.heat} value={c.value} unit={c.unit} say={c.say} foot={c.foot} end={c.end} soft={c.soft} href={to('progress', c.path)}>{#if c.art}<Instrument {...c.art} />{/if}</Tile>
      {:else}<Fold title={c.title} about={c.line} say={c.line} heat={c.heat} value={c.value} unit={c.unit} soft={c.soft} href={to('progress', c.path)}>{#if c.art}<Instrument {...c.art} height={c.art.kind === 'scatter' ? 54 : 44} />{/if}</Fold>{/if}{/each}</nav>
    <div class="cols"><div class="stack">
      <Section title="This week" href={to('progress', 'charts')} more="All charts">
        <dl class="tiles"><div><dt>Workouts</dt><dd>{now.sessions} of {goal}</dd></div><div><dt>Sets</dt><dd>{round(now.sets)}</dd></div><div><dt>Volume</dt><dd>{formatVolume(now.volume, app.units)}</dd></div><div><dt>Time</dt><dd>{span(now.minutes)}</dd></div><div><dt>Streak</dt><dd>{many(streak.current, 'week')}</dd><span class="small">best {streak.best}</span></div></dl>
        <p class="small num">{now.volume && before.volume ? `Volume ${change(now.volume, before.volume)} so far. ` : ''}{lifted ? `${formatVolume(lifted, app.units)} lifted in ${many(count, 'workout')} since you started.` : ''}</p>
      </Section>
      {#if insights.length}<Section title="What stands out"><ul class="list">{#each insights.slice(0, every ? undefined : 3) as item (item.id)}<Item title={item.title} sub={item.body} href={aboutHref(item.about)}>{#snippet lead()}<i class="signal" data-heat={item.tone === 'good' ? 'jade' : 'ember'} aria-hidden="true"></i>{/snippet}</Item>{/each}</ul>
        {#if insights.length > 3}<button type="button" class="link small" style="align-self:flex-start" onclick={() => every = !every}>{every ? 'Show fewer' : `Show all ${insights.length}`}</button>{/if}</Section>{/if}
    </div><div class="stack">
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
  .pages { display: flex; flex-direction: column; } .signal { align-self: flex-start; flex: none; width: 8px; height: 8px; margin: 7px 2px 0 0; border-radius: 50%; background: var(--h4); } .big { text-wrap: balance; }
  @media (min-width: 900px) { .pages { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; } }
  @media (min-width: 900px) and (max-width: 1180px) { .pages { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
