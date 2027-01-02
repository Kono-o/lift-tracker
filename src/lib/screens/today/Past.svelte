<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { useDays } from '$lib/app/days.svelte';
  import { nice } from '$lib/app/fmt';
  import { sheets } from '$lib/app/sheets.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import Bar from '$lib/ui/Bar.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import { useStage } from '$lib/app/stage.svelte';
  import Agenda from '../shared/Agenda.svelte';
  import Done from './Done.svelte';
  import Section from '$lib/ui/Section.svelte';
  /** A day that is over: what was done, or a way to say what was. */
  let { date }: { date: string } = $props();
  const app = useApp(), days = useDays(), logs = $derived(days.logs(date)), rest = $derived(logs.some((log) => log.workout_snapshot?.is_rest)), real = $derived(logs.filter((log) => !log.workout_snapshot?.is_rest));
  const template = $derived(app.activeTemplate), agenda = $derived(coaching.ready ? coaching.coach?.agenda.on(date) : null), other = $derived(agenda?.items.filter((i) => i.planned?.activity || i.done?.session) ?? []);
  /** Until the day is here its field stands as high as it will be, so nothing under it jumps. */
  useStage(() => !real.length && app.isSelectedDayLogLoading ? { tall: true } : null);
  const add = () => sheets.open({ kind: 'add_log', date, plan: template });
</script>
{#if real.length}<Done {logs} {date} />
{:else if app.isSelectedDayLogLoading}<p class="sr" role="status">Loading this day…</p>
{:else if app.isSelectedDayLogError}<Notice text="Could not load this day." retry={() => void app.retrySelectedDayLog()} />
{:else if rest}<Empty heat="jade" tall title="Rest day" />{@render act('I did train', add)}<div class="more"><button type="button" class="btn" onclick={() => app.undoRestLog(date)}>Remove the rest day</button></div>
{:else if days.state(date) === 'missed' && template}<Empty tall title={nice(template.name)} text={`${agenda?.items.some((i) => i.state === 'excused') ? 'Not done, excused' : agenda?.items.some((i) => i.state === 'moved') ? 'Done on another day' : 'Not logged'}. Trained without the app? Fill it in, and it counts for your history, records and recovery.`} />{@render act('Add what you did', add)}
{:else}<Empty tall title={app.isBeforeAccountCreation ? 'Before you started here' : 'No workout'} />{@render act('Add a workout', () => sheets.open({ kind: 'add_log', date, plan: null }))}{/if}
{#snippet act(label: string, onclick: () => void)}<div class="act"><Bar {label} {onclick} /></div>{/snippet}
{#if agenda && other.length}<Section title="Also that day"><Agenda day={{ ...agenda, items: other }} /></Section>{/if}
<style>.act { display: contents; } .more { padding: 46px var(--side) 0; } @media (min-width: 900px) { .act { display: block; max-width: 480px; padding: 8px 0; } .more { padding-top: 0; } }</style>
