<script lang="ts">
  import { useStage } from '$lib/app/stage.svelte';
  import Face from '$lib/ui/Face.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Stand from '$lib/ui/Stand.svelte';
  /** One lift on its way up, drawn across the whole field: its curve, how far it came, and which one it is. */
  let { values, value, title, text, stats = [] }: { /** Oldest first. */ values: number[]; value: string; title: string; text: string; stats?: { value: string | number; label: string }[] } = $props();
  const stage = useStage(() => ({ heat: 'cobalt' as const })), W = 420, H = 150, uid = $props.id();
  const low = $derived(Math.min(...values)), room = $derived(Math.max(1e-6, Math.max(...values) - low));
  const points = $derived(values.map((v, i) => [i / Math.max(1, values.length - 1) * (W - 46), H - 14 - (v - low) / room * (H - 34)] as const));
  const d = $derived(points.map(([x, y], i) => { if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`; const [a, b] = points[i - 1], m = (x - a) / 2; return `C${(a + m).toFixed(1)} ${b.toFixed(1)} ${(x - m).toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; }).join('')), tip = $derived(points.at(-1)!);
</script>
{#snippet body()}<div class="climb">
  <svg viewBox={`0 0 ${W} ${H}`} fill="none" stroke-linecap="round" aria-hidden="true"><defs><linearGradient id={uid} x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".34" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient></defs>
    <g class="draw"><path d={`${d}V${H}H0Z`} fill={`url(#${uid})`} /><path {d} stroke="#fff" stroke-width="2" /></g>
    <g class="tip"><path d={`M${tip[0]} ${tip[1]}V${H}`} stroke="var(--now)" stroke-width="1" opacity=".7" /><circle cx={tip[0]} cy={tip[1]} r="10" fill="var(--now)" opacity=".22" /><circle cx={tip[0]} cy={tip[1]} r="4.4" fill="var(--now)" /></g></svg>
  <Face name={value} figure {stats} notes={[title, text]} />
</div>{/snippet}
{#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{:else}<section class="field"><Glow family="cobalt" />{@render body()}</section>{/if}
<style>
  .climb { flex: 1; display: flex; flex-direction: column; } .climb > :global(.face) { min-height: 0; padding-top: 18px; } .climb :global(.stats) { top: auto; bottom: 24px; } svg { width: 100%; height: auto; margin-top: 10px; }
  @media (max-width: 379px) { .climb :global(.stats) { display: none; } }
  .draw { animation: sweep .95s var(--out) backwards; } @keyframes sweep { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } } .tip { transform-box: fill-box; transform-origin: 50% 0; animation: land .45s .6s var(--spring) backwards; } @keyframes land { from { transform: scale(0); opacity: 0; } }
  @media (min-width: 900px) { .climb { min-height: 260px; } svg { position: absolute; right: 270px; top: 34px; width: 46%; } .climb > :global(.face) { justify-content: flex-end; } }
</style>
