<script lang="ts">
  import { untrack } from 'svelte';
  import type { Exercise, WorkoutHistory } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { addPast, eraseLog, rate } from '$lib/app/logs';
  import { clock, dateLong, dateShort, many, nice, percent, round, span, timer, toMinutes } from '$lib/app/fmt';
  import { coaching } from '$lib/coach/store.svelte';
  import { exerciseSession, isFinished, logKey, restsOf, summarize } from '$lib/training/analytics';
  import { muscleName, takesDistance, takesWeight, variationOf, type Variation } from '$lib/training/library';
  import { training } from '$lib/training/store.svelte';
  import { distanceUnit, formatDistance, formatLoad, formatVolume, fromDisplayDistance, fromDisplayLoad, toDisplayDistance, toDisplayLoad } from '$lib/units';
  import { MAX_DISTANCE, MAX_SETS_LOGGED } from '$lib/workout/detail';
  import type { SetKind } from '$lib/training/analytics';
  import { confirm } from '$lib/ui/ask.svelte';
  import { shares } from '$lib/app/peaks';
  import Field from '$lib/ui/Field.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import Picker from '../shared/Picker.svelte';
  /** A finished workout: what it added up to, a form to correct it, and the same form for one that was never logged. */
  let { log = null, plan = null, date = '', fresh = false, onclose }: { log?: WorkoutHistory | null; /** Add a missed workout, filled in from this plan. */ plan?: { name: string; exercises: Exercise[] } | null; date?: string; fresh?: boolean; onclose: () => void } = $props();
  const app = useApp(), task = new Task(), units = $derived(app.units);
  const RECORDS: Record<string, string> = { weight: 'heaviest set', reps: 'most reps at this load', e1rm: 'best estimated max', time: 'longest set', distance: 'furthest set' };
  type Row = { value: number | null; kg: number; distance: number | null; type: string; rir: number | null };
  type Lift = { id: string; key: string | null; name: string; timed: boolean; loads: boolean; covers: boolean; long: boolean; note: string; sets: Row[] };
  const adding = $derived(!log);
  const shown = $derived(log ? training.logs.find((row) => logKey(row) === logKey(log)) ?? log : null);
  const total = $derived(shown ? summarize(shown, training.logs) : null), peak = $derived(total?.muscles[0]?.[1] ?? 1);
  const after = $derived(shown && coaching.ready && coaching.coach && isFinished(shown) ? coaching.coach.debrief(shown) : null);
  const sessions = $derived((shown?.workout_snapshot?.exercises ?? []).map((ex) => exerciseSession(ex, shown!.workout_date)));
  const waiting = $derived(!!shown && app.isWaiting(shown));
  const describe = (set: { kg: number; reps: number | null; seconds: number | null; distance?: number }) => set.seconds ? [set.kg ? formatLoad(set.kg, units) : '', set.distance ? formatDistance(set.distance, units) : '', timer(set.seconds)].filter(Boolean).join(' × ') : set.kg ? `${formatLoad(set.kg, units)} × ${set.reps}` : `${set.reps ?? 0} reps`;
  // svelte-ignore state_referenced_locally
  let editing = $state(!log);
  let notes = $state(''), minutes = $state<number | null>(null), title = $state(''), start = $state(''), picking = $state(false);
  let rows = $state<Lift[]>([]);
  const has = (ref: { name: string; catalog_key?: string | null }, timed: boolean, sets: { weight?: number | null; distance?: number | null }[] = []) => {
    const v = variationOf(ref);
    return { timed, long: v?.record.k === 'cardio', loads: !timed || (app.withCatalog && (takesWeight(v) || sets.some((set) => set.weight))), covers: timed && app.withCatalog && (takesDistance(v) || sets.some((set) => set.distance)) };
  };
  const fromPlan = (ex: Exercise): Lift => ({ id: ex.id, key: ex.catalog_key ?? null, name: ex.name, note: '', ...has(ex, ex.exercise_type === 'time'), sets: Array.from({ length: ex.target_sets }, () => ({ value: ex.exercise_type === 'time' ? ex.target_minutes * 60 + ex.target_seconds : ex.target_reps, kg: ex.current_weight ?? 0, distance: null, type: 'working', rir: null })) });
  untrack(() => { if (!log) { title = plan ? nice(plan.name) : 'Workout'; minutes = 60; rows = (plan?.exercises ?? []).map(fromPlan); } });
  function edit() {
    rows = (shown?.workout_snapshot?.exercises ?? []).map((ex) => ({ id: ex.exercise_id, key: ex.catalog_key ?? null, name: ex.name, note: ex.note ?? '', ...has(ex, ex.exercise_type === 'time', ex.sets ?? []),
      sets: (ex.sets ?? []).map((set) => ({ value: (ex.exercise_type === 'time' ? set.seconds_completed : set.reps_completed) ?? null, kg: set.weight ?? ex.weight_before ?? 0, distance: set.distance ?? null, type: set.type ?? 'working', rir: set.rir ?? null })) }));
    notes = shown?.workout_snapshot?.notes ?? ''; task.error = ''; editing = true;
  }
  const read = (input: HTMLInputElement, max: number) => { const n = Number(input.value.trim().replace(',', '.')); return input.value.trim() && Number.isFinite(n) && n > 0 ? Math.min(max, n) : null; };
  async function save() {
    if (!rows.some((ex) => ex.sets.some((set) => set.value))) { task.error = adding ? 'Fill in at least one set.' : 'Keep at least one set, or erase the workout instead.'; return; }
    if (adding) {
      const ok = await task.run(async () => {
        const used = rows.filter((ex) => ex.sets.some((set) => set.value)), names = new Map(used.map((ex) => [ex.name, { id: ex.id, key: ex.key }]));
        await addPast(app, { date, name: title.trim() || 'Workout', seconds: (minutes ?? 0) * 60, note: notes.trim(), ...(toMinutes(start) != null ? { start: toMinutes(start)! } : {}),
          exercises: used.map((ex) => ({ name: ex.name, note: ex.note.trim(), sets: ex.sets.filter((set) => set.value).map((set) => ({ reps: ex.timed ? null : set.value, seconds: ex.timed ? set.value : null, kg: ex.loads ? set.kg : 0, distance: set.distance ?? 0, kind: set.type as SetKind, rir: set.rir })) })) }, names);
      }, 'Workout added');
      if (ok) onclose();
      return;
    }
    if (await task.run(() => app.amendLog(Object.fromEntries(rows.map((ex) => [ex.id, { note: ex.note.trim(), sets: ex.sets.map((set) => ({ ...(ex.timed ? { seconds_completed: set.value, ...(ex.loads && set.kg ? { weight: set.kg } : {}), ...(ex.covers && set.distance ? { distance: set.distance } : {}) } : { reps_completed: set.value, weight: set.kg }), type: set.type, rir: set.rir })) }])), notes.trim()))) editing = false;
  }
  async function pick(choice: Exercise | Variation) {
    await task.run(async () => { const ex = await app.ownExercise(choice); if (!rows.some((row) => row.id === ex.id || row.name === ex.name)) rows.push(fromPlan(ex)); });
    picking = false;
  }
  async function erase() {
    if (!shown || !(await confirm({ title: 'Erase this workout?', body: 'Its sets and records are removed. A load increase it earned is taken back.', yes: 'Erase', no: 'Keep it' }))) return;
    if (await task.run(() => eraseLog(app, shown!))) onclose();
  }
  const VERDICT = { best: 'New best', above: 'Stronger than expected', as_expected: 'As expected', below: 'Below normal', first: 'First time' };
