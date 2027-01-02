<script lang="ts">
  import { ARCHIVE_SCHEMA, db, SESSION_SCHEMA, storedSchemaVersion, supabase } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, many } from '$lib/app/fmt';
  import { toDateStr } from '$lib/dates';
  import { saveFile } from '$lib/saveFile';
  import { keyOf, logKey } from '$lib/training/analytics';
  import { ARCHIVE_LIMIT, readArchive, type Archive } from '$lib/training/archive';
  import { exportCsv, importedExercises, importedLog, MAX_IMPORT_BYTES, parseTrainingCsv, type ImportResult } from '$lib/training/csv';
  import { training } from '$lib/training/store.svelte';
  import type { LoadUnits } from '$lib/units';
  import Meter from '$lib/ui/Meter.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { explain, Task } from '$lib/ui/task.svelte';
  /** Bring a history in from another app, and take all of it out again. */
  const app = useApp(), task = new Task(), backups = $derived(app.schemaVersion >= ARCHIVE_SCHEMA), pending = $derived(app.waitingFinishes.length > 0 || app.changes.length > 0 || app.workoutState === 'active'), offline = $derived(app.offlineMode);
  let text = '', input = $state<HTMLInputElement>();
  let archive = $state.raw<Archive | null>(null), found = $state.raw<ImportResult | null>(null), unit = $state<LoadUnits>('kg'), done = $state(''), at = $state(0), step = $state('');
  const taken = $derived(new Set(training.logs.map(logKey)));
  // A day with work logged here or by another app stays as it is. An import that stopped halfway can still finish its own days.
  const closed = $derived(new Set(training.logs.filter((log) => log.workout_snapshot?.imported_from !== found?.app).map((log) => log.workout_date)));
  const fresh = $derived(found?.workouts.filter((day) => !closed.has(day.date) && !taken.has(keyOf(day.date, day.session ?? 1)) && day.date <= toDateStr(new Date())) ?? []);
  const plain = (name: string) => name.trim().toLowerCase();
  const known = $derived(new Set(app.exerciseLibrary.map((ex) => plain(ex.name)))), created = $derived([...importedExercises(fresh).entries()].filter(([key]) => !known.has(key)));
  function read() { task.error = ''; try { found = parseTrainingCsv(text, unit, storedSchemaVersion() >= SESSION_SCHEMA); } catch (cause) { found = null; task.error = cause instanceof Error ? cause.message : 'This file could not be read.'; } }
  async function choose() {
    const file = input?.files?.[0]; if (input) input.value = '';
    if (!file) return;
    archive = found = null; done = ''; unit = app.units;
    await task.run(async () => {
      const json = file.name.toLowerCase().endsWith('.json') || file.type === 'application/json';
      if (file.size > (json ? ARCHIVE_LIMIT : MAX_IMPORT_BYTES)) throw new Error(json ? 'Backups can be up to 16 MB.' : 'CSV files can be up to 12 MB.');
      if (json && !backups) throw new Error('Restoring needs an update of the server first.');
      if (json) { let raw: unknown; try { raw = JSON.parse(await file.text()); } catch { throw new Error('This is not a Lift Tracker backup.'); } archive = readArchive(raw); } else text = await file.text();
    });
    if (!task.error && !archive && text) read();
  }
  const restore = () => task.run(async () => {
    const { data, error } = await supabase.rpc('restore_archive', { p_archive: archive });
    if (error) throw error;
    if (data !== true) throw new Error('Restore was not confirmed. Check the account before trying again.');
    archive = null; done = 'Everything is back.';
    await app.loadData(); await training.sync(true);
  });
  async function run() {
    if (!found || task.busy) return;
    const { app: from } = found, days = fresh;
    let added = 0; at = 0;
    task.busy = true; task.error = '';
    try {
      const ids = new Map(app.exerciseLibrary.map((ex) => [plain(ex.name), ex.id])), keys = new Map(app.exerciseLibrary.map((ex) => [plain(ex.name), ex.catalog_key]));
      step = 'Adding exercises';
      const rows = created.map(([, row]) => ({ ...row, increment: row.exercise_type === 'reps' ? 2.5 : 0, rest_minutes: 2, rest_seconds: 0 }));
      for (let i = 0; i < rows.length; i += 100) for (const ex of await db.createExercises(rows.slice(i, i + 100))) { ids.set(plain(ex.name), ex.id); keys.set(plain(ex.name), ex.catalog_key); }
      step = 'Adding workouts';
      for (let i = 0; i < days.length; i += 25) { added += (await db.importLogs(days.slice(i, i + 25).map((day) => importedLog(day, (name) => ids.get(plain(name)), from, (name) => keys.get(plain(name)))))).length; at = Math.min(days.length, i + 25); }
      step = 'Working out records';
      await db.refreshRecords().catch((cause) => console.warn('records refresh failed', cause));
      done = `${many(added, 'workout')} added from ${from}.`; found = null; text = '';
    } catch (cause) {
      // Finished batches stay. Choosing the file again continues where this stopped.
      task.error = `${added ? `${many(added, 'workout')} went in before this stopped. Import the same file again to add the rest. ` : ''}${explain(cause)}`;
    } finally { await training.sync(true).catch(() => {}); await app.refresh().catch(() => {}); task.busy = false; step = ''; }
  }
  const save = (kind: 'csv' | 'json') => { done = ''; return task.run(async () => {
    const stamp = toDateStr(new Date());
    if (kind === 'json') {
      const { data, error } = await supabase.rpc('account_archive'); if (error) throw error;
      const body = JSON.stringify(readArchive(data));
      if (new Blob([body]).size > ARCHIVE_LIMIT) throw new Error('Your history is larger than a backup can be. Use the API to export it.');
      await saveFile(`lift-tracker-${stamp}.backup.json`, body, 'application/json');
      done = 'Backup saved. It holds health data, so keep it somewhere private.'; return;
    }
    await training.sync();
    await saveFile(`lift-tracker-${stamp}.csv`, exportCsv(training.logs), 'text/csv');
    done = training.stale ? 'Saved what was loaded last. Export again when you are online to have everything.' : 'Workouts saved.';
  }); };
