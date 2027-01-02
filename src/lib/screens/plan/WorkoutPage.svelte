<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { db, type Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { many, muscles, nice } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { freeName, newRow, ownRow, rowsOf, saveRows, saveSlots, readSlots, takeCopy, type Row } from '$lib/app/routines';
  import { targetsOf } from '$lib/coach/session';
  import { liftOf, minutesOf } from '$lib/coach/routine';
  import { validateDraftExercises } from '$lib/exerciseSanitize';
  import { trackKey } from '$lib/catalog/engine';
  import { variationOf, type Variation } from '$lib/training/library';
  import { choose, confirm } from '$lib/ui/ask.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import Catalog from '../shared/Catalog.svelte';
  import Picker from '../shared/Picker.svelte';
  import WorkoutCard from '../today/WorkoutCard.svelte';
  import ExerciseRow from './ExerciseRow.svelte';
  /** Build one workout. Nothing is written until Save, so trying things out is free. */
  let { id }: { id: string } = $props();
  const app = useApp(), task = new Task(), template = $derived(app.templates.find((t) => t.id === id) ?? null), readonly = $derived(!!template?.is_readonly);
  const routine = $derived(app.preloadedRoutineList.find((r) => r.id === template?.routine_id) ?? null), running = $derived(app.workoutState === 'active' && app.sessionBase?.id === id);
  let rows = $state.raw<Row[]>(untrack(() => template ? rowsOf(template) : [])), name = $state(untrack(() => nice(template?.name))), openId = $state(''), dirty = $state(false);
  let adding = $state<'quick' | 'all' | 'version' | null>(null), swapping = $state<string | null>(null), menu = $state(false), label = $state('');
  // Fresh rows from the server replace the form only while nothing was changed in it.
  $effect(() => { const next = template; if (!next || untrack(() => dirty || task.busy)) return; rows = rowsOf(next); name = nice(next.name); });
  const lifts = $derived(rows.map((row) => liftOf(row as Exercise, row.linked))), day = $derived({ id, name, lifts }), hit = $derived(targetsOf(day).slice(0, 4));
  const change = (next: Row[]) => { rows = next; dirty = true; };
  const others = (row: Row) => app.templates.filter((t) => t.id !== id && t.exercises.some((ex) => ex.id === row.id)).map((t) => t.name);
  async function put(row: Row) {
    if (swapping) { const at = swapping; change(rows.map((r) => r.id === at ? { ...row, target_sets: r.target_sets, rest_minutes: r.rest_minutes, rest_seconds: r.rest_seconds, linked: r.linked } : r)); } else change([...rows, row]);
    adding = null; swapping = null; openId = row.id; label = '';
    await tick(); document.getElementById(`row-${row.id}`)?.scrollIntoView({ block: 'nearest' });
  }
  const pick = (choice: Exercise | Variation) => void put('user_id' in choice ? { ...choice, own: false, linked: false } : newRow(choice, label.trim()));
  const changing = $derived(adding === 'version' ? rows.find((r) => r.id === swapping) ?? null : null);
  /** A grip or stance keeps the exercise with its weight and records. Other equipment or an own label makes it another exercise. */
  function version(v: Variation) {
    if (!changing) return;
    if (trackKey(v.key) !== trackKey(variationOf(changing)?.key ?? '') || label.trim() !== (changing.setup_label ?? '')) return pick(v);
    const at = changing.id; change(rows.map((r) => r.id === at ? { ...r, name: v.name, catalog_key: v.key } : r)); adding = null; swapping = null; label = '';
  }
  const move = (i: number, by: number) => { const next = [...rows], [row] = next.splice(i, 1); next.splice(i + by, 0, row); change(next); };
  function remove(row: Row) { change(rows.filter((r) => r !== row)); if (openId === row.id) openId = ''; }
  const problem = $derived(!name.trim() ? 'Give the workout a name.' : validateDraftExercises(rows));
  let saving: Promise<boolean> | null = null;
  const save = () => saving ??= write().finally(() => { saving = null; });
  async function write(): Promise<boolean> {
    if (problem) { task.error = problem; return false; }
    return task.run(async () => {
      if (name.trim().toUpperCase() !== template!.name.toUpperCase()) { await db.updateTemplateFields(id, { name: name.trim() }); app.setTemplates(app.templates.map((t) => t.id === id ? { ...t, name: name.trim() } : t)); }
      rows = (await saveRows(app, id, rows), rowsOf(app.templates.find((t) => t.id === id)!));
      // An empty workout cannot be trained, so it leaves the schedule.
      if (!rows.length && routine && !routine.is_readonly) { const slots = await readSlots(app, routine); if (slots.slots.includes(id)) await saveSlots(app, routine, { ...slots, slots: slots.slots.map((slot) => slot === id ? null : slot) }); }
      dirty = false; openId = '';
    }, 'Workout saved');
  }
  $effect(() => {
    nav.guard = async () => {
      // Leaving right after Save waits for it instead of asking again.
      if (saving) await saving;
      if (!dirty) return true;
      const answer = await choose({ title: 'Save your changes?', yes: 'Save', other: 'Discard them', no: 'Keep editing' });
      return answer === 'other' || (answer === 'yes' && await save());
    };
    return () => { nav.guard = null; };
  });
  const undo = () => { if (template) { rows = rowsOf(template); name = nice(template.name); } dirty = false; task.error = ''; };
  const duplicate = () => task.run(async () => {
    menu = false; if (dirty && !(await confirm({ title: 'Copy the saved version?', body: 'Your unsaved changes are not part of the copy.', yes: 'Copy it', no: 'Cancel' }))) return;
    const made = await db.createTemplate(template!.routine_id, freeName(nice(template!.name), app.templates.filter((t) => t.routine_id === template!.routine_id).map((t) => t.name)));
    if (!made) throw new Error('Could not copy this workout.');
    app.setTemplates([...app.templates, { ...made, exercises: [] }]); await saveRows(app, made.id, rowsOf(template!)); await app.refresh(); dirty = false; nav.replace(`plan/workout/${made.id}`);
  }, 'Workout copied');
  async function drop() {
    menu = false;
    if (await confirm({ title: `Delete ${nice(template!.name)}?`, body: 'It leaves the schedule too. What you already trained stays in your history.', yes: 'Delete workout', no: 'Keep it' }) && await task.run(async () => { await db.deleteTemplate(id); await app.refresh(); }, 'Workout deleted')) { dirty = false; nav.back(`plan/routine/${routine?.id ?? ''}`); }
  }
  const copy = () => task.run(async () => { nav.replace(`plan/routine/${await takeCopy(app, template!.routine_id)}`); }, 'Copied. This one is yours to change.');
</script>
{#if !template}<Page title="Workout" parent="plan"><Empty heat="iris" title={app.isSyncing ? 'Loading…' : 'This workout is gone'} text={app.isSyncing ? '' : 'It may have been deleted on another device.'}><a class="btn" href={to('plan')}>Back to Plan</a></Empty></Page>
{:else if readonly}<Page title={nice(template.name)} sub={`${nice(routine?.name)}, read only`} parent="plan"><Notice text={task.error} /><WorkoutCard {template}><button type="button" class="btn wide" disabled={task.busy} onclick={copy}>{task.busy ? 'Copying…' : 'Copy this routine to change it'}</button></WorkoutCard></Page>
{:else}<Page title={nice(template.name)} sub={[nice(routine?.name), many(rows.length, 'exercise'), rows.length ? `about ${minutesOf(day)} min` : ''].filter(Boolean).join(', ')} parent={`plan/routine/${template.routine_id}`}>
  {#snippet actions()}<button type="button" class="btn icon box" aria-label="Menu" onclick={() => menu = true}><Glyph name="more" size={20} /></button>{/snippet}
  {#if running}<p class="small">This workout is running. Changes here count from the next time. To change today, use Adjust this session.</p>{/if}
  <Notice text={task.error} />
  <label class="stack" style="gap:6px"><span class="small b">Name</span><input maxlength="18" autocomplete="off" value={name} oninput={(e) => { name = e.currentTarget.value; dirty = true; }} /></label>
  <ol class="rows">{#each rows as row, i (row.id)}<div id={`row-${row.id}`}><ExerciseRow {row} place={i} count={rows.length} open={openId === row.id} shared={others(row)} ontoggle={() => openId = openId === row.id ? '' : row.id} onchange={(next) => change(rows.map((r) => r.id === row.id ? next : r))} onmove={(by) => move(i, by)} onremove={() => remove(row)} onswap={() => { swapping = row.id; adding = 'quick'; }} onversion={() => { swapping = row.id; label = row.setup_label ?? ''; adding = 'version'; }} /></div>
    {:else}<Empty heat="iris" title="No exercises yet" text="Add the first one. Two to eight make a good workout." />{/each}</ol>
  <button type="button" class="btn big" style="align-self:flex-start" disabled={rows.length >= 30} onclick={() => adding = 'quick'}><Glyph name="plus" size={18} />Add an exercise</button>
  {#if hit.length}<p class="small">Trains mostly: {muscles(hit).toLowerCase()}.</p>{/if}
  {#if dirty}<div class="save row even"><button type="button" class="btn" disabled={task.busy} onclick={undo}>Discard</button><button type="button" class="btn solid" disabled={task.busy} onclick={save}>{task.busy ? 'Saving…' : 'Save workout'}</button></div>{/if}
</Page>
{#if adding}<Sheet title={changing ? nice(changing.name) : swapping ? `Swap ${nice(rows.find((r) => r.id === swapping)?.name)}` : adding === 'all' ? 'All exercises' : 'Add an exercise'} tall wide={adding === 'all'} onclose={() => { adding = null; swapping = null; label = ''; }} onback={adding === 'all' ? () => adding = 'quick' : undefined}>
  {#if adding === 'quick'}<button type="button" class="btn wide" onclick={() => adding = 'all'}>Browse all with filters</button><Picker exclude={rows.map((r) => r.id)} like={swapping ? rows.find((r) => r.id === swapping) as Exercise : null} onpick={pick}>{#snippet extra(text)}<button type="button" class="btn wide" onclick={() => put(ownRow(text))}>Create “{text}”</button>{/snippet}</Picker>
  {:else if changing}<Catalog start={variationOf(changing)} labels bind:label>{#snippet foot(v)}{@const same = v.key === variationOf(changing)?.key && label.trim() === (changing.setup_label ?? '')}<button type="button" class="btn solid big wide" disabled={same} onclick={() => version(v)}>{same ? 'Current version' : 'Use this version'}</button>{/snippet}</Catalog>
  {:else}<Catalog planned={new Set(rows.flatMap((r) => r.catalog_key ?? []))} labels bind:label>{#snippet foot(v)}<button type="button" class="btn solid big wide" onclick={() => pick(v)}>{swapping ? 'Use this one' : 'Add to workout'}</button>{/snippet}{#snippet none(text)}<button type="button" class="btn wide" onclick={() => put(ownRow(text))}>Create “{text}”</button>{/snippet}</Catalog>{/if}</Sheet>{/if}
{#if menu}<Sheet title={nice(template.name)} onclose={() => menu = false}><ul class="list"><Item icon="copy" title="Duplicate" sub="A copy in the same routine" onclick={duplicate} /><Item icon="trash" title="Delete" onclick={drop} /></ul></Sheet>{/if}
{/if}
<style>
  .rows > div + div { border-top: var(--line); }
  .save { position: sticky; bottom: calc(var(--foot, 0px) + 12px); z-index: 4; padding: 8px; border-radius: 99px; background: #1b1b1e; box-shadow: 0 16px 60px #000; animation: up .4s var(--spring); } @keyframes up { from { transform: translateY(30px); opacity: 0; } } .save .btn { min-height: 50px; } .save .btn:not(.solid) { background: none; }
</style>
