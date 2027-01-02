<script lang="ts">
  import { calm } from './heat';
  import { faceUrl } from './identicon';
  /** Everyone's own emblem of heat, made from the account, so nobody has to upload a picture. See identicon.ts. */
  let { id, seed = null, size = 48 }: { id: string; seed?: string | null; size?: number } = $props();
  const src = $derived(faceUrl(id, seed, size > 60 ? 112 : 72));
  /** A new one turns into place. */
  let first = true;
  const turn = (node: HTMLElement) => { void src; if (first) { first = false; return; } if (!calm()) node.animate([{ transform: 'rotate(-70deg) scale(.72)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 620, easing: 'cubic-bezier(.2, .9, .2, 1)' }); };
</script>
<span class="face" style:width={`${size}px`} style:height={`${size}px`} aria-hidden="true"><img {src} width={size} height={size} alt="" draggable="false" {@attach turn} /></span>
<style>
  .face { flex: none; display: block; border-radius: 50%; overflow: hidden; position: relative; background: #000; } img { display: block; width: 100%; height: 100%; }
  /* Light catches the upper edge, as on glass. */
  .face::after { content: ''; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 1px 1px rgb(255 255 255 / .28), inset 0 0 0 1px rgb(255 255 255 / .08); }
</style>
