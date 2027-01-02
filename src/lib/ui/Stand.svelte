<script lang="ts">
  import type { Snippet } from 'svelte';
  /**
   * Draws its content somewhere else on the page: `host` is the field on top or the foot of the screen.
   * Only the element moves. It still belongs to the component that wrote it, so it goes away together with the values it shows.
   */
  let { host, children }: { host: HTMLElement | null; children: Snippet } = $props();
  let node = $state<HTMLElement>();
  $effect(() => { const el = node; if (!el || !host) return; host.append(el); return () => el.remove(); });
</script>
<div hidden><div class="stand" bind:this={node}>{@render children()}</div></div>
<style>.stand { display: contents; }</style>
