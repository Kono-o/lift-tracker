<script lang="ts">
  import Glyph from './Glyph.svelte';
  /** What went wrong, said where it happened. Takes no space while all is well. */
  let { text, retry, info = false }: { text: string | null | undefined; /** Good to know rather than wrong. */ info?: boolean; retry?: () => void } = $props();
</script>
{#if text}<div class="error row wrap" class:info role={info ? 'note' : 'alert'}><Glyph name="alert" size={19} /><span class="grow">{text}</span>{#if retry}<button type="button" class="link" onclick={retry}>Try again</button>{/if}</div>{/if}
<style>.info { background: var(--well); color: var(--soft); } .error:not(.info) { animation: nudge .4s var(--out); } @keyframes nudge { 0% { transform: translateX(-8px); } 35% { transform: translateX(5px); } 70% { transform: translateX(-2px); } }</style>
