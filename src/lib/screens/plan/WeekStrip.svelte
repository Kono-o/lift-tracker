<script lang="ts">
  import { weekday, dateShort, span } from '$lib/app/fmt';
  import { haptic } from '$lib/haptics';
  import { heat } from '$lib/ui/heat';
  import Glyph from '$lib/ui/Glyph.svelte';
  /** The coming week as pillars: the longer the training, the taller and hotter. Tap a day to see it, tap it again to open it. */
  let { week, open }: { week: { date: string; name: string; rest: boolean; minutes: number }[]; open: (date: string) => void } = $props();
  let index = $state(0);
  const selected = $derived(week[index]), most = $derived(Math.max(30, ...week.map((d) => d.minutes)));
  const share = (day: { rest: boolean; minutes: number }) => day.rest ? 0 : Math.max(.3, day.minutes / most);
  function choose(i: number) { if (i === index) return open(week[i].date); haptic('select'); index = i; }
</script>
<div class="week" role="group" aria-label="Next seven days">
  <div class="days">{#each week as day, i (day.date)}<button type="button" aria-label={`${dateShort(day.date)}, ${day.name}`} aria-pressed={i === index} onclick={() => choose(i)}>
    <span class="bar"><i class:rest={day.rest} style:height={day.rest ? undefined : `${share(day) * 100}%`} style:background={day.rest ? undefined : `linear-gradient(${heat(.34 + share(day) * .48, 'iris')}, ${heat(.22, 'iris')})`}></i></span>
    <strong class="num">{Number(day.date.slice(-2))}</strong><span>{weekday(day.date)}</span></button>{/each}</div>
  <button type="button" class="item" onclick={() => open(selected.date)}><span class="grow"><span class="b">{selected.name}</span><span class="small">{index === 0 ? 'Today' : dateShort(selected.date)}{selected.minutes ? `, about ${span(selected.minutes)}` : ''}</span></span><Glyph name="chevronRight" size={17} /></button>
</div>
<style>
  .days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin-bottom: 8px; }
  .days button { display: flex; flex-direction: column; align-items: center; gap: 2px; color: var(--soft); font-size: .88rem; transition: color .2s, transform .2s var(--out); } .days button:active { transform: scale(.95); }
  .bar { width: 100%; height: 124px; display: flex; align-items: flex-end; margin-bottom: 8px; } i { width: 100%; border-radius: 18px; transition: height .5s var(--out), box-shadow .25s; } .rest { height: 8px; border-radius: 8px; background: var(--control); }
  strong { font-size: 1.22rem; font-weight: 500; line-height: 1.15; } [aria-pressed='true'] { color: #fff; } [aria-pressed='true'] strong { font-weight: 620; } [aria-pressed='true'] i { box-shadow: 0 0 0 2px #000, 0 0 0 4px #fff; }
  .item { border-top: var(--line); } .item .b { font-size: 1.2rem; letter-spacing: -.02em; }
</style>
