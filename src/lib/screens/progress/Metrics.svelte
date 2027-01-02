<script lang="ts">
  import { db, type TrackedStat } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { near, nice, round } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { sheets } from '$lib/app/sheets.svelte';
  import { MAX_STATS } from '$lib/statSanitize';
  import Empty from '$lib/ui/Empty.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import MetricEditor from './MetricEditor.svelte';
  /** Numbers someone chose to follow: tape measurements, protein, anything countable. */
  const app = useApp(), task = new Task(), stats = $derived([...app.trackedStats].sort((a, b) => a.display_order - b.display_order));
  let editing = $state.raw<Partial<TrackedStat> | null>(null), moving = $state(false);
  const latest = (stat: TrackedStat) => Object.entries(app.statLogs[stat.id] ?? {}).sort((a, b) => b[0].localeCompare(a[0]))[0];
  const IDEAS = [['Waist', 'cm'], ['Body fat', '%'], ['Arm', 'cm'], ['Chest', 'cm'], ['Thigh', 'cm'], ['Protein', 'g'], ['Calories', 'kcal'], ['Water', 'l']];
  const ideas = $derived(IDEAS.filter(([name]) => !stats.some((s) => s.name.toLowerCase() === name.toLowerCase())));
  const move = (i: number, by: number) => { const list = [...stats], [row] = list.splice(i, 1); list.splice(i + by, 0, row); return task.run(async () => app.setTrackedStats(await db.saveTrackedStats(list.map((s, n) => ({ ...s, display_order: n }))))); };
</script>
<Page title="Metrics" parent="progress">
  {#snippet actions()}{#if stats.length && stats.length < MAX_STATS}<button type="button" class="btn solid" onclick={() => editing = {}}>New metric</button>{/if}{/snippet}
  <Notice text={task.error || app.statSaveError} />
  <div data-heat="orchid" class="cols">{#if stats.length}<Section title="Yours">{#snippet action()}{#if stats.length > 1}<button type="button" class="link small" onclick={() => moving = !moving}>{moving ? 'Done' : 'Reorder'}</button>{/if}{/snippet}
    <ul class="list">{#each stats as stat, i (stat.id)}{@const last = latest(stat)}<li class="row"><a class="item grow" href={to('progress', 'metric', stat.id)}><span class="grow"><span class="b">{nice(stat.name)}</span><span class="small">{[last ? near(last[0], app.REAL_TODAY_STR) : 'Nothing yet', stat.has_target && stat.target_value != null ? `goal ${stat.target_prefers_lower ? 'at most' : 'at least'} ${stat.target_value} ${stat.unit.toLowerCase()}` : ''].filter(Boolean).join(', ')}</span></span><span class="num b">{last ? `${round(last[1], 2).toLocaleString()} ${stat.unit.toLowerCase()}` : ''}</span></a>
      {#if moving}<button type="button" class="btn icon box" aria-label={`Move ${nice(stat.name)} up`} disabled={!i || task.busy} onclick={() => move(i, -1)}><Glyph name="chevronUp" size={18} /></button><button type="button" class="btn icon box" aria-label={`Move ${nice(stat.name)} down`} disabled={i === stats.length - 1 || task.busy} onclick={() => move(i, 1)}><Glyph name="chevronDown" size={18} /></button>{:else}<button type="button" class="btn" aria-label={`Log ${nice(stat.name)}`} onclick={() => sheets.open({ kind: 'metric', stat })}>Log</button>{/if}</li>{/each}</ul></Section>
  {:else}<Empty heat="orchid" title="Follow any number" text="Body measurements, protein, water: whatever you want to see change."><button type="button" class="btn solid" onclick={() => editing = {}}>New metric</button></Empty>{/if}
  {#if ideas.length && stats.length < MAX_STATS}<Section title="Ideas" about="Waist and body fat also tell the coach whether you gain muscle or fat."><div class="chips">{#each ideas as [name, unit]}<button type="button" class="btn" onclick={() => editing = { name, unit }}>{name}</button>{/each}</div></Section>{/if}</div>
</Page>
{#if editing}<MetricEditor stat={editing} onclose={() => editing = null} />{/if}
