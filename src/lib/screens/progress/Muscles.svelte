<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, many, nice, round } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { MUSCLES } from '$lib/catalog/vocab';
  import { spanFor } from '$lib/coach/athlete';
  import { chart } from '$lib/coach/charts';
  import type { Coach } from '$lib/coach/coach';
  import { coaching } from '$lib/coach/store.svelte';
  import { muscleSets } from '$lib/training/analytics';
  import { identityOf, muscleName, musclesFor } from '$lib/training/library';
  import { addDays } from '$lib/dates';
  import BodyMap from '$lib/ui/BodyMap.svelte';
  import Chart from '$lib/ui/Chart.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Console from '$lib/ui/Console.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Petals from '$lib/ui/Petals.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import Coached from '../shared/Coached.svelte';
  /** Weekly sets for every muscle against the range that pays off, how recovered it is, and one muscle in detail. */
  let { id }: { id: string } = $props();
  const app = useApp(), task = new Task(), muscle = $derived(MUSCLES[Number(id)] ? Number(id) : null);
  let days = $state<7 | 28>(28), all = $state(false), own = $state<[number, number, number] | null>(null);
  const setsOf = (coach: Coach) => new Map([...muscleSets(coach.facts.logs, addDays(coach.facts.today, 1 - days), coach.facts.today, coach.savedRef)].map(([m, n]) => [m, round(n * 7 / days)]));
  const spanOf = (coach: Coach, m: number) => spanFor(m, coach.facts.athlete, coach.level);
  const says = (n: number, low: number, high: number, max: number) => n < low ? 'below your range' : n > max ? 'more than you can recover from' : n > high ? 'above your range' : 'in your range';
  const when = (h: number) => h <= 0 ? 'ready' : h < 24 ? `ready in ${h} h` : `ready in ${many(Math.ceil(h / 24), 'day')}`;
  const rows = (coach: Coach, every = all) => { const sets = setsOf(coach), fresh = new Map(coach.freshness.map((f) => [f.muscle, f])); return Object.keys(MUSCLES).map(Number).map((m) => ({ m, sets: sets.get(m) ?? 0, span: spanOf(coach, m), fresh: fresh.get(m) })).filter((r) => every || r.sets || r.span.key).sort((a, b) => b.sets - a.sets); };
  /** Once around the body, neighbours next to each other. */
  const AROUND = [4, 2, 16, 1, 5, 12, 9, 6, 10, 11, 8, 7], LOW = .62;
  const petals = (coach: Coach) => { const sets = setsOf(coach); return AROUND.map((m) => { const s = spanOf(coach, m), n = sets.get(m) ?? 0; return { name: muscleName(m), value: round(n), share: n < s.low ? n / Math.max(1, s.low) * LOW : LOW + (1 - LOW) * Math.min(1, (n - s.low) / Math.max(1, s.high - s.low)), href: to('progress', 'muscles', m), say: `${muscleName(m)}, ${round(n)} sets, ${says(n, s.low, s.high, s.max)}` }; }); };
  const lifts = (coach: Coach, m: number) => coach.histories.flatMap((s) => { const last = s[s.length - 1]; return last && musclesFor(last).primary.includes(m) ? [{ last, n: s.length }] : []; }).sort((a, b) => b.last.date.localeCompare(a.last.date)).slice(0, 8);
  const saveOwn = async (clear = false) => { if (muscle == null || !own) return; const volume = { ...coaching.athlete.volume }; if (clear) delete volume[muscle]; else volume[muscle] = [own[0], Math.max(own[0], own[1]), Math.max(own[0], own[1], own[2])]; if (await task.run(() => coaching.setGoals({ volume }), 'Range saved')) own = null; };
