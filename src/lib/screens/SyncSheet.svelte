<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, near, nice } from '$lib/app/fmt';
  import { finishKey } from '$lib/workout/outbox';
  import { formatBodyMass } from '$lib/units';
  import { toDateStr } from '$lib/dates';
  import { confirm } from '$lib/ui/ask.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import type { Change } from '$lib/offline/changes';
  /** What is only on this device so far, and what the server refused. */
  let { onclose }: { onclose: () => void } = $props();
  const app = useApp();
  let busy = $state(false);
  const name = (row: Change) => row.kind === 'stat' ? app.trackedStats.find((s) => s.id === row.stat)?.name ?? 'Metric' : 'Weigh-in';
  const value = (row: Change) => row.kind === 'stat' ? row.value == null ? `removed, ${dateShort(row.date)}` : `${row.value}, ${dateShort(row.date)}` : `${formatBodyMass(row.input.weight_kg, app.preferences.body_units)}, ${dateShort(toDateStr(new Date(row.input.measured_at)))}`;
  const last = $derived(app.lastSyncAt ? new Date(app.lastSyncAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'not in this session');
  async function now() { busy = true; try { await app.loadData({ preserveSession: true }); } finally { busy = false; } }
</script>
<Sheet title={app.offlineMode ? 'You are offline' : 'Sync'} {onclose}>
  <p>{app.offlineMode ? 'You can start and finish workouts, weigh in and log metrics. Editing routines and settings needs a connection.' : 'Everything on this device is sent as soon as it can be.'}</p>
  <p class="small">Last synced: {last}</p>
  <button type="button" class="btn wide" disabled={busy || app.isSyncing} onclick={now}>{busy || app.isSyncing ? 'Trying…' : 'Sync now'}</button>
  {#if app.waitingFinishes.length}
    <Section title="Finished workouts waiting"><ul class="list">{#each app.waitingFinishes as item (finishKey(item))}
      <li class="item"><span class="grow"><span class="b">{nice(item.template.name)}</span><span class="small">{near(item.date)}{item.refused ? ` · The server said: ${item.refused}` : ' · Sends when online'}</span></span>
        {#if item.refused}<button type="button" class="link" onclick={() => app.retryFinish(item)}>Retry</button>{/if}
        <button type="button" class="link" onclick={async () => { if (await confirm({ title: 'Throw this workout away?', body: 'It is only on this device and cannot be brought back.', yes: 'Throw away', no: 'Keep it' })) app.discardFinish(item); }}>Discard</button></li>{/each}</ul></Section>
  {/if}
  {#if app.changes.length}
    <Section title="Entries waiting"><ul class="list">{#each app.changes as row (row.id)}
      <li class="item"><span class="grow"><span class="b">{name(row)}</span><span class="small">{value(row)}{row.refused ? ` · The server said: ${row.refused}` : ''}</span></span>
        {#if row.refused}<button type="button" class="link" onclick={() => app.resolveChange(row, false)}>Retry</button><button type="button" class="link" onclick={() => app.resolveChange(row, true)}>Discard</button>{/if}</li>{/each}</ul></Section>
  {/if}
  {#if !app.waitingFinishes.length && !app.changes.length}<p>Nothing is waiting.</p>{/if}
</Sheet>
