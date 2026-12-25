<script lang="ts">
  /** Shown instead of a blank screen. Reloading is safe because every set is stored first. */
  let { message, missing = false }: { message: string; missing?: boolean } = $props();
</script>

<main>
  <h1>{message}</h1>
  <p>{missing ? 'The address may be mistyped, or the page was removed.' : 'Your logged sets are saved on this device. Reload to pick up where you were.'}</p>
  <div>{#if !missing}<button type="button" onclick={() => location.reload()}>Reload</button>{/if}<a href="/" data-sveltekit-reload>Open Lift Tracker</a></div>
</main>

<style>
  main{min-height:100dvh;display:flex;flex-direction:column;justify-content:center;gap:12px;max-width:30rem;margin:auto;padding:24px;color:var(--app-fg-secondary-strong);line-height:1.5}
  h1{font-size:1.6rem;font-weight:600;letter-spacing:-.02em;color:var(--app-fg-primary);text-wrap:balance}div{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
  button,a{display:inline-flex;align-items:center;min-height:46px;padding:0 18px;border:1px solid var(--app-outline-strong);border-radius:var(--app-radius-control);font-weight:550;color:var(--app-fg-primary)}button{background:var(--app-fg-primary);color:var(--app-canvas);border-color:transparent}
</style>
