<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, many, nice, percent, round, timer } from '$lib/app/fmt';
  import { logOf } from '$lib/app/logs';
  import { to } from '$lib/app/nav.svelte';
  import { chart } from '$lib/coach/charts';
  import { rirAt } from '$lib/coach/strength';
  import { describeSets, logKey, records } from '$lib/training/analytics';
  import { takesDistance, variationOf } from '$lib/training/library';
  import { formatDistance, formatLoad, formatVolume, toDisplayLoad } from '$lib/units';
  import Chart from '$lib/ui/Chart.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Hero from '$lib/ui/Hero.svelte';
  import Tuner from '$lib/ui/Tuner.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import Coached from '../shared/Coached.svelte';
  import ExerciseInfo from '../shared/ExerciseInfo.svelte';
  /** Everything known about one lift. `id` is a catalog key, or the name of an own exercise. */
  let { id }: { id: string } = $props();
  const app = useApp(), kg = (n: number | null | undefined) => n == null ? '–' : formatLoad(round(n), app.units);
  const shown = (n: number) => round(toDisplayLoad(n, app.units)), coarse = (n: number) => n > 120 ? 5 : n > 50 ? 2.5 : n > 20 ? 1 : .5;
  const shape = (list: { e1rm?: number | null }[]) => { const m = list.slice(-10).map((s) => s.e1rm ?? 0), low = Math.min(...m), high = Math.max(...m); return m.map((n) => high > low ? .25 + .65 * (n - low) / (high - low) : .6); };
  let count = $state(10), how = $state(false);
  const v = $derived(variationOf({ name: id, catalog_key: id })), done = $derived(coaching.ready ? coaching.coach?.sessionsOf(id).at(-1) : null);
