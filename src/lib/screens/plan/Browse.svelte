<script lang="ts">
  import { onMount } from 'svelte';
  import { db, type RoutineWithOwner } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { many, nice } from '$lib/app/fmt';
  import { nav } from '$lib/app/nav.svelte';
  import { readShared, takeCopy } from '$lib/app/routines';
  import type { Routine } from '$lib/coach/routine';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { explain, Task } from '$lib/ui/task.svelte';
  import RoutinePreview from '../shared/RoutinePreview.svelte';
  /** Routines other people made. Look inside, then follow or copy one. */
  const app = useApp(), task = new Task();
  let all = $state.raw<RoutineWithOwner[] | null>(null), failed = $state(''), query = $state(''), days = $state(0), shown = $state(40);
  let open = $state.raw<RoutineWithOwner | null>(null), inside = $state.raw<Routine | null>(null), broken = $state('');
  async function load() { failed = ''; try { all = (await db.getAllUsersAndRoutines()).filter((r) => r.user_id !== app.currentUser?.id).reverse(); } catch (cause) { failed = explain(cause); } }
  onMount(load);
  const held = $derived(new Set(app.preloadedRoutineList.map((r) => r.id)));
  const list = $derived((all ?? []).filter((r) => (!days || (r.template_count ?? 0) === days || (days === 6 && (r.template_count ?? 0) > 6)) && query.toLowerCase().split(/\s+/).every((word) => `${r.name} ${r.owner_username}`.toLowerCase().includes(word))));
  async function look(r: RoutineWithOwner) { open = r; inside = null; broken = ''; task.error = ''; try { const read = await readShared(r.id); if (open?.id === r.id) inside = read; } catch (cause) { broken = explain(cause); } }
  const follow = async () => { const id = open!.id; if (await task.run(async () => { await db.bookmarkRoutine(id); await app.refresh(); }, 'Added to your routines')) { open = null; nav.go(`plan/routine/${id}`); } };
  const copy = async () => { let made = ''; if (await task.run(async () => { made = await takeCopy(app, open!.id); }, 'Copied to your routines')) { open = null; nav.go(`plan/routine/${made}`); } };
</script>
<Page title="Find routines" parent="plan">
  <Notice text={failed} retry={load} />
  <input type="search" placeholder="Name of a routine or a person" aria-label="Search routines" autocomplete="off" bind:value={query} />
  <Pick label="Workouts in it" options={[[0, 'Any'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6+']]} value={days} onpick={(v) => days = v} />
  {#if !all && !failed}<p role="status">Loading routines…</p>
  {:else if all}<ul class="list">{#each list.slice(0, shown) as r (r.id)}<Item title={nice(r.name)} sub={`by ${r.owner_username}, ${many(r.template_count ?? 0, 'workout')}, ${r.schedule_mode === 'cycle' ? `${r.cycle_length}-day cycle` : 'by weekday'}`} value={held.has(r.id) ? 'In your list' : ''} onclick={() => look(r)} />{/each}</ul>
    {#if !list.length}<Empty here heat="iris" title={all.length ? 'Nothing matches' : 'Nobody shared a routine yet'} />{:else if list.length > shown}<button type="button" class="btn wide" onclick={() => shown += 40}>Show more</button>{/if}{/if}
</Page>
{#if open}<Sheet title={nice(open.name)} subtitle={`by ${open.owner_username}`} tall onclose={() => open = null} busy={task.busy}>
  <Notice text={task.error} /><Notice text={broken} retry={() => look(open!)} />
  {#if inside}<RoutinePreview routine={inside} units={app.units} open />{:else if !broken}<p role="status">Loading…</p>{/if}
  <p class="small">Copy it to change it. Follow it to get the changes its owner makes.</p>
  {#snippet footer()}<button type="button" class="btn" disabled={task.busy || held.has(open!.id)} onclick={follow}>{held.has(open!.id) ? 'Following' : 'Follow'}</button><button type="button" class="btn solid" disabled={task.busy} onclick={copy}>{task.busy ? 'Working…' : 'Copy'}</button>{/snippet}
</Sheet>{/if}
