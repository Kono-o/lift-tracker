<script lang="ts" module>
  export type { GlyphName } from './icons';
</script>
<script lang="ts">
  import { ICONS, type GlyphName } from './icons';
  let { name, size = 20, filled = false }: { name: GlyphName; size?: number; filled?: boolean } = $props();
</script>
<!-- The markup is our own file. -->
<svg width={size} height={size} viewBox="0 0 256 256" aria-hidden="true" fill="currentColor">{@html ICONS[name][filled ? 1 : 0]}</svg>
