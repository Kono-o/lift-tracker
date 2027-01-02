<script lang="ts">
  import { haptic } from '$lib/haptics';
  import DotNum from './DotNum.svelte';
  import { scrub } from './scrub';
  /** The button used a hundred times a week. Tap it to log the target. Did more or fewer? Slide it sideways and let go. Pull away upwards to change your mind. */
  let { reps, high = null, disabled = false, onlog }: { reps: number; /** Top of the range, if there is one. */ high?: number | null; disabled?: boolean; onlog: (reps: number) => void } = $props();
  let off = $state(0), lean = $state(0), sliding = $state(false), taught = $state(true);
  const shown = $derived(Math.max(1, Math.min(999, reps + off)));
  try { taught = Number(localStorage.getItem('lift:slid') ?? 0) >= 3; } catch { /* Then the hint simply is not shown. */ }
  const learn = () => { try { const n = Number(localStorage.getItem('lift:slid') ?? 0) + 1; localStorage.setItem('lift:slid', String(n)); taught = n >= 3; } catch { /* Shown again next time. */ } };
  $effect(() => { void reps; off = 0; });
  const slide = scrub({
    gap: 26, enabled: () => !disabled, start: () => { sliding = true; },
    move: (steps, notch) => { lean = Math.max(-40, Math.min(40, steps * 9)); if (notch) off = Math.max(1 - reps, Math.round(steps)); },
    end: (ok) => { const n = shown; sliding = false; lean = 0; if (ok) { if (off) learn(); haptic('medium'); onlog(n); } off = 0; }
  });
  function key(e: KeyboardEvent) { const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0; if (by) { e.preventDefault(); off = Math.max(1 - reps, off + by); haptic('select'); } }
  export const nudge = (by: number) => { off = Math.max(1 - reps, off + by); };
  export const log = () => { const n = shown; off = 0; onlog(n); };
</script>
<button type="button" class="pad" class:sliding class:under={shown < reps} class:over={shown > (high ?? reps)} data-haptic="off" {disabled} aria-label={`Log ${shown} reps`} title="Slide sideways or use the arrow keys to change the number" onkeydown={key} onclick={() => { haptic('medium'); log(); }} {@attach slide}>
  <i class="ticks" style:background-position-x={`calc(50% + ${sliding ? lean * 3 : 0}px)`}></i>
  <span class="side" class:on={sliding}>{sliding ? shown - 1 || '' : taught ? '' : 'slide'}</span>
  <span class="mid" style:transform={`translateX(${lean * .5}px)`}> <DotNum text={shown} size={26} label="" /><b>{sliding ? off === 0 ? 'as planned' : `${off > 0 ? '+' : '−'}${Math.abs(off)}` : 'Log'}</b></span>
  <span class="side" class:on={sliding}>{sliding ? shown + 1 : taught ? '' : 'to change'}</span>
</button>
<style>
  .pad { position: relative; isolation: isolate; overflow: hidden; width: 100%; height: 66px; display: flex; align-items: center; justify-content: space-between; padding: 0 24px; border-radius: 99px; color: #000; background: #fff; cursor: ew-resize; user-select: none; -webkit-user-select: none; transition: transform .25s var(--spring), background-color .25s, color .25s, opacity .2s; }
  .pad:active:not(:disabled) { transform: scale(.985); }
  .pad:disabled { opacity: .4; }
  .under { background: #55555c; color: #fff; } .over { background: var(--h5, #ffb02e); }
  .ticks { position: absolute; z-index: -1; inset: auto 30px 0; height: 8px; opacity: .35; background: repeating-linear-gradient(90deg, currentColor 0 1.5px, transparent 1.5px 13px) 50% 0; mask: linear-gradient(90deg, #000, transparent 38% 62%, #000); transition: height .25s var(--spring); }
  .sliding .ticks { height: 15px; }
  .mid { display: flex; align-items: center; gap: 14px; font-size: 1.2rem; letter-spacing: -.02em; } b { font-weight: 560; }
  .side { width: 78px; font-size: .9rem; opacity: .6; } .side:last-child { text-align: right; } .side.on { font-size: 1.2rem; font-weight: 560; font-variant-numeric: tabular-nums; }
</style>
