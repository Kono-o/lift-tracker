<script lang="ts" module>
  import { mark, tilt } from './logo';
  // Solid silhouettes on a 24-unit grid. The second cut carries the active colour.
  const symbols = {
    target: ['M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20m0 2a8 8 0 1 1 0 16 8 8 0 1 1 0-16M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10m0 2a3 3 0 1 1 0 6 3 3 0 1 1 0-6','M11 11h2v2h-2z'],
    pause: ['M5 4h5v16H5zM14 4h5v16h-5z'],
    phone: ['M7 1h10l2 2v18l-2 2H7l-2-2V3zm0 2v18h10V3z','M10 17h4v2h-4z'],
    lock: ['M4 10h16v12H4zm2 2v8h12v-8zM6 9V7a6 6 0 1 1 12 0v2h-2V7a4 4 0 1 0-8 0v2z','M11 14h2v4h-2z'],
    bell: ['M4 17v-2l1-2V9a7 7 0 0 1 14 0v4l1 2v2zm3-2h10V9A5 5 0 0 0 7 9Z','M9 19h6a3 3 0 0 1-6 0'],
    code: ['M8 5 1 12l7 7 1.5-1.5L4 12l5.5-5.5zM16 5l7 7-7 7-1.5-1.5L20 12l-5.5-5.5z','M13 3h2l-4 18H9z'],
    sync: ['M3 4l2.1 2.1A9 9 0 0 1 21 11h-2.3A6.7 6.7 0 0 0 6.7 7.7L9 10H3zM21 20l-2.1-2.1A9 9 0 0 1 3 13h2.3a6.7 6.7 0 0 0 12 3.3L15 14h6z'],
    today: ['M12 2a10 10 0 1 0 10 10h-4a6 6 0 1 1-6-6Z', 'M14 2.2A10 10 0 0 1 21.8 10h-4.15A6 6 0 0 0 14 6.35ZM9.6 12a2.4 2.4 0 1 0 4.8 0 2.4 2.4 0 1 0-4.8 0'],
    plan: ['M2 12l3-1.55 7 3.6 7-3.6L22 12l-10 5.15ZM2 17l3-1.55 7 3.6 7-3.6L22 17l-10 5.15Z', 'M2 7l10-5.15L22 7l-10 5.15Z'],
    progress: ['M1 20l1.7-8h4.4l-1.7 8ZM8 20l2.55-12H15l-2.55 12Z', 'M15 20l3.4-16h4.4l-3.4 16Z'],
    you: ['M2.5 21a9.55 7.6 0 0 1 19 0Z', 'M7 7a5 5 0 1 0 10 0A5 5 0 1 0 7 7'],
    plus: ['M10.75 3h2.5v7.75H21v2.5h-7.75V21h-2.5v-7.75H3v-2.5h7.75Z'],
    minus: ['M3 10.75h18v2.5H3Z'],
    close: ['M5.5 4 12 10.5 18.5 4 20 5.5 13.5 12 20 18.5 18.5 20 12 13.5 5.5 20 4 18.5 10.5 12 4 5.5Z'],
    scale: ['M5 3h14l3 3v15H2V6ZM5 7l3 4h8l3-4Q12 3 5 7Z', 'M10.6 12 14 6.7 13 12Z'],
    pulse: ['M1 11h5l3-8h1.5L14 16l2-5h7v2.5h-5.3l-3 7.5H13L9.5 8l-2 5.5H1Z'],
    steps: ['M3 12C1 6 4 1 7 2c3 1 3 5 2 9ZM15 15c-1-5 0-9 3-9s5 5 3 10Z','M3.5 14 9 13v3c-1 3-5 2-5.5-2ZM15 17l5.5 1c-.5 4-4.5 5-5.5 2Z'],
    run: ['M1 17h6l4-6 3 3-5 6H1ZM12 8l4 4h6V9h-5l-4-4H8L4 10l2 1.5L9 8ZM14 15l5 7 2.5-2-4-5.5Z','M14 3.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0'],
    back: ['M2 3l3 3a9.5 9.5 0 1 1-2 10h3.2A6.6 6.6 0 1 0 7 8l3 3H2Z','M11 8h2.3v4l3 2-1.3 2-4-2.8Z'],
    find: ['M2 10a8 8 0 1 0 16 0 8 8 0 1 0-16 0m2.6 0a5.4 5.4 0 1 0 10.8 0 5.4 5.4 0 1 0-10.8 0','M14.8 17l2.2-2.2 5.6 5.6-2.2 2.2Z'],
    calendar: ['M2 6l2-2h2V2h2.5v2h7V2H18v2h4v17H2Zm2.5 3v9.5h15V9Z', 'M7 11h4v4H7Z'],
    more: ['M2 10h4v4H2Zm8 0h4v4h-4Zm8 0h4v4h-4Z'],
    check: ['M2 12l2-2 6 6 10-11 2 2-12 13Z'],
    trash: ['M3 5h6V2h6v3h6v2.5H3ZM5 9h14l-1 13H6Zm4 2v8h2v-8Zm4 0v8h2v-8Z'],
    filters: ['M2 6h5V4h4v7H7V9H2Zm11 0h9v3h-9ZM2 15h9v3H2Zm11-2h4v2h5v3h-5v2h-4Z'],
    star: ['M12 2l3.1 6.4 7 .95-5.1 5 1.25 7L12 18l-6.25 3.35 1.25-7-5.1-5 7-.95Z'],
    offline: ['M2 3.5 3.5 2 22 20.5 20.5 22ZM1 8l2-1.5 2 2L3 10Zm6-3a18 18 0 0 1 16 3l-2 2a15 15 0 0 0-11-2ZM5 12l2.5-1.5 2 2L7 14ZM9 17q3-3 6 0l-3 3Z'],
    arrowLeft: ['M2 12l9-9 1.6 1.6-6.2 6.2H22v2.4H6.4l6.2 6.2L11 21Z'],
    chevronLeft: ['M16 3 7 12l9 9 1.65-1.65L10.3 12l7.35-7.35Z']
  } as const;
  const rotations = { arrowUp: 90, arrowDown: -90, chevronUp: 90, chevronRight: 180, chevronDown: -90 };
  export type GlyphName = keyof typeof symbols | keyof typeof rotations | 'bar';
</script>
<script lang="ts">
  let { name, size = 20, filled = false }: { name: GlyphName; size?: number; filled?: boolean } = $props();
  const angle = $derived(name in rotations ? rotations[name as keyof typeof rotations] : 0);
  const paths = $derived(name === 'bar' ? [] : name in symbols ? symbols[name as keyof typeof symbols] : name.startsWith('arrow') ? symbols.arrowLeft : symbols.chevronLeft);
</script>
<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" fill-rule="evenodd">
  {#if name === 'bar'}
    <path d={mark} transform={`scale(.75) ${tilt}`} />
  {:else if name === 'star' && !filled}
    <path d={symbols.star[0]} fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
  {:else}
    <g transform={`rotate(${angle} 12 12)`}>
      {#each paths as d,i}<path {d} class:accent={i === 1} />{/each}
    </g>
  {/if}
</svg>
<style>
  .accent { fill: var(--glyph-accent, currentColor); transition: fill .18s; }
</style>