</script>
{#snippet actions()}
  {#if editing}<button type="button" class="btn" disabled={task.busy} onclick={() => adding ? onclose() : editing = false}>{adding ? 'Cancel' : 'Discard changes'}</button><button type="button" class="btn solid" disabled={task.busy} onclick={save}>{task.busy ? 'Saving…' : adding ? 'Add workout' : 'Save changes'}</button>
  {:else}{#if app.detailed && !waiting && shown && isFinished(shown)}<button type="button" class="btn" onclick={edit}>Edit sets</button>{/if}<button type="button" class="btn solid" onclick={onclose}>Done</button>{/if}
{/snippet}
<Sheet title={adding ? 'Add a workout' : editing ? 'Edit workout' : fresh ? 'Workout saved' : nice(shown?.template_name_snapshot) || 'Workout'} subtitle={adding ? dateLong(date) : [fresh || editing ? nice(shown?.template_name_snapshot) : '', dateLong(shown!.workout_date), shown!.started_minute != null ? clock(shown!.started_minute) : ''].filter(Boolean).join(', ')} {onclose} busy={task.busy} footer={actions} tall wide>
  <Notice text={task.error} />
  {#if !editing && shown && total}
    {#if waiting}<p class="small">Saved on this device. It is sent when you are online, and can be edited after that.</p>{/if}
    <div class="field total"><Glow name={nice(shown.template_name_snapshot) || 'Workout'} peaks={shares(sessions.map((s) => s.volume || s.seconds * 6))} /><dl class="tiles"><div><dt>Time</dt><dd>{span(Math.max(1, (shown.duration_seconds ?? 0) / 60))}</dd></div><div><dt>Sets</dt><dd>{total.sets}</dd></div>{#if total.volume}<div><dt>Volume</dt><dd>{formatVolume(total.volume, units)}</dd></div>{/if}<div><dt>Records</dt><dd>{total.records.length}</dd></div></dl></div>
    {#if after}<div class="stack tight"><h3>{after.title}</h3>{#each after.lines as line}<p class="small">{line}</p>{/each}</div>
    {:else if total.volumeChange != null && Math.abs(total.volumeChange) >= .005}<p>{percent(Math.abs(total.volumeChange))} {total.volumeChange > 0 ? 'more' : 'less'} volume than the last time you did this workout.</p>{/if}
    {#if app.schemaVersion >= 20270101 && !waiting && isFinished(shown)}
      <div class="stack tight"><span class="small b">How hard was it? 10 is everything you had.</span><div class="ten" role="group" aria-label="Effort">{#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as n}<button type="button" class="btn" aria-pressed={shown.effort === n} onclick={() => task.run(() => rate(shown!, { effort: n }))}>{n}</button>{/each}</div></div>
      <Pick label="Did you enjoy it?" options={[[1, 'No'], [2, '2'], [3, 'OK'], [4, '4'], [5, 'Loved it']]} value={shown.enjoyment ?? undefined} onpick={(n) => task.run(() => rate(shown!, { enjoyment: n }))} />
    {/if}
    {#if total.records.length}<Section title="New records"><ul class="list">{#each total.records as row}<li class="item"><span class="grow"><span class="b">{nice(row.name)}</span><span class="small">{row.prs.map((pr) => RECORDS[pr] ?? pr).join(', ')}</span></span><span class="num">{row.kg && !row.timed ? `${formatLoad(row.kg, units)} × ${row.reps}` : row.kg ? formatLoad(row.kg, units) : row.reps ? `${row.reps} reps` : ''}{row.distance ? ` ${formatDistance(row.distance, units)}` : ''}</span></li>{/each}</ul></Section>{/if}
    <Section title="Exercises"><ul class="list">{#each sessions as s, i (i)}
      {@const said = after?.lifts.find((row) => row.name === s.name)}{@const rests = restsOf(s).filter((n): n is number => n != null)}
      <li><button type="button" class="item top" onclick={() => app.openLift = { id: s.id, name: s.name, catalog_key: s.catalog_key, setup_label: s.setup_label }}><span class="grow"><span class="b">{nice(s.name)}</span><span class="num">{s.sets.map((set) => `${set.kind === 'warmup' ? 'w ' : ''}${describe(set)}${set.rir != null ? ` @${set.rir}` : ''}${set.prs.length ? ' ★' : ''}`).join(', ') || 'No sets'}</span>
        <span class="small">{[said?.verdict ? VERDICT[said.verdict] : '', rests.length ? `about ${timer(rests.reduce((a, b) => a + b, 0) / rests.length)} rest` : '', s.pain ? `pain ${s.pain.level} of 5` : '', s.note].filter(Boolean).join(', ')}</span>
        {#if said?.next}<span class="small">Next time: {said.next.kg ? `${formatLoad(said.next.kg, units)} × ` : ''}{said.next.reps}. {said.next.why}</span>{/if}</span></button></li>{/each}</ul></Section>
    {#if total.muscles.length}<Section title="Muscles worked" about="Each muscle gets its share of a set, so a press counts fully for the chest and partly for the triceps.">{#each total.muscles.slice(0, 8) as [id, sets]}<Meter label={muscleName(id)} value={sets} max={peak} text={many(round(sets), 'set')} />{/each}</Section>{/if}
    {#if shown.workout_snapshot?.notes}<Section title="Note"><p style="white-space:pre-wrap">{shown.workout_snapshot.notes}</p></Section>{/if}
    {#if shown.workout_snapshot?.amended}<p class="small">Edited after it was finished.</p>{/if}
    <button type="button" class="btn danger" style="align-self:flex-start" onclick={erase}>Erase this workout</button>
  {:else}
    {#if adding}<Field label="Name"><input maxlength="40" bind:value={title} /></Field><div class="grid2"><Num label="Minutes" value={minutes} empty whole max={600} step={5} onchange={(n) => minutes = n} /><Field label="Started at"><input type="time" bind:value={start} /></Field></div>{/if}
    {#each rows as ex, at (ex.id)}
      <section class="card"><div class="row between"><h3>{nice(ex.name)}</h3>{#if adding}<button type="button" class="link small" onclick={() => rows.splice(at, 1)}>Remove</button>{/if}</div>
        {#each ex.sets as set, i}
          <div class="set"><span class="small">{i + 1}</span>
            {#if ex.loads}<label><input inputmode="decimal" aria-label={`${ex.name} set ${i + 1} weight`} value={toDisplayLoad(set.kg, units)} onchange={(e) => { set.kg = Math.min(500, fromDisplayLoad(read(e.currentTarget, 2000) ?? 0, units)); e.currentTarget.value = String(toDisplayLoad(set.kg, units)); }} />{units}</label>{/if}
            {#if ex.covers}<label><input inputmode="decimal" aria-label={`${ex.name} set ${i + 1} distance`} value={set.distance ? toDisplayDistance(set.distance, units, ex.long) : ''} placeholder="–" onchange={(e) => { const n = read(e.currentTarget, MAX_DISTANCE); set.distance = n ? Math.min(MAX_DISTANCE, fromDisplayDistance(n, units, ex.long)) : null; e.currentTarget.value = set.distance ? String(toDisplayDistance(set.distance, units, ex.long)) : ''; }} />{distanceUnit(units, ex.long)}</label>{/if}
            <label><input inputmode="numeric" aria-label={`${ex.name} set ${i + 1} ${ex.timed ? 'seconds' : 'reps'}`} value={set.value ?? ''} placeholder="–" onchange={(e) => { const n = read(e.currentTarget, ex.timed ? 5999 : 999); set.value = n ? Math.round(n) || null : null; e.currentTarget.value = String(set.value ?? ''); }} />{ex.timed ? 's' : 'reps'}</label>
            <select aria-label={`${ex.name} set ${i + 1} type`} bind:value={set.type}><option value="working">Work</option><option value="warmup">Warm-up</option><option value="drop">Drop</option><option value="failure">Failure</option></select></div>
        {/each}
        <button type="button" class="btn" disabled={ex.sets.length >= MAX_SETS_LOGGED} onclick={() => ex.sets.push({ value: null, kg: ex.sets.at(-1)?.kg ?? 0, distance: null, type: 'working', rir: null })}>Add a set</button>
        <input aria-label={`${ex.name} note`} placeholder="Note" maxlength="500" bind:value={ex.note} /></section>
    {/each}
    {#if adding}{#if picking}<Section title="Add an exercise"><Picker exclude={rows.map((ex) => ex.id)} busy={task.busy} onpick={pick} /></Section>{:else}<button type="button" class="btn wide" onclick={() => picking = true}>Add an exercise</button>{/if}{/if}
    <Field label="Workout note"><textarea rows="3" maxlength="2000" bind:value={notes}></textarea></Field>
    <p class="small">{adding ? 'It counts for your history, records and recovery. Your next loads do not change.' : 'Clear the reps to remove a set. Records are worked out again when you save. Your next loads do not change.'}</p>
  {/if}
</Sheet>
<style>
  .total { padding: 110px 22px 22px; } .total dt { color: rgb(255 255 255 / .84); }
  .set { display: flex; align-items: center; gap: 8px; } .set > span { width: 16px; } .set label { display: flex; align-items: center; gap: 5px; flex: 1; min-width: 0; font-size: .9rem; color: var(--soft); } .set select { flex: 1; } .set :is(input, select) { padding-inline: 10px; color: #fff; font-size: 1rem; }
  .ten { display: grid; grid-template-columns: repeat(10, 1fr); gap: 4px; } .ten .btn { padding: 0; min-width: 0; min-height: 0; aspect-ratio: 1; max-height: 44px; width: 100%; } @media (max-width: 420px) { .ten { grid-template-columns: repeat(5, 1fr); } .ten .btn { aspect-ratio: auto; height: 42px; } }
  .top { align-items: flex-start; }
</style>
