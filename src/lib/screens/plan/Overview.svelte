<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { useDays } from '$lib/app/days.svelte';
  import { daysFrom, many, nearBy, nice } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { targetText } from '$lib/app/routines';
  import { blockEnd, PHASES, weekAt } from '$lib/coach/block';
  import { coaching } from '$lib/coach/store.svelte';
  import { minutesOf } from '$lib/coach/routine';
  import { parseDateStr } from '$lib/dates';
  import Cells from '$lib/ui/Cells.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import WeekStrip from './WeekStrip.svelte';
  import Bar from '$lib/ui/Bar.svelte';
  import Hero from '$lib/ui/Hero.svelte';
  import Instrument from '$lib/ui/Instrument.svelte';
  import Tile from '$lib/ui/Tile.svelte';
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
    const main = workouts.find((t) => nice(t.name) === nice(days.plan(date))) ?? workouts.find((t) => t.id === items?.find((i) => i.planned?.main)?.planned?.day?.id);
    return { date, name: name || 'Rest', rest: !name, minutes, hue: main ? workouts.indexOf(main) : workouts.length, lifts: name && main ? main.exercises.map((ex) => ({ name: nice(ex.name), text: targetText(ex) })) : [] };
  }));
  const GRADE = { excellent: 'Excellent', good: 'Good', fair: 'Fair', needs_work: 'Needs work' };
  const active = $derived(schedule.filter((d) => !d.rest).length);
  const open = (date: string) => { const at = parseDateStr(date); if (at) { app.selectDate(at); nav.go('today'); } };
</script>
<Page title="Plan">
  {#snippet actions()}<a class="round" href={to('plan', 'new')} aria-label="New routine"><Glyph name="plus" size={22} /></a>{/snippet}
  {#if routine}<Hero heat="iris" value={nice(routine.name)} title={[many(workouts.length, 'workout'), routine.source === 'bookmarked' ? `by ${routine.owner_username ?? 'someone else'}` : routine.schedule_mode === 'cycle' ? `a ${routine.cycle_length}-day cycle` : ''].filter(Boolean).join(', ')} stats={[{ value: active, label: active === 1 ? 'day this week' : 'days this week' }, ...(check ? [{ value: Math.round(check.score), label: 'routine check', href: to('plan', 'analysis') }] : [])]} />{:else}<Empty heat="iris" who="press" title="No active routine" text="A routine says what you train on which day. You can have several and switch between them."><a class="btn solid big" href={to('plan', app.preloadedRoutineList.length ? 'routines' : 'new')}>{app.preloadedRoutineList.length ? 'Choose a routine' : 'Create a routine'}</a></Empty>{/if}
  <WeekStrip week={schedule} {open} />
  <div class="cols"><div class="stack">
    {#if routine}<div class="act"><Bar href={to('plan', 'routine', routine.id)} label={routine.is_readonly ? 'Open routine' : 'Edit routine'} left={{ icon: 'calendar', label: 'Full schedule', href: to('plan', 'schedule') }} right={{ icon: 'swap', label: 'Switch routine', href: to('plan', 'routines') }} /></div>{/if}
  </div><div class="stack">
    <div class="grid2 bleed">
      {#if check && routine}<Tile title="Routine check" about={GRADE[check.grade]} heat="iris" value={Math.round(check.score)} foot={check.findings[0]?.title ?? 'Nothing to fix'} href={to('plan', 'analysis')}><Instrument kind="wave" share={check.score / 100} height={38} /></Tile>
      {:else}<Tile title="Routine check" about="Not yet" heat="iris" soft say="No score" foot="Schedule a workout" href={to('plan', 'analysis')} />{/if}
      {#if block}<Tile title="Training block" about={week ? PHASES[week.phase] : block.name} heat="orchid" value={week ? week.n : ''} unit={week ? `of ${block.weeks.length}` : ''} say={today > blockEnd(block) ? 'Finished' : `Starts ${nearBy(block.starts_on, today)}`} foot={week ? 'weeks' : ''} href={to('plan', 'block')}>{#if week}<Instrument kind="ticks" share={week.n / block.weeks.length} height={40} />{/if}</Tile>
      {:else}<Tile title="Training block" about="Several weeks" heat="orchid" soft say="Start one" foot="Each builds on the last" href={to('plan', 'block')} />{/if}</div>
    {#if routine}<Section title="Workouts"><ul class="list">{#each workouts as t (t.id)}<Item title={nice(t.name)} sub={many(t.exercises.length, 'exercise') + length(t.id)} href={to('plan', 'workout', t.id)} />{:else}<li class="item">No workouts with exercises yet.</li>{/each}</ul></Section>{/if}
    <div class="phone-only">
      <Section title="More" bare><Cells label="More" items={[{ icon: 'calendar', title: 'Schedule', sub: 'Times, single days, runs and classes', href: to('plan', 'schedule') }, { icon: 'bar', title: 'Exercises', sub: 'Over 400, with how to do them', href: to('plan', 'exercises') }, { icon: 'find', title: 'Find routines', sub: 'From other people', href: to('plan', 'browse') }, { icon: 'pause', title: 'Breaks', sub: 'Holidays, illness, injuries', href: to('you', 'pauses') }]} /></Section>
    </div>
  </div></div>
</Page>
<style>.act { display: contents; } @media (min-width: 900px) { .act { display: block; max-width: 460px; padding-top: 10px; } }</style>
