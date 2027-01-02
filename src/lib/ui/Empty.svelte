<script lang="ts">
  import type { Snippet } from 'svelte';
  import DotIcon from './DotIcon.svelte';
  import Glow from './Glow.svelte';
  import type { Family } from './heat';
  /** Nothing here yet, and what to do about it. The field is lit low: it warms up once there is something to show. */
  let { title, text = '', heat = 'silver', children }: { title: string; text?: string; heat?: Family; children?: Snippet } = $props();
</script>
<div class="field empty"><Glow family={heat} peaks={[.35, .7, .5]} warm={.34} name={title} /><DotIcon name="lift" size={34} /><div><h2>{title}</h2>{#if text}<p>{text}</p>{/if}</div>{@render children?.()}</div>
<style>.empty { display: flex; flex-direction: column; align-items: flex-start; gap: 18px; padding: 26px 24px; min-height: 250px; justify-content: flex-end; } .empty > :global(svg) { margin-bottom: auto; } h2 { font-size: 1.6rem; font-weight: 480; letter-spacing: -.03em; } p { max-width: 27rem; margin-top: 6px; color: rgb(255 255 255 / .74); } @media (min-width: 900px) { .empty { max-width: 640px; } }</style>
