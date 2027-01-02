<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, many, nice, round } from '$lib/app/fmt';
  import { sheets } from '$lib/app/sheets.svelte';
  import { availableMetrics, buildSeries, deriveBodyReadings, filterRange, formatAxisValue, formatMeasuredAt, formatMetric, formatMetricDelta, metricByKey, metricTier, metricValueOf, seriesTier, summarize, TIER_HINT, TIER_LABEL, trendDelta, type BodyMetricKey, type BodyRange, type DerivedReading } from '$lib/bodyHistory';
  import { chart as drawChart } from '$lib/coach/charts';
  import { coaching } from '$lib/coach/store.svelte';
  import { toDateStr } from '$lib/dates';
  import { formatBodyMass, massUnit, toDisplayMass } from '$lib/units';
  import { confirm } from '$lib/ui/ask.svelte';
  import Chart from '$lib/ui/Chart.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Tuner from '$lib/ui/Tuner.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** Weigh-ins and everything worked out from them. Only what was measured is called measured. */
  const app = useApp(), task = new Task(), units = $derived(app.preferences.body_units), profile = $derived(app.bodyProfile), now = new Date();
  let key = $state<BodyMetricKey>('weight_kg'), range = $state<BodyRange>('3m'), count = $state(10), open = $state.raw<DerivedReading | null>(null);
  const rows = $derived(deriveBodyReadings([...app.bodyReadings].sort((a, b) => b.measured_at.localeCompare(a.measured_at)), profile)), latest = $derived(rows[0] ?? null);
  const metrics = $derived(availableMetrics(rows)), active = $derived(metrics.some((m) => m.key === key) ? key : 'weight_kg'), series = $derived(buildSeries(rows, active)), points = $derived(filterRange(series, range, now)), sum = $derived(summarize(points)), tier = $derived(seriesTier(rows, active));
  const show = (n: number | null) => formatMetric(active, n, units);
  // One point per day: the last reading counts.
  const goal = $derived(coaching.athlete.weight_target);
  const chart = $derived({ title: nice(metricByKey(active).label), kind: 'line' as const, unit: '', x: 'date' as const, series: [{ key: active, label: goal && active === 'weight_kg' ? 'Weight' : '', unit: '', band: null, points: [...new Map(points.map((p) => [toDateStr(new Date(p.at)), p.value]))].map(([x, y]) => ({ x, y })) }, ...(goal && active === 'weight_kg' && points.length > 1 ? [{ key: 'goal', label: 'Goal', unit: '', band: null, points: [points[0], points[points.length - 1]].map((p) => ({ x: toDateStr(new Date(p.at)), y: goal.kg })) }] : [])] });
  const coach = $derived(coaching.ready ? coaching.coach : null), body = $derived(coach?.body ?? null), trend = $derived(coach ? drawChart(coach, 'weight', {}) : null), sites = $derived(coach ? drawChart(coach, 'body', {}) : null);
  const incomplete = $derived(!profile.sex || !profile.date_of_birth || !profile.height_cm);
  /** The last weigh-ins as the shape of the field. */
  const recent = $derived.by(() => { const w = rows.slice(0, 8).map((r) => r.reading.weight_kg).reverse(), low = Math.min(...w), high = Math.max(...w); return w.map((n) => high > low ? .3 + .6 * (n - low) / (high - low) : .6); });
  const TIER = { ...TIER_LABEL, mixed: 'Mixed' };
  async function erase(row: DerivedReading) { if (await confirm({ title: 'Delete this weigh-in?', body: `${formatBodyMass(row.reading.weight_kg, units)}, ${formatMeasuredAt(row.reading.measured_at)}`, yes: 'Delete', no: 'Keep it' }) && await task.run(() => app.removeBodyReading(row.reading), 'Deleted')) open = null; }
