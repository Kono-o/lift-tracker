<script lang="ts">
  let { text, size, label }: { text: number | string; size: number; label?: string } = $props();
</script>

{#if label}<span class="sr">{label}</span>{/if}
<span aria-hidden={label !== undefined} style:font-size={`${size / 12}rem`}>{text}</span>

<style>
  span {
    font: 600 1rem/1 var(--display);
    font-variant-numeric: tabular-nums;
    letter-spacing: -.015em;
    white-space: nowrap;
  }
</style>
