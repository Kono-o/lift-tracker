<script lang="ts">
  import Glyph, { type GlyphName } from './Glyph.svelte';
  /** Ways onward, two by two: what it is, and how it stands. For a handful of places that matter about the same. */
  let { label, items }: { label: string; items: { icon: GlyphName; title: string; sub: string; href: string }[] } = $props();
</script>
<ul aria-label={label}>{#each items as item (item.title)}<li><a href={item.href}><Glyph name={item.icon} size={23} /><b>{item.title}</b><span>{item.sub}</span></a></li>{/each}</ul>
<style>
  ul { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; } li { min-width: 0; display: grid; }
  a { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; min-height: 124px; padding: 15px 16px 14px; border-radius: var(--r); background: var(--grain), radial-gradient(130% 120% at 100% 0, #2a2a30, #141417 46%, #0d0d0f 78%); text-decoration: none; transition: transform .35s var(--spring); } a:active { transform: scale(.965); }
  b { margin-top: auto; padding-top: 14px; font-size: 1.1rem; font-stretch: 110%; font-weight: 500; letter-spacing: -.02em; line-height: 1.2; } span { margin-top: 2px; font-size: .88rem; line-height: 1.25; color: var(--soft); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; } a :global(svg) { opacity: .9; }
  @media (hover: hover) { a:hover { filter: brightness(1.25); } }
  @media (min-width: 1000px) { ul { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; } }
</style>
