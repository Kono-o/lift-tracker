<script lang="ts">
  import { untrack } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { clip, dateLong, dateShort, nice, toMinutes, toTime, WEEKDAYS, weekOrder } from '$lib/app/fmt';
  import { parseDateStr } from '$lib/dates';
  import { ACTIVITIES, type Plan, type Planned } from '$lib/coach/agenda';
  import { slotOn } from '$lib/coach/routine';
  import { coaching } from '$lib/coach/store.svelte';
  import { distanceUnit, fromDisplayDistance, toDisplayDistance } from '$lib/units';
  import { confirm } from '$lib/ui/ask.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** Plan one session: when, how long, what. Either for a single day or for every week. */
  let { date, planned, onclose }: { date: string; planned: Planned | null; onclose: () => void } = $props();
  const app = useApp(), task = new Task();
  const { routine, weekday, slot, held, once, always } = untrack(() => {
    const routine = coaching.coach?.routine ?? null, plans = coaching.coach?.facts.plans ?? [], weekday = parseDateStr(date)!.getDay(), slot = routine && !routine.weekly ? slotOn(routine, date) : null;
    const held = planned?.id && !planned.main ? plans.find((p) => p.id === planned!.id) ?? null : null;
    return { routine, weekday, slot, held,
      once: planned?.main ? plans.find((p) => p.main && p.on_date === date) ?? null : held ? plans.find((p) => p.replaces === held.id && p.on_date === date) ?? null : null,
      always: planned?.main ? plans.find((p) => p.main && !p.on_date && (p.days?.includes(weekday) || (slot != null && p.cycle_slots?.includes(slot)))) ?? null : null };
  });
  const main = !!untrack(() => planned)?.main, repeats = !!held && !held.on_date;
  /** What the routine itself has that day, before any change. */
  const usual = routine && !main ? null : routine?.slots[slot ?? weekday] ?? null;
  const from = untrack(() => planned);
  let every = $state(false), kind = $state<'workout' | 'activity'>(from?.activity ? 'activity' : 'workout');
  let template = $state(from?.day?.id ?? app.trainableTemplates[0]?.id ?? ''), activity = $state(from?.activity ?? 'run'), name = $state(held?.name ?? '');
  let start = $state(from?.timed === 'set' ? toTime(from.start) : ''), minutes = $state<number | null>(held?.minutes ?? null), far = $state(from?.distance_m ? toDisplayDistance(from.distance_m, app.units, true) : null), grace = $state<number | null>(once?.grace_minutes ?? always?.grace_minutes ?? held?.grace_minutes ?? null), note = $state(from?.note ?? '');
  let days = $state<number[]>(held?.days ?? [weekday]);
  const when = $derived(routine && !routine.weekly && main ? `Day ${(slot ?? 0) + 1} of every cycle` : `Every ${WEEKDAYS[weekday]}`);
  const details = $derived({ start_minute: toMinutes(start), grace_minutes: grace, note: note.trim() || null });
  const what = $derived({ template_id: kind === 'workout' ? template : null, activity: kind === 'activity' ? activity : null, name: name.trim() || null, minutes, distance_m: kind === 'activity' && far ? Math.round(fromDisplayDistance(far, app.units, true)) : null });
  async function store(): Promise<void> {
    if (!main && kind === 'workout' && !template) throw new Error('Build a workout first, or plan an activity.');
    if (!main && every && !days.length) throw new Error('Pick at least one weekday.');
    if (main && every) {
      const one: Partial<Plan> = slot != null ? { cycle_slots: [slot], routine_id: routine?.id ?? null } : { days: [weekday] };
      // A plan can cover several days. Only this one changes.
      const others = slot != null ? always?.cycle_slots?.filter((n) => n !== slot) : always?.days?.filter((n) => n !== weekday);
      if (always && others?.length) await coaching.savePlan(slot != null ? { id: always.id, cycle_slots: others } : { id: always.id, days: others });
      await coaching.savePlan({ ...(always && !others?.length ? { id: always.id } : { ...one, main: true, template_id: always?.template_id ?? null }), ...details });
    } else if (main) await coaching.savePlan({ ...(once ? { id: once.id } : {}), main: true, on_date: date, off: false, template_id: template === (always?.template_id ?? usual) ? null : template, ...details });
    else if (held && repeats && !every) await coaching.savePlan({ on_date: date, replaces: held.id, off: false, ...what, ...details });
    else await coaching.savePlan({ ...(held ? { id: held.id } : {}), ...(every ? { days: [...days].sort() } : { on_date: date }), ...what, ...details });
  }
  const save = async () => { if (await task.run(store, 'Plan saved')) onclose(); };
  async function off() {
    const ok = await task.run(async () => { if (main) await coaching.savePlan({ ...(once ? { id: once.id } : {}), main: true, on_date: date, off: true }); else if (held && repeats) await coaching.savePlan({ on_date: date, replaces: held.id, off: true }); else if (held) await coaching.removePlan(held.id); }, `Off on ${dateShort(date)}`);
    if (ok) onclose();
  }
  async function drop() { if (held && await confirm({ title: 'Delete this session from every week?', body: 'What you already did stays in your history.', yes: 'Delete', no: 'Keep it' }) && await task.run(() => coaching.removePlan(held.id), 'Deleted')) onclose(); }
  const reset = async () => { if (once && await task.run(() => coaching.removePlan(once.id), 'Back to the schedule')) onclose(); };
