<script lang="ts">
  import type { Snippet } from 'svelte';
  let { label, help = '', children }: { label: string; help?: string; children: Snippet } = $props();
</script>
<label class="stack tight"><span class="name">{label}</span>{@render children()}{#if help}<span class="small">{help}</span>{/if}</label>
<style>.name { font-weight: 520; }</style>
