<script lang="ts">
  import { nav } from '$lib/app/nav.svelte';
  import Audit from './Audit.svelte';
  import Body from './Body.svelte';
  import Charts from './Charts.svelte';
  import Compare from './Compare.svelte';
  import Habits from './Habits.svelte';
  import History from './History.svelte';
  import Lift from './Lift.svelte';
  import Lifts from './Lifts.svelte';
  import Metric from './Metric.svelte';
  import Metrics from './Metrics.svelte';
  import Muscles from './Muscles.svelte';
  import Overview from './Overview.svelte';
  import Recovery from './Recovery.svelte';
  import Targets from './Targets.svelte';
  import Year from './Year.svelte';
  const page = $derived(nav.path[1] ?? ''), id = $derived(nav.path[2] ?? '');
</script>
{#if page === 'history'}<History day={id} />
{:else if page === 'lifts'}<Lifts />
{:else if page === 'lift' && id}{#key id}<Lift {id} />{/key}
{:else if page === 'muscles'}<Muscles {id} />
{:else if page === 'body'}<Body />
{:else if page === 'recovery'}<Recovery />
{:else if page === 'habits'}<Habits />
{:else if page === 'metrics'}<Metrics />
{:else if page === 'metric' && id}{#key id}<Metric {id} />{/key}
{:else if page === 'charts'}<Charts name={id} />
{:else if page === 'year'}<Year year={Number(id) || new Date().getFullYear()} />
{:else if page === 'targets'}<Targets />
{:else if page === 'compare'}<Compare />
{:else if page === 'data'}<Audit />
{:else}<Overview />{/if}
