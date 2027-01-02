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
<div class="stack tight" class:dial>
  {#if !hide}<label for={id}>{label}{unit ? ` (${unit})` : ''}</label>{/if}
  <div class="num-field" class:off={disabled}>
    <button type="button" aria-label={`Less: ${label}`} disabled={disabled || (value != null && value <= min)} onclick={() => bump(-1)}><Glyph name="minus" size={16} /></button>
    <span class="hold" {@attach pull}><input {id} bind:this={field} class="center num" size="1" inputmode={whole ? 'numeric' : 'decimal'} autocomplete="off" aria-label={hide ? `${label}${unit ? ' in ' + unit : ''}` : undefined} {placeholder} {disabled} value={shown ?? ''}
      onmousedown={(e) => { if (document.activeElement !== e.currentTarget) e.preventDefault(); }} onclick={(e) => { if (document.activeElement !== e.currentTarget) e.currentTarget.focus(); }}
      onfocus={(e) => e.currentTarget.select()} onkeydown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} onblur={(e) => typed(e.currentTarget)} />{#if hide && dial}<small aria-hidden="true">{unit}</small>{/if}</span>
    <button type="button" aria-label={`More: ${label}`} disabled={disabled || (value != null && value >= max)} onclick={() => bump(1)}><Glyph name="plus" size={16} /></button>
  </div>
  {#if dial}<Dial {label} {stops} {min} {max} {step} {major} {unit} {disabled} value={value ?? Math.max(min, Number(placeholder) || 0)} onchange={(n) => onchange(tidy(n))} />{/if}
</div>
<style>
  label { font-weight: 520; }
  .num-field { display: flex; align-items: center; border-radius: 99px; background: var(--well); height: 46px; padding: 3px; transition: box-shadow .2s; }
  button { position: relative; flex: none; width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: #26262a; transition: transform .2s var(--out), background-color .2s; } button::after { content: ''; position: absolute; inset: -4px; }
  button:active:not(:disabled) { transform: scale(.9); background: #3a3a3f; }
  button:disabled { opacity: .3; }
  .hold { position: relative; flex: 1; min-width: 0; height: 100%; display: flex; align-items: center; justify-content: center; cursor: ew-resize; }
  .hold input { background: none !important; box-shadow: none !important; min-height: 0 !important; height: 100%; padding: 0 2px !important; font-weight: 560; font-size: 1.1rem; cursor: inherit; }
  .hold input:focus { cursor: text; }
  .hold:global([data-scrubbing]) { transform: scale(1.06); }
  .num-field:focus-within { box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / .8); }
  /* With a dial under it, the number is what the page is about. */
  .dial { gap: 2px; } .dial .num-field { background: none; box-shadow: none; height: 84px; padding: 0 18px; } .dial .hold input { font-size: 4.95rem; font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; line-height: 1; field-sizing: content; width: auto; min-width: 1.2em; max-width: 100%; flex: none; }
  .dial button { width: 46px; height: 46px; background: rgb(0 0 0 / .26); } .dial small { font-size: 1.15rem; font-weight: 520; align-self: flex-end; padding: 0 0 15px 5px; pointer-events: none; }
</style>