</script>
{#snippet actions()}{#if v}<button type="button" class="btn" onclick={() => how = true}>How to</button>{/if}{/snippet}
<Page title={nice(done?.name ?? v?.name ?? 'Lift')} sub={done?.setup_label ?? ''} parent="progress/lifts" {actions}><Coached heat="cobalt">{#snippet children(coach)}
  {@const sessions = coach.sessionsOf(id)}{@const p = coach.profile(id)}{@const last = sessions.at(-1)}
    {#if !last || !p}<Empty heat="cobalt" title="Not done yet" text="This page fills up after the first time you do it.">{#if v}<button type="button" class="btn" onclick={() => how = true}>How to do it</button>{/if}</Empty>
    {:else}{@const best = records(sessions)}{@const line = chart(coach, 'strength', { lift: id })}{@const stall = coach.stallOf(sessions)}{@const long = !!v && takesDistance(v)}{@const target = coach.targets.find((t) => coach.sessionsOf(t.target.catalog_key ?? t.target.name)[0]?.id === sessions[0].id)}
      <div data-heat="cobalt" class="cols"><div class="stack loose">
        {#if p.max}<Tuner heat="cobalt" value={shown(p.max.now)} unit={app.units} step={coarse(shown(p.max.now))} marks={[...(target?.target.kg ? [{ at: shown(target.target.kg), label: 'target' }] : []), ...(p.max.best > p.max.now ? [{ at: shown(p.max.best), label: 'best' }] : [])]} title="Estimated one-rep max" text={`Likely between ${kg(p.max.low)} and ${kg(p.max.high)}.${p.max.body ? ` Includes ${kg(p.max.body)} of you.` : ''}`} />
          <Section title="Strength">
          <dl class="tiles"><div><dt>Best</dt><dd>{kg(p.max.best)}</dd>{#if p.max.best_on}<span class="small">{dateShort(p.max.best_on)}</span>{/if}</div><div><dt>Pace</dt><dd>{p.max.per_week == null ? '–' : `${p.max.per_week > 0 ? '+' : ''}${formatLoad(round(p.max.per_week, 2), app.units)}`}</dd><span class="small">a week</span></div>{#if target}<div><dt>Target</dt><dd>{kg(target.target.kg)}</dd><span class="small">{target.result?.target?.date ? `likely by ${dateShort(target.result.target.date)}` : 'no date yet'}</span></div>{/if}</dl>
          {#if line}<Chart family="cobalt" chart={line} units={app.units} title={false} />{/if}</Section>
        {:else}<Hero heat="cobalt" title="Your best" value={best.distance ? formatDistance(best.distance, app.units, long) : best.seconds ? timer(best.seconds) : many(best.topReps, 'rep')} />{/if}
        {#if stall}<section class="stuck" data-heat="ember"><h2>Stuck for {many(stall.weeks, 'week')}</h2><ol class="steps">{#each stall.causes as c}<li><span class="b">{c.cause}</span><br /><span class="small">{c.fix}</span></li>{/each}</ol></section>{/if}
        <Section title="Sessions"><ul class="list">{#each [...sessions].reverse().slice(0, count) as s}{@const log = s.log ? logOf(logKey(s.log)) ?? s.log : null}<Item title={dateShort(s.date)} sub={[describeSets(s, (n) => formatLoad(n, app.units), timer, (m) => formatDistance(m, app.units, long)), s.note, s.pain ? `Pain ${s.pain.level} of 10` : ''].filter(Boolean).join(', ')} value={s.e1rm ? kg(s.e1rm) : ''} onclick={log ? () => app.showLog(log) : undefined} />{/each}</ul>{#if sessions.length > count}<button type="button" class="btn" style="align-self:flex-start" onclick={() => count += 30}>Show more</button>{/if}</Section>
      </div><div class="stack loose">
        {#if p.records.length}<Section title="Records" about="Heaviest load for each number of reps."><table class="num"><thead><tr><th>Reps</th><th>Best</th><th>Should be possible</th><th>When</th></tr></thead><tbody>{#each p.records as r}<tr><td>{r.reps}</td><td class="b">{kg(r.kg)}</td><td>{r.expected ? kg(r.expected) : '–'}</td><td>{dateShort(r.date)}</td></tr>{/each}</tbody></table></Section>{/if}
        <Section title="In numbers"><dl class="tiles"><div><dt>Sessions</dt><dd>{p.sessions}</dd><span class="small">{round(p.per_week)} a week</span></div><div><dt>Sets</dt><dd>{p.sets}</dd></div><div><dt>Reps</dt><dd>{p.reps.toLocaleString()}</dd></div>{#if p.volume}<div><dt>Volume</dt><dd>{formatVolume(p.volume, app.units)}</dd></div>{/if}{#if p.effort != null}<div><dt>Left in reserve</dt><dd>{round(p.effort)} reps</dd></div>{/if}{#if p.rest_days != null}<div><dt>Days between</dt><dd>{round(p.rest_days)}</dd>{#if p.best_rest_days}<span class="small">strongest after {p.best_rest_days}</span>{/if}</div>{/if}<div><dt>First done</dt><dd>{dateShort(p.first)}</dd></div></dl></Section>
        {#if p.curve}<Section title="Your rep curve"><p>{p.curve.own ? `From ${many(p.curve.sessions, 'session')} of yours: at 80% of your max you get about ${round(p.curve.at_80, 0)} reps.` : `The usual curve says about ${round(p.curve.at_80, 0)} reps at 80%. Sets close to failure with different reps teach the app yours.`}</p>
          {#if p.max && !p.max.body}<table class="num"><thead><tr><th>Load</th><th>Reps</th></tr></thead><tbody>{#each [.95, .9, .85, .8, .75, .7, .65] as share}<tr><td>{kg(p.max.now * share)} <span class="small">({Math.round(share * 100)}%)</span></td><td>{Math.max(1, Math.round(rirAt(100, share * 100, 0, p.curve.k) ?? 1))}</td></tr>{/each}</tbody></table>{/if}</Section>{/if}
        {#if p.time_of_day.some((t) => t.form != null)}<Section title="Time of day"><ul class="list">{#each p.time_of_day as t}<Item title={t.part} sub={many(t.sessions, 'session')} value={t.form == null ? '' : `${percent(t.form, true)}`} />{/each}</ul></Section>{/if}
        {#if p.muscles.length}<Section title="Muscles">{#each p.muscles as m}<Meter label={m.name} value={m.share} max={1} text={percent(m.share)} />{/each}</Section>{/if}
        {#if p.notes.length}<Section title="Notes"><ul class="list">{#each p.notes as n}<Item title={n.note} sub={dateShort(n.date)} />{/each}</ul></Section>{/if}
        {#if !target}<a class="btn" style="align-self:flex-start" href={to('progress', 'targets')}>Set a target</a>{/if}
      </div></div>{/if}
{/snippet}</Coached></Page>
{#if how && v}<Sheet title={v.name} onclose={() => how = false} tall><ExerciseInfo {v} /></Sheet>{/if}
<style>.stuck { display: flex; flex-direction: column; gap: 14px; padding-left: 20px; border-left: 5px solid var(--h4); border-image: linear-gradient(var(--h5), var(--h3)) 1; }</style>
