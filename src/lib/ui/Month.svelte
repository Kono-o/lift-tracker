<script lang="ts">
  import Glyph from '$lib/ui/Glyph.svelte';
  import { useDays, STATE_NAMES, type DayState } from '$lib/app/days.svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { dateText } from '$lib/intl';
  import { dateLong, many, weekday } from '$lib/app/fmt';
  import { addDays, parseDateStr, toDateStr } from '$lib/dates';
  import { isFinished, volumeOf } from '$lib/training/analytics';
  import { training } from '$lib/training/store.svelte';
  import Burn from './Burn.svelte';
  import Mark from './Mark.svelte';
  import { canBurn } from './plot';
  /** A month as embers: every trained day burns, the more you lifted the hotter, and days next to each other melt together. Its name opens the year, where any month is one tap away. */
  let { selected, onpick, legend = true }: { selected: string; onpick: (date: string) => void; legend?: boolean } = $props();
  const app = useApp(), days = useDays(), able = canBurn();
  // svelte-ignore state_referenced_locally
  let month = $state(selected.slice(0, 7)), year = $state(false), from = $state(0);
  $effect(() => { month = selected.slice(0, 7); });
  const today = $derived(app.REAL_TODAY_STR), thisYear = $derived(Number(today.slice(0, 4))), at = $derived(Number(month.slice(0, 4)));
  // Far enough back to fill in what came before the app, too.
  const firstYear = $derived(Math.min(thisYear - 10, Number((training.logs[0]?.workout_date ?? today).slice(0, 4)), at));
  const start = $derived(app.preferences.week_starts_on ?? 0);
  /** Always six weeks, so the page under it stays where it is. */
  const daysOf = (name: string) => { const first = `${name}-01`, lead = (parseDateStr(first)!.getDay() - start + 7) % 7; return Array.from({ length: 42 }, (_, i) => addDays(first, i - lead)); };
  const cells = $derived(daysOf(month));
  const loads = $derived.by(() => { const map = new Map<string, number>(); for (const log of training.logs) if (isFinished(log)) map.set(log.workout_date, (map.get(log.workout_date) ?? 0) + volumeOf(log)); return map; });
  const most = $derived(Math.max(1, ...loads.values()));
  const trained = (date: string) => ['done', 'partly', 'active'].includes(days.state(date));
  const burning = (name: string, dates: string[]) => Array.from({ length: 6 }, (_, w) => dates.slice(w * 7, w * 7 + 7).map((d) => !d.startsWith(name) || !trained(d) ? 0 : .42 + .58 * Math.min(1, (loads.get(d) ?? most * .4) / most) ** 1.4));
  const count = $derived(cells.filter((d) => d.startsWith(month) && ['done', 'partly'].includes(days.state(d))).length);
  const move = (by: number) => { const d = new Date(at, Number(month.slice(5)) - 1 + by, 1); from = by; month = toDateStr(d).slice(0, 7); };
  const NAMES = Array.from({ length: 12 }, (_, i) => dateText(new Date(2000, i, 1), { month: 'long' }));
  const KEY: DayState[] = ['done', 'partly', 'planned', 'missed', 'skipped', 'rest'];
  const months = $derived(year ? Array.from({ length: 12 }, (_, i) => { const name = `${at}-${String(i + 1).padStart(2, '0')}`; return { name, i, n: [...loads.keys()].filter((d) => d.startsWith(name)).length }; }) : []);
  const turn = (by: number) => year ? month = `${Math.max(firstYear, Math.min(thisYear + 1, at + by))}${month.slice(4)}` : move(by);
  /** A swipe turns the page. */
  let x = 0, y = 0;
  const up = (e: TouchEvent) => { const t = e.changedTouches[0], by = t.clientX - x; if (Math.abs(by) > 48 && Math.abs(by) > Math.abs(t.clientY - y) * 1.6) turn(by < 0 ? 1 : -1); };
</script>

