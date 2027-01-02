<script lang="ts">
  import { nav } from '$lib/app/nav.svelte';
  import About from './About.svelte';
  import Account from './Account.svelte';
  import Api from './Api.svelte';
  import BodyDetails from './BodyDetails.svelte';
  import CoachRules from './CoachRules.svelte';
  import Data from './Data.svelte';
  import Gym from './Gym.svelte';
  import Gyms from './Gyms.svelte';
  import Goals from './Goals.svelte';
  import Notifications from './Notifications.svelte';
  import Overview from './Overview.svelte';
  import Pauses from './Pauses.svelte';
  import Phone from './Phone.svelte';
  import Settings from './Settings.svelte';
  import Sharing from './Sharing.svelte';
  const page = $derived(nav.path[1] ?? ''), id = $derived(nav.path[2] ?? '');
</script>
{#if page === 'account'}<Account />
{:else if page === 'goals'}<Goals />
{:else if page === 'body'}<BodyDetails />
{:else if page === 'settings'}<Settings />
{:else if page === 'notifications'}<Notifications />
{:else if page === 'coach'}{#key id}<CoachRules {id} />{/key}
{:else if page === 'gyms'}{#if id}{#key id}<Gym {id} />{/key}{:else}<Gyms />{/if}
{:else if page === 'phone'}<Phone />
{:else if page === 'sharing'}<Sharing />
{:else if page === 'api'}<Api />
{:else if page === 'data'}<Data />
{:else if page === 'pauses'}<Pauses />
{:else if page === 'about'}<About />
{:else}<Overview />{/if}
