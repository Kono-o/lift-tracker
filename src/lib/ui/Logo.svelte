<script lang="ts">
  import { mark, tilt } from './logo';
  let { size = 32 }: { size?: number } = $props();
</script>
<svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true"><path d={mark} transform={tilt} fill="currentColor" /></svg>
