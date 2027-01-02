<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateLong, near } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { sheets } from '$lib/app/sheets.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import { parseDateStr } from '$lib/dates';

  import DotNum from '$lib/ui/DotNum.svelte';
  import Ruler from '$lib/ui/Ruler.svelte';
  import Month from '$lib/ui/Month.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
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
  <Page title={near(date, today)} sub={dateLong(date)}>
    {#snippet actions()}{#if !app.isViewingToday}<button type="button" class="btn" onclick={() => app.selectDate(app.REAL_TODAY)}>Today</button>{:else if ready}<a class="ready" href={to('progress', 'recovery')} aria-label={`Readiness ${ready.score} of 100. ${ready.title}`}><DotNum text={ready.score} size={26} label="" /><span>Readiness</span></a>{/if}{/snippet}
    <DayStrip />
    <div class="cols">
      <div class="stack main">
        {#if app.isViewingToday}
          {#if app.workoutState === 'done' || app.workoutState === 'skipped'}<Done logs={app.todayLogs} date={today} />{:else}<Idle />{/if}
          {#if several && agenda}<Section title="Today" href={to('plan', 'schedule')}><Agenda day={agenda} onstart={start} /></Section>{/if}
        {:else if app.isFuture}<Future {date} />
        {:else}<Past {date} />{/if}
      </div>
      <aside class="stack loose">
        {#if app.isViewingToday}<Asks />{/if}
        {#if !app.isFuture}<Numbers day={date} />{/if}
        {#if app.isViewingToday && ready}<Section title="Readiness" href={to('progress', 'recovery')} more="Why" heat="jade"><div class="score"><DotNum text={ready.score} size={56} label={`${ready.score} of 100`} /><div class="grow"><h3>{ready.title}</h3><Ruler share={ready.score / 100} ticks={41} /></div></div><p class="small">{ready.advice}</p></Section>{/if}
        <div class="desk-only"><Section title="Calendar"><Month selected={date} onpick={go} /></Section></div>
        {#if app.isViewingToday && coach && app.schemaVersion >= 20261231}<div class="row wrap"><button type="button" class="btn" onclick={() => sheets.open({ kind: 'plan', date: today, planned: null })}>Add a session</button><button type="button" class="btn" onclick={() => sheets.open({ kind: 'activity', day: today })}>Add activity</button></div>{/if}
      </aside>
    </div>
  </Page>
{/if}
<style>
  .ready { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; text-decoration: none; color: #3fcaa8; } .ready span { font-size: .88rem; line-height: 1; color: var(--soft); }
  .main { gap: 30px; } .score { display: flex; align-items: center; gap: 22px; color: var(--h5); } .score .grow { display: flex; flex-direction: column; gap: 10px; color: #fff; }
</style>
