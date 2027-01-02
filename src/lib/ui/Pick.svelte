<script lang="ts" generics="T extends string | number | null">
  /** One choice out of a few, all in view. The marker slides to the one you take, and can be dragged along. `wrap` is for longer lists. */
  import { haptic } from '$lib/haptics';
  let { label, options, value, onpick, wrap = false, disabled = false, hide = false, inline = false }: {
    label: string; options: readonly (readonly [T, string])[]; value: T | undefined; onpick: (value: T) => void; wrap?: boolean; disabled?: boolean; /** Switches what is on show, in plain words. The label is only read aloud. */ hide?: boolean; /** Label and choices on one line, for a list of settings. */ inline?: boolean;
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
<div class="stack tight" class:inline>
  {#if !hide}<span class="name" aria-hidden="true">{label}</span>{/if}
  <div class={wrap ? 'chips' : hide ? 'words flat' : 'seg'} role="group" aria-label={label} bind:this={bar} bind:clientWidth={width} onpointermove={slide} onpointerup={drop} onpointercancel={drop} onpointerleave={(e) => { if (e.pointerType === 'mouse') over = -1; }}>
    {#if !wrap && !hide}<i class:none={shown < 0} style:transform={`translateX(${thumb.x}px)`} style:width={`${thumb.w}px`}></i>{/if}
    {#each options as [key, name], i (key)}<button type="button" class:btn={wrap} class:lit={!wrap && !hide && shown === i} {disabled} aria-pressed={value === key} onclick={() => onpick(key)}>{name}</button>{/each}
  </div>
</div>
<style>
  .flat { padding: 0; min-height: 44px; } .flat > :first-child { margin-left: 0; }
  .name { font-weight: 520; } @media (min-width: 1000px) { .seg { max-width: 520px; } }
  .inline { flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 10px 0; min-height: 58px; } .inline .name { flex: 1 1 auto; } .inline .seg { flex: 0 1 auto; min-width: 168px; }
  .seg { position: relative; display: flex; padding: 4px; border-radius: 99px; background: var(--well); touch-action: pan-y; user-select: none; -webkit-user-select: none; }
  .seg button { position: relative; flex: 1 1 auto; min-width: 0; min-height: 38px; padding: 4px 10px; text-align: center; font-weight: 520; line-height: 1.1; color: var(--soft); border-radius: 99px; transition: color .25s; }
  .seg button::after { content: ''; position: absolute; inset: -4px 0; }
  .seg button.lit { color: #000; }
  .seg i { position: absolute; left: 0; top: 4px; bottom: 4px; border-radius: 99px; background: #fff; transition: transform .38s var(--spring), width .3s var(--out), opacity .2s; }
  .seg i.none { opacity: 0; }
</style>
