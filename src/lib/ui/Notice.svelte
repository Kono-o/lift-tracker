<script lang="ts">
  /** What went wrong, said where it happened. Takes no space while all is well. */
  let { text, retry }: { text: string | null | undefined; retry?: () => void } = $props();
</script>
{#if text}<div class="error row between wrap" role="alert"><span class="grow">{text}</span>{#if retry}<button type="button" class="link" onclick={retry}>Try again</button>{/if}</div>{/if}
<style>.error { animation: shake .38s var(--out); } @keyframes shake { 0% { transform: translateX(-7px); } 35% { transform: translateX(5px); } 70% { transform: translateX(-2px); } }</style>
