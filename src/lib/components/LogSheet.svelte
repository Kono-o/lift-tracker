<script lang="ts">
  import type { WorkoutHistory, WorkoutSetInput } from '$lib/db';
  import { Plus } from '@lucide/svelte';
  import Sheet from './Sheet.svelte';
  import { summarize } from '$lib/training/analytics';
  import { muscleName } from '$lib/training/library';
  import { formatLoad, formatVolume, fromDisplayLoad, toDisplayLoad, type LoadUnits } from '$lib/units';
  import { MAX_SETS_LOGGED } from '$lib/workout/detail';
  import { parseDateStr } from '$lib/dates';
  /** A finished workout: what it added up to, and a form to correct it. */
  let { log, logs, units, fresh = false, canEdit, onsave, onclose }: {
    log: WorkoutHistory; logs: WorkoutHistory[]; units: LoadUnits; fresh?: boolean; canEdit: boolean;
    onsave: (exercises: Record<string, { sets: WorkoutSetInput[]; note: string }>, notes: string) => Promise<void>; onclose: () => void;
  } = $props();
  const total = $derived(summarize(log, logs));
  const minutes = $derived(Math.max(1, Math.round((log.duration_seconds ?? 0) / 60)));
  const when = $derived(parseDateStr(log.workout_date)?.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) ?? '');
  const RECORDS: Record<string, string> = { weight: 'heaviest set', reps: 'most reps at this load', e1rm: 'best estimated max', time: 'longest set' };
  const peak = $derived(total.muscles[0]?.[1] ?? 1);
  type Row = { value: number | null; kg: number; type: string; rir: number | null };
  let editing = $state(false);
  let saving = $state(false);
  let error = $state('');
  let notes = $state('');
  let rows = $state<{ id: string; name: string; timed: boolean; note: string; sets: Row[] }[]>([]);
  function edit() {
    rows = (log.workout_snapshot?.exercises ?? []).map((ex) => ({
      id: ex.exercise_id, name: ex.name, timed: ex.exercise_type === 'time', note: ex.note ?? '',
      sets: (ex.sets ?? []).map((set) => ({ value: (ex.exercise_type === 'time' ? set.seconds_completed : set.reps_completed) ?? null, kg: set.weight ?? ex.weight_before ?? 0, type: set.type ?? 'working', rir: set.rir ?? null }))
    }));
    notes = log.workout_snapshot?.notes ?? '';
    error = '';
    editing = true;
  }
  const read = (input: HTMLInputElement, max: number) => {
    const n = Number(input.value.trim().replace(',', '.'));
    return input.value.trim() && Number.isFinite(n) && n > 0 ? Math.min(max, n) : null;
  };
  async function save() {
    if (!rows.some((ex) => ex.sets.some((set) => set.value))) { error = 'Keep at least one set, or erase the workout instead.'; return; }
    saving = true;
    error = '';
    try {
      await onsave(Object.fromEntries(rows.map((ex) => [ex.id, { note: ex.note.trim(), sets: ex.sets.map((set) => ({
        ...(ex.timed ? { seconds_completed: set.value } : { reps_completed: set.value, weight: set.kg }), type: set.type, rir: set.rir })) }])), notes.trim());
      editing = false;
    } catch (cause) { error = cause instanceof Error ? cause.message : (cause as { message?: string })?.message ?? 'Could not save the correction.'; }
    finally { saving = false; }
  }
</script>

