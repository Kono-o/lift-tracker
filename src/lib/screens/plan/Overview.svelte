<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { useDays } from '$lib/app/days.svelte';
  import { daysFrom, many, nearBy, nice } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { blockEnd, PHASES, weekAt } from '$lib/coach/block';
  import { coaching } from '$lib/coach/store.svelte';
  import { minutesOf } from '$lib/coach/routine';
  import { daysBetween, parseDateStr } from '$lib/dates';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import WeekStrip from './WeekStrip.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  /** What is planned: the active routine, how good it is, and the days ahead. */
  const app = useApp(), days = useDays(), today = $derived(app.REAL_TODAY_STR), routine = $derived(app.preloadedRoutineList.find((r) => r.id === app.activeRoutineId) ?? null);
  const coach = $derived(coaching.ready ? coaching.coach : null), check = $derived(coach?.analysis ?? null), block = $derived(coaching.block), week = $derived(block ? weekAt(block, today) : null);
  const workouts = $derived(app.templates.filter((t) => t.routine_id === app.activeRoutineId && t.exercises.length)), length = (id: string) => { const day = coach?.routine?.days.find((d) => d.id === id); return day ? ` · ${minutesOf(day)} min` : ''; };
  const schedule = $derived(daysFrom(today,7).map(date => {
    const items = coach?.agenda.on(date).items.filter(i => i.planned);
    const name = items ? items.map(i => nice(i.planned!.name)).join(', ') : nice(days.plan(date));
    return {date, name:name || 'Rest', rest:!name};
  }));
  let asList = $state(false);
  const open = (date: string) => { const at = parseDateStr(date); if (at) { app.selectDate(at); nav.go('today'); } };
</script>
<Page title="Plan">
  {#snippet actions()}<a class="btn hot" href={to('plan', 'new')}><Glyph name="plus" size={15} />New routine</a>{/snippet}
  <div class="planner">
    <div class="stack loose">
      {#if routine}
        <section class="program"><div><p class="eyebrow">Active routine{routine.source === 'bookmarked' ? ` by ${routine.owner_username ?? 'someone else'}` : ''}</p><h2 class="big">{nice(routine.name)}</h2></div>
          <ul class="list">{#each workouts as t, i (t.id)}<Item title={nice(t.name)} sub={many(t.exercises.length, 'exercise') + length(t.id)} href={to('plan', 'workout', t.id)}>{#snippet lead()}<span class="ordinal">{String(i+1).padStart(2,'0')}</span>{/snippet}</Item>{:else}<li class="item">No workouts with exercises yet.</li>{/each}</ul>
          <div class="grid2"><a class="btn edit" href={to('plan', 'routine', routine.id)}>{routine.is_readonly ? 'Open routine' : 'Edit routine'}</a><a class="btn" href={to('plan', 'routines')}>Switch routine</a></div></section>
      {:else}<Empty title="No active routine" text="A routine says what you train on which day. You can have several and switch between them."><a class="btn solid" href={to('plan', app.preloadedRoutineList.length ? 'routines' : 'new')}>{app.preloadedRoutineList.length ? 'Choose a routine' : 'Create a routine'}</a></Empty>{/if}
      <nav class="tools" aria-label="More planning">
        <a href={to('plan','schedule')}><Glyph name="calendar" />Schedule</a>
        <a href={to('plan','exercises')}><Glyph name="bar" />Exercises</a>
        <a href={to('plan','browse')}><Glyph name="find" />Find routines</a>
        <a href={to('you','pauses')}><Glyph name="pause" />Breaks</a>
      </nav>
    </div>
    <div class="stack loose analysis">
      {#if check && routine}<Section title="Routine check" href={to('plan', 'analysis')} more="Open"><Meter label={{ excellent: 'Excellent', good: 'Good', fair: 'Fair', needs_work: 'Needs work' }[check.grade]} value={check.score} max={100} text={`${Math.round(check.score)} of 100`} />{#if check.findings[0]}<p class="small">{check.findings[0].title}</p>{/if}</Section>{/if}
      <Section title="Training block" href={to('plan', 'block')} more={block ? 'Open' : 'Start one'}>{#if block}<Meter label={block.name} value={Math.min(block.weeks.length, Math.max(0, Math.ceil((daysBetween(block.starts_on, today) + 1) / 7)))} max={block.weeks.length} text={week ? `week ${week.n} of ${block.weeks.length}` : today > blockEnd(block) ? 'finished' : `starts ${nearBy(block.starts_on, today)}`} />{#if week}<p class="small">{PHASES[week.phase]}: {week.why}</p>{/if}{:else}<p class="small">Plan 4–12 weeks of training around your routine.</p>{/if}</Section>

    </div>
    <div class="upcoming">
      <Section title="Next seven days">
        {#snippet action()}<button class="link small" onclick={()=>asList=!asList}>{asList?'Week':'List'}</button>{/snippet}
        {#if asList}
          <ul class="list">{#each schedule as entry (entry.date)}
            <li><button class="item agenda" onclick={()=>open(entry.date)}><span class="when">{nearBy(entry.date,today)}</span><span class="session">{entry.name}</span></button></li>
          {/each}</ul>
        {:else}<WeekStrip week={schedule} {open} />{/if}
        <a class="schedule" href={to('plan','schedule')}>Full schedule <Glyph name="chevronRight" size={14} /></a>
      </Section>

    </div>
  </div>
</Page>
<style>
  .schedule { display:flex; align-items:center; justify-content:center; gap:5px; min-height:44px; color:var(--h5); text-decoration:none; }
  .planner { display:grid; grid-template-columns:minmax(0,1fr); gap:24px; }
  .analysis { grid-row:3; }
  @media(min-width:1000px) {
    .planner { grid-template-columns:repeat(2,minmax(0,1fr)); gap:28px 36px; }
    .upcoming { grid-area:1/2/3/3; }
    .analysis { grid-area:2/1; }
  }
  .tools { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); }
  .tools a { display:grid; justify-items:center; align-content:start; text-align:center; text-decoration:none; font-size:.84rem; gap:7px; padding:8px 0; }
  .tools :global(svg), .ordinal { color:var(--h5); }
  .ordinal { font:500 .86rem var(--mono); }
  .agenda { min-height:44px; }
  .when { color:var(--soft); font-size:.91rem; }
  .session { margin-left:auto; text-align:right; overflow-wrap:anywhere; font-weight:540; }

  .program { padding:17px; background:var(--plate); border-radius:var(--r); display:grid; gap:14px; min-width:0; }
  .eyebrow { font-size:.86rem; font-weight:520; color:var(--h5); }
  .program h2 { margin-top:6px; font:600 2.3rem/1 var(--display); text-transform:uppercase; letter-spacing:-.01em; overflow-wrap:anywhere; }
  .program .list { background:none; border-radius:0; border-top:var(--line); }
  .program :global(.item) { padding:12px 0; }
  .program .btn { background:#ffffff0d; }
  .program .edit { color:var(--h5); background:#243046; }
</style>
