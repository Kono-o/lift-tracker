<script lang="ts">
  import Glyph from '$lib/ui/Glyph.svelte';
  import { db } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { many, nice } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import type { RoutineItem } from '$lib/app/routines';
  import Empty from '$lib/ui/Empty.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** Every routine someone has or follows. One of them is active. */
  const app = useApp(), task = new Task(), list = $derived(app.preloadedRoutineList);
  let sorting = $state(false);
  const about = (r: RoutineItem) => [r.source === 'bookmarked' ? `by ${r.owner_username ?? 'someone'}` : '', many(r.template_count ?? app.templates.filter((t) => t.routine_id === r.id).length, 'workout'), r.schedule_mode === 'cycle' ? `${r.cycle_length}-day cycle` : 'by weekday'].filter(Boolean).join(', ');
  function move(i: number, by: number) {
    const next = [...list], [row] = next.splice(i, 1); next.splice(i + by, 0, row);
    const before = list; app.setRoutineList(next);
    void task.run(() => db.updateRoutineDisplayOrders(next.flatMap((r, n) => r.source === 'owned' ? [{ id: r.id, display_order: n }] : []))).then((ok) => { if (!ok) app.setRoutineList(before); });
  }
</script>
<Page title="My routines" parent="plan">
  {#snippet actions()}{#if list.length > 1}<button type="button" class="btn" aria-pressed={sorting} onclick={() => sorting = !sorting}>{sorting ? 'Done' : 'Sort'}</button>{/if}<a class="btn solid" href={to('plan', 'new')}>New</a>{/snippet}
  <Notice text={task.error} />
  <ul class="list">{#each list as r, i (r.id)}{@const on = r.id === app.activeRoutineId}
    <li class="row"><a class="item grow" href={to('plan', 'routine', r.id)}><i class:on aria-hidden="true"></i><span class="grow"><span class="b">{nice(r.name)}</span><span class="small">{about(r)}</span></span></a>
      {#if sorting && r.source === 'owned'}<button type="button" class="btn icon box" aria-label={`Move ${r.name} up`} disabled={i === 0 || task.busy} onclick={() => move(i, -1)}><Glyph name="arrowUp" size={18} /></button><button type="button" class="btn icon box" aria-label={`Move ${r.name} down`} disabled={i === list.length - 1 || task.busy} onclick={() => move(i, 1)}><Glyph name="arrowDown" size={18} /></button>
      {:else if on}<span class="tag solid">Active</span>{:else if !sorting}<button type="button" class="btn" disabled={task.busy || app.workoutState === 'active'} onclick={() => task.run(() => app.activateRoutine(r.id), `${nice(r.name)} is active`)}>Use</button>{/if}</li>
  {:else}<li><Empty heat="iris" title="No routines yet" text="Build one, let the coach write one, or follow one from someone else."><a class="btn solid" href={to('plan', 'new')}>Create a routine</a></Empty></li>{/each}</ul>
  {#if app.workoutState === 'active' && list.length > 1}<p class="small">Finish the running workout to switch routines.</p>{/if}
  <a class="btn big" style="align-self:flex-start" href={to('plan', 'browse')}>Find routines from others</a>
</Page>
<style>i { flex: none; width: 5px; height: 38px; border-radius: 9px; background: var(--control); } .on { background: linear-gradient(var(--h5), var(--h3)); } .item .b { font-size: 1.15rem; letter-spacing: -.015em; }</style>
