<script lang="ts">
  import { addDays, daysBetween } from '$lib/dates';
  import { numberText } from '$lib/intl';
  import { dateShort, round, weekday } from '$lib/app/fmt';
  import { toDisplayLoad, type LoadUnits } from '$lib/units';
  import type { Chart } from '$lib/coach/charts';
  import { untrack } from 'svelte';
  import Burn from './Burn.svelte';
  import { heat as warmth, SERIES, FAMILIES, type Family } from './heat';
  import { canBurn, ridge, type Ink, type Plot } from './plot';
  /** Any chart the coach can draw, burning. One series takes the colours of its subject, higher is hotter; several get fixed colours that also hold up for colour-blind eyes. Where nothing can burn, plain lines and bars say the same. */
  type Data = Pick<Chart, 'title' | 'kind' | 'unit' | 'x' | 'series'> & Partial<Pick<Chart, 'ranges' | 'marks'>>;
  let { chart, units = 'kg', height = 226, title = true, say, tick, family = 'cobalt' }: { chart: Data; units?: LoadUnits; height?: number; title?: boolean; /** How a value is written, when a plain number will not do. */ say?: (value: number) => string; /** The same, short enough for the axis. */ tick?: (value: number) => string; /** What it is about, which picks its colours. */ family?: Family } = $props();
  const id = $props.id(), tone = $derived(FAMILIES[family]);
  let measured = $state(340);
  // Zero while the page around it is not laid out yet.
  const width = $derived(Math.max(120, measured));
  let at = $state<string | null>(null);
  let table = $state(false);
  let hidden = $state<string[]>([]);
  /** A series keeps its colour when others are hidden. */
  const color = (key: string) => inUnit.length < 2 ? `url(#${id}-heat)` : SERIES[Math.max(0, inUnit.findIndex((s) => s.key === key)) % SERIES.length];
  /** A bar with a rounded end, flat where it stands. */
  const column = (x: number, y: number, w: number, h: number, round = true) => { const r = round ? Math.min(w / 2, h) : 0; return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`; };
  const load = (unit: string) => unit === 'kg' && units === 'lb';
  const conv = (y: number, unit: string) => load(unit) ? toDisplayLoad(y, 'lb') : y;
  const unitOf = (unit: string) => load(unit) ? 'lb' : unit;
  /** Sets, kilos and minutes do not share a scale, so only the first unit is drawn and the rest are a tap away. */
  const all = $derived(chart.series.filter((s) => s.points.length));
  const groups = $derived([...new Set(all.map((s) => s.unit))]);
  let group = $state('');
  const unit = $derived(groups.includes(group) ? group : groups[0] ?? chart.unit);
  const inUnit = $derived(all.filter((s) => s.unit === unit));
  const lines = $derived(inUnit.filter((s) => !hidden.includes(s.key)).map((s) => ({ ...s, points: s.points.map((p) => ({ x: p.x, y: conv(p.y, s.unit) })), band: s.band?.map((b) => ({ x: b.x, low: conv(b.low, s.unit), high: conv(b.high, s.unit) })) ?? null })));
  const ranges = $derived(unit === groups[0] ? (chart.ranges ?? []).map((r) => ({ ...r, low: conv(r.low, unit), high: conv(r.high, unit) })) : []);
  const whole = $derived(ranges.filter((r) => r.x == null && r.high > r.low - 1e-9 && (r.high || r.low)));
  const xs = $derived([...new Set(lines.flatMap((s) => [...s.points.map((p) => p.x), ...(s.band ?? []).map((b) => b.x)]))].sort((a, b) => chart.x === 'date' ? a.localeCompare(b) : 0));
  const dated = $derived(chart.x === 'date' && xs.length > 0 && xs.every((x) => x.length === 10));
  const stackSum = (x: string) => lines.reduce((sum, s) => sum + (s.points.find((p) => p.x === x)?.y ?? 0), 0);
  const domain = $derived.by(() => {
    const ys = chart.kind === 'stacked' ? xs.map(stackSum) : [...lines.flatMap((s) => [...s.points.map((p) => p.y), ...(s.band ?? []).flatMap((b) => [b.low, b.high])]), ...ranges.filter((r) => r.x == null || xs.includes(r.x)).flatMap((r) => [r.low, r.high])];
    let low = Math.min(...ys), high = Math.max(...ys);
    if (!ys.length) return [0, 1];
    if (chart.kind !== 'line') low = Math.min(0, low);
    if (high === low) { high += 1; if (chart.kind === 'line') low -= 1; }
    // An even top puts a whole number on the middle line.
    if (chart.kind !== 'line' && low === 0 && Number.isInteger(high) && high > 4) high += high % 2;
    // A ridge needs ground to stand on.
    const room = chart.kind === 'line' ? high - low : 0;
    return [low - room * .34, high + room * .08];
  });
  const L = 2, R = 4, T = 20, B = 27;
  const Y = $derived((y: number) => T + (1 - (y - domain[0]) / (domain[1] - domain[0])) * (height - T - B));
  const band = $derived((width - L - R) / Math.max(1, xs.length));
  const X = $derived((x: string) => {
    if (chart.kind === 'line' && dated) { const total = daysBetween(xs[0], xs[xs.length - 1]) || 1; return L + (xs.length === 1 ? .5 : daysBetween(xs[0], x) / total) * (width - L - R); }
    return L + (xs.indexOf(x) + .5) * band;
  });
  const path = (points: { x: string; y: number }[]) => points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('');
  /** The same points joined by curves that never rise above or dip below them. */
  const curve = (points: { x: string; y: number }[]) => points.map((p, i) => { const x = X(p.x), y = Y(p.y); if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`; const a = X(points[i - 1].x), m = (x - a) * .45; return `C${(a + m).toFixed(1)} ${Y(points[i - 1].y).toFixed(1)} ${(x - m).toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; }).join('');
  /** The fine ruler under every chart. */
  const rule = $derived.by(() => { const n = Math.max(1, Math.floor((width - L - R) / 7)); return Array.from({ length: n + 1 }, (_, i) => `M${(L + i * (width - L - R) / n).toFixed(1)} ${height - B + 1}v${i % 5 ? 4 : 7}`).join(''); });
  const INKS: Ink[] = ['cobalt', 'ember', 'jade', 'orchid', 'iris'];
  const inkOf = (key: string): Ink => inUnit.length < 2 ? family : INKS[Math.max(0, inUnit.findIndex((s) => s.key === key)) % INKS.length];
  const able = untrack(() => canBurn()), share = (y: number) => (y - domain[0]) / (domain[1] - domain[0]);
  const plot = $derived.by((): Plot | null => {
    if (!able || !xs.length || !lines.length || lines.length > 5 || (chart.kind !== 'line' && domain[0] < 0)) return null;
    const look = { inks: lines.map((s) => inkOf(s.key)), inset: [L, T, R, B] as const };
    if (chart.kind === 'line') return { ...look, shape: 'ridge', weights: lines.map((_, i) => i ? 0 : 1), rows: lines.map((s) => ridge(s.points.map((p) => ({ x: (X(p.x) - L) / (width - L - R), y: share(p.y) })))) };
    const of = (s: typeof lines[number], x: string) => s.points.find((p) => p.x === x)?.y ?? 0, under = (i: number, x: string) => lines.slice(0, i).reduce((sum, l) => sum + of(l, x), 0), stacked = chart.kind === 'stacked';
    return { ...look, shape: 'bars', bed: xs.length < 20, fill: Math.min(.68, 26 / band), lit: chosen ? xs.indexOf(chosen) : -1, rows: lines.map((s, i) => xs.map((x) => of(s, x) ? share(of(s, x) + (stacked ? under(i, x) : 0)) : 0)), lows: stacked ? lines.map((_, i) => xs.map((x) => share(under(i, x)))) : undefined };
  });
  const name = (x: string) => x.length === 10 && /^\d{4}-/.test(x) ? dateShort(x) : x;
  const text = (y: number) => say ? say(y) : `${numberText(round(y, Math.abs(y) < 10 ? 2 : 1))} ${unitOf(unit)}`;
  const chosen = $derived(at != null && xs.includes(at) ? at : null);
  const shownAt = $derived(chosen ?? xs.filter((v) => lines.some((s) => s.points.some((p) => p.x === v))).at(-1));
  const value = (s: typeof lines[number], x = shownAt) => s.points.find((q) => q.x === x);
  const readout = $derived.by(() => {
    const x = shownAt;
    if (!x) return '';
    const parts = lines.flatMap((s) => { const p = s.points.find((q) => q.x === x); return p && (chart.kind !== 'stacked' || p.y) ? [`${lines.length > 1 ? s.label + ' ' : ''}${text(p.y)}`] : []; });
    const mark = chart.marks?.find((m) => m.x === x);
    return `${name(x)}: ${parts.join(', ') || 'nothing'}${mark ? `, ${mark.label}` : ''}`;
  });
  function point(e: PointerEvent) {
    const left = (e.currentTarget as SVGElement).getBoundingClientRect().left, px = e.clientX - left;
    at = xs.reduce((best, x) => Math.abs(X(x) - px) < Math.abs(X(best) - px) ? x : best, xs[0]);
  }
  function step(e: KeyboardEvent) {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    at = xs[Math.max(0, Math.min(xs.length - 1, (chosen ? xs.indexOf(chosen) : xs.length - 1) + by))];
  }
  /** A year of squares, or weekdays against hours. */
  const heat = $derived.by(() => {
    if (chart.kind !== 'heatmap') return null;
    const top = Math.max(1, ...all.flatMap((s) => s.points.map((p) => p.y)));
    if (chart.x === 'category') return { rows: all.map((s) => ({ label: s.label.slice(0, 3), cells: s.points.map((p) => ({ x: `${s.label} ${p.x}`, y: p.y, size: Math.sqrt(p.y / top) })) })), top };
    const by = new Map(all[0]?.points.map((p) => [p.x, p.y])), last = [...by.keys()].sort().at(-1);
    if (!last) return null;
    const end = addDays(last, 6 - new Date(last + 'T12:00').getDay()), weeks = 53;
    return { top, rows: Array.from({ length: 7 }, (_, d) => ({ label: d % 2 ? weekday(addDays(end, d - 6)).slice(0, 3) : '', cells: Array.from({ length: weeks }, (_, w) => { const x = addDays(end, (w - weeks + 1) * 7 + d - 6), y = by.get(x) ?? 0; return { x, y, size: Math.sqrt(y / top) }; }) })) };
  });
  let heatAt = $state('');
  /** A year is wider than a phone, and today is at its right end. */
  const toEnd = (el: HTMLElement) => { requestAnimationFrame(() => { el.scrollLeft = el.scrollWidth; }); };
</script>

<figure class="stack tight" data-heat={family}>
  {#if title}<figcaption>{chart.title}</figcaption>{/if}
  {#if !all.length}<p class="small">Not enough data yet.</p>
  {:else if heat}
    <p class="small num" role="status">{heatAt || `Up to ${heat.top} ${chart.unit} in one dot. Tap one.`}</p>
    <div class="year"><div class="sides" aria-hidden="true">{#each heat.rows as row}<span>{row.label}</span>{/each}</div>
      <div class="scroll-x" {@attach chart.x === 'date' ? toEnd : undefined}><div class="cells" style:width={`${heat.rows[0].cells.length * (chart.x === 'date' ? 14 : 20)}px`} style:height={`${heat.rows.length * (chart.x === 'date' ? 14 : 22)}px`}>
        {#if able}<Burn plot={{ shape: 'cells', rows: heat.rows.map((row) => row.cells.map((cell) => cell.y ? .2 + cell.size * .8 : 0)), inks: [family], fill: .56 }} />{/if}
        {#each heat.rows as row}<div>{#each row.cells as cell (cell.x)}<button type="button" tabindex="-1" class:lit={heatAt.startsWith(`${name(cell.x)}:`)} aria-label={`${name(cell.x)}: ${cell.y} ${chart.unit}`} onclick={() => heatAt = `${name(cell.x)}: ${cell.y} ${chart.unit}`}><i style:background={cell.y && !able ? warmth(.2 + cell.size * .68, family) : null} class:hide={able && cell.y > 0}></i></button>{/each}</div>{/each}</div></div></div>
  {:else}
    {#if lines.length === 1 && shownAt && value(lines[0])}{@const mark = chart.marks?.find((m) => m.x === shownAt)}<p class="read num" role="status"><b>{text(value(lines[0])!.y)}</b><span>{name(shownAt)}{mark ? `, ${mark.label}` : ''}</span></p>
    {:else}<p class="sr" role="status">{readout}</p>{/if}
    {#if inUnit.length > 1}<div class="chips small keys">{#if shownAt}<span class="when num">{name(shownAt)}</span>{/if}{#each inUnit as s (s.key)}<button type="button" class="legend" aria-pressed={!hidden.includes(s.key)} class:off={hidden.includes(s.key)} onclick={() => hidden = hidden.includes(s.key) ? hidden.filter((k) => k !== s.key) : hidden.length < inUnit.length - 1 ? [...hidden, s.key] : hidden}>
      <svg width="12" height="12" aria-hidden="true"><rect x="1" y={chart.kind === 'line' ? 4.5 : 1} width="10" height={chart.kind === 'line' ? 3 : 10} rx={chart.kind === 'line' ? 1.5 : 3} fill={color(s.key)} /></svg>{s.label}{#if lines.length > 1}{@const p = value(lines.find((l) => l.key === s.key) ?? lines[0])}{#if p && !hidden.includes(s.key)}<b class="num">{text(p.y)}</b>{/if}{/if}</button>{/each}</div>{/if}
    <div class="plot" bind:clientWidth={measured} style:height={`${height}px`}>{#if plot}<Burn {plot} />{/if}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <svg {width} {height} role="img" aria-label={`${chart.title}. ${readout}`} tabindex="0" onpointerdown={point} onpointermove={point} onkeydown={step} style="touch-action:pan-y">
        <defs>
          <linearGradient id="{id}-heat" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={height - B} y2={T}><stop offset="0" stop-color={tone[2]} /><stop offset=".5" stop-color={tone[3]} /><stop offset="1" stop-color={tone[5]} /></linearGradient>
          <linearGradient id="{id}-wash" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={T} y2={height - B}><stop offset="0" stop-color={tone[3]} stop-opacity=".42" /><stop offset=".55" stop-color={tone[2]} stop-opacity=".18" /><stop offset="1" stop-color={tone[1]} stop-opacity="0" /></linearGradient>
          <linearGradient id="{id}-pill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color={tone[5]} /><stop offset=".3" stop-color={tone[4]} /><stop offset=".7" stop-color={tone[3]} stop-opacity=".72" /><stop offset="1" stop-color={tone[2]} stop-opacity=".25" /></linearGradient>
          <pattern id="{id}-dots" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="2.5" cy="2.5" r="1" fill="#fff" /></pattern>
        </defs>
        {#each whole as r}<rect x={L} y={Y(r.high)} width={width - L - R} height={Math.max(1, Y(r.low) - Y(r.high))} fill={r.high > r.low ? `url(#${id}-dots)` : '#fff'} opacity={r.high > r.low ? .2 : .5} />{/each}
        {#each [domain[1], (domain[0] + domain[1]) / 2, ...chart.kind === 'line' ? [] : [domain[0]]] as y}<line x1={L} x2={width - R} y1={Y(y)} y2={Y(y)} stroke="#fff" stroke-width="1" opacity=".1" /><text x={L} y={Y(y) - 5}>{tick || say ? (tick ?? say)!(y) : Math.abs(y) >= 10000 ? `${Math.round(y / 1000)}k` : round(y, Math.abs(domain[1] - domain[0]) < 5 ? 1 : 0)}</text>{/each}
        {#if chart.kind === 'line'}
          {#each lines as s (s.key)}
            {#if s.band?.length}<path d={`${path(s.band.map((b) => ({ x: b.x, y: b.high })))}${path([...s.band].reverse().map((b) => ({ x: b.x, y: b.low }))).replace('M', 'L')}Z`} fill={`url(#${id}-dots)`} opacity=".34" />{/if}
            {#if !plot && inUnit.length < 2 && s.points.length > 1}<path d={`${curve(s.points)}L${X(s.points[s.points.length - 1].x)} ${height - B}L${X(s.points[0].x)} ${height - B}Z`} fill={`url(#${id}-wash)`} />{/if}
            {#if !plot}<path d={curve(s.points)} fill="none" stroke={color(s.key)} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" class="line" pathLength="1" />{/if}
            {#each s.points.filter((p) => p.x === (chosen ?? s.points[s.points.length - 1].x)) as p}<circle cx={X(p.x)} cy={Y(p.y)} r="5.5" fill="#000" /><circle cx={X(p.x)} cy={Y(p.y)} r="3.6" fill="var(--now)" />{/each}
          {/each}
        {:else if !plot}
          {#each xs as x (x)}
            {@const w = Math.max(1, Math.min(20, band * .62))}
            {#if chart.kind === 'stacked'}
              {#each lines as s, i (s.key)}{@const y = s.points.find((p) => p.x === x)?.y ?? 0}{@const under = lines.slice(0, i).reduce((sum, l) => sum + (l.points.find((p) => p.x === x)?.y ?? 0), 0)}
                {#if y}<path d={column(X(x) - w / 2, Y(under + y), w, Math.max(.5, Y(under) - Y(under + y) - (under ? 2 : 0)), !lines.slice(i + 1).some((l) => l.points.some((p) => p.x === x && p.y)))} fill={color(s.key)} opacity={chosen && chosen !== x ? .45 : 1} />{/if}{/each}
            {:else}
              {#each lines as s, i (s.key)}{@const y = s.points.find((p) => p.x === x)?.y}{@const one = w / lines.length}
                {#if y != null}<path d={column(X(x) - w / 2 + i * one, Math.min(Y(0), Y(y)), Math.max(1, one - (lines.length > 1 ? 2 : 0)), Math.max(1, Math.abs(Y(0) - Y(y))), y >= 0)} fill={inUnit.length < 2 ? `url(#${id}-pill)` : color(s.key)} opacity={(chosen ?? xs.at(-1)) === x ? 1 : .66} />{/if}{/each}
              {#each ranges.filter((r) => r.x === x) as r}<rect x={X(x) - w / 2 - 2} y={Y(r.high)} width={w + 4} height={Math.max(1, Y(r.low) - Y(r.high))} fill="none" stroke="var(--fg)" stroke-opacity=".6" stroke-dasharray="2 2" />{/each}
            {/if}
          {/each}
        {/if}
        {#if plot && chart.kind !== 'line'}{#each ranges.filter((r) => r.x && xs.includes(r.x)) as r}{@const w = Math.max(6, Math.min(30, band * .74))}<path d={`M${X(r.x!) - w / 2} ${Y(r.high)}h${w}M${X(r.x!) - w / 2} ${Y(r.low)}h${w}`} stroke="#fff" stroke-width="1.5" />{/each}{/if}
        {#each (chart.marks ?? []).filter((m) => dated && xs.length > 1 && m.x >= xs[0] && m.x <= xs[xs.length - 1] && (chart.kind === 'line' || xs.includes(m.x))) as m}<path d={`M${X(m.x) - 4} 2h8l-4 7z`} fill="#fff"><title>{m.label}</title></path>{/each}
        {#if chosen}<line x1={X(chosen)} x2={X(chosen)} y1={T} y2={height - B + 7} stroke="var(--now)" stroke-width="1" opacity=".8" /><path d={`M${X(chosen) - 4.5} ${height - B + 8}h9l-4.5-7z`} fill="var(--now)" />{/if}
        <path d={rule} stroke="#fff" stroke-width="1" opacity=".3" />
        {#if xs.length}<text x={L} y={height - 3}>{name(xs[0])}</text>{#if xs.length > 1}<text x={width - R} y={height - 3} text-anchor="end">{name(xs[xs.length - 1])}</text>{/if}{/if}
      </svg>
    </div>
    {#if groups.length > 1}<div class="chips">{#each groups as u}<button type="button" class="btn" aria-pressed={unit === u} onclick={() => group = u}>{all.find((s) => s.unit === u)!.label}</button>{/each}</div>{/if}
    {#if ranges[0]?.label}<p class="small">{ranges[0].x ? plot ? 'White lines' : 'Dashed boxes' : 'Shaded area or line'}: {ranges[0].label.toLowerCase()}.</p>{/if}
    <button type="button" class="link small" style="align-self:flex-start" aria-expanded={table} onclick={() => table = !table}>{table ? 'Hide numbers' : 'Show numbers'}</button>
    {#if table}<div class="numbers"><table class="small num"><thead><tr><th></th>{#each lines as s}<th>{s.label}</th>{/each}</tr></thead><tbody>{#each [...xs].reverse() as x}<tr><td>{name(x)}</td>{#each lines as s}{@const p = s.points.find((q) => q.x === x)}<td>{p ? text(p.y) : '–'}</td>{/each}</tr>{/each}</tbody></table></div>{/if}
  {/if}
</figure>

<style>
  figure { min-width: 0; } figcaption { font-weight: 600; } .plot { position: relative; } .plot svg { position: relative; display: block; }
  svg { overflow: visible; }
  svg[tabindex] { border-radius: 8px; }
  text { font: 500 11.5px var(--sans); fill: #fff; opacity: .6; }
  .plot :global(canvas) { left: 0; } text { paint-order: stroke; stroke: rgb(0 0 0 / .55); stroke-width: 3px; stroke-linejoin: round; }
  .read { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 10px; } .read b { font-size: 2.05rem; font-stretch: 125%; font-weight: 360; letter-spacing: -.03em; line-height: 1.05; } .read span, .when { color: var(--soft); font-size: .95rem; }
  .keys { align-items: center; gap: 0 14px; } .legend b { font-size: 1.12rem; font-stretch: 118%; font-weight: 400; letter-spacing: -.02em; } .legend { padding-right: 0 !important; color: #fff; }
  .line { stroke-dasharray: 1; animation: draw 1.1s var(--out); } @keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
  .legend { position: relative; display: inline-flex; align-items: center; gap: 7px; min-height: 32px; padding-right: 10px; } .legend::after { content: ''; position: absolute; inset: -4px 0; }
  .year { display: flex; } .sides { flex: none; display: grid; grid-auto-rows: 1fr; width: 34px; font-size: .74rem; color: var(--soft); } .sides span { display: flex; align-items: center; } .year .scroll-x { flex: 1; padding-bottom: 2px; }
  .cells { position: relative; display: grid; grid-auto-rows: 1fr; } .cells > div { position: relative; display: flex; } .cells button { flex: 1; min-width: 0; display: grid; place-items: center; border-radius: 50%; } .cells i { width: 3px; height: 3px; border-radius: 50%; background: rgb(255 255 255 / .2); } .cells i[style*='background'] { width: 9px; height: 9px; } .cells .hide { opacity: 0; } .cells .lit { box-shadow: inset 0 0 0 1.5px var(--now); }
  .numbers { max-height: 280px; overflow: auto; border-radius: 14px; background: var(--well); }
  .numbers :is(td, th) { padding: 5px 14px; }
  .numbers th { position: sticky; top: 0; background: var(--well); }
</style>
