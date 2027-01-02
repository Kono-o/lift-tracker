<script lang="ts">
  import { calm } from './heat';
  import { faceUrl } from './identicon';
  /** Everyone's own weight plate, cut from the account, so nobody has to upload a picture. See identicon.ts. */
  let { id, seed = null, size = 48 }: { id: string; seed?: string | null; size?: number } = $props();
  const src = $derived(faceUrl(id, seed, size > 44 ? 160 : 96));
  /** A new one turns into place. */
  let first = true;
  const turn = (node: HTMLElement) => { void src; if (first) { first = false; return; } if (!calm()) node.animate([{ transform: 'rotate(-150deg) scale(.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 760, easing: 'cubic-bezier(.2, .9, .2, 1)' }); };
</script>
<span class="face" style:width={`${size}px`} style:height={`${size}px`} aria-hidden="true"><img {src} width={size} height={size} alt="" draggable="false" {@attach turn} /></span>
<style>
  .face { flex: none; display: block; border-radius: 50%; overflow: hidden; position: relative; background: #000; } img { display: block; width: 100%; height: 100%; }
</style>