<div class="month" data-heat="ember">
  <div class="top">
    <button type="button" class="title" aria-expanded={year} aria-label={year ? `Close ${at}` : `${NAMES[Number(month.slice(5)) - 1]} ${at}. Pick another month`} onclick={() => year = !year}>{#key year ? at : month}<span class="name opens">{year ? at : NAMES[Number(month.slice(5)) - 1]}</span>{/key}<span class="small">{year ? 'Pick a month' : `${at}, ${many(count, 'day')} trained`}<Glyph name={year ? 'chevronUp' : 'chevronDown'} size={14} /></span></button>
    <button type="button" class="round" aria-label={year ? 'Previous year' : 'Previous month'} onclick={() => turn(-1)}><Glyph name="chevronLeft" size={19} /></button><button type="button" class="round" aria-label={year ? 'Next year' : 'Next month'} onclick={() => turn(1)}><Glyph name="chevronRight" size={19} /></button>
  </div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="stage" ontouchstart={(e) => { x = e.touches[0].clientX; y = e.touches[0].clientY; }} ontouchend={up}>
    {#if year}<div class="year" role="group" aria-label={String(at)}>{#each months as m (m.name)}<button type="button" class:on={m.name === month} class:later={m.name > today.slice(0, 7)} aria-label={`${NAMES[m.i]} ${at}, ${many(m.n, 'workout')}`} onclick={() => { month = m.name; year = false; }}>
      <span class="mini">{#if able && m.n}<Burn plot={{ shape: 'cells', rows: burning(m.name, daysOf(m.name)), inks: ['ember'], fill: .6 }} />{/if}</span><span class="row between"><b>{NAMES[m.i].slice(0, 3)}</b>{#if m.n}<span class="num small">{m.n}</span>{/if}</span></button>{/each}</div>
    {:else}<div class="heads" aria-hidden="true">{#each cells.slice(0, 7) as date}<span>{weekday(date, 'narrow')}</span>{/each}</div>
      <div class="grid" role="grid" aria-label={`${NAMES[Number(month.slice(5)) - 1]} ${at}`}>
        {#if able}<Burn plot={{ shape: 'cells', rows: burning(month, cells), inks: ['ember'], fill: .58 }} />{/if}
        {#key month}{#each cells as date, i (date)}{@const state = days.state(date)}
          <button type="button" class={`day ${state}`} class:plain={!able} class:out={!date.startsWith(month)} class:today={date === today} style:--by={`${from * 12}px`} style:--d={`${(i % 7 + Math.floor(i / 7)) * 12}ms`} aria-pressed={date === selected} aria-label={`${dateLong(date)}. ${days.say(date)}`} onclick={() => onpick(date)}>
            <span class="num">{Number(date.slice(8))}</span>{#if !['done', 'rest', 'none'].includes(state)}<Mark {state} size={8} />{/if}</button>{/each}{/key}
      </div>{/if}
  </div>
  <div class="foot">{#if legend && !year}<ul class="key small">{#each KEY as state}<li>{#if state === 'done'}<i class="ember"></i>{:else}<Mark {state} size={11} />{/if}{STATE_NAMES[state]}</li>{/each}</ul>{/if}<button type="button" class="link" onclick={() => { year = false; month = today.slice(0, 7); onpick(today); }}>Today</button></div>
</div>

<style>
  .month { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .top { display: flex; align-items: center; gap: 6px; } .title { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; } .name { font-size: 2.2rem; font-stretch: 125%; font-weight: 380; letter-spacing: -.04em; line-height: 1; } .title .small { display: flex; align-items: center; gap: 5px; } .round { background: var(--control); }
  .stage { touch-action: pan-y; min-height: 338px; } .heads, .grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); text-align: center; } .heads { font-size: .8rem; color: var(--faint); height: 26px; }
  .grid { position: relative; height: 312px; grid-auto-rows: 1fr; }
  .day { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; text-align: center; font-size: 1.04rem; font-stretch: 112%; font-weight: 480; animation: in .34s var(--d) var(--out) backwards; transition: transform .2s var(--out); } @keyframes in { from { opacity: 0; transform: translateX(var(--by)); } }
  .day:active { transform: scale(.86); } .day :global(svg) { position: absolute; bottom: 7px; }
  /* On a burning day the number is ink. */
  .done:not(.plain), .partly:not(.plain), .active:not(.plain) { color: #1b0400; font-weight: 620; } .partly:not(.plain) :global(svg) { color: #1b0400; }
  .done.plain .num, .partly.plain .num { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: var(--h3); }
  .rest, .none { color: var(--faint); } .planned .num { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgb(255 255 255 / .26); } .planned :global(svg) { display: none; }
  .today .num { color: var(--now); } .today:is(.done, .partly, .active) .num { text-decoration: underline 2px; text-underline-offset: 3px; color: inherit; } .out { opacity: .22; } .out:is(.done, .partly):not(.plain) { color: #fff; font-weight: 480; }
  .day[aria-pressed='true'] .num { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: #fff; color: #000; text-decoration: none; box-shadow: none; } .day[aria-pressed='true'] :global(svg) { display: none; }
  .year { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; } .year button { display: flex; flex-direction: column; gap: 4px; padding: 6px 8px 8px; border-radius: 16px; transition: background-color .2s, transform .2s var(--out); animation: in .34s var(--out) backwards; } .year button:active { transform: scale(.95); } .year .on { background: var(--control); } .later { opacity: .4; } b { font-weight: 520; }
  .mini { position: relative; display: block; height: 52px; background: radial-gradient(circle, rgb(255 255 255 / .22) 0 .9px, transparent 1.4px) 50% 50% / calc(100% / 7) calc(100% / 6); }
  .foot { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; } .foot .link { flex: none; margin-left: auto; margin-top: -7px; } .key { display: flex; flex-wrap: wrap; gap: 3px 14px; } .key li { display: flex; align-items: center; gap: 6px; } .ember { width: 11px; height: 11px; border-radius: 50%; background: radial-gradient(circle, var(--h6), var(--h4) 45%, var(--h3) 75%, transparent); }
</style>
