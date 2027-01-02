<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { useDays } from '$lib/app/days.svelte';
  import { daysFrom, many, nearBy, nice } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { blockEnd, PHASES, weekAt } from '$lib/coach/block';
  import { coaching } from '$lib/coach/store.svelte';
  import { minutesOf } from '$lib/coach/routine';
  import { parseDateStr } from '$lib/dates';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import WeekStrip from './WeekStrip.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Well from '$lib/ui/Well.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  /** What is planned: the active routine, how good it is, and the days ahead. */
  const app = useApp(), days = useDays(), today = $derived(app.REAL_TODAY_STR), routine = $derived(app.preloadedRoutineList.find((r) => r.id === app.activeRoutineId) ?? null);
  const coach = $derived(coaching.ready ? coaching.coach : null), check = $derived(coach?.analysis ?? null), block = $derived(coaching.block), week = $derived(block ? weekAt(block, today) : null);
  const workouts = $derived(app.templates.filter((t) => t.routine_id === app.activeRoutineId && t.exercises.length)), length = (id: string) => { const day = coach?.routine?.days.find((d) => d.id === id); return day ? `, ${minutesOf(day)} min` : ''; };
  const schedule = $derived(daysFrom(today,7).map(date => {
    const items = coach?.agenda.on(date).items.filter(i => i.planned);
    const name = items ? items.map(i => nice(i.planned!.name)).join(', ') : nice(days.plan(date));
    const minutes = coach?.agenda.on(date).items.reduce((n, i) => n + (i.planned?.minutes ?? 0), 0) ?? 0;
    return {date, name:name || 'Rest', rest:!name, minutes};
  }));
  const GRADE = { excellent: 'Excellent', good: 'Good', fair: 'Fair', needs_work: 'Needs work' };
  const open = (date: string) => { const at = parseDateStr(date); if (at) { app.selectDate(at); nav.go('today'); } };
</script>
<Page title="Plan">
  {#snippet actions()}<a class="btn box" href={to('plan', 'new')}><Glyph name="plus" size={17} />New routine</a>{/snippet}
  <div class="planner">
    {#if routine}<section class="field program" aria-label="Active routine"><Glow family="iris" peaks={schedule.map((d) => d.rest ? .22 : .5 + Math.min(.5, d.minutes / 150))} name={nice(routine.name)} />
        <div class="row top"><span class="grow">{routine.source === 'bookmarked' ? `By ${routine.owner_username ?? 'someone else'}` : 'Active routine'}</span><a class="btn glass" href={to('plan', 'routines')}>Switch</a></div>
        <div class="foot"><h2>{nice(routine.name)}</h2><p>{[many(workouts.length, 'workout'), routine.schedule_mode === 'cycle' ? `${routine.cycle_length}-day cycle` : `${many(schedule.filter((d) => !d.rest).length, 'day')} this week`].join(', ')}</p><a class="btn solid" href={to('plan', 'routine', routine.id)}>{routine.is_readonly ? 'Open routine' : 'Edit routine'}</a></div></section>
    {:else}<Empty heat="iris" title="No active routine" text="A routine says what you train on which day. You can have several and switch between them."><a class="btn solid" href={to('plan', app.preloadedRoutineList.length ? 'routines' : 'new')}>{app.preloadedRoutineList.length ? 'Choose a routine' : 'Create a routine'}</a></Empty>{/if}
    <div class="upcoming"><Section title="Next seven days" href={to('plan', 'schedule')} more="Full schedule"><WeekStrip week={schedule} {open} /></Section>
      <div class="grid2">
        {#if check && routine}<Well title="Routine check" heat="iris" value={Math.round(check.score)} unit="of 100" note={check.findings[0]?.title ?? GRADE[check.grade]} lit={check.score / 100} href={to('plan', 'analysis')} />
        {:else}<Well title="Routine check" heat="iris" say="Not yet" note="Put a workout on the schedule" lit={.1} href={to('plan', 'analysis')} />{/if}
        {#if block}<Well title="Training block" heat="iris" value={week ? `${week.n}/${block.weeks.length}` : ''} say={today > blockEnd(block) ? 'Finished' : `Starts ${nearBy(block.starts_on, today)}`} note={week ? PHASES[week.phase] : block.name} lit={week ? .35 + .65 * week.n / block.weeks.length : .3} href={to('plan', 'block')} />
        {:else}<Well title="Training block" heat="iris" say="Start one" note="Weeks that build on each other" lit={.12} href={to('plan', 'block')} />{/if}</div></div>
    {#if routine}<Section title="Workouts"><ul class="list">{#each workouts as t (t.id)}<Item title={nice(t.name)} sub={many(t.exercises.length, 'exercise') + length(t.id)} href={to('plan', 'workout', t.id)} />{:else}<li class="item">No workouts with exercises yet.</li>{/each}</ul></Section>{/if}
    <div class="phone-only">
      <Section title="More"><ul class="list"><Item icon="calendar" title="Schedule" sub="Times, single days, runs and classes" href={to('plan', 'schedule')} /><Item icon="bar" title="Exercises" sub="Over 400, with how to do them" href={to('plan', 'exercises')} /><Item icon="find" title="Find routines" sub="From other people" href={to('plan', 'browse')} /><Item icon="pause" title="Breaks" sub="Holidays, illness, injuries" href={to('you', 'pauses')} /></ul></Section>
    </div>
  </div>
</Page>
<style>
  .planner, .upcoming { display: flex; flex-direction: column; gap: 38px; }
  .program { min-height: 340px; margin-inline: -12px; padding: 20px 20px 24px 24px; border-radius: 38px; display: flex; flex-direction: column; } .row.top { align-items: center; } .glass { background: rgb(0 0 0 / .45); backdrop-filter: blur(14px); }
  .foot { margin-top: auto; } h2 { font-size: clamp(2.5rem, 12vw, 3.6rem); font-weight: 480; line-height: .98; letter-spacing: -.045em; overflow-wrap: anywhere; } .foot p { margin: 8px 0 18px; }
  @media (min-width: 1000px) { .planner { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 48px 64px; } .upcoming { gap: 30px; } .program { margin: 0; min-height: 420px; padding: 28px 28px 32px 34px; border-radius: 44px; } }
</style>
