<script lang="ts">
  import Glyph from '$lib/ui/Glyph.svelte';
  import { db } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { many, nice } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import type { RoutineItem } from '$lib/app/routines';
  import Empty from '$lib/ui/Empty.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import { lightOf } from '$lib/ui/Glow.svelte';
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
  <ul class="deck bleed">{#each list as r, i (r.id)}{@const on = r.id === app.activeRoutineId}{@const inside = app.templates.filter((t) => t.routine_id === r.id && t.exercises.length)}
    <li class:on style:--light={on ? lightOf('rim-iris') : 'none'}><a href={to('plan', 'routine', r.id)}><span class="name">{nice(r.name)}</span><span class="about">{about(r)}</span>
      {#if inside.length}<span class="days">{#each inside.slice(0, 6) as t (t.id)}<span>{nice(t.name)}</span>{/each}</span>{/if}</a>
      <div class="side">{#if sorting && r.source === 'owned'}<button type="button" class="btn icon box" aria-label={`Move ${r.name} up`} disabled={i === 0 || task.busy} onclick={() => move(i, -1)}><Glyph name="arrowUp" size={18} /></button><button type="button" class="btn icon box" aria-label={`Move ${r.name} down`} disabled={i === list.length - 1 || task.busy} onclick={() => move(i, 1)}><Glyph name="arrowDown" size={18} /></button>
      {:else if on}<span class="tag">Active</span>{:else if !sorting}<button type="button" class="btn" disabled={task.busy || app.workoutState === 'active'} onclick={() => task.run(() => app.activateRoutine(r.id), `${nice(r.name)} is active`)}>Use</button>{/if}</div></li>
  {:else}<li class="none"><Empty heat="iris" title="No routines yet" text="Build one, let the coach write one, or follow one from someone else."><a class="btn solid" href={to('plan', 'new')}>Create a routine</a></Empty></li>{/each}</ul>
  {#if app.workoutState === 'active' && list.length > 1}<p class="small">Finish the running workout to switch routines.</p>{/if}
  <a class="btn big" style="align-self:flex-start" href={to('plan', 'browse')}>Find routines from others</a>
</Page>
<style>
  .deck { display: grid; gap: 8px; } li:not(.none) { position: relative; border-radius: 30px; background: var(--grain), var(--light) center / 100% 100% no-repeat, var(--plate); }
  li > a { display: flex; flex-direction: column; min-height: 118px; padding: 18px 20px 18px; border-radius: inherit; text-decoration: none; transition: transform .3s var(--out); } li > a:active { transform: translateY(-4px); } .on > a { min-height: 196px; }
  .name { padding-right: 84px; font-size: 1.5rem; font-stretch: 122%; font-weight: 430; letter-spacing: -.032em; line-height: 1.05; } .on .name { font-size: 2rem; } .about { margin-top: 5px; color: rgb(255 255 255 / .74); font-weight: 480; }
  .days { display: flex; flex-wrap: wrap; gap: 5px; margin-top: auto; padding-top: 16px; } .days span { padding: 6px 13px; border-radius: 99px; background: rgb(255 255 255 / .09); font-size: .92rem; font-weight: 500; } .on .days span { background: rgb(0 0 0 / .46); }
  .side { position: absolute; right: 14px; top: 14px; display: flex; gap: 6px; } .on .tag { background: #fff; color: #000; padding: 6px 13px; font-size: .9rem; }
  @media (min-width: 900px) { .deck { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; } }
</style>
