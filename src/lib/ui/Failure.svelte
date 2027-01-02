<script lang="ts">
  /** Shown instead of a blank screen. Reloading is safe because every set is stored first. */
  import Glow from './Glow.svelte';
  import Logo from './Logo.svelte';
  let { message, missing = false }: { message: string; missing?: boolean } = $props();
</script>
<main><Glow family={missing ? 'silver' : 'ember'} peaks={[.3, .8, .4, .6]} warm={missing ? .7 : .6} name={message} />
  <Logo size={38} />
  <div class="stack"><h1>{message}</h1>
  <p>{missing ? 'The address may be mistyped, or the page was removed.' : 'Your logged sets are saved on this device. Reload to pick up where you were.'}</p>
  <div class="row wrap">{#if !missing}<button type="button" class="btn solid big" onclick={() => location.reload()}>Reload</button>{/if}<a class="btn big" class:solid={missing} href="/" data-sveltekit-reload>Open Lift Tracker</a></div></div>
</main>
<style>main { position: relative; isolation: isolate; min-height: 100dvh; display: flex; flex-direction: column; justify-content: space-between; padding: calc(var(--safe-t) + 30px) clamp(24px, 7vw, 90px) calc(var(--safe-b) + 44px); } h1 { font-size: clamp(2.6rem, 9vw, 5rem); font-weight: 460; letter-spacing: -.05em; line-height: 1; max-width: 12ch; overflow-wrap: anywhere; } p { max-width: 30rem; } .row { margin-top: 10px; }</style>
