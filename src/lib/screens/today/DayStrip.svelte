<script lang="ts">
  import { tick } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { useDays } from '$lib/app/days.svelte';
  import { dateLong, daysFrom, weekday } from '$lib/app/fmt';
  import { addDays, parseDateStr } from '$lib/dates';
  /** Swipe through the days around now. Anything older is a tap away in the calendar beside the date. */
  const app = useApp(), days = useDays();
  let strip = $state<HTMLElement>();
  const today = $derived(app.REAL_TODAY_STR), picked = $derived(app.selectedDateStr);
  let from = $state('');
  $effect.pre(() => { const usual = addDays(today, -35); if (!from) from = usual; if (picked < from || picked > addDays(from, 49)) from = picked < usual || picked > addDays(today, 14) ? addDays(picked, -35) : usual; });
  const list = $derived(from ? daysFrom(from, 50) : []);
  $effect(() => { void from; const date = picked; void tick().then(() => { const el = strip?.querySelector<HTMLElement>(`[data-date="${date}"]`); if (el && strip) strip.scrollLeft = el.offsetLeft - (strip.clientWidth - el.clientWidth) / 2; }); });
  const go = (date: string) => { const at = parseDateStr(date); if (at) app.selectDate(at); };
</script>
<div class="strip" bind:this={strip} role="group" aria-label="Days">
  <button type="button" class="day more" onclick={() => go(addDays(from, -1))}>Earlier</button>
  {#each list as date (date)}
    <button type="button" class={`day ${days.state(date)}`} class:today={date === today} data-date={date} aria-pressed={date === picked} aria-label={`${dateLong(date)}. ${days.say(date)}`} onclick={() => go(date)}>
      <span class="w">{weekday(date, 'narrow')}</span><span class="n num">{Number(date.slice(8))}</span></button>
  {/each}
</div>
<style>
  .strip { position: relative; z-index: 3; display: flex; flex: none; min-width: 0; margin-top: 6px; overflow-x: auto; padding: 0 12px; scrollbar-width: none; scroll-snap-type: x proximity; overscroll-behavior-x: contain; } .strip::-webkit-scrollbar { display: none; }
  .day { position: relative; flex: 0 0 calc(100% / 7); min-width: 46px; max-width: 66px; display: flex; flex-direction: column; align-items: center; gap: 4px; scroll-snap-align: center; }
  /* What a day was shows in its circle: filled for training, a ring for a plan, bare for rest. */
  .w { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; font-size: .96rem; font-weight: 560; color: rgb(255 255 255 / .74); transition: transform .3s var(--spring), background-color .25s, color .25s; } .n { font-size: .84rem; line-height: 1.2; color: rgb(255 255 255 / .6); }
  .planned .w, .missed .w, .skipped .w, .active .w { box-shadow: inset 0 0 0 1px rgb(255 255 255 / .26); } .done .w { background: rgb(255 255 255 / .2); color: #fff; } .partly .w { background: rgb(255 255 255 / .1); color: #fff; } .missed .w, .skipped .w { color: rgb(255 255 255 / .5); box-shadow: inset 0 0 0 1px rgb(255 255 255 / .14); }
  .today .n { color: #fff; font-weight: 600; }
  .day[aria-pressed='true'] .w { background: #fff; color: #000; box-shadow: none; } .day[aria-pressed='true'] .n { color: #fff; } .day:active .w { transform: scale(.88); }
  .more { justify-content: center; min-width: 74px; font-size: .96rem; color: rgb(255 255 255 / .7); }
  @media (min-width: 900px) { .strip { padding: 0 26px; } .day { flex-basis: calc(100% / 15); max-width: none; } }
</style>
