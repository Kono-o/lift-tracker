<script lang="ts">
  import { INNER, OUTER, parts, type Lift } from './ring';
  /** What is written on the ring of a workout: each lift at its bars, and in the middle the one number, or the lift under the finger. The bars themselves are light, see ring.ts. */
  let { lifts, value, label, chosen = $bindable(-1), node = $bindable(), lit = true, bare = false }: { lifts: Lift[]; value: string | number; label: string; chosen?: number; /** Where the light has to draw it. */ node?: HTMLElement; /** False where no light can be drawn: then it gets plain bars. */ lit?: boolean; /** Only the ring and its number, where names have no room and stand elsewhere. */ bare?: boolean } = $props();
  const ring = $derived(parts(lifts.map((l) => l.sets.length))), few = $derived(lifts.length < 5), one = $derived(bare ? undefined : lifts[chosen]);
  const spot = (r: number, a: number) => `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`;
  const slice = (from: number, to: number, low: number, high: number) => { const big = +(to - from > Math.PI), end = Math.min(to, from + 6.28); return `M${spot(low, from)}L${spot(high, from)}A${high} ${high} 0 ${big} 1 ${spot(high, end)}L${spot(low, end)}A${low} ${low} 0 ${big} 0 ${spot(low, from)}Z`; };
  const pick = (i: number) => { chosen = chosen === i ? -1 : i; };
  const ticks = Array.from({ length: 72 }, (_, i) => i / 72 * Math.PI * 2);