</script>
<Page title="Body" parent="progress">
  {#snippet actions()}<button type="button" class="btn solid" onclick={() => sheets.open({ kind: 'weigh' })}>Weigh in</button>{/snippet}
  <Notice text={app.bodySaveError} />
  {#if !latest}<Empty heat="orchid" title="No weigh-ins yet" text="Use a Bluetooth scale or type in a number. Weight also sharpens strength estimates for pull-ups, dips and the like."><div class="row wrap"><button type="button" class="btn solid" onclick={() => sheets.open({ kind: 'weigh' })}>Weigh in</button><button type="button" class="btn" onclick={() => sheets.open({ kind: 'weigh', manual: true })}>Type it in</button></div></Empty>
  {:else}<div data-heat="orchid" class="cols"><div class="stack loose">
    <Tuner heat="orchid" name="Weight" value={round(toDisplayMass(latest.reading.weight_kg, units))} unit={massUnit(units)} step={massUnit(units) === 'lb' ? 2 : 1} marks={goal ? [{ at: toDisplayMass(goal.kg, units), label: 'goal' }] : []} title={body?.verdict ? body.title : ''} text={`${formatMeasuredAt(latest.reading.measured_at)}${goal ? `, goal ${formatBodyMass(goal.kg, units)}${goal.by ? ` by ${dateShort(goal.by)}` : ''}` : ''}`} />
    {#if body?.verdict}<div class="stack tight"><p>{body.advice}</p>{#if body.based_on.length}<p class="small">Based on {body.based_on.join(', ')}.</p>{/if}</div>{/if}
    <Section title="History">
      <select aria-label="Metric" bind:value={key}>{#each metrics as m (m.key)}<option value={m.key}>{nice(m.label)}</option>{/each}</select>
      <Pick label="Time" hide options={[['3weeks', '3 wk'], ['3m', '3 mo'], ['6m', '6 mo'], ['ytd', 'Year'], ['all', 'All']]} value={range} onpick={(v) => range = v} />
      {#if points.length}<Chart family="orchid" {chart} title={false} say={(n) => formatMetric(active, n, units)} tick={(n) => formatAxisValue(active, n, units)} />
        <dl class="tiles"><div><dt>7 days</dt><dd>{formatMetricDelta(active, trendDelta(series, 7), units)}</dd></div><div><dt>30 days</dt><dd>{formatMetricDelta(active, trendDelta(series, 30), units)}</dd></div><div><dt>Average</dt><dd>{show(sum.avg)}</dd></div><div><dt>Lowest</dt><dd>{show(sum.min)}</dd></div><div><dt>Highest</dt><dd>{show(sum.max)}</dd></div></dl>
      {:else}<p class="small">Nothing in this time. Choose a longer one.</p>{/if}
      {#if tier && active !== 'weight_kg'}<p class="small"><span class="tag">{TIER[tier]}</span> {metricByKey(active).hint}</p>{/if}
      {#if incomplete}<a class="btn" style="align-self:flex-start" href="#/you/body">Add sex, birth date and height for body fat and more</a>{/if}
    </Section>
    {#if trend && active === 'weight_kg'}<Section title="Trend" about="Without the daily noise of water and food."><Chart family="orchid" chart={trend} units={massUnit(units) === 'lb' ? 'lb' : 'kg'} title={false} /></Section>{/if}
    {#if sites}<Section title="Measurements" href="#/progress/metrics" more="Edit"><Chart family="orchid" chart={sites} title={false} /></Section>{/if}
  </div>
  <Section title={many(rows.length, 'weigh-in')}><ul class="list">{#each rows.slice(0, count) as row (row.reading.id)}<Item title={formatBodyMass(row.reading.weight_kg, units)} sub={`${formatMeasuredAt(row.reading.measured_at)}, ${row.reading.source === 'scale' ? row.reading.device_label ?? 'scale' : 'typed in'}`} value={row.metrics.bodyFatPct != null ? `${round(row.metrics.bodyFatPct)}% fat` : ''} onclick={() => open = row} />{/each}</ul>
    {#if rows.length > count}<button type="button" class="btn" style="align-self:flex-start" onclick={() => count += 30}>Show more</button>{/if}
    <div class="grid2"><button type="button" class="btn" onclick={() => sheets.open({ kind: 'weigh', manual: true })}>Type one in</button><a class="btn" href="#/you/goals">Weight goal</a></div></Section>
  </div>{/if}
</Page>
{#if open}{@const row = open}<Sheet title={formatBodyMass(row.reading.weight_kg, units)} subtitle={formatMeasuredAt(row.reading.measured_at)} onclose={() => open = null} busy={task.busy}>
  <Notice text={task.error} />
  <ul class="list">{#each availableMetrics([row]) as m (m.key)}{@const t = metricTier(row, m.key)}<Item title={nice(m.label)} sub={m.key === 'weight_kg' ? 'Measured' : `${TIER_LABEL[t]}. ${m.hint}`} value={formatMetric(m.key, metricValueOf(row, m.key), units)} />{/each}</ul>
  <p class="small">{TIER_HINT[row.ohms != null ? 'bia' : 'estimate']}</p>
  {#snippet footer()}<button type="button" class="btn" disabled={task.busy} onclick={() => erase(row)}>Delete</button><button type="button" class="btn solid" onclick={() => { open = null; sheets.open({ kind: 'weigh', editing: row.reading }); }}>Edit</button>{/snippet}
</Sheet>{/if}
