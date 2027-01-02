<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { wide } from '$lib/app/stage.svelte';
  import { clip, clock, dateLong, daysFrom, near, nearBy, nice, toMinutes, WEEKDAYS } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { sheets } from '$lib/app/sheets.svelte';
  import { activityName, type Plan } from '$lib/coach/agenda';
  import { coaching } from '$lib/coach/store.svelte';
  import { addDays, parseDateStr } from '$lib/dates';
  import { confirm } from '$lib/ui/ask.svelte';
  import DateMark from '$lib/ui/DateMark.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Month from '$lib/ui/Month.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import Agenda from '../shared/Agenda.svelte';
  /** Two weeks at a time: what happens when, and every change to it. */
  const app = useApp(), task = new Task(), today = $derived(app.REAL_TODAY_STR), coach = $derived(coaching.ready ? coaching.coach : null);
  let from = $state(''); const first = $derived(from || today), list = $derived(coach ? coach.agenda.range(first, addDays(first, 13)) : []);
  const weekly = $derived((coach?.facts.plans ?? []).filter((p) => !p.on_date)), usual = $derived(coaching.athlete.tuning.start_time ?? '');
  const title = (p: Plan) => p.main ? 'Start time of your workout' : p.name ?? nice(app.templates.find((t) => t.id === p.template_id)?.name) ?? '', name = (p: Plan) => title(p) || activityName(p.activity ?? 'other');
  const when = (p: Plan) => [p.days?.map((d) => clip(WEEKDAYS[d])).join(', ') ?? `Day ${p.cycle_slots?.map((n) => n + 1).join(', ')}`, clock(p.start_minute)].filter(Boolean).join(', ');
  const add = (date: string) => sheets.open({ kind: 'plan', date, planned: null });
  const drop = async (p: Plan) => { if (await confirm({ title: 'Delete this from every week?', yes: 'Delete', no: 'Keep it' })) await task.run(() => coaching.removePlan(p.id), 'Deleted'); };
  const open = (date: string) => { const at = parseDateStr(date); if (at) { app.selectDate(at); nav.go('today'); } };
</script>
<Page title="Schedule" parent="plan">
  {#snippet actions()}<button type="button" class="btn" disabled={!coach} onclick={() => add(first > today ? first : today)}>Add</button>{/snippet}
  {#if !coach || app.schemaVersion < 20261231}<Empty heat="iris" title="Not available right now" text={coach ? 'This server does not know planned sessions yet.' : 'The schedule needs the server once.'}><button type="button" class="btn" onclick={() => coaching.sync(true)}>Try again</button></Empty>
  {:else}<Notice text={task.error} />
    <div class="cols"><div class="stack tight">
      <div class="row between"><button type="button" class="btn icon box" aria-label="Earlier" onclick={() => from = addDays(first, -14)}><Glyph name="chevronLeft" size={19} /></button><span class="b center">{near(first, today)} to {nearBy(addDays(first, 13), today)}</span><button type="button" class="btn icon box" aria-label="Later" onclick={() => from = addDays(first, 14)}><Glyph name="chevronRight" size={19} /></button></div>
      {#if first !== today}<button type="button" class="link" onclick={() => from = ''}>Back to today</button>{/if}
      {#each list as day (day.date)}<section class="day" class:off={!day.items.length} aria-label={dateLong(day.date)}><button type="button" class="date" aria-label={`Open ${dateLong(day.date)}`} onclick={() => open(day.date)}><DateMark date={day.date} now={day.date === today} dim={!day.items.length} /></button><div class="grow">{#if day.items.length}<Agenda {day} plates />{:else}<p>{day.paused ?? 'Rest'}</p>{/if}</div>{#if day.date >= today}<button type="button" class="round add" aria-label={`Add a session on ${dateLong(day.date)}`} onclick={() => add(day.date)}><Glyph name="plus" size={17} /></button>{/if}</section>{/each}
    </div><div class="stack loose">
      <Section title="Usual start time" about="Used for days without a time of their own. Leave it empty and the app goes by when you tend to train."><Field label="Time"><input type="time" value={usual} onchange={(e) => { const value = e.currentTarget.value; void task.run(() => coaching.setTuning({ start_time: toMinutes(value) == null ? null : value }), 'Saved'); }} /></Field></Section>
      <Section title="Every week"><ul class="list">{#each weekly as p (p.id)}<li class="item"><span class="grow"><span class="b">{name(p)}</span><span class="small">{when(p)}{p.off ? ', off' : ''}</span></span><button type="button" class="link small" disabled={task.busy} onclick={() => drop(p)}>Delete</button></li>{:else}<li class="item small">Nothing beside your routine. Add a run, a walk or a second workout with Add.</li>{/each}</ul></Section>
      <ul class="list"><li><a class="item b" href={to('plan', app.activeRoutineId ? 'routine' : 'routines', ...(app.activeRoutineId ? [app.activeRoutineId] : []))}>Change which workout is on which day</a></li><li><a class="item b" href={to('you', 'pauses')}>Plan a break</a></li></ul>
      {#if wide.current}<Section title="Jump to"><Month selected={first} onpick={(d) => from = d} /></Section>{/if}
    </div></div>{/if}
</Page>
<style>.day { display: flex; align-items: flex-start; gap: 6px; padding: 5px 0 5px var(--side); } .date { padding: 10px 0 6px; } .off { align-items: center; } .off .date { padding: 4px 0; } .off p { color: var(--faint); } .add { width: 36px; height: 36px; margin-top: 12px; background: none; color: var(--faint); } .add::after { content: ''; position: absolute; inset: -4px; } .off .add { margin-top: 0; }</style>
