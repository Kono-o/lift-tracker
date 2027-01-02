<script lang="ts">
  import { layout } from './dots';
  /** A number built from dots. When it changes, only the dots that differ grow or shrink. For the few numbers a page is about. */
  let { text, size = 48, label, ghost = false }: { text: string | number; /** Height in pixels. */ size?: number; /** What a screen reader says instead. An empty string hides it. */ label?: string; /** Show the unlit dots too. */ ghost?: boolean } = $props();
  const line = $derived(layout(String(text).replace('−', '-').replace('–', '-')));
</script>
{#if label !== ''}<span class="sr">{label ?? text}</span>{/if}
<svg class="dots" class:ghost viewBox={`0 0 ${line.width} 7`} style:height={`${size}px`} style:width={`${size / 7 * line.width}px`} aria-hidden="true">
  {#each line.chars as c, i (line.chars.length - i)}<g transform={`translate(${c.at} 0)`}>{#each c.cells as cell (`${cell.x}/${cell.y}`)}<circle cx={cell.x + .5} cy={cell.y + .5} class:on={cell.on} style:transition-delay={`${cell.y * 14}ms`} />{/each}</g>{/each}
</svg>
<style>
  .dots { fill: currentColor; overflow: visible; max-width: 100%; }
  circle { r: 0; transition: r .22s var(--out), opacity .22s; }
  .ghost circle:not(.on) { r: .2px; opacity: .22; }
  circle.on { r: .44px; }
</style>