</script>
<Sheet title={planned ? nice(planned.name) : 'Add a session'} subtitle={dateLong(date)} {onclose} busy={task.busy}>
  <Notice text={task.error} />
  {#if !main}<Pick label="What" hide options={[['workout', 'Workout'], ['activity', 'Run, walk, sport']]} value={kind} onpick={(v) => kind = v} />{/if}
  {#if main || repeats || !planned}<Pick label="For" options={[[false, 'Only this day'], [true, main ? when : 'Every week']].map(([v, t]) => [String(v), String(t)] as const)} value={String(every)} onpick={(v) => every = v === 'true'} />{/if}
  {#if !main && every}<div class="stack" style="gap:6px"><span class="small b">Weekdays</span><div class="join" role="group" aria-label="Weekdays">{#each weekOrder(app.preferences.week_starts_on ?? 0) as d}<button type="button" class="btn" aria-pressed={days.includes(d)} aria-label={WEEKDAYS[d]} onclick={() => days = days.includes(d) ? days.filter((n) => n !== d) : [...days, d]}>{clip(WEEKDAYS[d]).slice(0, 2)}</button>{/each}</div></div>{/if}
  {#if kind === 'workout'}
    {#if main && every}<p class="small">This sets the time. To change which workout falls on this day, open the routine's schedule.</p>
    {:else if app.trainableTemplates.length}<Field label="Workout"><select bind:value={template}>{#each app.trainableTemplates as t (t.id)}<option value={t.id}>{nice(t.name)}{t.id === usual ? ' (planned)' : ''}</option>{/each}</select></Field>
    {:else}<p>There is no workout to plan yet. Build one under Plan.</p>{/if}
  {:else}
    <Field label="Activity"><select bind:value={activity}>{#each Object.entries(ACTIVITIES) as [key, title]}<option value={key}>{title}</option>{/each}</select></Field>
    <div class="grid2"><Num label="Minutes" value={minutes} empty whole min={1} max={1440} step={5} placeholder="Any" onchange={(n) => minutes = n} /><Num label="Distance" unit={distanceUnit(app.units, true)} value={far} empty max={600} placeholder="Any" onchange={(n) => far = n} /></div>
    <Field label="Name" help="Optional"><input maxlength="60" placeholder="Morning run" bind:value={name} /></Field>
  {/if}
  <div class="grid2"><Field label="Start time" help={start ? '' : 'Without one it can be done at any time.'}><input type="time" bind:value={start} /></Field>
    <Num label="Late after" unit="min" value={grace} empty whole max={240} step={5} placeholder={String(coaching.athlete.tuning.grace)} onchange={(n) => grace = n} /></div>
  <Field label="Note"><input maxlength="500" bind:value={note} /></Field>
  {#if planned}<div class="stack tight">
    <button type="button" class="btn wide" disabled={task.busy} onclick={off}>{held && !repeats ? 'Delete this session' : 'Take this day off'}</button>
    {#if once}<button type="button" class="btn wide" disabled={task.busy} onclick={reset}>Undo the change to this day</button>{/if}
    {#if repeats}<button type="button" class="btn wide" disabled={task.busy} onclick={drop}>Delete from every week</button>{/if}</div>{/if}
  {#snippet footer()}<button type="button" class="btn" disabled={task.busy} onclick={onclose}>Cancel</button><button type="button" class="btn solid" disabled={task.busy || (!main && kind === 'workout' && !template)} onclick={save}>{task.busy ? 'Saving…' : 'Save'}</button>{/snippet}
</Sheet>
