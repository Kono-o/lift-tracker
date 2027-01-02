<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, many, nice, percent, round, timer } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import type { Coach } from '$lib/coach/coach';
  import { lagging } from '$lib/coach/standing';
  import { liftTrends, type ExerciseSession } from '$lib/training/analytics';
  import { identityOf } from '$lib/training/library';
  import { formatLoad } from '$lib/units';
  import Item from '$lib/ui/Item.svelte';
  import Amount from '$lib/ui/Amount.svelte';
  import Spark from '$lib/ui/Spark.svelte';
  import Hero from '$lib/ui/Hero.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Coached from '../shared/Coached.svelte';
  import Climb from './Climb.svelte';
  /** Every exercise ever done, the big three, and what is stuck. */
  const app = useApp();
  let query = $state(''), sort = $state<'recent' | 'often' | 'gain' | 'name'>('recent'), count = $state(30);
  const LIFT = { squat: 'Squat', bench: 'Bench press', deadlift: 'Deadlift' };
  const found = (row: { last: ExerciseSession }) => `${row.last.name} ${row.last.setup_label ?? ''}`.toLowerCase().includes(query.trim().toLowerCase());
  const refOf = (s: ExerciseSession) => identityOf({ name: s.name, catalog_key: s.catalog_key, setup_label: s.setup_label });
  function rows(coach: Coach) {
    const trends = new Map(liftTrends(coach.facts.logs, coach.facts.today, 90).map((t) => [identityOf(t), t]));
    return coach.histories.flatMap((sessions) => {
      const last = sessions.at(-1); if (!last) return [];
      const key = refOf(last), trend = trends.get(key), max = last.timed ? 0 : coach.maxOfSessions(sessions);
      return [{ key, last, n: sessions.length, change: trend && trend.sessions > 1 ? trend.change : null, stuck: !!trend?.stalled, path: sessions.map((s) => s.e1rm).filter((n) => n > 0), value: last.timed ? timer(Math.max(...sessions.map((s) => s.seconds / Math.max(1, s.sets.length)))) : max ? formatLoad(round(max), app.units) : `${Math.max(...sessions.map((s) => s.topReps))} reps` }];
    }).sort((a, b) => sort === 'name' ? a.last.name.localeCompare(b.last.name) : sort === 'often' ? b.n - a.n : sort === 'gain' ? (b.change ?? -9) - (a.change ?? -9) : b.last.date.localeCompare(a.last.date));
  }
</script>
<Page title="Lifts" parent="progress">
  <Coached heat="cobalt" needs={1}>{#snippet children(coach)}{@const every = rows(coach)}{@const all = every.filter(found)}{@const total = coach.total}{@const standings = coach.standings}{@const weak = lagging(standings)}
    {@const top = every.filter((r) => r.path.length > 2 && (r.change ?? 0) > 0).sort((a, b) => b.change! - a.change!)[0]}{#if top}{@const up = every.filter((r) => (r.change ?? 0) > 0).length}<Climb values={top.path} value={percent(top.change!, true)} title={nice(top.last.name)} text="Came furthest in 90 days" stats={[{ value: every.length, label: every.length === 1 ? 'lift' : 'lifts' }, { value: up, label: 'going up' }]} />{/if}
    <div data-heat="cobalt" class="cols"><Section title="All lifts" about="Estimated one-rep max, and its change over 90 days.">
      <input type="search" placeholder="Search lifts" aria-label="Search lifts" autocomplete="off" bind:value={query} />
      <Pick label="Sort by" hide options={[['recent', 'Recent'], ['often', 'Often'], ['gain', 'Gain'], ['name', 'Name']]} value={sort} onpick={(v) => sort = v} />
      <ul class="list">{#each all.slice(0, count) as row (row.key)}<Item title={nice(row.last.name)} sub={[row.last.setup_label, many(row.n, 'session'), dateShort(row.last.date).replace(/,? ?\d{4}$/, '')].filter(Boolean).join(', ')} href={to('progress', 'lift', row.key)}>{#snippet end()}<Spark values={row.path} /><span class="max"><Amount text={row.value} />{#if row.change != null}<span class="small">{row.stuck ? 'Stuck' : percent(row.change, true)}</span>{/if}</span>{/snippet}</Item>{:else}<li class="item">Nothing matches.</li>{/each}</ul>
      {#if all.length > count}<button type="button" class="btn" style="align-self:flex-start" onclick={() => count += 60}>Show more</button>{/if}
    </Section>
    <div class="stack loose">
      {#if coach.stalls.length}<Section title="Stuck"><ul class="list">{#each coach.stalls as { sessions, stall }}{@const last = sessions[sessions.length - 1]}<Item title={nice(last.name)} sub={`No new best for ${many(stall.weeks, 'week')}. ${stall.causes[0]?.fix ?? ''}`} href={to('progress', 'lift', refOf(last))} />{/each}</ul></Section>{/if}
      {#if total}<Hero heat="cobalt" value={formatLoad(round(total.total), app.units)} title="Squat, bench and deadlift" text="Your three best, added up" /><Section title="The three"><dl class="tiles">{#if total.dots != null}<div><dt>DOTS</dt><dd>{round(total.dots)}</dd></div>{/if}<div><dt>Squat</dt><dd>{formatLoad(round(total.squat), app.units)}</dd></div><div><dt>Bench</dt><dd>{formatLoad(round(total.bench), app.units)}</dd></div><div><dt>Deadlift</dt><dd>{formatLoad(round(total.deadlift), app.units)}</dd></div></dl></Section>{/if}
      {#if standings.length}<Section title="Next to competitors" about="Among drug-tested lifters of your sex, age and size. Most people in a gym are well below their middle."><ul class="list">{#each standings as s}<Item title={LIFT[s.lift]} sub={s.next ? `${formatLoad(round(s.next.kg), app.units)} would beat ${s.next.percentile}%` : `Their middle is ${formatLoad(round(s.middle_kg), app.units)}`} value={`beats ${Math.round(s.percentile)}%`} />{/each}</ul>{#if weak}<p class="small">{LIFT[weak.lift]} trails the others by {Math.round(weak.behind)} points.</p>{/if}</Section>
      {:else if !coach.facts.sex || !coach.facts.weights.length}<Section title="Next to competitors"><p>Needs your sex, birth date and a weigh-in.</p><a class="btn" style="align-self:flex-start" href="#/you/body">Add body details</a></Section>{/if}
      <Section title="Targets" href={to('progress', 'targets')} more="Edit">{#if coach.targets.length}<ul class="list">{#each coach.targets as t}<Item title={nice(t.name)} sub={t.result?.target?.date ? `Likely by ${dateShort(t.result.target.date)}` : 'Not enough data yet'} value={`${formatLoad(t.target.kg, app.units)}${t.target.reps > 1 ? ` × ${t.target.reps}` : ''}`} />{/each}</ul>{:else}<p>Pick a weight you want to lift and see when you will get there.</p>{/if}</Section>
    </div></div>
  {/snippet}</Coached>
</Page>
<style>.max { flex: none; min-width: 74px; display: flex; flex-direction: column; text-align: right; line-height: 1.1; } .cols :global(.item) { min-height: 60px; }</style>
