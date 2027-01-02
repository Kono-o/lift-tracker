<script lang="ts">
  import Burn from './Burn.svelte';
  import { clamp, heat as colour, type Family } from './heat';
  import { canBurn } from './plot';
  import { swell } from './swell';
  /** An answer by feel. The ground rises and heats up under the finger, and a word says what it means. Slide along it or tap a place; tapping the one you chose takes it back. */
  let { label, low, high, words, value, onpick, heat = 'ember', hide = false, tall = false, disabled = false, min = 1, max = 5 }: { label: string; low: string; high: string; /** One for every step. */ words?: readonly string[]; value: number | null | undefined; onpick: (value: number) => void; heat?: Family; hide?: boolean; /** The one thing on a sheet. */ tall?: boolean; disabled?: boolean; min?: number; max?: number } = $props();
  const able = canBurn(), steps = $derived(Array.from({ length: max - min + 1 }, (_, i) => min + i)), share = (n: number) => (n - min) / Math.max(1, max - min);
  let over = $state<number | null>(null), finger = $state<number | null>(null), bar = $state<HTMLElement>(), slid = false;
  const shown = $derived(over ?? value ?? null), at = $derived(finger ?? (shown == null ? null : (shown - min + .5) / steps.length));
  const say = (n: number) => words?.length === steps.length ? words[n - min] : n === min ? low : n === max ? high : '';
  function slide(e: PointerEvent) {
    if (!e.buttons || disabled || !bar) return;
    const box = bar.getBoundingClientRect(), x = (e.clientX - box.left) / box.width, n = steps[Math.floor(clamp(x, 0, .999) * steps.length)];
    if (over == null && n === shown) return;
    slid = true; finger = clamp(x, .02, .98); over = n;
  }
  const drop = (e: PointerEvent) => { const n = over; over = finger = null; if (n != null && e.type === 'pointerup' && n !== value) onpick(n); setTimeout(() => slid = false); };
</script>
<div class="scale" class:tall data-heat={heat}>
  <div class="say"><span class="name" class:sr={hide} aria-hidden="true">{label}</span><span class="word" class:none={shown == null} aria-hidden="true">{#key shown}<b class="opens">{shown == null ? 'Slide or tap' : say(shown) || shown}</b>{/key}{#if shown != null}<small class="num">{shown} of {max}</small>{/if}</span></div>
  <div class="ground" role="group" aria-label={label} bind:this={bar} onpointermove={slide} onpointerup={drop} onpointercancel={drop} onpointerleave={(e) => { if (e.pointerType === 'mouse') drop(e); }}>
    {#if able}<Burn plot={{ shape: 'ridge', rows: [swell(at, at == null ? 0 : finger ?? share(shown!))], inks: [heat], inset: [0, 6, 0, 12] }} />{/if}
    {#each steps as n (n)}<button type="button" {disabled} aria-pressed={value === n} aria-label={`${n} of ${max}${say(n) ? `, ${say(n)}` : ''}`} onclick={() => { if (!slid) onpick(n); }}>{#if !able}<em class:on={shown != null && n <= shown} style:height={`${30 + share(n) * 60}%`} style:background={shown != null && n <= shown ? colour(.34 + share(n) * .5, heat) : undefined}></em>{/if}<i class:on={n === shown} style:--s={`${3 + share(n) * 5}px`}></i></button>{/each}
  </div>
  <div class="row between ends" aria-hidden="true"><span>{low}</span><span>{high}</span></div>
</div>
<style>
  .scale { display: flex; flex-direction: column; gap: 4px; min-width: 0; } .say { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; min-height: 34px; } .name { font-weight: 520; }
  .word { display: flex; align-items: baseline; gap: 10px; min-width: 0; } b { font-size: 1.6rem; font-stretch: 125%; font-weight: 400; letter-spacing: -.035em; line-height: 1.1; transform-origin: 0 100%; } small { color: var(--soft); font-size: .9rem; } .none b { color: var(--faint); font-size: 1.15rem; }
  .ground { position: relative; display: flex; height: 104px; margin-inline: -4px; touch-action: pan-y; user-select: none; -webkit-user-select: none; cursor: pointer; } button { position: relative; flex: 1; min-width: 0; display: flex; align-items: flex-end; justify-content: center; }
  /* The marks along the foot grow like the dots of a print. */
  i { width: var(--s); height: var(--s); margin-bottom: calc(5px - var(--s) / 2); border-radius: 50%; background: rgb(255 255 255 / .42); transition: transform .3s var(--spring), background-color .2s; } .on:is(i) { background: var(--now); transform: scale(1.5); } button:focus-visible { outline-offset: -3px; border-radius: 14px; }
  em { position: absolute; inset: auto 3px 12px; border-radius: 12px; background: var(--control); }
  .ends { font-size: .88rem; color: var(--soft); }
  .tall { flex: 1; } .tall .ground { flex: 1; height: auto; min-height: 220px; } .tall .say { min-height: 62px; align-items: flex-end; } .tall b { font-size: 3.2rem; letter-spacing: -.05em; line-height: 1; } .tall .none b { font-size: 1.6rem; } .tall i { width: calc(var(--s) * 1.4); height: calc(var(--s) * 1.4); }
  @media (hover: hover) { button:hover i:not(.on) { background: #fff; } }
</style>
