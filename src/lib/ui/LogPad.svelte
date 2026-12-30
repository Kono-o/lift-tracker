<script lang="ts">
  import { haptic } from '$lib/haptics';
  import Readout from './Readout.svelte';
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
  <span class="mid" style:transform={`translateX(${lean * .5}px)`}><Readout text={shown} size={27} label="" /><b>{sliding ? off === 0 ? 'as planned' : `${off > 0 ? '+' : '−'}${Math.abs(off)}` : 'Log'}</b></span>
  <span class="side" class:on={sliding}>{sliding ? shown + 1 : taught ? '' : 'to change'}</span>
</button>
<style>
  .pad { position: relative; isolation: isolate; overflow: hidden; width: 100%; height: 58px; display: flex; align-items: center; justify-content: space-between; padding: 0 20px; border-radius: 14px; color: #051321; background: var(--hot); background-size: 160% 100%;  cursor: ew-resize; user-select: none; -webkit-user-select: none; transition: transform .25s var(--spring), filter .25s; }
  .pad:active:not(:disabled) { transform: scale(.985); }
  .pad:disabled { opacity: 1; filter: saturate(.35) brightness(.55); }
  .under { background: var(--h2); color: var(--fg); } .over { background: var(--h5); }
  .ticks { position: absolute; z-index: -1; inset: auto 0 0; height: 11px; background: repeating-linear-gradient(90deg, rgb(5 19 33 / .55) 0 1.5px, transparent 1.5px 13px) 50% 0; mask: linear-gradient(90deg, #000, transparent 38% 62%, #000); transition: height .25s var(--spring); }
  .sliding .ticks { height: 18px; }
  .mid { display: flex; align-items: center; gap: 11px; font-size: 1.18rem; letter-spacing: -.02em; }
  .side { width: 76px; font-size: .86rem; opacity: .6; transition: opacity .2s; } .side:last-child { text-align: right; } .side.on { font-size: 1.15rem; font-weight: 600; font-variant-numeric: tabular-nums; }
</style>
