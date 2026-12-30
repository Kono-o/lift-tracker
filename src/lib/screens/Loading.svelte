<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import Logo from '$lib/ui/Logo.svelte';
  /** Shown only without a saved copy of the account on this device: the first sign-in, or after clearing storage. */
  const app = useApp();
  const stuck = $derived(!!app.currentUser && /connection|retrying/.test(app.bootMessage));
</script>
<main class="boot-overlay stack"><div class="who"><Logo size={46} /></div><h2>Lift Tracker</h2><p class="small mono" role="status">{app.bootMessage}</p>
  {#if stuck}<p class="small">This device has no saved copy of your account yet, so the first start needs a connection.</p>
    <div class="row"><button type="button" class="btn solid" onclick={() => app.loadData()}>Try again</button><button type="button" class="btn" onclick={app.handleSignOut}>Sign out</button></div>{/if}
</main>
<style>main { min-height: 100dvh; padding: 24px; gap: 6px; align-items: center; justify-content: center; text-align: center; background: #000; } .who { width: min(320px, 90vw); height: 56px; display:grid; place-items:center; margin-bottom: 12px; }</style>
