<script lang="ts">
  import { to } from '$lib/app/nav.svelte';
  import { chart, type ChartName } from '$lib/coach/charts';
  import type { Coach } from '$lib/coach/coach';
  import Burn from '$lib/ui/Burn.svelte';
  import { FAMILY_OF, type Family } from '$lib/ui/heat';
  import { ridge, type Ink, type Plot } from '$lib/ui/plot';
  import { swell } from '$lib/ui/swell';
  /** A chart before it is opened: its name over what it looks like today. Worked out once it comes into view. */
  let { coach, name, title, about }: { coach: Coach | null; name: ChartName; title: string; about: string } = $props();
  const INKS: Ink[] = ['cobalt', 'ember', 'jade', 'orchid', 'iris'], heat = $derived<Family>(FAMILY_OF[name] ?? 'silver');
  let seen = $state(false);
  const watch = (node: HTMLElement) => { const eye = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen = true; eye.disconnect(); } }, { rootMargin: '120px' }); eye.observe(node); return () => eye.disconnect(); };
  const c = $derived(seen && coach ? chart(coach, name) : null);
  /** The first unit of it, without words. */
  const plot = $derived.by((): Plot | null => {
    const series = (c?.series ?? []).filter((s) => s.points.length && s.unit === c!.series.find((one) => one.points.length)?.unit).slice(0, name === 'strength' ? 1 : 5); if (!c || !series.length) return null;
    const ys = series.flatMap((s) => s.points.map((p) => p.y)), high = Math.max(...ys, 0), low = Math.min(...ys), inks = series.length > 1 ? INKS.slice(0, series.length) : [heat], inset = [0, 8, 0, -2] as const;
    if (c.kind === 'heatmap') { const top = Math.max(1, high), year = c.x === 'date', by = new Map(series[0].points.map((p) => [p.x, p.y])), last = [...by.keys()].sort().slice(-126);
      return { shape: 'cells', inks: [heat], fill: .58, inset: [6, 2, 6, 8], rows: year ? Array.from({ length: 7 }, (_, d) => Array.from({ length: 18 }, (_, w) => { const y = by.get(last[w * 7 + d] ?? '') ?? 0; return y ? .3 + .7 * y / top : 0; })) : series.map((s) => s.points.filter((_, i) => i % 2 === 0).map((p, i) => { const y = Math.max(p.y, s.points[i * 2 + 1]?.y ?? 0); return y ? .3 + .7 * y / top : 0; })) }; }
    const xs = [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort().slice(c.kind === 'line' ? 0 : -14);
    if (c.kind === 'line') { if (xs.length < 2) return null; const room = high - low || 1; return { shape: 'ridge', inks, inset, weights: series.map((_, i) => i ? 0 : 1), rows: series.map((s) => ridge(s.points.map((p) => ({ x: xs.indexOf(p.x) / (xs.length - 1), y: .24 + .68 * (p.y - low) / room })))) }; }
    const of = (i: number, x: string) => Math.max(0, series[i].points.find((p) => p.x === x)?.y ?? 0), under = (i: number, x: string) => series.slice(0, i).reduce((sum, _, k) => sum + of(k, x), 0), stacked = c.kind === 'stacked', top = Math.max(1e-6, ...xs.map((x) => stacked ? under(series.length, x) : Math.max(...series.map((_, i) => of(i, x)))));
    return { shape: 'bars', inks, inset, fill: Math.min(.66, .1 + xs.length * .1), rows: series.map((_, i) => xs.map((x) => of(i, x) ? (of(i, x) + (stacked ? under(i, x) : 0)) / top * .94 : 0)), lows: stacked ? series.map((_, i) => xs.map((x) => under(i, x) / top * .94)) : undefined };
  });
</script>
<a href={to('progress', 'charts', name)} data-heat={heat} class:none={seen && coach && !plot} {@attach watch}>{#if seen && coach}<span class="burn"><Burn plot={plot ?? { shape: 'ridge', inks: ['silver'], rows: [swell(null)], inset: [0, 8, 0, -2] }} /></span>{/if}<b>{title}</b><span class="small">{seen && coach && !plot ? 'Not enough data yet' : about}</span></a>
<style>
  a { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; gap: 3px; min-height: 176px; padding: 13px 15px; border-radius: var(--r); background: #0c0c0e; text-decoration: none; transition: transform .35s var(--spring); } a::after { content: ''; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px rgb(255 255 255 / .07); } a:active { transform: scale(.965); } @media (hover: hover) { a:hover::after { box-shadow: inset 0 0 0 1px rgb(255 255 255 / .22); } }
  b { font-size: 1.08rem; font-stretch: 110%; font-weight: 500; letter-spacing: -.02em; line-height: 1.15; } .small { font-size: .84rem; line-height: 1.25; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; } .burn { position: absolute; z-index: -1; inset: 48% 0 0; } .none { color: var(--soft); }
</style>
