<script lang="ts">
  /** Somebody at work, printed in dots. For moments without numbers: signing in, resting, an empty page. */
  let { who = 'press' }: { who?: 'press' | 'lift' | 'run' } = $props();
</script>
<div class={`athlete ${who}`} style:--who={`url(/athletes/${who}.webp)`} aria-hidden="true"></div>
<style>
  .athlete { position: absolute; inset: 0; background: #fff; opacity: .94; mask: var(--who) no-repeat var(--at, 100% 0) / contain; }
</style>
