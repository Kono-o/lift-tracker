<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { near, nice, round } from '$lib/app/fmt';
  import { sheets } from '$lib/app/sheets.svelte';
  import { addDays } from '$lib/dates';
  import Chart from '$lib/ui/Chart.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import MetricEditor from './MetricEditor.svelte';
  /** One metric over time. */
  let { id }: { id: string } = $props();
  const app = useApp(), stat = $derived(app.trackedStats.find((s) => s.id === id)), unit = $derived(stat?.unit.toLowerCase() ?? '');
  let range = $state(90), count = $state(15), editing = $state(false);
  // Older values than the last few weeks are only read for the metric being looked at.
  $effect(() => { app.openStat = id; return () => { if (app.openStat === id) app.openStat = null; }; });
  const all = $derived(Object.entries({ ...app.fullStatHistory[id], ...app.statLogs[id] }).sort((a, b) => a[0].localeCompare(b[0]))), shown = $derived(all.filter(([d]) => !range || d > addDays(app.REAL_TODAY_STR, -range)));
  const say = (n: number) => `${round(n, 2).toLocaleString()} ${unit}`.trim();
  const chart = $derived(stat ? { title: stat.name, kind: 'line' as const, unit, x: 'date' as const, series: [{ key: id, label: '', unit, band: null, points: shown.map(([x, y]) => ({ x, y })) }], ranges: stat.has_target && stat.target_value != null ? [{ x: null, low: stat.target_value, high: stat.target_value, label: 'Your goal' }] : [] } : null);
  const change = $derived(shown.length > 1 ? shown[shown.length - 1][1] - shown[0][1] : null), last = $derived(all.at(-1));
  const met = $derived(stat?.has_target && stat.target_value != null && last ? stat.target_prefers_lower ? last[1] <= stat.target_value : last[1] >= stat.target_value : null);
</script>
{#if !stat}<Page title="Metric" parent="progress/metrics"><Empty title="Not found" text="It may have been deleted."><a class="btn" href="#/progress/metrics">All metrics</a></Empty></Page>
{:else}<Page title={nice(stat.name)} parent="progress/metrics">
  {#snippet actions()}<button type="button" class="btn" onclick={() => editing = true}>Edit</button><button type="button" class="btn solid" onclick={() => sheets.open({ kind: 'metric', stat })}>Log</button>{/snippet}
  <Notice text={app.statSaveError} />
  {#if !last}<Empty title="Nothing logged yet" text="Two values make a line."><button type="button" class="btn solid" onclick={() => sheets.open({ kind: 'metric', stat })}>Log the first</button></Empty>
  {:else}<div class="cols"><div class="stack">
    <p class="huge num">{say(last[1])}</p><p class="small">{near(last[0], app.REAL_TODAY_STR)}{met == null ? '' : met ? ' · goal met' : ` · ${say(Math.abs(last[1] - stat.target_value!))} from your goal`}</p>
    <Pick label="Time" hide options={[[30, 'Month'], [90, '3 mo'], [365, 'Year'], [0, 'All']]} value={range} onpick={(v) => range = v} />
    {#if chart && shown.length}<Chart {chart} title={false} />{:else}<p class="small">Nothing in this time.</p>{/if}
    {#if change != null}<dl class="tiles"><div><dt>Change</dt><dd>{change > 0 ? '+' : ''}{say(change)}</dd></div><div><dt>Lowest</dt><dd>{say(Math.min(...shown.map((r) => r[1])))}</dd></div><div><dt>Highest</dt><dd>{say(Math.max(...shown.map((r) => r[1])))}</dd></div><div><dt>Average</dt><dd>{say(shown.reduce((sum, r) => sum + r[1], 0) / shown.length)}</dd></div></dl>{/if}
  </div><Section title="Values"><ul class="list">{#each [...all].reverse().slice(0, count) as [day, n] (day)}<Item title={near(day, app.REAL_TODAY_STR)} value={say(n)} onclick={() => sheets.open({ kind: 'metric', stat, day })} />{/each}</ul>{#if all.length > count}<button type="button" class="btn wide" onclick={() => count += 50}>Show more</button>{/if}</Section></div>{/if}
</Page>
{#if editing}<MetricEditor {stat} onclose={() => editing = false} />{/if}{/if}