</script>
<Page title="Your data" parent="you">
  <input type="file" class="sr" tabindex="-1" aria-label="File to bring in" accept=".csv,.json,application/json,text/csv,text/plain" disabled={task.busy || offline} bind:this={input} onchange={choose} />
  <Notice text={found || archive ? '' : task.error} />{#if done}<p class="b" role="status">{done}</p>{/if}
  {#if offline}<p class="small">You are offline. Exporting workouts still works.</p>{:else if pending}<p class="small">Finish your workout and let everything sync before you back up or restore.</p>{/if}
  <div class="cols half"><Section title="Bring in"><ul class="list">
      <li class="line"><div><p class="b">Another app</p><p class="small">Strong, Hevy, FitNotes or any CSV with a date, an exercise, weight and reps. Days you already logged here are never touched.</p></div><button type="button" class="btn solid" disabled={task.busy || offline} onclick={() => input?.click()}>Choose a CSV file</button>
        <details><summary class="link">Where do I find it?</summary><dl>{#each [['Strong', 'Settings, then Export Strong Data'], ['Hevy', 'Settings, then Export and Import Data, then Export Workouts'], ['FitNotes', 'Settings, then Spreadsheet Export, then Workout Data'], ['Something else', 'One row for each set, with a header on top']] as [name, where]}<dt>{name}</dt><dd>{where}</dd>{/each}</dl></details></li>
      <li class="line"><div><p class="b">A backup of this app</p><p class="small">Only into an account without workouts or routines. Your username and password stay.</p></div><button type="button" class="btn" disabled={task.busy || offline || !backups} onclick={() => input?.click()}>Choose a backup file</button></li></ul></Section>
  <Section title="Take out"><ul class="list">
      <li class="line"><div><p class="b">Every set as a spreadsheet</p><p class="small">{training.logs.length ? 'A CSV that other apps can read too.' : 'There are no workouts to export yet.'}</p></div><button type="button" class="btn" disabled={task.busy || !training.logs.length} onclick={() => save('csv')}>Export workouts as CSV</button></li>
      <li class="line"><div><p class="b">Everything</p><p class="small">Routines, workouts, body, sleep and settings, to restore later.</p></div><button type="button" class="btn" disabled={task.busy || offline || pending || !backups} onclick={() => save('json')}>Back up account</button></li></ul></Section></div>
</Page>
{#if archive}{@const s = archive.sections}<Sheet title="Restore this backup?" subtitle={`${archive.account.username}, ${dateShort(archive.exported_at.slice(0, 10))}`} onclose={() => archive = null} busy={task.busy}>
  <Notice text={task.error} /><dl class="tiles"><div><dt>Workouts</dt><dd>{s.workout_history.length}</dd></div><div><dt>Routines</dt><dd>{s.routines.length}</dd></div><div><dt>Weigh-ins</dt><dd>{s.body_readings.length}</dd></div><div><dt>Metric entries</dt><dd>{s.stat_logs.length}</dd></div></dl>
  <p>This works only while this account is empty. The saved profile and settings replace the ones here.</p>
  {#snippet footer()}<button type="button" class="btn" disabled={task.busy} onclick={() => archive = null}>Cancel</button><button type="button" class="btn solid" disabled={task.busy || offline || pending} onclick={restore}>{task.busy ? 'Restoring…' : 'Restore'}</button>{/snippet}</Sheet>{/if}
{#if found}<Sheet title={`${many(fresh.length, 'new workout')}`} subtitle={`From ${found.app}`} onclose={() => found = null} busy={task.busy}>
  <Notice text={task.error} />
  {#if task.busy}<Meter label={step} value={at} max={fresh.length || 1} text={`${at} of ${fresh.length}`} /><p class="small">Keep the app open.</p>
  {:else}<p>{dateShort(found.workouts[0].date)} to {dateShort(found.workouts[found.workouts.length - 1].date)}.{created.length ? ` ${many(created.length, 'exercise')} will be added to yours.` : ''}</p>
    {#if found.workouts.length > fresh.length}<p class="small">{many(found.workouts.length - fresh.length, 'workout')} from days you already have stay out.</p>{/if}{#if found.skipped}<p class="small">{many(found.skipped, 'row')} without reps or time {found.skipped === 1 ? 'is' : 'are'} left out.</p>{/if}
    {#if found.needsUnit}<Pick label="Weights in the file are in" options={[['kg', 'kg'], ['lb', 'lb']]} value={unit} onpick={(v) => { unit = v; read(); }} />{/if}{/if}
  {#snippet footer()}<button type="button" class="btn" disabled={task.busy} onclick={() => found = null}>Cancel</button><button type="button" class="btn solid" disabled={task.busy || !fresh.length} onclick={run}>{task.busy ? 'Working…' : 'Import'}</button>{/snippet}</Sheet>{/if}
<style>
  .line { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px; padding: 16px 0; } .line > div { flex: 1 1 15rem; } .line .small { margin-top: 2px; } details { flex: 1 0 100%; }
  dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px 20px; padding-top: 10px; } dt { font-weight: 520; } dd { color: var(--soft); }
</style>
