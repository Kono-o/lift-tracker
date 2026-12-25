<script lang="ts">
  /** One series over time. Drag or use arrow keys to read a point; the table view has every value. */
  type Point = { label: string; value: number; detail?: string };
  let { points, kind = 'line', name, format }: {
    points: Point[]; kind?: 'line' | 'bar'; name: string; format: (value: number) => string;
  } = $props();
  let width = $state(320);
  let picked = $state<number | null>(null);
  const height = 132, top = 12, bottom = 20;
  const active = $derived(picked != null && picked < points.length ? picked : points.length - 1);
  const values = $derived(points.map((p) => p.value));
  const max = $derived(Math.max(...values, 0) || 1);
  // Bars start at zero. A line may not, or progress on a heavy lift looks flat.
  const min = $derived(kind === 'bar' ? 0 : Math.max(0, Math.min(...values) - (max - Math.min(...values) || max * .1) * .25));
  const slot = $derived(width / Math.max(1, points.length));
  const x = (i: number) => kind === 'bar' ? slot * (i + .5) : points.length < 2 ? width / 2 : 8 + i * (width - 16) / (points.length - 1);
  const y = (value: number) => top + (1 - (value - min) / (max - min || 1)) * (height - top - bottom);
  const line = $derived(points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(''));
  const barWidth = $derived(Math.max(2, Math.min(28, slot - 3)));
  function pick(e: PointerEvent) {
    const left = (e.currentTarget as SVGElement).getBoundingClientRect().left;
    let best = 0;
    points.forEach((_, i) => { if (Math.abs(x(i) - (e.clientX - left)) < Math.abs(x(best) - (e.clientX - left))) best = i; });
    picked = best;
  }
  function key(e: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    picked = Math.max(0, Math.min(points.length - 1, active + move));
  }
</script>

{#if points.length}
  <figure>
    <figcaption><span>{name}</span>
      <span class="read" aria-live="polite"><b>{format(points[active].value)}</b> {points[active].label}{points[active].detail ? ` · ${points[active].detail}` : ''}</span>
    </figcaption>
    <div bind:clientWidth={width}>
      <svg {width} {height} role="slider" tabindex="0" aria-label={name} aria-valuemin={0} aria-valuemax={points.length - 1} aria-valuenow={active}
        aria-valuetext={`${points[active].label}: ${format(points[active].value)}`} onpointerdown={pick} onpointermove={pick} onpointerleave={() => picked = null} onkeydown={key}>
        <line class="axis" x1="0" x2={width} y1={height - bottom} y2={height - bottom} />
        {#if kind === 'bar'}
          {#each points as point, i}
            {@const h = Math.max(point.value > 0 ? 3 : 1, height - bottom - y(point.value))}
            <rect x={x(i) - barWidth / 2} y={height - bottom - h} width={barWidth} height={h} rx={point.value > 0 ? 3 : 0} class:on={i === active} class:none={!point.value} />
          {/each}
        {:else}
          <line class="cross" x1={x(active)} x2={x(active)} y1={top - 6} y2={height - bottom} />
          <path d={line} />
          <circle cx={x(active)} cy={y(points[active].value)} r="5" />
        {/if}
        <text x="0" y={height - 4}>{points[0].label}</text>
        {#if points.length > 1}<text x={width} y={height - 4} text-anchor="end">{points[points.length - 1].label}</text>{/if}
      </svg>
    </div>
  </figure>
{/if}

<style>
  figure{min-width:0}
  figcaption{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 12px;font-size:13px;color:var(--app-fg-secondary)}
  .read{font-variant-numeric:tabular-nums}b{color:var(--app-fg-primary);font-weight:600}
  svg{display:block;touch-action:pan-y;cursor:crosshair;border-radius:4px}
  .axis{stroke:var(--app-outline-strong)}.cross{stroke:var(--app-outline-strong);stroke-dasharray:2 3}
  path{fill:none;stroke:var(--app-accent);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
  circle{fill:var(--app-accent);stroke:var(--app-surface-1);stroke-width:2}
  rect{fill:var(--app-accent);opacity:.55}rect.on{opacity:1}rect.none{fill:var(--app-outline-strong);opacity:1}
  text{fill:var(--app-fg-muted);font-size:11px}
</style>
