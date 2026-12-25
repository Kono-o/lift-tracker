<script lang="ts">
  import { db, formatDbError, type Exercise } from '$lib/db';
  import { toDateStr } from '$lib/dates';
  import { exportCsv, importedExercises, importedLog, MAX_IMPORT_BYTES, parseTrainingCsv, type ImportResult } from '$lib/training/csv';
  import { training } from '$lib/training/store.svelte';
  import { saveFile } from '$lib/saveFile';
  import type { LoadUnits } from '$lib/units';
  /** Bring a history in from another app, and take all of it out again. */
  let { library, units, offline, onimported }: { library: Exercise[]; units: LoadUnits; offline: boolean; onimported: () => void | Promise<void> } = $props();
  let text = '';
  let found = $state.raw<ImportResult | null>(null);
  // svelte-ignore state_referenced_locally
  let unit = $state<LoadUnits>(units);
  let busy = $state(false);
  let progress = $state('');
  let error = $state('');
  let done = $state('');
  const taken = $derived(new Set(training.logs.map((log) => log.workout_date)));
  const fresh = $derived(found?.workouts.filter((day) => !taken.has(day.date) && day.date <= toDateStr(new Date())) ?? []);
  const known = $derived(new Set(library.map((ex) => ex.name.trim().toLowerCase())));
  const created = $derived([...importedExercises(fresh).entries()].filter(([key]) => !known.has(key)));

  function read() {
    error = '';
    try { found = parseTrainingCsv(text, unit); } catch (cause) { found = null; error = cause instanceof Error ? cause.message : 'This file could not be read.'; }
  }
  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    done = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) { found = null; error = 'This file is larger than 12 MB.'; return; }
    text = await file.text();
    read();
  }
  async function run() {
    if (!found || busy) return;
    const { app } = found;
    const days = fresh;
    busy = true;
    error = '';
    let added = 0;
    try {
      const ids = new Map(library.map((ex) => [ex.name.trim().toLowerCase(), ex.id]));
      progress = 'Adding exercises…';
      const rows = created.map(([, row]) => ({ ...row, increment: row.exercise_type === 'reps' ? 2.5 : 0, rest_minutes: 2, rest_seconds: 0 }));
      for (let i = 0; i < rows.length; i += 100) for (const ex of await db.createExercises(rows.slice(i, i + 100))) ids.set(ex.name.trim().toLowerCase(), ex.id);
      for (let i = 0; i < days.length; i += 25) {
        progress = `Adding workouts, ${i} of ${days.length}…`;
        added += (await db.importLogs(days.slice(i, i + 25).map((day) => importedLog(day, (name) => ids.get(name.trim().toLowerCase()), app)))).length;
      }
      progress = 'Working out records…';
      await db.refreshRecords().catch((cause) => console.warn('records refresh failed', cause));
      done = `${added} ${added === 1 ? 'workout' : 'workouts'} added from ${app}.`;
      found = null;
      text = '';
    } catch (cause) {
      // Finished batches stay. Choosing the file again continues where this stopped.
      error = `${added ? `${added} workouts were added before this stopped. Import the file again to add the rest. ` : ''}${formatDbError(cause)}`;
    } finally {
      await training.sync(true);
      await Promise.resolve(onimported()).catch(() => {});
      busy = false;
      progress = '';
    }
  }
  async function save(kind: 'csv' | 'json') {
    busy = true;
    error = done = '';
    try {
      await training.sync();
      const stamp = toDateStr(new Date());
      const body = kind === 'csv' ? exportCsv(training.logs) : JSON.stringify({
        app: 'lift-tracker', version: 1, exported_on: stamp, exercises: library.map(({ user_id: _, override: __, ...ex }) => ex),
        workouts: training.logs.map(({ user_id: _, ...log }) => log)
      }, null, 2);
      await saveFile(`lift-tracker-${stamp}.${kind}`, body, kind === 'csv' ? 'text/csv' : 'application/json');
      if (training.stale) done = 'Exported from this device. Reconnect and export again to include work from other devices.';
    } catch (cause) { error = cause instanceof Error ? cause.message : 'The file could not be saved.'; }
    finally { busy = false; }
  }
</script>

<section>
  <h3>Your data</h3>
  <div class="row"><button disabled={busy || !training.logs.length} onclick={() => save('csv')}>Export CSV</button><button disabled={busy || !training.logs.length} onclick={() => save('json')}>Export JSON</button></div>
  <label class="file" class:off={busy || offline}>Import from Strong or Hevy<input type="file" accept=".csv,text/csv,text/plain" disabled={busy || offline} onchange={(e) => choose(e.currentTarget)} /></label>
  {#if found}
    <div class="found">
      <p><strong>{found.app}: {fresh.length} new {fresh.length === 1 ? 'workout' : 'workouts'}</strong></p>
      <p>{found.workouts[0].date} to {found.workouts[found.workouts.length - 1].date}. {created.length} new {created.length === 1 ? 'exercise' : 'exercises'}.</p>
      {#if found.workouts.length > fresh.length}<p>{found.workouts.length - fresh.length} days already have a log here and will stay as they are.</p>{/if}
      {#if found.skipped}<p>{found.skipped} rows without reps or time will be left out.</p>{/if}
      {#if found.needsUnit}<div class="row" role="group" aria-label="Weights in the file are in">Weights are in {#each ['kg', 'lb'] as const as u}<button aria-pressed={unit === u} disabled={busy} onclick={() => { unit = u; read(); }}>{u}</button>{/each}</div>{/if}
      <div class="row"><button disabled={busy} onclick={() => found = null}>Cancel</button><button class="primary" disabled={busy || !fresh.length} onclick={run}>{busy ? progress || 'Working…' : 'Import'}</button></div>
    </div>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if done}<p role="status">{done}</p>{/if}
</section>

<style>
  section{display:flex;flex-direction:column;gap:10px;padding:14px 0;font-size:14px}h3{font-size:15px;font-weight:600}
  .row{display:flex;align-items:center;gap:8px}button,.file{flex:1;display:grid;place-items:center;min-height:46px;padding:0 12px;border:1px solid var(--app-outline-strong);border-radius:var(--app-radius-control);font-size:14px;font-weight:550;cursor:pointer}
  button:hover:enabled,.file:hover{background:var(--app-surface-3)}button:disabled,.off{opacity:.45;cursor:default}.file input{position:absolute;width:1px;height:1px;opacity:0}.file:focus-within{outline:2px solid var(--app-fg-primary);outline-offset:2px}
  [aria-pressed=true],.primary{background:var(--app-fg-primary);color:var(--app-canvas);border-color:transparent}.primary:hover:enabled{background:var(--app-fg-secondary-strong)}
  .found{display:flex;flex-direction:column;gap:6px;padding:14px;border-radius:var(--app-radius-card);background:var(--app-surface-2)}.found .row{margin-top:6px}p{line-height:1.45;color:var(--app-fg-secondary)}p strong{color:var(--app-fg-primary);font-weight:600}.error{color:var(--app-danger)}
</style>
