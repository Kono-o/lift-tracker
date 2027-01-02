<script lang="ts">
  import Burn from './Burn.svelte';
  import type { Family } from './heat';
  import { canBurn } from './plot';
  import { swell } from './swell';
  /** A number on a slope: slide along it and the ground rises under the finger. For amounts where the exact step matters less than finding it fast. Arrow keys work as well. */
  let { label, value, min, max, step = 1, text, hint = '', heat = 'ember', ground, hide = false, onchange }: { label: string; value: number | null; min: number; max: number; step?: number; /** How it is written, large. */ text: (value: number) => string; hint?: string; heat?: Family; /** Another shape than the swell, from 0 to 1 for both. */ ground?: (at: number | null) => number[]; hide?: boolean; onchange: (value: number) => void } = $props();
  const able = canBurn(), at = $derived(value == null ? null : Math.max(0, Math.min(1, (value - min) / (max - min))));
</script>
<div class="slide" data-heat={heat}>
  <div class="say"><span class="name" class:sr={hide} aria-hidden="true">{label}</span><span class="val" class:none={value == null} aria-hidden="true"><b class="num">{value == null ? 'Slide' : text(value)}</b>{#if hint}<small>{hint}</small>{/if}</span></div>
  <div class="ground">{#if able}<Burn plot={{ shape: 'ridge', rows: [(ground ?? swell)(at)], inks: [heat], inset: [0, 6, 0, 12] }} />{/if}
    <svg aria-hidden="true" width="100%" height="9"><line x1="0" x2="100%" y1="4.5" y2="4.5" stroke="#fff" stroke-opacity=".34" stroke-width="5" stroke-dasharray="1 6" /></svg>{#if at != null}<i style:left={`${at * 100}%`}></i>{/if}
    <input type="range" aria-label={label} aria-valuetext={value == null ? 'Not set' : text(value)} {min} {max} {step} value={value ?? (min + max) / 2} oninput={(e) => onchange(Number(e.currentTarget.value))} onclick={(e) => { if (value == null) onchange(Number(e.currentTarget.value)); }} /></div>
</div>
<style>
  .slide { display: flex; flex-direction: column; gap: 4px; } .say { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; min-height: 38px; } .name { font-weight: 520; } .val { display: flex; align-items: baseline; gap: 9px; } b { font-size: 1.9rem; font-stretch: 125%; font-weight: 380; letter-spacing: -.03em; line-height: 1.1; } small { color: var(--soft); font-size: .9rem; } .none b { color: var(--faint); font-size: 1.15rem; }
  .ground { position: relative; height: 104px; } svg { position: absolute; left: 0; bottom: 0; } i { position: absolute; bottom: 9px; width: 2px; height: 20px; margin-left: -1px; background: var(--now); } i::after { content: ''; position: absolute; left: -4px; bottom: -6px; border: 5px solid transparent; border-bottom: 7px solid var(--now); border-top: 0; }
  input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: ew-resize; touch-action: pan-y; } .ground:has(:focus-visible) { outline: 2px solid #fff; outline-offset: 4px; border-radius: 12px; }
</style>
