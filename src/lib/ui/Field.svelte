<script lang="ts">
  import type { Snippet } from 'svelte';
  let { label, help = '', children }: { label: string; help?: string; children: Snippet } = $props();
</script>
<label class="stack" style="gap:5px"><span class="small b">{label}</span>{@render children()}{#if help}<span class="small">{help}</span>{/if}</label>
