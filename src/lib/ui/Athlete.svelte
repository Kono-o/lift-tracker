<script lang="ts">
  /** Somebody at work, printed in dots. For moments without numbers: signing in, resting, an empty page. */
  let { who = 'press' }: { who?: 'press' | 'lift' | 'run' } = $props();
</script>
<img class="athlete" src={`/athletes/${who}.webp`} alt="" aria-hidden="true" draggable="false" />
<style>
  .athlete { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; object-position: var(--at, 100% 0); opacity: .94; pointer-events: none; }
</style>
