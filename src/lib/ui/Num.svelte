<script lang="ts">
  import Glyph from '$lib/ui/Glyph.svelte';
  import { scrub } from './scrub';
  import Dial from './Dial.svelte';
  /** A number with steps either side. Tap it to type, or pull it sideways to change it. Typing is free until the field is left; then it snaps into range. Empty means null when `empty` is set. */
  let { label, value, min = 0, max = 9999, step = 1, unit = '', empty = false, whole = false, disabled = false, hide = false, dial = false, major = 5, placeholder = '', stops = null, onchange }: {
    label: string; value: number | null | undefined; min?: number; max?: number; step?: number; unit?: string; empty?: boolean; whole?: boolean; disabled?: boolean; hide?: boolean; /** A wheel under it, for numbers that change often. */ dial?: boolean; major?: number; placeholder?: string; /** The values that exist, lightest first. Steps go from one to the next; typing stays free. */ stops?: number[] | null; onchange: (value: number | null) => void;
  } = $props();
  const id = $props.id();
  const tidy = (n: number) => Math.min(max, Math.max(min, whole ? Math.round(n) : Math.round(n * 1000) / 1000));
  let base = 0, pulled = $state<number | null>(null), field = $state<HTMLInputElement>();
  const shown = $derived(pulled ?? value);
  function typed(input: HTMLInputElement) {
    const raw = input.value.trim().replace(',', '.'), n = Number(raw);
    if (!raw && empty) onchange(null);
    else if (raw && Number.isFinite(n) && tidy(n) !== value) onchange(tidy(n));
    input.value = String(value ?? '');
  }
  /** So many steps from a number, along the stops when there are any. */
  function hop(from: number, by: number) {
    if (!stops?.length || !by) return tidy(from + by * step);
    const near = by > 0 ? stops.findIndex((n) => n > from + .01) : stops.findLastIndex((n) => n < from - .01);
    return near < 0 ? from : stops[Math.max(0, Math.min(stops.length - 1, near + by - Math.sign(by)))];
  }
  const bump = (by: number) => onchange(value == null ? stops?.[0] ?? tidy(Math.max(min, by > 0 ? step : 0)) : hop(value, by));
  const pull = scrub({ gap: 12, enabled: () => !disabled && document.activeElement !== field, start: () => { base = value ?? Math.max(min, Number(placeholder) || 0); pulled = base; }, move: (steps) => { pulled = hop(base, Math.round(steps)); }, end: (ok) => { const to = pulled; pulled = null; if (ok && to != null && to !== value) onchange(to); } });
</script>
<div class="stack" style="gap:5px">
  {#if !hide}<label class="small b" for={id}>{label}{unit ? ` (${unit})` : ''}</label>{/if}
  <div class="num-field" class:off={disabled}>
    <button type="button" aria-label={`Less: ${label}`} disabled={disabled || (value != null && value <= min)} onclick={() => bump(-1)}><Glyph name="minus" size={16} /></button>
    <span class="hold" {@attach pull}><input {id} bind:this={field} class="center num" size="1" inputmode={whole ? 'numeric' : 'decimal'} autocomplete="off" aria-label={hide ? `${label}${unit ? ' in ' + unit : ''}` : undefined} {placeholder} {disabled} value={shown ?? ''}
      onmousedown={(e) => { if (document.activeElement !== e.currentTarget) e.preventDefault(); }} onclick={(e) => { if (document.activeElement !== e.currentTarget) e.currentTarget.focus(); }}
      onfocus={(e) => e.currentTarget.select()} onkeydown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} onblur={(e) => typed(e.currentTarget)} />{#if hide && dial}<small aria-hidden="true">{unit}</small>{/if}<i aria-hidden="true" style:background-position-x={`calc(50% - ${(((shown ?? 0) / step) % 10) * 8}px)`}></i></span>
    <button type="button" aria-label={`More: ${label}`} disabled={disabled || (value != null && value >= max)} onclick={() => bump(1)}><Glyph name="plus" size={16} /></button>
  </div>
  {#if dial}<Dial {label} {stops} {min} {max} {step} {major} {unit} {disabled} value={value ?? Math.max(min, Number(placeholder) || 0)} onchange={(n) => onchange(tidy(n))} />{/if}
</div>
<style>
  .num-field { display: flex; border-radius: 14px; background: var(--well); box-shadow: var(--sink); height: 44px; padding: 3px; }
  button { flex: none; width: 42px; border-radius: 11px; display: grid; place-items: center; background: var(--control); transition: transform .15s var(--out); }
  button:active:not(:disabled) { transform: scale(.9); }
  button:disabled { opacity: .3; }
  .hold { position: relative; flex: 1; min-width: 0; display: flex; cursor: ew-resize; }
  .hold input { background: none !important; box-shadow: none !important; min-height: 0 !important; height: 100%; padding: 0 2px 3px !important; font-weight: 560; font-size: 1.08rem; cursor: inherit; }
  small { position: absolute; left: calc(50% + 34px); top: 50%; translate: 0 -40%; font-size: .9rem; color: var(--soft); pointer-events: none; }
  .hold input:focus { cursor: text; }
  .hold i { position: absolute; inset: auto 12% 1px; height: 4px; opacity: .3; pointer-events: none; background: repeating-linear-gradient(90deg, var(--fg) 0 1px, transparent 1px 8px); mask: linear-gradient(90deg, transparent, #000 40% 60%, transparent); transition: background-position .18s var(--out), opacity .2s; }
  .hold:global([data-scrubbing]) i { opacity: 1; background-image: repeating-linear-gradient(90deg, var(--h4) 0 1.5px, transparent 1.5px 8px); }
  .num-field:focus-within { box-shadow: var(--sink), 0 0 0 1.5px var(--h4); }
</style>