</script>
<div class="room"><div class="ring comes" class:bare role="group" aria-hidden={bare || undefined} aria-label="The sets of this workout, by lift">
  <div class="burns" bind:this={node}></div>
  <svg viewBox="-112 -112 224 224" aria-hidden="true">
    <path class="marks" d={ticks.map((a, i) => `M${spot(i % 6 ? 105 : 103, a)}L${spot(107.5, a)}`).join('')} /><circle r="101" /><circle class="in" r={INNER * 100 - 5} />
    {#each ring as p, i}{#if ring.length > 1}<path class="cut" d={`M${spot(INNER * 100 - 5, (p.to + ring[(i + 1) % ring.length].from + (i === ring.length - 1 ? Math.PI * 2 : 0)) / 2)}L${spot(101, (p.to + ring[(i + 1) % ring.length].from + (i === ring.length - 1 ? Math.PI * 2 : 0)) / 2)}`} />{/if}
      {#if !lit}{#each lifts[i].sets as share, k}{@const unit = (p.to - p.from) / lifts[i].sets.length}<path class="bar" class:off={lifts[i].done ? !lifts[i].done![k] : one && chosen !== i} d={slice(p.from + unit * k + .03, p.from + unit * (k + 1) - .03, INNER * 100, 100 * (INNER + (OUTER - INNER) * share))} />{/each}{/if}
      {#if !bare}<path class="hit" role="presentation" d={slice(p.from, p.to, INNER * 100, 106)} onclick={() => pick(i)} />{/if}{/each}
  </svg>
  {#if !bare}{#each lifts as l, i (l.id)}{@const a = ring[i].mid}{@const side = Math.abs(Math.cos(a)) < .5}{@const end = few && Math.abs(Math.sin(a)) < .42}
    <button type="button" class="at" class:right={Math.sin(a) >= 0} class:few={few && !end} class:end class:off={one && chosen !== i} aria-pressed={chosen === i} aria-label={`${l.name}, ${[l.load, l.goal].filter(Boolean).join(', ')}`} style:left={`${(50 + Math.sin(a) * 50).toFixed(2)}%`} style:top={`${(50 - Math.cos(a) * 50).toFixed(2)}%`} style:--dx={Math.sin(a).toFixed(3)} style:--ax={Math.abs(Math.sin(a)).toFixed(3)} style:--dy={(-Math.cos(a)).toFixed(3)} onclick={() => pick(i)}><b>{l.load || l.goal}</b>{#if few}<span class:side>{l.short}</span>{/if}</button>{/each}{/if}
  <div class="mid" aria-live="polite">{#key one}<div class="in-mid">{#if one}<b class="lift">{one.load || one.goal}</b><span>{one.name}</span>{#if one.load}<span class="goal">{one.goal}</span>{/if}{:else}<b class:wide={String(value).length > 3}>{value}</b><span>{label}</span>{/if}</div>{/key}</div>
</div></div>
<style>
  .room { position: absolute; inset: 0; container-type: size; display: grid; place-items: center; }
  .ring { --size: min(100cqw - 84px, 100cqh - 60px, 400px); position: relative; width: var(--size); height: var(--size); } .burns { position: absolute; inset: 5.4%; pointer-events: none; }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: none; stroke: #fff; stroke-width: .5; } circle { stroke-opacity: .3; } .in { stroke-opacity: .22; } .marks { stroke-opacity: .5; } .cut { stroke-opacity: .24; } .bar { fill: rgb(255 255 255 / .8); stroke: none; } .bar.off { fill: rgb(255 255 255 / .25); }
  .hit { fill: transparent; stroke: none; cursor: pointer; outline: none; }
  /* A name stands outside the ring on its own side, and grows away from it. */
  .at { position: absolute; z-index: 1; display: flex; flex-direction: column; text-align: left; line-height: 1.16; white-space: nowrap; translate: calc(-50% + var(--dx) * (50% + 8px)) calc(-50% + var(--dy) * (50% + 7px)); transition: opacity .25s; } .at::after { content: ''; position: absolute; inset: -10px -8px; }
  .at b { font-size: .96rem; font-stretch: 120%; font-weight: 430; letter-spacing: -.012em; } .at span { width: max-content; max-width: min(96px, 50cqw - var(--size) * .5 * var(--ax) - 12px); font-size: .84rem; font-weight: 500; white-space: normal; text-wrap: balance; } .at.few b { font-size: 1.1rem; }
  .at.few { translate: 0 calc(-50% + var(--dy) * 50%); } .at.few:not(.right) { align-items: flex-end; translate: -100% calc(-50% + var(--dy) * 50%); text-align: right; } .at.end { flex-direction: row; align-items: baseline; gap: 7px; translate: -50% calc(-50% + var(--dy) * (50% + 3px)); } .at.end b { font-size: 1.1rem; } .at.end span { max-width: 170px; } .at.off { opacity: .45; }
  .mid { position: absolute; inset: 29%; display: grid; place-items: center; text-align: center; pointer-events: none; } .in-mid { display: flex; flex-direction: column; align-items: center; animation: swap .35s var(--out); } @keyframes swap { from { opacity: 0; transform: scale(.86); } }
  .mid b { font-size: 2.85rem; font-stretch: 125%; font-weight: 340; letter-spacing: -.02em; line-height: 1; } .mid .wide { font-size: 2rem; } .mid .lift { font-size: 1.5rem; font-weight: 400; white-space: nowrap; } .mid span { margin-top: 3px; max-width: 108px; font-size: .88rem; line-height: 1.15; font-weight: 500; } .mid .goal { opacity: .76; margin-top: 1px; }
  .bare { --size: min(100cqw, 100cqh, 320px); pointer-events: none; }
  /* Without room it is hidden and has no place for the light. Not with display on the ring itself: every time its place is measured that would start its entrance again. */
  @container (max-height: 210px) { .ring:not(.bare) { visibility: hidden; } .ring:not(.bare) .burns { display: none; } } @container (max-height: 150px) { .bare { visibility: hidden; } .bare .burns { display: none; } }
  @media (max-width: 899.98px) { .at .side { display: none; } }
  @media (min-width: 900px) { .at.few b { font-size: 1.35rem; } .at span { max-width: 190px; font-size: .96rem; } .mid b { font-size: 3.6rem; } .mid .wide { font-size: 2.5rem; } .mid .wide { font-size: 2rem; } .mid .lift { font-size: 1.8rem; } }
</style>
