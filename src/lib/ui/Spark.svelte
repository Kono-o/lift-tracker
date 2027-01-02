<script lang="ts">
  /** Where a number has been going, in the space of a word. Yellow is where it is now. Purely visual. */
  let { values, width = 62, height = 26 }: { values: number[]; width?: number; height?: number } = $props();
  const list = $derived(values.slice(-14)), low = $derived(Math.min(...list)), room = $derived(Math.max(Math.max(...list) - low, low * .02, 1e-6));
  const points = $derived(list.map((v, i) => [2 + i / Math.max(1, list.length - 1) * (width - 6), height - 4 - (v - low) / room * (height - 8)] as const));
  const d = $derived(points.map(([x, y], i) => { if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`; const [a, b] = points[i - 1], m = (x - a) / 2; return `C${(a + m).toFixed(1)} ${b.toFixed(1)} ${(x - m).toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; }).join(''));
</script>
<svg {width} {height} viewBox={`0 0 ${width} ${height}`} fill="none" aria-hidden="true">{#if list.length > 1}<path {d} stroke="var(--h4, #fff)" stroke-width="1.4" stroke-linecap="round" /><circle cx={points.at(-1)![0]} cy={points.at(-1)![1]} r="2.3" fill="var(--now)" />{/if}</svg>
