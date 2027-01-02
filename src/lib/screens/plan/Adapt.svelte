<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { nice } from '$lib/app/fmt';
  import { nav } from '$lib/app/nav.svelte';
  import { asRoutine, readSlots, saveDesign } from '$lib/app/routines';
  import { adaptTo } from '$lib/coach/analyze';
  import type { Routine } from '$lib/coach/routine';
  import { coaching } from '$lib/coach/store.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import { explain, Task } from '$lib/ui/task.svelte';
  import GymEditor from '../shared/GymEditor.svelte';
  import RoutinePreview from '../shared/RoutinePreview.svelte';
  /** The same routine with what another place has. Saved as a new one, so the old one is there on the way back. */
  let { id }: { id: string } = $props();
  const app = useApp(), task = new Task(), item = $derived(app.preloadedRoutineList.find((r) => r.id === id) ?? null);
  let routine = $state.raw<Routine | null>(null), failed = $state(''), kit = $state<string[]>(['dumbbell', 'bench', 'incline']);
  async function open() { failed = ''; try { routine = asRoutine(app, item!, await readSlots(app, item!)); } catch (cause) { failed = explain(cause); } }
  $effect(() => { if (item && !routine && !failed) void open(); });
  const made = $derived(routine ? adaptTo(routine, kit, coaching.athlete.protect) : null);
  const save = (use: boolean) => task.run(async () => { const row = await saveDesign(made!.routine, `${routine!.name.slice(0, 11)} travel`, app.REAL_TODAY_STR); if (use) await app.activateRoutine(row.id); else await app.refresh(); nav.replace(`plan/routine/${row.id}`); }, 'Saved as a new routine');
</script>
<Page title="Other equipment" sub={nice(item?.name)} parent={`plan/routine/${id}`}>
  <Notice text={failed} retry={open} /><Notice text={task.error} />
  <div class="cols"><Section title="What is there?"><GymEditor gym={kit} onchange={(next) => kit = next} /></Section>
    {#if made}<div class="stack">
      <Section title="What changes"><ul class="list">{#each made.swapped as s}<li class="item"><span class="grow"><span class="b">{s.to}</span><span class="small">Instead of {nice(s.from)}</span><span class="small">{s.why}</span></span></li>{:else}<li class="item">Nothing. Everything can be done there.</li>{/each}{#each made.kept_out as k}<li class="item"><span class="grow"><span class="b">{nice(k.name)}</span><span class="small">Left out, nothing there replaces it</span></span></li>{/each}</ul></Section>
      <details><summary class="link">See the whole routine</summary><RoutinePreview routine={made.routine} units={app.units} /></details>
      <button type="button" class="btn solid big wide" disabled={task.busy || app.workoutState === 'active'} onclick={() => save(true)}>{task.busy ? 'Saving…' : 'Save and use it now'}</button><button type="button" class="btn wide" disabled={task.busy} onclick={() => save(false)}>Only save it</button></div>{/if}</div>
</Page>
