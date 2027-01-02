<script lang="ts">
  import { glyphOf } from './dots';
  /** A small sign made of the same dots as the numbers. */
  let { name, size = 21 }: { name: 'today' | 'plan' | 'progress' | 'you' | 'plus' | 'bar' | 'check' | 'lift'; size?: number } = $props();
  const glyph = $derived(glyphOf(`@${name}`));
</script>
<svg width={size} height={size} viewBox="0 0 7 7" aria-hidden="true" fill="currentColor">{#each glyph.cells as c (`${c.x}/${c.y}`)}<circle cx={c.x + .5} cy={c.y + .5} class:on={c.on} />{/each}</svg>
<style>circle { r: 0; transition: r .25s var(--out); } circle.on { r: .42px; } svg { overflow: visible; }</style>
