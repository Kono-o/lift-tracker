<script lang="ts">
  /** Shown instead of a blank screen. Reloading is safe because every set is stored first. */
  import Logo from './Logo.svelte';
  let { message, missing = false }: { message: string; missing?: boolean } = $props();
</script>
<main class="stack">
  <div class="who"><Logo size={46} /></div>
  <h1>{message}</h1>
  <p>{missing ? 'The address may be mistyped, or the page was removed.' : 'Your logged sets are saved on this device. Reload to pick up where you were.'}</p>
  <div class="row wrap">{#if !missing}<button type="button" class="btn solid" onclick={() => location.reload()}>Reload</button>{/if}<a class="btn" href="/" data-sveltekit-reload>Open Lift Tracker</a></div>
</main>
<style>.who { height: 56px; display:grid; place-items:center; } main { min-height: 100dvh; justify-content: center; max-width: 30rem; margin: auto; padding: 24px; }</style>
