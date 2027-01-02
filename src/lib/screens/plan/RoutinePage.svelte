<script lang="ts">
  import Glyph from '$lib/ui/Glyph.svelte';
  import { db } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { many, nice } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { dropRoutine, freeName, readShared, readSlots, saveSlots, takeCopy, type Slots } from '$lib/app/routines';
  import type { Routine } from '$lib/coach/routine';
  import { saveFile } from '$lib/saveFile';
  import { showUndoToast } from '$lib/undo.svelte';
  import { confirm } from '$lib/ui/ask.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import { kit } from '$lib/training/kit.svelte';
  import { explain, Task } from '$lib/ui/task.svelte';
  import RoutinePreview from '../shared/RoutinePreview.svelte';
  import ScheduleEditor from './ScheduleEditor.svelte';
  /** One routine: its workouts and the days they fall on. Changes to the schedule are saved as they are made. */
  let { id }: { id: string } = $props();
  const app = useApp(), task = new Task(), saving = new Task();
  const routine = $derived(app.preloadedRoutineList.find((r) => r.id === id) ?? null), mine = $derived(routine?.source === 'owned'), active = $derived(app.activeRoutineId === id), running = $derived(app.workoutState === 'active' && active);
  const templates = $derived(app.templates.filter((t) => t.routine_id === id && (t.exercises.length || t.name !== 'FREESTYLE')));
  let slots = $state.raw<Slots | null>(null), shared = $state.raw<Routine | null>(null), failed = $state('');
  let menu = $state(false), renaming = $state(false), name = $state(''), sorting = $state(false);
  async function open() {
    failed = '';
    try { if (mine) slots = await readSlots(app, routine!); else shared = await readShared(id); } catch (cause) { failed = explain(cause); }
  }
  $effect(() => { if (routine && !slots && !shared && !failed) void open(); });
  /** The last choice wins, also when it is made while an earlier one is on its way. */
  let queued: Slots | null = null;
  async function change(next: Slots) {
    const before = slots; slots = next; queued = next;
    if (saving.busy) return;
    while (queued) { const now: Slots = queued; queued = null; if (!(await saving.run(() => saveSlots(app, app.preloadedRoutineList.find((r) => r.id === id)!, now)))) { slots = before; queued = null; } }
  }
  const add = () => task.run(async () => { const made = await db.createTemplate(id, freeName('Workout', templates.map((t) => t.name))); if (!made) throw new Error('Could not add a workout.'); await app.refresh(); nav.go(`plan/workout/${made.id}`); });
  const rename = async () => { if (await task.run(async () => { await db.renameRoutine(id, name.trim()); await app.refresh(); })) renaming = false; };
  function move(i: number, by: number) {
    const rest = app.templates.filter((t) => !templates.includes(t)), next = [...templates], [row] = next.splice(i, 1); next.splice(i + by, 0, row);
    const before = app.templates; app.setTemplates([...next, ...rest]);
    void task.run(() => db.updateTemplateDisplayOrders(next.map((t, n) => ({ id: t.id, display_order: n })))).then((ok) => { if (!ok) app.setTemplates(before); });
  }
  const copy = () => task.run(async () => { menu = false; const made = await takeCopy(app, id); nav.replace(`plan/routine/${made}`); }, 'Copied. This one is yours to change.');
  const save = () => task.run(async () => { menu = false; const { json, filename } = await db.exportRoutineToJson(id); showUndoToast({ label: await saveFile(filename, json) }); });
  async function drop() {
    menu = false;
    const last = mine && app.preloadedRoutineList.filter((r) => r.source === 'owned').length < 2;
    if (last) { task.error = 'This is your only routine. Create another one before deleting it.'; return; }
    if (await confirm(mine ? { title: `Delete ${nice(routine!.name)}?`, body: 'Its workouts are deleted too. Your history stays.', yes: 'Delete routine', no: 'Keep it' } : { title: `Stop following ${nice(routine!.name)}?`, body: 'It leaves your list. The original is not touched.', yes: 'Stop following', no: 'Keep it' }) && await task.run(() => dropRoutine(app, routine!), mine ? 'Routine deleted' : 'Removed from your list')) nav.replace('plan/routines');
  }
