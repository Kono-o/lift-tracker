<script lang="ts">
  import { weekday, dateShort, span } from '$lib/app/fmt';
  /** The coming week, a line a day. Tap one to open it. */
  let { week, open }: { week: { date: string; name: string; rest: boolean; minutes: number }[]; open: (date: string) => void } = $props();
</script>
<div class="week" role="group" aria-label="Next seven days">
  {#each week as day, i (day.date)}<button type="button" class:rest={day.rest} aria-label={`${dateShort(day.date)}, ${day.name}`} onclick={() => open(day.date)}>
    <span class="when num">{i === 0 ? 'Today' : `${weekday(day.date)} ${Number(day.date.slice(-2))}`}</span><span class="b">{day.name}</span><span class="long num">{day.minutes ? span(day.minutes) : ''}</span></button>{/each}
</div>
<style>
  .week { padding: 6px var(--side) 0; } button { position: relative; display: flex; align-items: center; gap: 16px; width: 100%; min-height: 50px; text-align: left; transition: opacity .2s; } button + button { border-top: var(--line); } button:active { opacity: .5; } .b { flex: 1; min-width: 0; font-size: 1.07rem; } .when { width: 56px; } .when, .long { color: var(--soft); } .rest .b, .rest .when { color: rgb(255 255 255 / .5); font-weight: 450; }
  @media (hover: hover) { button:hover .b { color: #fff; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 5px; } }
</style>
