<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, percent, round, span } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { addDays, daysBetween } from '$lib/dates';
  import { formatBodyMass, formatDistance, formatLoad, formatVolume } from '$lib/units';
  import Field from '$lib/ui/Field.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Coached from '../shared/Coached.svelte';
  /** Two stretches of time side by side. The earlier one is as long as the later one unless chosen. */
  const app = useApp(), today = $derived(app.REAL_TODAY_STR);
  let what = $state<'week' | 'month' | 'quarter' | 'year' | 'own'>('month'), from = $state(''), to_ = $state(''), beforeFrom = $state('');
  const span_ = $derived.by((): [string, string, string, string] => {
    const n = { week: 7, month: 28, quarter: 91, year: 365, own: 0 }[what];
    if (n) return [addDays(today, 1 - n), today, addDays(today, 1 - 2 * n), addDays(today, -n)];
    const a = from || addDays(today, -27), b = to_ && to_ >= a ? to_ : today >= a ? today : a, long = daysBetween(a, b), c = beforeFrom || addDays(a, -long - 1);
    return [a, b, c, addDays(c, long)];
  });
  const say = (key: string, n: number) => key === 'minutes' || key === 'cardio_minutes' ? span(n) : key === 'sleep_hours' ? span(n * 60) : key === 'volume' ? formatVolume(n, app.units) : key === 'weight' ? formatBodyMass(n, app.preferences.body_units) : key === 'distance_m' ? formatDistance(n, app.units, true) : key === 'on_time' ? percent(n) : round(n).toLocaleString();
</script>
<Page title="Compare" parent="progress">
  <Pick label="Compare" hide options={[['week', 'This week'], ['month', 'Four weeks'], ['quarter', 'Three months'], ['year', 'A year'], ['own', 'Choose days']]} value={what} onpick={(v) => what = v} />
  {#if what === 'own'}<div class="grid3"><Field label="From"><input type="date" max={today} value={span_[0]} onchange={(e) => from = e.currentTarget.value} /></Field><Field label="To"><input type="date" max={today} value={span_[1]} onchange={(e) => to_ = e.currentTarget.value} /></Field><Field label="Against, from"><input type="date" max={today} value={span_[2]} onchange={(e) => beforeFrom = e.currentTarget.value} /></Field></div>{/if}
  <Coached heat="cobalt" needs={1}>{#snippet children(coach)}{@const c = coach.compare(...span_)}
    <div data-heat="cobalt" class="cols"><Section title="Overall"><table class="num"><thead><tr><th></th><th>{dateShort(span_[0])} – {dateShort(span_[1])}</th><th>{dateShort(span_[2])} – {dateShort(span_[3])}</th><th class="right">Change</th></tr></thead><tbody>{#each c.changes as row (row.key)}<tr><th scope="row">{row.label}</th><td class="b">{say(row.key, row.now)}</td><td>{say(row.key, row.before)}</td><td class="right">{row.change == null ? '–' : percent(row.change, true)}</td></tr>{/each}</tbody></table></Section>
    <Section title="Lifts" about="Estimated one-rep max in both.">{#if c.lifts.length}<ul class="list">{#each c.lifts as lift}<Item title={lift.name} sub={`From ${formatLoad(round(lift.before), app.units)} to ${formatLoad(round(lift.now), app.units)}`} value={percent(lift.change, true)} href={to('progress', 'lift', lift.name)} />{/each}</ul>{:else}<p class="small">No lift was done in both.</p>{/if}</Section></div>
  {/snippet}</Coached>
</Page>

<style>td, thead th { padding-left: 10px; }</style>
