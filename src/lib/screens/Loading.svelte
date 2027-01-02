<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Logo from '$lib/ui/Logo.svelte';
  /** Shown only without a saved copy of the account on this device: the first sign-in, or after clearing storage. */
  const app = useApp();
  const stuck = $derived(!!app.currentUser && /connection|retrying/.test(app.bootMessage));
</script>
<main class="boot-overlay"><div class="field"><Glow peaks={[.5, .9, .65]} warm={stuck ? .12 : .7} name="boot" /><Logo size={56} /></div>
  <p role="status">{app.bootMessage}</p>
  {#if stuck}<p class="small">This device has no saved copy of your account yet, so the first start needs a connection.</p>
    <div class="row"><button type="button" class="btn solid" onclick={() => app.loadData()}>Try again</button><button type="button" class="btn" onclick={app.handleSignOut}>Sign out</button></div>{/if}
</main>
<style>main { min-height: 100dvh; padding: 24px; display: flex; flex-direction: column; gap: 14px; align-items: center; justify-content: center; text-align: center; } .field { width: 148px; height: 148px; border-radius: 46px; display: grid; place-items: center; margin-bottom: 12px; } .small { max-width: 22rem; } .row { margin-top: 8px; }</style>
