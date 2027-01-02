<script lang="ts">
  import { halves } from '$lib/app/fmt';
  /** An amount at the end of a line: the number wide and light, its unit small behind it. */
  let { text }: { text: string } = $props();
  const parts = $derived(halves(text));
</script>
<span class="amount">{parts[0]}{#if parts[1]}<small>&nbsp;{parts[1]}</small>{/if}</span>
<style>.amount { flex: none; font-size: 1.38rem; font-stretch: 118%; font-weight: 370; letter-spacing: 0; line-height: 1.1; white-space: nowrap; } small { font-size: .84rem; font-stretch: 100%; letter-spacing: 0; color: var(--soft); }</style>
