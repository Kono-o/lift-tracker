<script lang="ts">
  import { useStage } from '$lib/app/stage.svelte';
  import Burn from './Burn.svelte';
  import Glow from './Glow.svelte';
  import { canBurn } from './plot';
  import Stand from './Stand.svelte';
  import { clamp, heat as tone, type Family } from './heat';
  /** Things that are measured alike, around a middle. How far a petal reaches is how much there is, and the further out, the hotter it burns. Every petal has its name and number on it. */
  type Petal = { name: string; value: string | number; /** 0 to 1. */ share: number; href?: string; say?: string };
  let { petals, heat = 'ember', label, title = '', text = '', middle = '' }: { petals: Petal[]; heat?: Family; label: string; title?: string; text?: string; middle?: string | number } = $props();
  const stage = useStage(() => ({ heat, look: 'dark' as const })), uid = $props.id();
  const able = canBurn(), inner = $derived(middle === '' ? 46 : 66), OUT = 196, step = $derived(2 * Math.PI / petals.length);
  const spot = (r: number, a: number) => `${(200 + Math.sin(a) * r).toFixed(1)} ${(200 - Math.cos(a) * r).toFixed(1)}`;
  /** A slice with an even gap to its neighbours. Its corners are rounded by the line around it, which is as thick as the slice is smaller. */
  const slice = (i: number, to: number) => { const a = i * step, r = Math.max(inner + 12, to) - 7, low = inner + 7, side = (at: number) => Math.min(step * .42, 9.5 / at); return `M${spot(low, a + side(low))}L${spot(r, a + side(r))}A${r} ${r} 0 0 1 ${spot(r, a + step - side(r))}L${spot(low, a + step - side(low))}A${low} ${low} 0 0 0 ${spot(low, a + side(low))}Z`; };
  const reach = (share: number) => inner + 12 + clamp(share) * (OUT - inner - 12);
  /** A label keeps clear of the edge of its petal: on it, or well past it. */
  const place = (share: number) => { const r = share > 0 ? reach(share) : 0; return r > at + 30 ? { r: at, ink: true } : r < at - 30 ? { r: at, ink: false } : r > 158 ? { r: r - 34, ink: true } : { r: r + 30, ink: false }; };
  const word = $derived(petals.length > 10 ? 10.6 : 12), at = $derived(inner + (OUT - inner) * .72);
</script>
{#snippet body()}<div class="flower">
  <div class="bloom">{#if able}<Burn plot={{ shape: 'petals', rows: [petals.map((p) => p.share > 0 ? Math.max(.04, clamp(p.share)) : 0)], inks: [heat], bed: true, inner: inner / OUT, inset: [6, 6, 6, 6] }} />{/if}<svg viewBox="0 0 400 400" role="group" aria-label={label}>
    <defs><radialGradient id={uid} gradientUnits="userSpaceOnUse" cx="200" cy="200" r={OUT}><stop offset={inner / OUT} stop-color={tone(.3, heat)} /><stop offset=".5" stop-color={tone(.48, heat)} /><stop offset=".72" stop-color={tone(.68, heat)} /><stop offset=".9" stop-color={tone(.86, heat)} /><stop offset="1" stop-color={tone(.98, heat)} /></radialGradient></defs>
    {#each petals as p, i (p.name)}{@const a = (i + .5) * step}{@const spotted = place(p.share)}{@const x = 200 + Math.sin(a) * spotted.r}{@const y = 200 - Math.cos(a) * spotted.r}
      <svelte:element this={p.href ? 'a' : 'g'} href={p.href} aria-label={p.say ?? `${p.name}, ${p.value}`} role={p.href ? undefined : 'img'} class="petal">
        <path d={slice(i, OUT)} class="bed" class:clear={able} />{#if p.share > 0 && !able}<path d={slice(i, reach(p.share))} class="lit" fill={`url(#${uid})`} stroke={`url(#${uid})`} />{/if}
        <g class:ink={spotted.ink} aria-hidden="true">{#if p.value !== ''}<text {x} y={y - 2} class="n">{p.value}</text>{/if}<text {x} y={y + (p.value === '' ? 4 : 11)} font-size={word}>{p.name}</text></g>
      </svelte:element>{/each}
    {#if middle !== ''}<text x="200" y="212" class="mid">{middle}</text>{/if}
  </svg></div>
  {#if title || text}<div class="say">{#if title}<h2 class="opens">{title}</h2>{/if}{#if text}<p>{text}</p>{/if}</div>{/if}
</div>{/snippet}
{#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{:else}<section class="field"><Glow family={heat} look="dark" />{@render body()}</section>{/if}
<style>
  .flower { display: flex; flex-direction: column; gap: 10px; padding: 0 10px 20px; } .bloom { position: relative; width: 100%; max-width: 440px; aspect-ratio: 1; margin: 0 auto; } svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  path { stroke-width: 14; stroke-linejoin: round; } .bed { fill: #1d1d21; stroke: #1d1d21; } .bed.clear { fill: transparent !important; stroke: transparent !important; } .petal:focus-visible .clear { stroke: #fff !important; stroke-width: 1.5; } .petal { transition: opacity .2s; outline: none; } a.petal:active { opacity: .7; } a.petal:focus-visible .bed { fill: #4a4a52; stroke: #4a4a52; } @media (hover: hover) { a.petal:hover .bed { fill: #2c2c32; stroke: #2c2c32; } }
  svg { animation: open .6s .25s var(--out) backwards; } @keyframes open { from { opacity: 0; } }
  text { fill: #fff; paint-order: stroke; stroke: rgb(0 0 0 / .6); stroke-width: 3px; stroke-linejoin: round; text-anchor: middle; font-weight: 540; letter-spacing: -.01em; } .n { font-size: 21px; font-weight: 520; letter-spacing: -.04em; } .ink text { fill: #160400; stroke: none; } .mid { font-size: 42px; font-weight: 350; letter-spacing: -.05em; }
  .say { padding: 0 18px; } h2 { font-size: 1.58rem; font-stretch: 125%; font-weight: 430; letter-spacing: -.028em; line-height: 1.05; } p { margin-top: 5px; font-size: 1.02rem; font-weight: 500; line-height: 1.3; }
  @media (min-width: 900px) { .flower { flex-direction: row; align-items: flex-end; padding: 0 34px 30px; } .bloom { order: 2; margin: -34px 40px 0 auto; width: 440px; flex: none; } .say { padding: 0; max-width: 30rem; } h2 { font-size: 2.61rem; font-stretch: 125%; } }
</style>
