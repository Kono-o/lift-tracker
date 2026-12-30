<script lang="ts">
  import { db } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { nav, to } from '$lib/app/nav.svelte';
  import { freeName } from '$lib/app/routines';
  import Field from '$lib/ui/Field.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** The ways to get a routine. */
  const app = useApp(), task = new Task();
  let name = $state(''), file = $state<HTMLInputElement>();
  const use = async (id: string) => { if (!app.activeRoutineId) await app.activateRoutine(id); else await app.refresh(); nav.replace(`plan/routine/${id}`); };
  const create = () => task.run(async () => use((await db.createRoutine(freeName(name.trim().slice(0, 18) || 'My routine', app.preloadedRoutineList.map((r) => r.name)))).id));
  async function load() { const chosen = file?.files?.[0]; if (chosen) await task.run(async () => use((await db.importRoutineFromText(await chosen.text())).id), 'Routine imported'); if (file) file.value = ''; }
</script>
<Page title="New routine" parent="plan/routines">
  <Notice text={task.error} />
  <div class="cols half"><Section title="Start from scratch"><form class="stack tight" onsubmit={(e) => { e.preventDefault(); void create(); }}><Field label="Name"><input maxlength="18" placeholder="My routine" autocomplete="off" bind:value={name} /></Field><button class="btn solid big" disabled={task.busy}>{task.busy ? 'Working…' : 'Create routine'}</button></form></Section>
  <Section title="Other ways to start"><ul class="list">
    <Item icon="pulse" title="Build with Coach" sub="Tailored to your goal, schedule and equipment" href={to('plan', 'design')} /><Item icon="find" title="Browse routines" sub="Copy or follow a shared routine" href={to('plan', 'browse')} />
    {#if app.preloadedRoutineList.length}<Item icon="plan" title="Duplicate a routine" sub="Open a routine and choose Duplicate" href={to('plan', 'routines')} />{/if}
    <Item icon="arrowDown" title="Import a routine" sub="Lift Tracker JSON or CSV" disabled={task.busy} onclick={() => file?.click()} /></ul></Section></div>
  <input bind:this={file} type="file" accept=".json,.csv,application/json,text/csv" hidden onchange={load} />
</Page>