{#snippet actions()}
  {#if editing}<button type="button" disabled={saving} onclick={() => editing = false}>Discard changes</button><button type="button" class="primary" disabled={saving} onclick={save}>{saving ? 'Saving…' : 'Save changes'}</button>
  {:else}{#if canEdit}<button type="button" onclick={edit}>Edit sets</button>{/if}<button type="button" class="primary" onclick={onclose}>Done</button>{/if}
{/snippet}
<Sheet title={editing ? 'Edit workout' : fresh ? 'Workout saved' : log.template_name_snapshot ?? 'Workout'} subtitle={fresh && !editing ? log.template_name_snapshot ?? '' : when} {onclose} busy={saving} footer={actions}>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if !editing}
    <dl>
      <div><dt>Time</dt><dd>{minutes} min</dd></div><div><dt>Sets</dt><dd>{total.sets}</dd></div>
      {#if total.volume}<div><dt>Volume</dt><dd>{formatVolume(total.volume, units)}</dd></div>{/if}
    </dl>
    {#if total.volumeChange != null && Math.abs(total.volumeChange) >= .005}<p class="muted">{Math.abs(Math.round(total.volumeChange * 100)) || 'Under 1'}% {total.volumeChange > 0 ? 'more' : 'less'} volume than the last time you did this workout.</p>{/if}
    {#if total.records.length}
      <h3>{total.records.length === 1 ? 'New record' : `${total.records.length} exercises with new records`}</h3>
      <ul>{#each total.records as row}<li class="record"><span>{row.name}</span><span>{row.prs.map((pr) => RECORDS[pr] ?? pr).join(', ')}{row.kg ? ` · ${formatLoad(row.kg, units)} × ${row.reps}` : ''}</span></li>{/each}</ul>
    {/if}
    {#if total.muscles.length}
      <h3>Muscles worked</h3>
      <ul>{#each total.muscles.slice(0, 8) as [id, sets]}<li class="muscle"><span>{muscleName(id)}</span><i style:width={`${sets / peak * 100}%`}></i><span>{sets} {sets === 1 ? 'set' : 'sets'}</span></li>{/each}</ul>
      <p class="muted">Supporting muscles count as half a set.</p>
    {/if}
    {#if log.workout_snapshot?.notes}<h3>Note</h3><p class="note">{log.workout_snapshot.notes}</p>{/if}
    {#if log.workout_snapshot?.amended}<p class="muted">Edited after it was finished.</p>{/if}
  {:else}
    {#each rows as ex (ex.id)}
      <section>
        <h3>{ex.name}</h3>
        {#each ex.sets as set, i}
          <div class="set"><span>{i + 1}</span>
            {#if !ex.timed}<label><input inputmode="decimal" aria-label={`${ex.name} set ${i + 1} weight`} value={toDisplayLoad(set.kg, units)} onchange={(e) => { set.kg = Math.min(500, fromDisplayLoad(read(e.currentTarget, 2000) ?? 0, units)); e.currentTarget.value = String(toDisplayLoad(set.kg, units)); }} />{units}</label>{/if}
            <label><input inputmode="numeric" aria-label={`${ex.name} set ${i + 1} ${ex.timed ? 'seconds' : 'reps'}`} value={set.value ?? ''} placeholder="–" onchange={(e) => { const n = read(e.currentTarget, ex.timed ? 5999 : 999); set.value = n ? Math.round(n) || null : null; e.currentTarget.value = String(set.value ?? ''); }} />{ex.timed ? 's' : 'reps'}</label>
            <select aria-label={`${ex.name} set ${i + 1} type`} bind:value={set.type}><option value="working">Work</option><option value="warmup">Warm-up</option><option value="drop">Drop</option><option value="failure">Failure</option></select>
          </div>
        {/each}
        <button type="button" class="add" disabled={ex.sets.length >= MAX_SETS_LOGGED} onclick={() => ex.sets.push({ value: null, kg: ex.sets.at(-1)?.kg ?? 0, type: 'working', rir: null })}><Plus size={16} /> Add a set</button>
        <input class="exnote" aria-label={`${ex.name} note`} placeholder="Note" maxlength="500" bind:value={ex.note} />
      </section>
    {/each}
    <label class="all">Workout note<textarea rows="3" maxlength="2000" bind:value={notes}></textarea></label>
    <p class="muted">Clear the reps to remove a set. Records are worked out again when you save. Your next loads don't change.</p>
  {/if}
</Sheet>

<style>
  dl{display:grid;grid-template-columns:repeat(3,auto);justify-content:space-between;gap:12px;padding:6px 0}dt{font-size:13px;color:var(--app-fg-secondary)}dd{font-size:22px;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
  h3{margin:20px 0 6px;font-size:15px;font-weight:600}.muted{margin-top:8px;color:var(--app-fg-secondary);font-size:13px;line-height:1.45}.error{margin-bottom:8px;color:var(--app-danger);font-size:14px}.note{white-space:pre-wrap;font-size:14px;line-height:1.5}
  li{display:flex;align-items:center;gap:12px;min-height:38px;font-size:14px}.record{justify-content:space-between;flex-wrap:wrap;gap:0 12px;padding:8px 0;border-top:1px solid var(--app-outline)}.record span+span{color:var(--app-warning)}
  .muscle{display:grid;grid-template-columns:92px 1fr 62px;min-height:28px}.muscle i{height:8px;min-width:3px;border-radius:0 4px 4px 0;background:var(--app-accent)}.muscle span:last-child{text-align:right;color:var(--app-fg-secondary);font-variant-numeric:tabular-nums}
  section{padding-bottom:14px;border-bottom:1px solid var(--app-outline)}.set{display:flex;align-items:center;gap:8px;margin-top:6px;font-size:13px;color:var(--app-fg-secondary)}.set>span{width:16px;font-variant-numeric:tabular-nums}
  .set label{display:flex;flex:1;align-items:center;gap:6px;min-width:0}input,select,textarea{min-width:0;width:100%;min-height:44px;padding:0 10px;border:1px solid var(--app-outline);border-radius:var(--app-radius-compact);background:var(--app-canvas);color:var(--app-fg-primary);font-size:16px}
  select{flex:0 0 98px;padding-inline:6px}.exnote{margin-top:4px}textarea{padding-block:10px;margin-top:6px;line-height:1.4}.all{display:block;margin-top:16px;font-size:13px;color:var(--app-fg-secondary)}
  .add{display:flex;align-items:center;gap:6px;min-height:44px;color:var(--app-accent);font-size:14px}
  :global([data-sheet] footer button){flex:1;min-height:48px;border:1px solid var(--app-outline-strong);border-radius:var(--app-radius-control);font-size:15px;font-weight:600}:global([data-sheet] footer button.primary){border-color:transparent;background:var(--app-fg-primary);color:var(--app-canvas)}
  button:disabled{opacity:.5}
</style>
