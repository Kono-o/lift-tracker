<script lang="ts">
  import { weekday, dateShort, span } from '$lib/app/fmt';
  import { lightOf } from '$lib/ui/Glow.svelte';
  /** The coming week as a row of cards, each with its own light: a workout keeps its colour, and a rest day stays green and low. Tap one to open the day. */
  let { week, open }: { week: { date: string; name: string; rest: boolean; minutes: number; /** Which workout of the routine, for its colour. */ hue: number; lifts: { name: string; text: string }[] }[]; open: (date: string) => void } = $props();
  const LIGHTS = ['hot', 'pink', 'gold', 'sea'];
</script>
<div class="week" role="group" aria-label="Next seven days">
  {#each week as day, i (day.date)}<button type="button" class:rest={day.rest} style:background-image={lightOf(`day-${day.rest ? 'rest' : LIGHTS[day.hue % LIGHTS.length]}`)} aria-label={`${dateShort(day.date)}, ${day.name}`} onclick={() => open(day.date)}>
    <span class="name">{day.name}</span><span class="when num">{i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : `${weekday(day.date)} ${Number(day.date.slice(-2))}`}</span>
    <span class="chips">{#each day.lifts.slice(0, 2) as lift}<span class="chip"><b>{lift.name}</b><span class="num">{lift.text}</span></span>{/each}</span>
    <span class="foot num">{day.lifts.length > 2 ? `+${day.lifts.length - 2} more` : ''}<span>{day.minutes ? span(day.minutes) : ''}</span></span></button>{/each}
</div>
<style>
  .week { display: flex; gap: 8px; margin: 0 -10px; padding: 0 10px; overflow-x: auto; scroll-snap-type: x proximity; scroll-padding: 10px; scrollbar-width: none; } .week::-webkit-scrollbar { display: none; }
  button { flex: none; scroll-snap-align: start; display: flex; flex-direction: column; width: 172px; height: 262px; padding: 15px 12px 12px; border-radius: 28px; text-align: left; background: center / 100% 100% no-repeat #000; box-shadow: inset 0 0 0 1px rgb(255 255 255 / .13); transition: transform .3s var(--spring); } button:active { transform: scale(.97); }
  .name { padding: 0 5px; font-size: 1.45rem; font-weight: 580; letter-spacing: -.045em; line-height: 1.08; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; } .when { padding: 0 5px; font-size: 1.2rem; font-weight: 500; letter-spacing: -.03em; line-height: 1.25; color: rgb(255 255 255 / .55); }
  .chips { display: grid; grid-template-columns: minmax(0, 1fr); gap: 5px; width: 100%; margin-top: auto; } .chip { min-width: 0; display: flex; flex-direction: column; padding: 7px 11px 8px; border-radius: 13px; background: rgb(0 0 0 / .42); line-height: 1.25; } .chip b, .chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .chip b { font-size: .93rem; font-weight: 560; } .chip span { font-size: .86rem; opacity: .8; }
  .foot { display: flex; justify-content: space-between; min-height: 20px; margin-top: 7px; padding: 0 5px; font-size: .92rem; font-weight: 600; line-height: 20px; color: #1b0500; } .rest { width: 128px; } .rest .name { color: rgb(255 255 255 / .8); }
  @media (min-width: 900px) { .week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 10px; margin: 0; padding: 0; } button, .rest { width: auto; height: 280px; } } @media (min-width: 900px) and (hover: hover) { button:hover { box-shadow: inset 0 0 0 1px rgb(255 255 255 / .4); } }
  @media (min-width: 900px) and (max-width: 1180px) { .week { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>
