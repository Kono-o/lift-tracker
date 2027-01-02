<script lang="ts">
  import { nav } from '$lib/app/nav.svelte';
  import BodyDetails from './BodyDetails.svelte';
  import CoachRules from './CoachRules.svelte';
  import Gym from './Gym.svelte';
  import Gyms from './Gyms.svelte';
  import Goals from './Goals.svelte';
  import Overview from './Overview.svelte';
  import Pauses from './Pauses.svelte';
  import Settings from './Settings.svelte';
  import { SECTIONS } from './sections';
  const page = $derived(nav.path[1] ?? ''), id = $derived(nav.path[2] ?? '');
</script>
{#if page === 'goals'}<Goals />
{:else if page === 'body'}<BodyDetails />
{:else if page === 'coach'}{#key id}<CoachRules {id} />{/key}
{:else if page === 'gyms'}{#if id}{#key id}<Gym {id} />{/key}{:else}<Gyms />{/if}
{:else if page === 'pauses'}<Pauses />
{:else if SECTIONS.some(([key]) => key === page)}<Settings at={page} />
{:else}<Overview />{/if}
