<script lang="ts" module>
  export type { GlyphName } from './icons';
</script>
<script lang="ts">
  import { ICONS, type GlyphName } from './icons';
  let { name, size = 20, filled = false, weight = 1.6 }: { name: GlyphName; size?: number; filled?: boolean; weight?: number } = $props();
</script>
<!-- The markup is our own file. -->
<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" stroke-width={weight} stroke-linecap="round" stroke-linejoin="round">{@html ICONS[name]}</svg>
