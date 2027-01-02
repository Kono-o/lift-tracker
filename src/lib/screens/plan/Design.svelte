<script lang="ts">
  import { untrack } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { clip, nice, WEEKDAYS, weekOrder } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { saveDesign } from '$lib/app/routines';
  import { GOALS, type Goal } from '$lib/coach/athlete';
  import { coaching } from '$lib/coach/store.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import RoutinePreview from '../shared/RoutinePreview.svelte';
  /** A routine written from someone's goals. Nothing is saved until they say so. */
  const app = useApp(), task = new Task();
  let weekdays = $state<number[]>(untrack(() => { const n = coaching.athlete.days_per_week ?? 3, own = coaching.coach?.routine; const slots = own?.weekly ? own.slots.flatMap((s, i) => s ? [i] : []) : []; return slots.length === n ? slots : ({ 1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6] } as Record<number, number[]>)[Math.min(6, Math.max(1, n))]; }));
  let minutes = $state(untrack(() => coaching.athlete.minutes ?? 60)), name = $state('');
  const made = $derived(coaching.ready && coaching.coach && weekdays.length ? coaching.coach.design({ weekdays: [...weekdays].sort(), minutes }) : null);
  const save = (activate: boolean) => task.run(async () => { const row = await saveDesign(made!.routine, name || made!.routine.name, app.REAL_TODAY_STR); if (activate) await app.activateRoutine(row.id); else await app.refresh(); nav.replace(`plan/routine/${row.id}`); }, 'Routine saved');
</script>
<Page title="Write me a routine" parent="plan/new">
  {#if !coaching.ready}<Empty heat="iris" title="The coach is not reachable" text="It needs the server once. You can build a routine by hand meanwhile."><button type="button" class="btn" onclick={() => coaching.sync(true)}>Try again</button></Empty>
  {:else}
    <Notice text={task.error} />
    <div class="cols"><div class="stack">
      <div class="stack tight"><span class="small b">Training days</span><div class="join" role="group" aria-label="Training days">{#each weekOrder(app.preferences.week_starts_on ?? 0) as d}<button type="button" class="btn" aria-pressed={weekdays.includes(d)} aria-label={WEEKDAYS[d]} disabled={!weekdays.includes(d) && weekdays.length >= 6} onclick={() => weekdays = weekdays.includes(d) ? weekdays.filter((n) => n !== d) : [...weekdays, d]}>{clip(WEEKDAYS[d])}</button>{/each}</div></div>
      <Pick label="Time for one session" wrap options={[[20, '20 min'], [30, '30 min'], [45, '45 min'], [60, '1 h'], [75, '1 h 15'], [90, '1 h 30'], [120, '2 h']]} value={minutes} onpick={(v) => minutes = v} />
      <Section title="Based on" href={to('you', 'goals')} more="Change"><p class="small">{GOALS[coaching.athlete.goal as Goal]}, {coaching.coach?.level}{app.preferences.gym.length ? ', your equipment' : ', a full gym'}{coaching.athlete.protect.length ? ', easy on your joints' : ''}.</p></Section>
    </div>
    <div class="stack">{#if made}<div class="stack tight"><h2 class="big">{nice(made.routine.name)}</h2><p>{made.about}</p></div><Meter label="Routine check" value={made.score} max={100} text={`${Math.round(made.score)} of 100`} /><RoutinePreview routine={made.routine} units={app.units} open />
      <Field label="Name"><input maxlength="18" placeholder={made.routine.name.slice(0, 18)} bind:value={name} /></Field>
      <button type="button" class="btn solid big wide" disabled={task.busy || app.workoutState === 'active'} onclick={() => save(true)}>{task.busy ? 'Saving…' : 'Save and use it'}</button><button type="button" class="btn wide" disabled={task.busy} onclick={() => save(false)}>Only save it</button>
      {:else}<p>Pick at least one day.</p>{/if}</div></div>
  {/if}
</Page>
