<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Coach } from '$lib/coach/coach';
  import { coaching } from '$lib/coach/store.svelte';
  import { training } from '$lib/training/store.svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { SMART_SCHEMA } from '$lib/db';
  import Empty from '$lib/ui/Empty.svelte';
  import type { Family } from '$lib/ui/heat';
  import Hero from '$lib/ui/Hero.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  /** Draws its content once the coach has read the log, and says why it cannot when it cannot. */
  let { children, needs = 0, heat = 'silver', text = 'Finish a workout and this page fills up.' }: { heat?: Family; children: Snippet<[Coach]>; /** Finished workouts it takes before the page says anything. */ needs?: number; text?: string } = $props();
  const app = useApp(), coach = $derived(coaching.ready ? coaching.coach : null);
  // Version 0 is a server from before versions, or one that has not answered yet.
  const old = $derived(app.schemaVersion < SMART_SCHEMA && (app.schemaVersion > 0 || (app.connectionOk === true && !app.isSyncing)));
</script>
{#if coach && coach.facts.logs.filter((log) => log.workout_status === 0).length >= needs}
  {#if training.stale}<Notice text="This may be missing your newest workouts." retry={() => void training.sync(true)} />{/if}
  {@render children(coach)}
{:else if coach}<Empty {heat} title="Nothing here yet" {text}><a class="btn" href="#/today">Go to today</a></Empty>
{:else if !app.opening && (app.offlineMode || app.connectionOk === false)}<Empty {heat} title="Not on this device yet" text="Connect once and this page works offline from then on."><button type="button" class="btn" onclick={() => void app.refresh()}>Try again</button></Empty>
{:else if old}<Empty {heat} title="The server needs an update" text="Statistics and coaching switch on once its database is up to date." />
{:else if coaching.failed}<Empty {heat} title="This could not be loaded" text="The server did not answer as expected."><button type="button" class="btn" onclick={() => { void training.sync(true); void coaching.sync(true); }}>Try again</button></Empty>
{:else}<Hero {heat} value={'\u00a0'} /><p class="sr" role="status">Reading your history…</p>{/if}