</script>
{#if muscle != null}
  <Page title={muscleName(muscle)} parent="progress/muscles"><Coached heat="ember" needs={1}>{#snippet children(coach)}
    {@const span = spanOf(coach, muscle)}{@const sets = setsOf(coach).get(muscle) ?? 0}{@const fresh = coach.freshness.find((f) => f.muscle === muscle)}{@const dose = chart(coach, 'dose', { muscle })}{@const response = coach.responseOf(muscle)}{@const list = lifts(coach, muscle)}
    <div data-heat="ember" class="cols half"><div class="stack loose">
      <Console heat="ember" value={sets} unit="sets a week" share={sets / Math.max(1, span.max)} parts={[{ label: 'Keeps it', value: span.min, share: null }, { label: 'Your range', value: `${span.low}–${span.high}`, share: null }, { label: 'Recovered', value: fresh ? `${Math.round(fresh.fresh)}%` : '–', share: fresh ? fresh.fresh / 100 : null }]} title={says(sets, span.low, span.high, span.max)[0].toUpperCase() + says(sets, span.low, span.high, span.max).slice(1)} text="Average of the last four weeks" />
      <Section title="Your range">
        <Meter label="Useful range" value={sets} max={Math.max(span.max, sets) * 1.15} low={span.low} high={span.high} text={`${span.low} to ${span.high} sets`} />
        <p class="small">{span.min} keep what you have. Above {span.max}, more sets hardly help.{coach.facts.athlete.volume[muscle] ? ' This is your own range.' : ''}</p>
        <button type="button" class="btn" style="align-self:flex-start" onclick={() => own = [span.low, span.high, span.max]}>Set my own range</button></Section>
      {#if fresh}<Section title="Recovery"><Meter label={fresh.last ? `Last trained ${dateShort(fresh.last)}` : 'Not trained lately'} value={fresh.fresh} max={100} text={`${Math.round(fresh.fresh)}%, ${when(fresh.ready_in_hours)}`} /></Section>{/if}
      {#if list.length}<Section title="Lifts that train it"><ul class="list">{#each list as { last, n }}<Item title={nice(last.name)} sub={`${many(n, 'session')}, last ${dateShort(last.date)}`} href={to('progress', 'lift', identityOf(last))} />{/each}</ul></Section>{/if}
    </div><Section title="What it gives you back">
      {#if response.best}<p class="b">You gained most with {response.best.low} to {response.best.high} sets a week.</p>{:else}<p class="small">After about half a year of training, this compares your own months: how many sets, and what they gained.</p>{/if}
      {#if dose}<Chart family="ember" chart={dose} units={app.units} title={false} />{/if}</Section></div>
    {#if own}<Sheet title={`Weekly sets for ${muscleName(muscle).toLowerCase()}`} onclose={() => own = null} busy={task.busy}>
      <Notice text={task.error} /><Num label="At least" value={own[0]} max={60} whole onchange={(n) => own![0] = n ?? 0} /><Num label="Up to" value={own[1]} max={60} whole onchange={(n) => own![1] = n ?? 0} /><Num label="Never more than" value={own[2]} max={60} whole onchange={(n) => own![2] = n ?? 0} />
      {#snippet footer()}{#if coach.facts.athlete.volume[muscle]}<button type="button" class="btn" disabled={task.busy} onclick={() => saveOwn(true)}>Use the usual</button>{:else}<button type="button" class="btn" onclick={() => own = null}>Cancel</button>{/if}<button type="button" class="btn solid" disabled={task.busy} onclick={() => saveOwn()}>Save</button>{/snippet}</Sheet>{/if}
  {/snippet}</Coached></Page>
{:else}
  <Page title="Muscles" parent="progress"><Coached heat="ember" needs={1}>{#snippet children(coach)}{@const list = rows(coach)}
    <Pick label="Time" hide options={[[7, 'This week'], [28, 'Four-week average']]} value={days} onpick={(v) => days = v} />
    {@const ring = petals(coach)}<Petals petals={ring} label="Weekly sets for each muscle" title={`${ring.filter((p) => p.share >= LOW).length} of ${ring.length} in range`} text="Sets a week. A petal that reaches its edge has all the sets that pay off." />
    <Section title="On your body" about="The hotter, the closer to your range."><BodyMap levels={new Map(rows(coach, true).map((r) => [r.m, r.sets ? Math.min(1, r.sets / Math.max(1, r.span.low)) : 0]))} label="Weekly sets for each muscle" /></Section><div data-heat="ember" class="cols"><Section title="Sets a week" about="The bright dots are the range that pays off for your goal and level.">
      <ul class="stack">{#each list as r (r.m)}<li><a class="muscle" href={to('progress', 'muscles', r.m)}><Meter label={muscleName(r.m)} value={r.sets} max={Math.max(30, ...list.map((x) => x.sets))} low={r.span.low} high={r.span.high} text={`${r.sets} of ${r.span.low}–${r.span.high}`} /></a></li>{/each}</ul>
      <button type="button" class="btn" style="align-self:flex-start" onclick={() => all = !all}>{all ? 'Only the main ones' : 'Show every muscle'}</button></Section>
    <div class="stack loose"><Section title="Recovering">{@const tired = coach.freshness.filter((f) => f.fresh < 95).sort((a, b) => a.fresh - b.fresh)}{#if tired.length}<ul class="list">{#each tired.slice(0, 10) as f}<Item title={muscleName(f.muscle)} sub={when(f.ready_in_hours)} value={`${Math.round(f.fresh)}%`} href={to('progress', 'muscles', f.muscle)} />{/each}</ul>{:else}<p>Everything is recovered.</p>{/if}</Section></div></div>
  {/snippet}</Coached></Page>
{/if}
<style>.muscle { display: block; text-decoration: none; }</style>
