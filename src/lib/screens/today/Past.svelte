<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { useDays } from '$lib/app/days.svelte';
  import { nice } from '$lib/app/fmt';
  import { sheets } from '$lib/app/sheets.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Agenda from '../shared/Agenda.svelte';
  import Done from './Done.svelte';
  import Section from '$lib/ui/Section.svelte';
  /** A day that is over: what was done, or a way to say what was. */
  let { date }: { date: string } = $props();
  const app = useApp(), days = useDays(), logs = $derived(days.logs(date)), rest = $derived(logs.some((log) => log.workout_snapshot?.is_rest)), real = $derived(logs.filter((log) => !log.workout_snapshot?.is_rest));
  const template = $derived(app.activeTemplate), agenda = $derived(coaching.ready ? coaching.coach?.agenda.on(date) : null), other = $derived(agenda?.items.filter((i) => i.planned?.activity || i.done?.session) ?? []);
  const add = () => sheets.open({ kind: 'add_log', date, plan: template });
</script>
{#if real.length}<Done {logs} {date} />
{:else if app.isSelectedDayLogLoading}<p role="status">Loading this day…</p>
{:else if app.isSelectedDayLogError}<Notice text="Could not load this day." retry={() => void app.retrySelectedDayLog()} />
{:else if rest}<section class="card dash"><h2 class="big">Rest day</h2><div class="grid2"><button type="button" class="btn" onclick={() => app.undoRestLog(date)}>Remove</button><button type="button" class="btn" onclick={add}>I did train</button></div></section>
{:else if days.state(date) === 'missed' && template}<section class="card dash"><p class="small">{agenda?.items.some((i) => i.state === 'excused') ? 'Not done, excused' : agenda?.items.some((i) => i.state === 'moved') ? 'Done on another day' : 'Not logged'}</p><h2 class="big">{nice(template.name)}</h2><p>Trained without the app? Fill it in, and it counts for your history, records and recovery.</p><button type="button" class="btn solid wide" onclick={add}>Add what you did</button></section>
{:else}<section class="card dash"><h2>{app.isBeforeAccountCreation ? 'Before you started here' : 'No workout'}</h2><button type="button" class="btn" onclick={() => sheets.open({ kind: 'add_log', date, plan: null })}>Add a workout</button></section>{/if}
{#if agenda && other.length}<Section title="Also that day"><Agenda day={{ ...agenda, items: other }} /></Section>{/if}
