<script lang="ts">
  import { mark, tilt } from './logo';
  let { size = 32, plate = false }: { size?: number; plate?: boolean } = $props();
</script>
<svg width={size} height={size} viewBox={plate ? '-6 -6 44 44' : '0 0 32 32'} aria-hidden="true" class:plate>
  <path d={mark} transform={tilt} fill="currentColor" />
</svg>
<style>.plate { border-radius: 24%; background: var(--plate); }</style>
