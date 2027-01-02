<script lang="ts">
  import { haptic } from '$lib/haptics';
  import { heat as colour, type Family } from './heat';
  /** One to five, by feel. The bars grow and heat up towards the far end, and can be dragged along. Tapping the one you chose takes it back. */
  let { label, low, high, value, onpick, heat = 'ember', hide = false, disabled = false, min = 1, max = 5 }: { label: string; low: string; high: string; value: number | null | undefined; onpick: (value: number) => void; heat?: Family; hide?: boolean; disabled?: boolean; min?: number; max?: number } = $props();
  const steps = $derived(Array.from({ length: max - min + 1 }, (_, i) => min + i)), share = (n: number) => (n - min) / Math.max(1, max - min);
  let over = $state<number | null>(null), bar = $state<HTMLElement>();
  const shown = $derived(over ?? value ?? null);
  function slide(e: PointerEvent) {
    if (!e.buttons || disabled || !bar) return;
    const i = [...bar.children].findIndex((el) => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX < r.right; });
    if (i >= 0 && steps[i] !== shown) { over = steps[i]; haptic('select'); }
  }
  const drop = (e: PointerEvent) => { const n = over; over = null; if (n != null && n !== value && e.type === 'pointerup') onpick(n); };
</script>
<div class="scale">
  {#if !hide}<div class="row between"><span class="name" aria-hidden="true">{label}</span><span class="small num" aria-hidden="true">{shown == null ? '' : `${shown} of ${max}`}</span></div>{/if}
  <div class="bars" role="group" aria-label={label} bind:this={bar} onpointermove={slide} onpointerup={drop} onpointercancel={drop}>
    {#each steps as n (n)}<button type="button" {disabled} aria-pressed={value === n} aria-label={`${n} of ${max}${n === min ? `, ${low}` : n === max ? `, ${high}` : ''}`} onclick={() => { if (over == null) onpick(n); }}><i class:on={shown != null && n <= shown} style:height={`${44 + share(n) * 56}%`} style:background={shown != null && n <= shown ? colour(.34 + share(n) * .5, heat) : undefined}></i></button>{/each}
  </div>
  <div class="row between ends" aria-hidden="true"><span>{low}</span><span>{high}</span></div>
</div>
<style>
  .scale { display: flex; flex-direction: column; gap: 6px; } .name { font-weight: 520; }
  .bars { display: flex; gap: 6px; height: 62px; touch-action: pan-y; user-select: none; -webkit-user-select: none; } button { flex: 1; min-width: 0; display: flex; align-items: flex-end; transition: transform .2s var(--out); } button:active { transform: scale(.96); }
  i { display: block; width: 100%; border-radius: 14px; background: var(--control); transition: background-color .28s var(--out); } @media (hover: hover) { button:hover i:not(.on) { background: #2c2c30; } } button[aria-pressed='true'] i { box-shadow: inset 0 0 0 2px #fff; }
  .ends { font-size: .88rem; color: var(--soft); }
</style>
