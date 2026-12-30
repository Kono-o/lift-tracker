<script lang="ts">
  import { sheets } from '$lib/app/sheets.svelte';
  import LogSheet from '../today/LogSheet.svelte';
  import ActivitySheet from './ActivitySheet.svelte';
  import CheckIn from './CheckIn.svelte';
  import MetricSheet from './MetricSheet.svelte';
  import PlanSheet from './PlanSheet.svelte';
  import WeighIn from './WeighIn.svelte';
  const now = $derived(sheets.current), onclose = sheets.close;
</script>
{#if now}{#key now}
  {#if now.kind === 'weigh'}<WeighIn editing={now.editing ?? null} manual={now.manual} {onclose} />
  {:else if now.kind === 'check_in'}<CheckIn day={now.day} {onclose} />
  {:else if now.kind === 'metric'}<MetricSheet stat={now.stat} day={now.day} {onclose} />
  {:else if now.kind === 'activity'}<ActivitySheet day={now.day} numbers={now.numbers} {onclose} />
  {:else if now.kind === 'plan'}<PlanSheet date={now.date} planned={now.planned} {onclose} />
  {:else}<LogSheet plan={now.plan} date={now.date} {onclose} />{/if}
{/key}{/if}
