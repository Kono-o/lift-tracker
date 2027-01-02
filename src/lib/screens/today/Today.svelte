<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, near, weekday } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { wide } from '$lib/app/stage.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import { training } from '$lib/training/store.svelte';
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
  /** Right after the app opens, history and coach come in one after the other, and each adds lines above others. What is under the field waits for both, so it appears once and stays where it is; not for long, in case one of them has nothing to say. */
  let waited = $state(false);
  const settled = $derived(waited || (coaching.ready && training.ready));
  $effect(() => { const wait = setTimeout(() => waited = true, 1500); return () => clearTimeout(wait); });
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
          {#if app.workoutState === 'done' || app.workoutState === 'skipped'}<Done logs={app.todayLogs} date={today} />{:else}<Idle {settled} ready={ready ? { score: ready.score, title: ready.title } : null} />{/if}
          {#if settled && several && agenda}<Section title="Today" href={to('plan', 'schedule')}><Agenda day={agenda} onstart={start} /></Section>{/if}
        {:else if app.isFuture}<Future {date} />
        {:else}<Past {date} />{/if}
      </div>
      {#if settled}<div class="stack">
        {#if app.isViewingToday}<Asks />{/if}
        {#if !app.isFuture}<Numbers day={date} />{/if}
        {#if app.isViewingToday && ready}<Section title="Readiness" href={to('progress', 'recovery')} more="Why"><p class="num state">{ready.score}<span>{ready.title}</span></p><Instrument kind="swell" heat="jade" share={ready.score / 100} height={96} /><p class="small">{ready.advice}</p></Section>{/if}
        {#if wide.current}<Section title="Calendar"><Month selected={date} onpick={go} /></Section>{/if}
      </div>{/if}
    </div>
  </Page>
  {#if calendar}<Sheet title="Calendar" onclose={() => calendar = false}><Month selected={date} onpick={(day) => { go(day); calendar = false; }} /></Sheet>{/if}
{/if}
<style>
  .back { min-height: 42px; background: rgb(0 0 0 / .34); } .two { display: flex; flex-direction: column; gap: 8px; } .state { display: flex; align-items: baseline; gap: 10px; font-size: 2.61rem; font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; line-height: 1; } .state span { font-size: 1.05rem; font-weight: 560; letter-spacing: -.02em; }
  @media (min-width: 1000px) { .two { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 24px; align-items: start; padding-top: 4px; } }
</style>
