<script lang="ts">
  import type { Snippet } from 'svelte';
  /** The front of a workout: its name in full size, what stands for it in the middle, and its figures along the foot. */
  let { name, notes = [], stats = [], ink = 'light', children }: { name: string; notes?: (string | null | undefined | false)[]; stats?: { value: string | number; label: string; href?: string; say?: string }[]; /** Dark figures, on the hottest field. */ ink?: 'light' | 'dark'; children?: Snippet } = $props();
  const lines = $derived(notes.filter((line) => !!line));
</script>
<div class="poster">
  <div class="head"><h2 class="opens" class:mid={name.length > 5} class:long={name.length > 9} class:longer={name.length > 15}>{name}</h2>{#each lines as line}<p>{line}</p>{/each}</div>
  <div class="middle">{@render children?.()}</div>
  {#if stats.length}<dl class={ink}>{#each stats as s, i (s.label)}<div class="comes" style:--i={i}>{#if s.href}<a href={s.href} aria-label={s.say}><dd>{s.value}</dd><dt>{s.label}</dt></a>{:else}<dd>{s.value}</dd><dt>{s.label}</dt>{/if}</div>{/each}</dl>{/if}
</div>
<style>
  .poster { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .head { padding: clamp(8px, 2svh, 20px) 28px 0; } h2 { font-size: clamp(3rem, 19.5vw, 5.6rem); font-stretch: 125%; font-weight: 420; letter-spacing: -.05em; line-height: .92; margin-left: -.045em; overflow-wrap: anywhere; text-wrap: balance; } .mid { font-size: clamp(2.5rem, 14vw, 4.1rem); } .long { font-size: clamp(1.9rem, 9.4vw, 2.75rem); letter-spacing: -.04em; line-height: 1; } .longer { font-size: clamp(1.6rem, 7.4vw, 2.2rem); letter-spacing: -.035em; }
  p { font-size: 1.05rem; line-height: 1.32; font-weight: 500; } h2 + p { margin-top: 10px; }
  .middle { position: relative; flex: 1; min-height: 0; }
  dl { display: flex; justify-content: space-between; gap: 12px; margin: 0 28px; padding: 12px 0 22px; border-top: 1px solid rgb(255 255 255 / .34); } dl div, a { display: flex; flex-direction: column; text-decoration: none; position: relative; } a::after { content: ''; position: absolute; inset: -12px -8px -16px; }
  dd { font-size: clamp(1.5rem, 7.2vw, 2rem); font-stretch: 125%; font-weight: 370; letter-spacing: -.02em; line-height: 1; } dt { margin-top: 4px; font-size: .9rem; line-height: 1.2; font-weight: 500; }
  .dark { color: #1b0500; border-color: rgb(27 5 0 / .4); }
  @media (min-width: 900px) {
    .poster { display: grid; grid-template: minmax(0, 1fr) auto / minmax(0, 1fr) minmax(400px, 46%); column-gap: 20px; padding: 0 34px; } .head { align-self: end; padding: 0 0 26px; } .middle { grid-area: 1 / 2 / 3 / 3; } dl { justify-content: flex-start; gap: 44px; margin: 0; padding: 18px 0 32px; }
    h2 { font-size: clamp(5rem, 8.6vw, 8.4rem); } .mid { font-size: clamp(3.8rem, 6.4vw, 6.2rem); } .long { font-size: clamp(3rem, 4.6vw, 4.5rem); } .longer { font-size: clamp(2.4rem, 3.6vw, 3.5rem); } dd { font-size: 2.5rem; } p { font-size: 1.15rem; }
  }
</style>
