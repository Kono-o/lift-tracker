<script lang="ts">
  import type { Snippet } from 'svelte';
  import Logo from './Logo.svelte';
  let { title, text = '', children }: { title: string; text?: string; children?: Snippet } = $props();
</script>
<div class="empty"><div class="who"><Logo size={46} /></div><h2>{title}</h2>{#if text}<p class="small">{text}</p>{/if}{@render children?.()}</div>
<style>.empty { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; padding: 14px 16px 18px; border-radius: var(--r); box-shadow: inset 0 0 0 1px var(--hair); } .who { width: 54px; height: 54px; } p { max-width: 24rem; }</style>
