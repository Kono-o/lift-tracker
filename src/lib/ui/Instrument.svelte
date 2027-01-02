<script lang="ts" module>
  export type Kind = 'wave' | 'ring' | 'ticks' | 'scatter' | 'arc' | 'line' | 'bars';
</script>
<script lang="ts">
  import { clamp } from './heat';
  /**
   * A small reading, drawn the way a good gauge is: hairlines in white, and one thing in yellow that says where you are.
   * `wave`, `ring` and `arc` take a share, `line`, `ticks`, `bars` and `scatter` take a list of shares from 0 to 1. Purely visual.
   */
  let { kind, share = null, values = [], height = 44 }: { kind: Kind; share?: number | null; values?: (number | null)[]; height?: number } = $props();
  /** Long readings are drawn as wide as they are shown, so their lines keep their weight. */
  let room = $state(140);
  const W = $derived(kind === 'wave' || kind === 'ticks' || kind === 'line' || kind === 'scatter' ? Math.max(60, room) : 140), H = $derived(height), has = $derived(share != null), at = $derived(clamp(share ?? 0));
  const path = (list: [number, number][]) => list.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  /** Two strands winding around the axis until the needle. */
  const strand = (turn: number, tall: number) => path(Array.from({ length: 49 }, (_, i) => { const u = i / 48; return [u * at * W, H / 2 + Math.sin(u * Math.PI * (1.4 + at * W / 52) + turn) * tall * Math.sin(Math.min(1, u * 1.02) * Math.PI) ** .6] as [number, number]; }));
  const R = $derived(H / 2 - 7), polar = (r: number, a: number): [number, number] => [W / 2 + Math.sin(a) * r, H / 2 - Math.cos(a) * r];
  const twist = (turn: number, tall: number) => path(Array.from({ length: 61 }, (_, i) => { const u = i / 60; return polar(R + Math.sin(u * Math.PI * (2 + Math.round(at * 6)) + turn) * tall * Math.sin(u * Math.PI) ** .5, u * at * 2 * Math.PI); }));
  const points = $derived(values.map((v, i) => v == null ? null : [3 + i / Math.max(1, values.length - 1) * (W - 6), H - 6 - clamp(v) * (H - 14)] as [number, number]).filter((p) => p != null));
  const smooth = $derived(points.map(([x, y], i) => { if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`; const [a, b] = points[i - 1], m = (x - a) / 2; return `C${(a + m).toFixed(1)} ${b.toFixed(1)} ${(x - m).toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; }).join(''));
  const tip = $derived(points.at(-1)), uid = $props.id();
</script>
<div bind:clientWidth={room}><svg viewBox={`0 0 ${W} ${H}`} style:width="100%" style:height={`${height}px`} fill="none" stroke-linecap="round" aria-hidden="true">
  {#if kind === 'wave'}<path d={`M0 ${H / 2}H${W}`} class="axis" />{#if has}<path d={strand(Math.PI, H * .16)} class="now thin" /><path d={strand(0, H * .3)} class="now" /><path d={`M${at * W - 4.5} ${H / 2 - 9}h9l-4.5 8z`} class="needle" />{/if}
  {:else if kind === 'ring'}<circle cx={W / 2} cy={H / 2} r={R} class="axis" />{#if has && at > .01}<path d={twist(Math.PI, 2.6)} class="now thin" /><path d={twist(0, 4.6)} class="now" />{/if}
  {:else if kind === 'arc'}{#each Array.from({ length: 41 }) as _, i}{@const a = (i / 40 - .5) * Math.PI}{@const o = [W / 2, H * .9]}{@const r1 = H * .86}{@const on = has && i / 40 <= at}{@const r0 = r1 - (i % 5 ? 5 : 8) - (on ? 2 : 0)}<path d={`M${o[0] + Math.sin(a) * r0} ${o[1] - Math.cos(a) * r0}L${o[0] + Math.sin(a) * r1} ${o[1] - Math.cos(a) * r1}`} class={on ? 'now' : 'axis'} />{/each}{#if has}{@const a = (at - .5) * Math.PI}<path d={`M${W / 2} ${H * .9}L${W / 2 + Math.sin(a) * H * .56} ${H * .9 - Math.cos(a) * H * .56}`} stroke="#fff" stroke-width="1.4" />{/if}
  {:else if kind === 'ticks'}{@const n = Math.round(W / 4.6) | 1}{#each Array.from({ length: n }) as _, i}{@const x = 2 + i / (n - 1) * (W - 4)}{@const d = has ? Math.abs(i / (n - 1) - at) * (n - 1) : 99}{@const h = H * (.3 + .58 * Math.exp(-d * d / 5))}<path d={`M${x} ${(H - h) / 2}v${h}`} class={d < .5 ? 'now' : 'axis'} style:opacity={d < .5 ? 1 : .34 + .66 * Math.exp(-d * d / 9)} />{/each}
  {:else if kind === 'bars'}{@const n = values.length || 1}{@const w = Math.min(10, W / n * .58)}{#each values as v, i}{@const x = (i + .5) / n * W}{@const h = v == null ? 2 : Math.max(w, clamp(v) * (H - 2))}<rect x={x - w / 2} y={H - h} width={w} height={h} rx={Math.min(w, h) / 2} fill={v == null ? 'rgb(255 255 255 / .3)' : i === n - 1 ? 'var(--now)' : 'rgb(255 255 255 / .78)'} />{/each}
  {:else if kind === 'scatter'}<path d={`M0 ${H / 2}H${W}M${W / 2} 0V${H}`} class="axis" />{#each values as v, i}{#if v != null}<circle cx={6 + i / Math.max(1, values.length - 1) * (W - 12)} cy={H - 5 - clamp(v) * (H - 10)} r={1.6 + clamp(v) * 2.8} fill="var(--t-dot)" opacity={.45 + .55 * i / values.length} />{/if}{/each}
  {:else if kind === 'line' && tip}<defs><linearGradient id={uid} x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".3" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient></defs><path d={`${smooth}V${H}H${points[0][0]}Z`} fill={`url(#${uid})`} /><path d={smooth} stroke="#fff" stroke-width="1.5" /><circle cx={tip[0]} cy={tip[1]} r="6" fill="var(--now)" opacity=".2" /><circle cx={tip[0]} cy={tip[1]} r="2.8" fill="var(--now)" />{/if}
</svg></div>
<style>
  div { width: 100%; } svg { overflow: visible; } .axis { stroke: rgb(255 255 255 / .42); stroke-width: 1; vector-effect: non-scaling-stroke; } .now { stroke: var(--now); stroke-width: 1.3; } .thin { stroke-width: 1; opacity: .5; } .needle { fill: var(--now); }
</style>
