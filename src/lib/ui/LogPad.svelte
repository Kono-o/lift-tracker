<script lang="ts">
  import { haptic } from '$lib/haptics';
  import Bar from './Bar.svelte';
  import { scrub } from './scrub';
  /** The bar used a hundred times a week. Tap the middle to log the target. Did more or fewer? Use the ends, or slide the middle sideways and let go; pull away upwards to change your mind. */
  let { reps, disabled = false, onlog }: { reps: number; disabled?: boolean; onlog: (reps: number) => void } = $props();
  let off = $state(0), lean = $state(0), sliding = $state(false);
  const shown = $derived(Math.max(1, Math.min(999, reps + off)));
  $effect(() => { void reps; off = 0; });
  const slide = scrub({
    gap: 26, enabled: () => !disabled, start: () => { sliding = true; },
    move: (steps, notch) => { lean = Math.max(-34, Math.min(34, steps * 9)); if (notch) off = Math.max(1 - reps, Math.round(steps)); },
    end: (ok) => { const n = shown; sliding = false; lean = 0; if (ok) { haptic('medium'); onlog(n); } off = 0; }
  });
  function key(e: KeyboardEvent) { const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0; if (by) { e.preventDefault(); nudge(by); haptic('select'); } }
  export const nudge = (by: number) => { off = Math.max(1 - reps, off + by); };
  export const log = () => { const n = shown; off = 0; onlog(n); };
</script>
<Bar here left={{ icon: 'minus', label: 'One rep fewer', disabled: disabled || shown <= 1, onclick: () => nudge(-1) }} right={{ icon: 'plus', label: 'One rep more', disabled, onclick: () => nudge(1) }}>
  <button type="button" class="pad" class:sliding data-haptic="off" {disabled} aria-label={`Log ${shown} reps`} title="Slide sideways or use the arrow keys to change the number" onkeydown={key} onclick={() => { haptic('medium'); log(); }} {@attach slide}>
    <span style:transform={`translateX(${lean}px)`}>Log <b class="num" class:off={off !== 0}>{shown}</b> {shown === 1 ? 'rep' : 'reps'}</span>
  </button>
</Bar>
<style>
  .pad { flex: 1; min-width: 0; display: grid; place-items: center; font-size: 1.34rem; font-weight: 560; letter-spacing: -.03em; cursor: ew-resize; user-select: none; -webkit-user-select: none; transition: transform .25s var(--spring), opacity .2s; } .pad:active:not(:disabled) { transform: scale(.97); } .pad:focus-visible { outline-offset: -6px; border-radius: 30px; }
  span { display: block; transition: transform .2s var(--out); } .sliding span { transition: none; } b { display: inline-block; font-weight: 560; transition: color .2s; } b.off { color: var(--now); opacity: 1; }
</style>
