<script lang="ts">
  import { tick } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { useDays } from '$lib/app/days.svelte';
  import { dateLong, daysFrom, weekday } from '$lib/app/fmt';
  import { addDays, parseDateStr } from '$lib/dates';
  import Glyph from '$lib/ui/Glyph.svelte';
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
        <span class="w">{weekday(date)}</span><span class="n num">{Number(date.slice(8))}</span></button>
    {/each}
  </div>
  <button type="button" class="cal phone-only" aria-label="Open calendar" onclick={() => open = true}><Glyph name="calendar" size={20} /></button>
</div>
{#if open}<Sheet title="Calendar" onclose={() => open = false}><Month selected={picked} onpick={(date) => { go(date); open = false; }} /></Sheet>{/if}
<style>
  .wrap { display: flex; align-items: center; margin-inline: -20px; }
  .strip { display: flex; flex: 1; min-width: 0; overflow-x: auto; position: relative; padding: 2px 8px; scrollbar-width: none; scroll-snap-type: x proximity; overscroll-behavior-x: contain; mask: linear-gradient(90deg, transparent, #000 20px calc(100% - 20px), transparent); } .strip::-webkit-scrollbar { display: none; }
  .day { position: relative; flex: 0 0 calc(100% / 7); min-width: 46px; max-width: 72px; display: flex; flex-direction: column; align-items: center; gap: 7px; scroll-snap-align: center; }
  .w { font-size: .84rem; color: var(--faint); line-height: 1.2; }
  /* What a day was shows in the circle: lit for training, a ring for a plan, bare for rest. */
  .n { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; font-size: 1.1rem; font-weight: 520; letter-spacing: -.02em; transition: transform .3s var(--out), background-color .25s, color .25s; }
  .done .n { background: radial-gradient(circle at 50% 112%, var(--h5), var(--h4) 26%, var(--h3) 58%, var(--h2)); } .partly .n { background: radial-gradient(circle at 50% 120%, var(--h3), var(--h2) 62%, var(--h1)); }
  .planned .n { box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / .28); } .missed .n, .skipped .n { box-shadow: inset 0 0 0 1px rgb(255 255 255 / .16); color: var(--faint); } .rest .n, .none .n { color: var(--soft); } .active .n { background: var(--h3); }
  .today .w { color: #fff; font-weight: 600; }
  .day[aria-pressed='true'] .n { background: #fff; color: #000; box-shadow: none; } .day[aria-pressed='true'] .w { color: #fff; }
  .day:active .n { transform: scale(.88); }
  .more { justify-content: center; min-width: 74px; font-size: .93rem; color: var(--soft); }
  .cal { flex: none; width: 56px; height: 60px; display: grid; place-items: center; color: var(--soft); } .cal:active { color: #fff; }
  @media (min-width: 900px) { .wrap { margin-inline: -8px; } .day { flex-basis: calc(100% / 17); } }
</style>
