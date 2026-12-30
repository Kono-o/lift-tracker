<script lang="ts">
  import type { Template } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { nice } from '$lib/app/fmt';
  import { nav } from '$lib/app/nav.svelte';
  import { sheets } from '$lib/app/sheets.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import Agenda from '../shared/Agenda.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Section from '$lib/ui/Section.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import WorkoutCard from './WorkoutCard.svelte';
  /** A day still to come: look at it, move it, or take it off. */
  let { date }: { date: string } = $props();
  const app = useApp(), task = new Task(), template = $derived(app.activeTemplate as Template | null), coach = $derived(coaching.ready ? coaching.coach : null), agenda = $derived(coach?.agenda.on(date) ?? null);
  const day = $derived(template ? coach?.routine?.days.find((d) => d.id === template.id) ?? null : null), brief = $derived(coach && day ? coach.brief(date, day) : null), main = $derived(agenda?.items.find((i) => i.planned?.main)?.planned ?? null);
  const change = $derived(coach?.facts.plans.find((p) => p.main && p.on_date === date) ?? null);
</script>
<Notice text={task.error} />
{#if template}<WorkoutCard {template} {brief}>{#if main}<button type="button" class="btn wide" onclick={() => sheets.open({ kind: 'plan', date, planned: main })}>Change this day</button>{/if}</WorkoutCard>
{:else}<section class="card dash"><h2 class="big">{agenda?.paused ? nice(agenda.paused) : change?.off ? 'Day off' : 'Rest day'}</h2>
  {#if change?.off}<p class="small">You took this day off.</p><button type="button" class="btn" disabled={task.busy} onclick={() => task.run(() => coaching.removePlan(change!.id), 'Back to the schedule')}>Undo</button>
  {:else if !app.templates.length}<button type="button" class="btn" onclick={() => nav.go('plan/new')}>Create a routine</button>{:else}<p class="small">Nothing planned from your routine.</p>{/if}</section>{/if}
{#if agenda && app.schemaVersion >= 20261231}
  {#if agenda.items.some((i) => !i.planned?.main)}<Section title="Also planned"><Agenda day={{ ...agenda, items: agenda.items.filter((i) => !i.planned?.main) }} /></Section>{/if}
  <button type="button" class="btn wide" onclick={() => sheets.open({ kind: 'plan', date, planned: null })}>Add a session to this day</button>{/if}
