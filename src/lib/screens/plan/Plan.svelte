<script lang="ts">
  import { nav } from '$lib/app/nav.svelte';
  import Adapt from './Adapt.svelte';
  import BlockPage from './BlockPage.svelte';
  import Browse from './Browse.svelte';
  import Check from './Check.svelte';
  import Design from './Design.svelte';
  import Exercises from './Exercises.svelte';
  import NewRoutine from './NewRoutine.svelte';
  import Overview from './Overview.svelte';
  import RoutinePage from './RoutinePage.svelte';
  import Routines from './Routines.svelte';
  import Schedule from './Schedule.svelte';
  import WorkoutPage from './WorkoutPage.svelte';
  const page = $derived(nav.path[1] ?? ''), id = $derived(nav.path[2] ?? '');
</script>
{#if page === 'routines'}<Routines />
{:else if page === 'routine' && id}{#key id}<RoutinePage {id} />{/key}
{:else if page === 'workout' && id}{#key id}<WorkoutPage {id} />{/key}
{:else if page === 'adapt' && id}{#key id}<Adapt {id} />{/key}
{:else if page === 'analysis'}{#key id}<Check {id} />{/key}
{:else if page === 'new'}<NewRoutine />
{:else if page === 'design'}<Design />
{:else if page === 'browse'}<Browse />
{:else if page === 'block'}<BlockPage />
{:else if page === 'schedule'}<Schedule />
{:else if page === 'exercises'}<Exercises />
{:else}<Overview />{/if}
