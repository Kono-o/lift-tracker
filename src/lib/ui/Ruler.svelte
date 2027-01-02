<script lang="ts">
  /** A fine scale with one yellow needle where the value is. */
  let { share, ticks = 31 }: { /** From 0 to 1, or null when there is no value. */ share: number | null; ticks?: number } = $props();
</script>
<div class="ruler" aria-hidden="true">{#each Array.from({ length: ticks }) as _, i}<i class:tall={i % 5 === 0}></i>{/each}{#if share != null}<b style:left={`${Math.max(0, Math.min(1, share)) * 100}%`}></b>{/if}</div>
<style>
  .ruler { position: relative; display: flex; justify-content: space-between; align-items: flex-end; height: 16px; width: 100%; }
  i { width: 1px; height: 6px; background: rgb(255 255 255 / .5); } .tall { height: 10px; background: rgb(255 255 255 / .8); }
  b { position: absolute; bottom: 0; width: 2px; height: 16px; margin-left: -1px; background: var(--now); transition: left .8s var(--out); } b::before { content: ''; position: absolute; left: -3px; top: -3px; border: 4px solid transparent; border-top: 6px solid var(--now); border-bottom: 0; }
</style>
