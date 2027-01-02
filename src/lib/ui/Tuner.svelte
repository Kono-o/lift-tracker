<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useStage } from '$lib/app/stage.svelte';
  import Glow from './Glow.svelte';
  import Stand from './Stand.svelte';
  import type { Family } from './heat';
  /** A weight on a round scale, the way a radio shows a station: the scale turns, the needle stays, and the number stands next to it. */
  let { heat, value, unit, step = 1, decimals = 1, name = '', title = '', text = '', marks = [], children }: { heat: Family; value: number; unit: string; /** From one named line of the scale to the next. */ step?: number; decimals?: number; name?: string; title?: string; text?: string; marks?: { at: number; label: string }[]; children?: Snippet } = $props();
  const stage = useStage(() => ({ heat, look: 'side' as const }));
  /** Around a middle far off the left edge. One named line is this much of a turn. */
  const X = -190, Y = 170, R = 330, TURN = .135, FINE = 10;
  const spot = (r: number, a: number) => `${(X + Math.cos(a) * r).toFixed(1)} ${(Y - Math.sin(a) * r).toFixed(1)}`, turn = (v: number) => (v - value) / step * TURN;
  const lines = $derived.by(() => { const first = Math.ceil((value / step - 3.7) * FINE), last = Math.floor((value / step + 3.7) * FINE); return Array.from({ length: last - first + 1 }, (_, i) => first + i).filter((n) => n >= 0).map((n) => ({ n, v: n * step / FINE, a: turn(n * step / FINE) })); });
  const fade = (a: number) => Math.max(0, 1 - (Math.abs(a) / .5) ** 2.2), names = $derived(lines.filter((l) => l.n % FINE === 0 && Math.abs(l.a) > .045)), near = $derived(marks.filter((m) => Math.abs(turn(m.at)) < .46 && Math.abs(turn(m.at)) > .01));
  /** Lines that are equally faint are one line to draw. */
  const bands = $derived([.12, .28, .44, .6, .76, .92].map((share) => { const own = lines.filter((l) => { const f = fade(l.a); return f > share - .08 && (f <= share + .08 || share > .9); }), draw = (list: typeof lines, from: (n: number) => number, to: number) => list.map((l) => `M${spot(from(l.n), l.a)}L${spot(to, l.a)}`).join(''); return { share, fine: draw(own.filter((l) => l.n % FINE), (n) => n % 5 ? R - 13 : R - 20, R), main: draw(own.filter((l) => !(l.n % FINE)), () => R - 28, R), dots: draw(own, () => R + 17, R + 17) }; }));
  const shown = $derived(value.toLocaleString(undefined, { maximumFractionDigits: decimals }));
</script>
{#snippet body()}<div class="tuner">
  <svg viewBox="0 0 412 340" fill="none" stroke-linecap="round" aria-hidden="true">
    <g class="scale">
    {#each bands as band (band.share)}<g stroke="#fff" opacity={band.share}><path d={band.fine} stroke-width="1" opacity=".62" /><path d={band.main} stroke-width="1.8" /><path d={band.dots} stroke-width="2.2" opacity=".6" /></g>{/each}
    {#each names as l (l.n)}<text x={X + Math.cos(l.a) * (R - 47)} y={Y - Math.sin(l.a) * (R - 47) + 5} opacity={fade(l.a) * .9}>{Math.round(l.v * 100) / 100}</text>{/each}
    {#each near as m (m.label)}{@const a = turn(m.at)}<path d={`M${spot(R + 6, a)}L${spot(R + 30, a)}`} stroke="var(--now)" stroke-width="1.6" /><text class="mark" x={X + Math.cos(a) * (R + 37)} y={Y - Math.sin(a) * (R + 37) + 4}>{m.label}</text>{/each}
    </g>
    <path d={`M${X + R - 74} ${Y}H${X + R + 26}`} class="now" /><path d={`M${X + R + 27} ${Y - 5}v10l7-5z`} class="tip" />
  </svg>
  <div class="read">{#if name}<p class="what">{name}</p>{/if}<p class="pill num">{shown}<span>&nbsp;{unit}</span></p></div>
  {#if title || text || children}<div class="say">{#if title}<h2 class="opens">{title}</h2>{/if}{#if text}<p>{text}</p>{/if}{@render children?.()}</div>{/if}
</div>{/snippet}
{#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{:else}<section class="field"><Glow family={heat} look="side" />{@render body()}</section>{/if}
<style>
  .tuner { position: relative; display: flex; flex-direction: column; padding-bottom: 22px; } svg { width: 100%; max-width: 560px; height: auto; margin-top: -10px; } text { fill: #fff; font-size: 15px; font-weight: 500; text-anchor: middle; } .mark { fill: var(--now); text-anchor: start; font-size: 13.5px; } .now { stroke: var(--now); stroke-width: 2.2; } .tip { fill: var(--now); }
  .read { position: absolute; left: min(44.5%, 250px); right: 14px; top: calc(min(100vw, 560px) * .4126 - 10px); max-width: 320px; } .what { position: absolute; bottom: calc(100% + 42px); left: 16px; font-size: 1.02rem; font-weight: 500; opacity: .8; }
  .pill { position: relative; top: -37px; display: flex; align-items: baseline; justify-content: center; height: 74px; border-radius: 99px; background: rgb(0 0 0 / .46); box-shadow: inset 0 0 0 1px rgb(255 255 255 / .12); font-size: clamp(2.61rem, 12.96vw, 3.33rem); font-stretch: 125%; line-height: 72px; font-weight: 360; letter-spacing: -.012em; white-space: nowrap; } .pill span { font-size: 1.15rem; font-weight: 500; letter-spacing: -.01em; opacity: .8; }
  .say { margin-top: -6px; padding: 0 26px 0 28px; } h2 { font-size: 1.58rem; font-stretch: 125%; font-weight: 430; letter-spacing: -.028em; line-height: 1.05; } .say p { margin-top: 5px; font-size: 1.02rem; font-weight: 500; line-height: 1.3; }
  /* The scale is turned to its place, as by hand. */
  .scale { transform-origin: -190px 170px; animation: tune 1s var(--out) backwards; } @keyframes tune { from { transform: rotate(9deg); } }
  @media (min-width: 900px) { .tuner { flex-direction: row; align-items: center; padding: 0 34px 0 0; } svg { width: 420px; margin: -40px 0 -26px; } .read { left: 190px; top: 133px; width: 300px; } .pill { font-size: 3.33rem; font-stretch: 125%; } .say { margin: -52px 0 0 120px; padding: 0; max-width: 32rem; } h2 { font-size: 2.34rem; font-stretch: 125%; } }
</style>
