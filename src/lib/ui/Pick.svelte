<script lang="ts" generics="T extends string | number | null">
  /** One choice out of a few, all in view. The marker slides to the one you take, and can be dragged along. `wrap` is for longer lists. */
  import { haptic } from '$lib/haptics';
  let { label, options, value, onpick, wrap = false, disabled = false, hide = false }: {
    label: string; options: readonly (readonly [T, string])[]; value: T | undefined; onpick: (value: T) => void; wrap?: boolean; disabled?: boolean; /** The label is said by something else on screen. */ hide?: boolean;
  } = $props();
  const at = $derived(options.findIndex(([key]) => key === value));
  let bar = $state<HTMLElement>(), thumb = $state({ x: 0, w: 0 }), width = $state(0), over = $state(-1);
  const shown = $derived(over >= 0 ? over : at);
  $effect(() => { void width; void options; const el = bar?.querySelectorAll<HTMLElement>('button')[shown]; if (el) thumb = { x: el.offsetLeft, w: el.offsetWidth }; });
  /** Sliding a finger along the bar tries each choice; letting go takes it. */
  function slide(e: PointerEvent) {
    if (wrap || disabled || !e.buttons || !bar) return;
    const n = [...bar.querySelectorAll('button')].findIndex((el) => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX < r.right; });
    if (n >= 0 && n !== shown) { over = n; haptic('select'); }
  }
  function drop(e: PointerEvent) { const n = over; over = -1; if (n >= 0 && n !== at && e.type === 'pointerup') onpick(options[n][0]); }
</script>
<div class="stack" style="gap:5px">
  {#if !hide}<span class="small b" aria-hidden="true">{label}</span>{/if}
  <div class={wrap ? 'chips' : 'seg'} role="group" aria-label={label} bind:this={bar} bind:clientWidth={width} onpointermove={slide} onpointerup={drop} onpointercancel={drop} onpointerleave={(e) => { if (e.pointerType === 'mouse') over = -1; }}>
    {#if !wrap}<i class:none={shown < 0} style:transform={`translateX(${thumb.x}px)`} style:width={`${thumb.w}px`}></i>{/if}
    {#each options as [key, name], i (key)}<button type="button" class:btn={wrap} class:lit={!wrap && shown === i} {disabled} aria-pressed={value === key} onclick={() => onpick(key)}>{name}</button>{/each}
  </div>
</div>
<style>
  .seg { position: relative; display: flex; padding: 3px; border-radius: 13px; background:#101216; touch-action: pan-y; user-select: none; -webkit-user-select: none; }
  .seg button { position: relative; flex: 1 1 auto; min-width: 0; min-height: 36px; padding: 4px 8px; text-align: center; font-weight: 520; line-height: 1.1; color: var(--soft); border-radius: 10px; transition: color .2s; }
  .seg button::after { content: ''; position: absolute; inset: -4px 0; }
  .seg button.lit { color:var(--h6); }
  .seg i { position: absolute; left: 0; top: 3px; bottom: 3px; border-radius: 10px; background:#1a344a; transition: transform .36s var(--spring), width .3s var(--out), opacity .2s; }
  .seg i.none { opacity: 0; }
</style>
