<script lang="ts">
  import { untrack } from 'svelte';
  import { haptic } from '$lib/haptics';
  import { calm } from './heat';
  import { scrub } from './scrub';
  /** The rim of a wheel with a value on every notch. Turn it, flick it, or use the arrow keys. Each notch can be felt. */
  let { label, value, min = 0, max = 500, step = 1, major = 5, unit = '', disabled = false, height = 54, stops = null, live, onchange }: {
    label: string; value: number; min?: number; max?: number; step?: number; /** Every how many notches a number is written. */ major?: number; unit?: string; disabled?: boolean; height?: number; /** The only values there are, lightest first. Each gets a notch. */ stops?: number[] | null;
    /** Called on every notch, before letting go. */ live?: (value: number) => void; onchange: (value: number) => void;
  } = $props();
  let wide = $state(320), turning = $state(false);
  const low = $derived(stops ? 0 : Math.ceil(min / step)), high = $derived(stops ? stops.length - 1 : Math.floor(max / step));
  /** Where a value sits on the rim, between two notches when it is not one of the stops. */
  const notchOf = (n: number) => { if (!stops) return n / step; const up = stops.findIndex((s) => s >= n); return up < 0 ? stops.length - 1 : up === 0 || stops[up] === n ? up : up - 1 + (n - stops[up - 1]) / (stops[up] - stops[up - 1]); };
  // svelte-ignore state_referenced_locally
  let at = $state(notchOf(value));
  let frame = 0, base = 0;
  const say = (n: number) => stops ? stops[Math.max(0, Math.min(stops.length - 1, Math.round(n)))] : Math.round(n * step * 1000) / 1000;
  const hold = (n: number) => Math.max(low - .4, Math.min(high + .4, n));
  function glide(to: number, done?: () => void) {
    cancelAnimationFrame(frame);
    if (calm() || Math.abs(to - at) > 200) { at = to; done?.(); return; }
    let notch = Math.round(at);
    const run = () => {
      at += (to - at) * .2;
      if (Math.round(at) !== notch) { notch = Math.round(at); if (turning) { haptic('select'); live?.(say(notch)); } }
      if (Math.abs(to - at) < .01) { at = to; done?.(); return; }
      frame = requestAnimationFrame(run);
    };
    frame = requestAnimationFrame(run);
  }
  $effect(() => { const to = notchOf(value); untrack(() => { if (!turning && Math.abs(to - at) > .001) glide(to); }); });
  $effect(() => () => cancelAnimationFrame(frame));
  const settle = (to: number) => glide(to, () => { turning = false; if (say(to) !== value) onchange(say(to)); });
  const wheel = scrub({
    gap: 13, enabled: () => !disabled, start: () => { cancelAnimationFrame(frame); turning = true; base = at; },
    move: (steps, notch) => { at = hold(base - steps); if (notch) live?.(say(Math.max(low, Math.min(high, Math.round(at))))); },
    end: (ok, speed) => settle(Math.max(low, Math.min(high, Math.round(ok ? at - speed * 150 : at))))
  });
  const radius = $derived(wide * .56), notches = $derived.by(() => {
    const out: { n: number; x: number; fade: number; big: boolean }[] = [], span = 1.18, turn = 13 / radius;
    for (let n = Math.max(low, Math.ceil(at - span / turn)); n <= Math.min(high, at + span / turn); n++) { const angle = (n - at) * turn; out.push({ n, x: wide / 2 + Math.sin(angle) * radius, fade: Math.cos(angle) ** 1.6, big: n % major === 0 }); }
    return out;
  });
  function key(e: KeyboardEvent) {
    const by = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: major, PageDown: -major } as Record<string, number>)[e.key];
    const to = e.key === 'Home' ? low : e.key === 'End' ? high : by ? (by > 0 ? Math.floor(notchOf(value)) : Math.ceil(notchOf(value))) + by : null;
    if (to == null || disabled) return;
    e.preventDefault(); haptic('select'); onchange(say(Math.max(low, Math.min(high, to))));
  }
</script>
<div class="dial" class:turning class:off={disabled} style:height={`${height}px`} role="slider" tabindex={disabled ? -1 : 0} aria-label={`${label} dial`} aria-valuenow={say(Math.round(at))} aria-valuemin={min} aria-valuemax={max} aria-valuetext={`${say(Math.round(at))} ${unit}`} aria-disabled={disabled}
  bind:clientWidth={wide} onkeydown={key} {@attach wheel}>
  <svg width={wide} {height} aria-hidden="true">
    {#each notches as { n, x, fade, big } (n)}<line x1={x} x2={x} y1={7} y2={big ? 24 : 16} stroke="var(--fg)" stroke-width={big ? 1.8 : 1.2} opacity={fade * (big ? .95 : .45)} />{#if big}<text {x} y={height - 9} text-anchor="middle" opacity={fade * (Math.abs(n - at) < major / 2 ? 1 : .55)}>{say(n)}</text>{/if}{/each}
  </svg><i></i>
</div>
<style>
  .dial { position: relative; width: 100%; border-radius: 14px; overflow: hidden; cursor: grab; user-select: none; -webkit-user-select: none; background: linear-gradient(90deg, #000, #141416 22%, #232326 50%, #141416 78%, #000); box-shadow: var(--sink); }
  .dial:active { cursor: grabbing; }
  svg { position: absolute; inset: 0; }
  text { font: 11px var(--mono); fill: var(--fg); }
  i { position: absolute; left: 50%; top: 0; width: 2px; height: 30px; margin-left: -1px; border-radius: 2px; background: linear-gradient(var(--h5), var(--h4)); box-shadow: 0 0 12px 1px var(--h4); transition: height .25s var(--spring), box-shadow .2s; }
  .turning i { height: 34px; box-shadow: 0 0 22px 4px var(--h4); }
</style>
