<script lang="ts">
  import { tick } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { useDays } from '$lib/app/days.svelte';
  import { dateLong, daysFrom, weekday } from '$lib/app/fmt';
  import { addDays, parseDateStr } from '$lib/dates';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Mark from '$lib/ui/Mark.svelte';
  import Month from '$lib/ui/Month.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  /** Swipe through the days around now. Anything older is a tap away in the calendar, which opens on any month or year. */
  const app = useApp(), days = useDays();
  let open = $state(false), strip = $state<HTMLElement>();
  const today = $derived(app.REAL_TODAY_STR), picked = $derived(app.selectedDateStr);
  let from = $state('');
  $effect.pre(() => { const usual = addDays(today, -35); if (!from) from = usual; if (picked < from || picked > addDays(from, 49)) from = picked < usual || picked > addDays(today, 14) ? addDays(picked, -35) : usual; });
  const list = $derived(from ? daysFrom(from, 50) : []);
  $effect(() => { void from; const date = picked; void tick().then(() => { const el = strip?.querySelector<HTMLElement>(`[data-date="${date}"]`); if (el && strip) strip.scrollLeft = el.offsetLeft - (strip.clientWidth - el.clientWidth) / 2; }); });
  const go = (date: string) => { const at = parseDateStr(date); if (at) app.selectDate(at); };
</script>
<div class="wrap">
  <div class="strip" bind:this={strip} role="group" aria-label="Days">
    <button type="button" class="day more" onclick={() => go(addDays(from, -1))}>Earlier</button>
    {#each list as date (date)}
      <button type="button" class={`day ${days.state(date)}`} class:today={date === today} data-date={date} aria-pressed={date === picked} aria-label={`${dateLong(date)}. ${days.say(date)}`} onclick={() => go(date)}>
        <span class="w">{weekday(date)}</span><span class="n num">{Number(date.slice(8))}</span><Mark state={days.state(date)} size={11} /></button>
    {/each}
  </div>
  <button type="button" class="cal phone-only" aria-label="Open calendar" onclick={() => open = true}><Glyph name="calendar" size={20} /></button>
</div>
{#if open}<Sheet title="Calendar" onclose={() => open = false}><Month selected={picked} onpick={(date) => { go(date); open = false; }} /></Sheet>{/if}
<style>
  .wrap { display: flex; padding-bottom:0; overflow: hidden; }
  .strip { display: flex; flex: 1; min-width: 0; overflow-x: auto; position: relative; padding: 4px 0; scrollbar-width: none; scroll-snap-type: x proximity; overscroll-behavior-x: contain; }
  .strip::-webkit-scrollbar { display: none; }
  .day { position: relative; flex: 0 0 calc(100% / 7); min-width: 36px; max-width: 64px; height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; border-radius: 22px; scroll-snap-align: center; transition: background-color .2s; }
  .w { font-size: .78rem; color: var(--faint); } .n { font-size: 1.18rem; font-weight: 560; letter-spacing: -.02em; line-height: 1.15; }
  .strip { isolation: isolate; }
  .day.today .w { color: var(--h5); font-weight: 600; }
  .day[aria-pressed='true'] { background:#242429; color:var(--fg); } .day[aria-pressed='true'] .w { color: var(--fg); }
  .day:active { background: rgb(255 255 255 / .08); }
  .more { min-width: 66px; font-size: .84rem; font-weight: 540; color: var(--soft); }
  .cal { flex: none; width: 46px; display: grid; place-items: center; color: var(--soft); background: transparent; z-index: 1; }
  .cal:active { color: var(--h5); }
</style>
