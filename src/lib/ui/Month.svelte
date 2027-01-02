<script lang="ts">
  import Glyph from '$lib/ui/Glyph.svelte';
  import { useDays, STATE_NAMES, type DayState } from '$lib/app/days.svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { dateText } from '$lib/intl';
  import { dateLong, weekday } from '$lib/app/fmt';
  import { addDays, parseDateStr, toDateStr } from '$lib/dates';
  import { training } from '$lib/training/store.svelte';
  import Mark from './Mark.svelte';
  /** A month at a glance, any month. Year and month can be picked directly, so old history is two taps away. */
  let { selected, onpick, legend = true }: { selected: string; onpick: (date: string) => void; legend?: boolean } = $props();
  const app = useApp(), days = useDays();
  // svelte-ignore state_referenced_locally
  let month = $state(selected.slice(0, 7));
  $effect(() => { month = selected.slice(0, 7); });
  const today = $derived(app.REAL_TODAY_STR);
  const thisYear = $derived(Number(today.slice(0, 4)));
  // Far enough back to fill in what came before the app, too.
  const firstYear = $derived(Math.min(thisYear - 10, Number((training.logs[0]?.workout_date ?? today).slice(0, 4)), Number(month.slice(0, 4))));
  const start = $derived(app.preferences.week_starts_on ?? 0);
  const cells = $derived.by(() => {
    const first = `${month}-01`, lead = (parseDateStr(first)!.getDay() - start + 7) % 7, from = addDays(first, -lead);
    const last = toDateStr(new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0)), rows = Math.ceil((lead + Number(last.slice(8))) / 7);
    return Array.from({ length: rows * 7 }, (_, i) => addDays(from, i));
  });
  const count = $derived(cells.filter((d) => d.startsWith(month) && ['done', 'partly'].includes(days.state(d))).length);
  const move = (by: number) => { const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1); month = toDateStr(d).slice(0, 7); };
  const NAMES = Array.from({ length: 12 }, (_, i) => dateText(new Date(2000, i, 1), { month: 'long' }));
  const KEY: DayState[] = ['done', 'partly', 'planned', 'missed', 'skipped', 'rest'];
</script>

<div class="stack" data-heat="ember">
  <div class="row">
    <button type="button" class="btn icon box" aria-label="Previous month" onclick={() => move(-1)}><Glyph name="chevronLeft" size={18} /></button>
    <select aria-label="Month" value={month.slice(5)} onchange={(e) => month = month.slice(0, 5) + e.currentTarget.value}>{#each NAMES as name, i}<option value={String(i + 1).padStart(2, '0')}>{name}</option>{/each}</select>
    <select aria-label="Year" style="width:auto;min-width:92px" value={month.slice(0, 4)} onchange={(e) => month = e.currentTarget.value + month.slice(4)}>{#each Array.from({ length: thisYear + 2 - firstYear }, (_, i) => String(thisYear + 1 - i)) as year}<option>{year}</option>{/each}</select>
    <button type="button" class="btn icon box" aria-label="Next month" onclick={() => move(1)}><Glyph name="chevronRight" size={18} /></button>
  </div>
  <div class="grid" role="grid" aria-label={`${NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`}>
    {#each cells.slice(0, 7) as date}<span class="small center" aria-hidden="true">{weekday(date, 'narrow')}</span>{/each}
    {#each cells as date (date)}
      <button type="button" class={`day ${days.state(date)}`} class:out={!date.startsWith(month)} class:today={date === today} aria-pressed={date === selected} aria-label={`${dateLong(date)}. ${days.say(date)}`} onclick={() => onpick(date)}>
        <span class="num">{Number(date.slice(8))}</span><Mark state={days.state(date)} size={10} /></button>
    {/each}
  </div>
  <div class="row between small"><span>{count} {count === 1 ? 'day' : 'days'} trained</span><button type="button" class="link" onclick={() => { month = today.slice(0, 7); onpick(today); }}>Today</button></div>
  {#if legend}<ul class="key small">{#each KEY as state}<li><Mark {state} size={11} />{STATE_NAMES[state]}</li>{/each}</ul>{/if}
</div>

<style>
  .grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; justify-items: center; }
  .day { position: relative; width: 100%; max-width: 60px; height: 42px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; border-radius: 13px; font-weight: 540; transition: transform .2s var(--out), background-color .2s; } .day:hover { background: rgb(255 255 255 / .06); }
  .day:active { transform: scale(.9); }
  /* Trained days hold their heat, so a month shows its rhythm from across the room. */
  .day.done { background: var(--t-core); box-shadow: inset 0 0 4px 1px var(--t-rim), inset 0 0 13px 5px var(--t-mid); } .day.partly { background: var(--t-core); box-shadow: inset 0 0 12px 3px #8d1f0a; }
  .day.done :global(svg), .day.partly :global(svg) { color: #fff; }
  .today { box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / .55); }
  .out { opacity: .26; }
  .day[aria-pressed='true'] { background: #fff; color: #000; box-shadow: none; } .day[aria-pressed='true'] :global(svg) { color: #000; }
  .key { display: flex; flex-wrap: wrap; gap: 2px 14px; }
  .key li { display: flex; align-items: center; gap: 6px; }
</style>
