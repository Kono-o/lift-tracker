<script lang="ts">
  import type { Snippet } from 'svelte';
  /** What is written on a field of heat: one big name at the bottom left, a few light numbers down the right side. */
  let { name, notes = [], stats = [], figure = false, ink = 'light', h = 'h2', children }: {
    name: string; notes?: (string | null | undefined | false)[]; stats?: { value: string | number; label: string; href?: string; say?: string }[]; /** The name is a number. */ figure?: boolean; /** Dark on the palest field. */ ink?: 'light' | 'dark'; h?: 'h1' | 'h2'; children?: Snippet;
  } = $props();
  const lines = $derived(notes.filter((line) => !!line)), parts = $derived(figure ? /^([\d.,:+×%/−-]+)\s*(.*)$/.exec(name) : null);
</script>
<div class="face">
  {#if stats.length}<dl class="stats">{#each stats as s, i (s.label)}<div class="comes" style:--i={i}>{#if s.href}<a href={s.href} aria-label={s.say}><dd>{s.value}</dd><dt>{s.label}</dt></a>{:else}<dd>{s.value}</dd><dt>{s.label}</dt>{/if}</div>{/each}</dl>{/if}
  <div class={`what ${ink}`} class:long={name.length > 14}>
    {#if figure && parts}<p class="figure num opens">{parts[1]}{#if parts[2]}<span>{parts[2]}</span>{/if}</p>{:else}<svelte:element this={h} class="name opens">{name}</svelte:element>{/if}
    {#each lines as line}<p>{line}</p>{/each}
    {@render children?.()}
  </div>
</div>
<style>
  .face { position: relative; flex: 1; display: flex; flex-direction: column; justify-content: flex-end; min-height: clamp(200px, 29svh, 264px); padding: 14px 26px 24px 28px; }
  .stats { position: absolute; z-index: 1; right: 26px; top: 14px; display: grid; gap: clamp(8px, 1.9svh, 20px); text-align: right; } .stats div, .stats a { display: flex; flex-direction: column; align-items: flex-end; text-decoration: none; position: relative; }
  dd { font-size: clamp(1.71rem, 3.87svh, 2.25rem); font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; line-height: 1; } dt { margin-top: 2px; font-size: .9rem; line-height: 1.25; opacity: .86; } a::after { content: ''; position: absolute; inset: -6px -10px; }
  .what { max-width: 26rem; } .what p { margin-top: 5px; font-size: 1.05rem; line-height: 1.3; font-weight: 500; } .name + p { margin-top: 9px !important; }
  .name { font-size: clamp(2.25rem, 11.34vw, 3.15rem); font-stretch: 125%; font-weight: 430; letter-spacing: -.032em; line-height: .98; text-wrap: balance; overflow-wrap: anywhere; max-width: 74%; } .long .name { font-size: clamp(1.8rem, 9vw, 2.61rem); font-stretch: 125%; }
  .figure { display: flex; align-items: baseline; gap: 8px; margin: 0 !important; font-size: 4.5rem !important; font-stretch: 125%; font-weight: 360 !important; letter-spacing: -.012em; line-height: .95 !important; } .figure span { font-size: 1.2rem; font-weight: 500; letter-spacing: -.02em; }
  .dark { color: #1b0500; }
  @media (min-width: 900px) { .stats:has(+ .dark) { color: #1b0500; } .face { padding: 18px 34px 30px; } .stats { display: flex; gap: 38px; right: 34px; top: auto; bottom: 30px; } .name { font-size: 3.96rem; font-stretch: 125%; max-width: none; } .long .name { font-size: 3.24rem; font-stretch: 125%; } .what { max-width: 58%; } dd { font-size: 2.61rem; font-stretch: 125%; } .figure { font-size: 5.4rem !important; font-stretch: 125%; } }
</style>
