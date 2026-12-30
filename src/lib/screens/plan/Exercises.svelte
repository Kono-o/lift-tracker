<script lang="ts">
  import { db, type Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { many, nice } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { newRow, rowsOf, saveRows } from '$lib/app/routines';
  import { trackKey, type Variation } from '$lib/catalog/engine';
  import { identityOf } from '$lib/training/library';
  import { formatLoad } from '$lib/units';
  import { confirm } from '$lib/ui/ask.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import Catalog from '../shared/Catalog.svelte';
  /** All built-in exercises to look through, and the ones someone uses. */
  const app = useApp(), task = new Task();
  let mode = $state<'all' | 'mine'>('all'), query = $state(''), label = $state(''), adding = $state.raw<Variation | null>(null), catalog = $state<Catalog>(), inside = $state(false);
  const used = (ex: Exercise) => app.templates.filter((t) => t.exercises.some((row) => row.id === ex.id)).map((t) => nice(t.name));
  const mine = $derived(app.exerciseLibrary.filter((ex) => ex.name.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)));
  const own = $derived(app.templates.filter((t) => !t.is_readonly && app.preloadedRoutineList.some((r) => r.id === t.routine_id && r.source === 'owned') && t.name !== 'FREESTYLE'));
  const planned = $derived(new Set(app.templates.flatMap((t) => t.exercises.flatMap((ex) => ex.catalog_key ? [trackKey(ex.catalog_key)] : []))));
  const add = async (id: string) => { const t = app.templates.find((row) => row.id === id), v = adding; if (t && v && await task.run(() => saveRows(app, id, [...rowsOf(t), newRow(v, label.trim())]), `Added to ${nice(t.name)}`)) adding = null; };
  const drop = async (ex: Exercise) => { if (await confirm({ title: `Delete ${nice(ex.name)}?`, body: 'Its history stays.', yes: 'Delete', no: 'Keep it' })) await task.run(async () => { await db.deleteExercise(ex.id); app.setLibrary(app.exerciseLibrary.filter((row) => row.id !== ex.id)); }, 'Deleted'); };
</script>
<Page title="Exercises" parent="plan">
  {#snippet actions()}{#if inside}<button type="button" class="btn" onclick={() => catalog?.back()}>Back to list</button>{/if}{/snippet}
  <Pick label="Show" hide options={[['all', 'All exercises'], ['mine', `Mine (${app.exerciseLibrary.length})`]]} value={mode} onpick={(v) => { mode = v; inside = false; }} />
  <Notice text={adding ? '' : task.error} />
  {#if mode === 'all'}<Catalog bind:this={catalog} {planned} labels bind:label onopened={(v) => inside = !!v}>{#snippet foot(v)}<div class="grid2"><button type="button" class="btn solid" disabled={!own.length} onclick={() => { task.error = ''; adding = v; }}>{own.length ? 'Add to a workout' : 'No workout to add to'}</button><button type="button" class="btn" onclick={() => nav.go(to('progress', 'lift', trackKey(v.key)).slice(2))}>My history</button></div>{/snippet}</Catalog>
  {:else}<input type="search" placeholder="Search your exercises" aria-label="Search your exercises" autocomplete="off" bind:value={query} />
    <ul class="list">{#each mine as ex (ex.id)}{@const list = used(ex)}<li class="row"><a class="item grow" href={to('progress', 'lift', identityOf(ex))}><span class="grow"><span class="b">{nice(ex.name)}</span><span class="small">{[ex.setup_label, list.join(', ') || 'Not in a workout'].filter(Boolean).join(' · ')}</span></span><span class="num">{ex.current_weight ? formatLoad(ex.current_weight, app.units) : ''}</span></a>{#if !list.length}<button type="button" class="link small" onclick={() => drop(ex)}>Delete</button>{/if}</li>{:else}<li class="item">{query ? 'Nothing matches.' : 'Exercises you add to a workout show up here.'}</li>{/each}</ul>{/if}
</Page>
{#if adding}<Sheet title={`Add ${adding.name}`} onclose={() => adding = null} busy={task.busy}><Notice text={task.error} /><ul class="list">{#each own as t (t.id)}<Item title={nice(t.name)} sub={`${nice(app.preloadedRoutineList.find((r) => r.id === t.routine_id)?.name)} · ${many(t.exercises.length, 'exercise')}`} disabled={task.busy} onclick={() => add(t.id)} />{/each}</ul></Sheet>{/if}