</script>
{#if !routine}<Page title="Routine" parent="plan/routines"><Empty heat="iris" title="This routine is not in your list" text="It may have been deleted on another device."><a class="btn" href={to('plan', 'routines')}>My routines</a></Empty></Page>
{:else}<Page title={nice(routine.name)} sub={[active ? 'Active' : 'Not active', mine ? '' : `by ${routine.owner_username ?? 'someone else'}, read only`].filter(Boolean).join(', ')} parent="plan/routines">
  {#snippet actions()}<button type="button" class="btn icon box" aria-label="Menu" onclick={() => menu = true}><Glyph name="more" size={20} /></button>{/snippet}
  <Notice text={task.error} /><Notice text={failed} retry={open} />
  {#if !active}<button type="button" class="btn solid big wide" disabled={task.busy || app.workoutState === 'active'} onclick={() => task.run(() => app.activateRoutine(id), `${nice(routine!.name)} is active`)}>{app.workoutState === 'active' ? 'Finish your workout to switch' : 'Use this routine'}</button>{/if}
  {#if mine}
    <div class="cols"><Section title="Workouts">{#snippet action()}{#if templates.length > 1}<button type="button" class="link small" onclick={() => sorting = !sorting}>{sorting ? 'Done' : 'Sort'}</button>{/if}{/snippet}
      <ul class="list">{#each templates as t, i (t.id)}{#if sorting}<li class="item"><span class="grow b">{nice(t.name)}</span><button type="button" class="btn icon box" aria-label={`Move ${t.name} up`} disabled={i === 0 || task.busy} onclick={() => move(i, -1)}><Glyph name="arrowUp" size={18} /></button><button type="button" class="btn icon box" aria-label={`Move ${t.name} down`} disabled={i === templates.length - 1 || task.busy} onclick={() => move(i, 1)}><Glyph name="arrowDown" size={18} /></button></li>
        {:else}<Item title={nice(t.name)} sub={t.exercises.length ? t.exercises.slice(0, 4).map((ex) => nice(ex.name)).join(', ') + (t.exercises.length > 4 ? ` and ${t.exercises.length - 4} more` : '') : 'Empty. Tap to add exercises.'} href={to('plan', 'workout', t.id)} />{/if}{:else}<li class="item">No workouts yet. Add the first one, such as Push or Full body.</li>{/each}</ul>
      <button type="button" class="btn wide" disabled={task.busy} onclick={add}>{task.busy ? 'Working…' : 'Add a workout'}</button></Section>
    <Section title="Schedule">{#snippet action()}<span class="small" role="status">{saving.busy ? 'Saving…' : ''}</span>{/snippet}
      <Notice text={saving.error} />{#if active}<p class="small">For single days off, start times and runs, <a href={to('plan', 'schedule')}>open the schedule</a>.</p>{/if}{#if slots}{@const usable = templates.filter((t) => t.exercises.length)}{#if usable.length}<ScheduleEditor value={slots} templates={usable} today={app.REAL_TODAY_STR} weekStart={app.preferences.week_starts_on ?? 0} disabled={running} onchange={change} />{#if !slots.weekly}<Pick label="When you miss a day" options={[['go', 'Move on'], ['wait', 'Wait for me']]} value={kit.waiting[id] ? 'wait' : 'go'} disabled={running || saving.busy} onpick={(v) => kit.setWaiting(id, v === 'wait' ? { anchor: slots!.anchor, sent: slots!.anchor, from: app.REAL_TODAY_STR, moved: app.REAL_TODAY_STR } : null)} /><p class="small">{kit.waiting[id] ? 'A missed workout stays next until you do it.' : 'The cycle goes on, done or not.'}</p>{/if}{#if running}<p class="small">The schedule can be changed after this workout.</p>{/if}{:else}<p class="small">Add exercises to a workout first. Then choose its days here.</p>{/if}{:else if !failed}<p role="status">Loading…</p>{/if}</Section></div>
  {:else}<p>You follow this routine, so it changes when its owner changes it. Copy it to make it your own.</p><button type="button" class="btn wide" disabled={task.busy} onclick={copy}>{task.busy ? 'Copying…' : 'Copy to my routines'}</button>
    {#if shared}<RoutinePreview routine={shared} units={app.units} open />{:else if !failed}<p role="status">Loading…</p>{/if}{/if}
</Page>
{#if menu}<Sheet title={nice(routine.name)} onclose={() => menu = false}><ul class="list">
  {#if mine}<Item icon="edit" title="Rename" onclick={() => { menu = false; name = nice(routine!.name); renaming = true; }} />{/if}
  <Item icon="pulse" title="Check this routine" sub="Volume, balance, recovery and time" href={to('plan', 'analysis', id)} onclick={undefined} />
  {#if mine}<Item icon="swap" title="Adapt to other equipment" sub="Hotel gym, home, or nothing at all" href={to('plan', 'adapt', id)} />{/if}
  <Item icon="copy" title={mine ? 'Duplicate' : 'Copy to my routines'} onclick={copy} /><Item icon="share" title="Export as a file" onclick={save} /><Item icon="trash" title={mine ? 'Delete' : 'Stop following'} onclick={drop} /></ul></Sheet>{/if}
{#if renaming}<Sheet title="Rename routine" onclose={() => renaming = false} busy={task.busy}><Notice text={task.error} /><form class="stack" onsubmit={(e) => { e.preventDefault(); if (name.trim()) void rename(); }}><!-- svelte-ignore a11y_autofocus --><input aria-label="Name" maxlength="18" autofocus bind:value={name} /><button class="btn solid" disabled={!name.trim() || task.busy}>Save</button></form></Sheet>{/if}
{/if}
