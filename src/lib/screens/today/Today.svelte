<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, near, weekday } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import { parseDateStr } from '$lib/dates';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Instrument from '$lib/ui/Instrument.svelte';
  import Month from '$lib/ui/Month.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import Agenda from '../shared/Agenda.svelte';
  import Asks from './Asks.svelte';
  import DayStrip from './DayStrip.svelte';
  import Done from './Done.svelte';
  import Future from './Future.svelte';
  import Idle from './Idle.svelte';
  import Numbers from './Numbers.svelte';
  import Past from './Past.svelte';
  import Session from './Session.svelte';
  /** The day on screen. Today says what to do next, days before what was done, days after what is planned. */
  const app = useApp(), date = $derived(app.selectedDateStr), today = $derived(app.REAL_TODAY_STR), live = $derived(app.isViewingToday && app.workoutState === 'active');
  const coach = $derived(coaching.ready ? coaching.coach : null), agenda = $derived(coach?.agenda.on(today) ?? null), several = $derived((agenda?.items.length ?? 0) > 1 || !!agenda?.items.some((i) => !i.planned?.main)), ready = $derived(coach && coach.facts.logs.length > 2 ? coach.readiness : null);
  let calendar = $state(false);
  const go = (day: string) => { const at = parseDateStr(day); if (at) app.selectDate(at); };
  function start(templateId: string) {
    const template = app.templates.find((t) => t.id === templateId), problem = template ? app.anotherSession(templateId) : 'This workout belongs to another routine.';
    if (problem) app.workoutActionError = problem; else app.startWorkout(template);
  }
</script>
<svelte:head>{#if live}<title>Workout · Lift Tracker</title>{/if}</svelte:head>
{#if live}
  <Session />
{:else}
  <Page title={near(date, today)} sub={near(date, today).endsWith(dateShort(date)) ? '' : date === today ? `${weekday(date)} ${dateShort(date)}` : dateShort(date)}>
    {#snippet actions()}{#if !app.isViewingToday}<button type="button" class="btn back" onclick={() => app.selectDate(app.REAL_TODAY)}>Today</button>{/if}<button type="button" class="round phone-only" aria-label="Open calendar" onclick={() => calendar = true}><Glyph name="calendar" size={21} /></button>{/snippet}
    {#snippet top()}<DayStrip />{/snippet}
    <div class="two">
      <div class="stack">
        {#if app.isViewingToday}
          {#if app.workoutState === 'done' || app.workoutState === 'skipped'}<Done logs={app.todayLogs} date={today} />{:else}<Idle ready={ready ? { score: ready.score, title: ready.title } : null} />{/if}
          {#if several && agenda}<Section title="Today" href={to('plan', 'schedule')}><Agenda day={agenda} onstart={start} /></Section>{/if}
        {:else if app.isFuture}<Future {date} />
        {:else}<Past {date} />{/if}
      </div>
      <div class="stack">
        {#if app.isViewingToday}<Asks />{/if}
        {#if !app.isFuture}<Numbers day={date} />{/if}
        {#if app.isViewingToday && ready}<Section title="Readiness" href={to('progress', 'recovery')} more="Why"><p class="num state">{ready.score}<span>{ready.title}</span></p><Instrument kind="wave" share={ready.score / 100} height={40} /><p class="small">{ready.advice}</p></Section>{/if}
        <div class="desk-only"><Section title="Calendar"><Month selected={date} onpick={go} /></Section></div>
      </div>
    </div>
  </Page>
  {#if calendar}<Sheet title="Calendar" onclose={() => calendar = false}><Month selected={date} onpick={(day) => { go(day); calendar = false; }} /></Sheet>{/if}
{/if}
<style>
  .back { min-height: 42px; background: rgb(0 0 0 / .34); } .two { display: flex; flex-direction: column; gap: 8px; } .state { display: flex; align-items: baseline; gap: 10px; font-size: 2.9rem; font-weight: 350; letter-spacing: -.055em; line-height: 1; } .state span { font-size: 1.05rem; font-weight: 560; letter-spacing: -.02em; }
  @media (min-width: 1000px) { .two { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 24px; align-items: start; padding-top: 4px; } }
</style>
