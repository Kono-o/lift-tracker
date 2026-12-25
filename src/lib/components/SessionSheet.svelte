<script lang="ts">
  import type { Exercise, Template } from '$lib/db';
  import type { Movement } from '$lib/training/library';
  import type { LoadUnits } from '$lib/units';
  import { estimateSeconds, trimToFit, type SessionDetail } from '$lib/workout/detail';
  import ExercisePicker from './ExercisePicker.svelte';
  import Sheet from './Sheet.svelte';
  /** Changes for this session only: less time, one more exercise, a note. */
  let { planned, detail, started, library, detailed, units, busy = false, error = null, ontrim, onadd, onnote, onclose }: {
    /** The plan with swaps applied but before any trimming. */
    planned: Template; detail: SessionDetail; started: Set<string>; library: Exercise[]; detailed: boolean; units: LoadUnits;
    busy?: boolean; error?: string | null;
    ontrim: (trim: Record<string, number>) => void; onadd: (choice: Exercise | Movement) => void; onnote: (text: string) => void; onclose: () => void;
  } = $props();
  const minutes = (list: Exercise[]) => Math.round(list.reduce((sum, ex) => sum + (ex.target_sets ? estimateSeconds(ex) : 0), 0) / 60);
  const full = $derived(minutes(planned.exercises));
  const now = $derived(planned.exercises.map((ex) => ({ ex, sets: detail.trim[ex.id] ?? ex.target_sets })));
  const current = $derived(minutes(now.map(({ ex, sets }) => ({ ...ex, target_sets: sets }))));
  const options = $derived([20, 30, 45, 60].filter((n) => n < full));
  let adding = $state(false);
  function restore(id: string) {
    const trim = { ...detail.trim };
    delete trim[id];
    ontrim(trim);
  }
</script>

<Sheet title="Adjust this session" subtitle="Your routine stays as it is." {onclose} {busy}>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if options.length || Object.keys(detail.trim).length}
    <h3>Short on time?</h3>
    <div class="times">
      {#each options as n}<button type="button" onclick={() => ontrim(trimToFit(planned.exercises, n, started))}>{n} min</button>{/each}
      <button type="button" disabled={!Object.keys(detail.trim).length} onclick={() => ontrim({})}>Full, {full} min</button>
    </div>
    <p class="muted">Cuts accessory sets first and keeps your main lift. Loads don't go up from a shortened exercise.</p>
  {/if}
  <h3>About {current} minutes</h3>
  <ul>{#each now as { ex, sets } (ex.id)}
    <li class:out={!sets}><span>{ex.name}</span><span>{sets ? `${sets} ${sets === 1 ? 'set' : 'sets'}` : 'Left out'}{sets && sets !== ex.target_sets ? ` of ${ex.target_sets}` : ''}</span>
      {#if sets !== ex.target_sets}<button type="button" aria-label={`Restore ${ex.name}`} onclick={() => restore(ex.id)}>Restore</button>{/if}</li>
  {/each}</ul>
  {#if adding}<h3>Add an exercise</h3><ExercisePicker {library} exclude={planned.exercises.map((ex) => ex.id)} {units} {busy} onpick={(choice) => { adding = false; onadd(choice); }} />
  {:else}<button type="button" class="wide" disabled={busy} onclick={() => adding = true}>{busy ? 'Adding…' : 'Add an exercise'}</button>{/if}
  {#if detailed}<label>Workout note<textarea rows="3" maxlength="2000" placeholder="Sleep, energy, anything worth remembering" value={detail.note} onchange={(e) => onnote(e.currentTarget.value)}></textarea></label>{/if}
</Sheet>

<style>
  h3{margin:18px 0 8px;font-size:15px;font-weight:600}h3:first-child{margin-top:4px}
  .times{display:flex;flex-wrap:wrap;gap:8px}.times button,.wide{min-height:46px;padding:0 16px;border:1px solid var(--app-outline-strong);border-radius:var(--app-radius-control);font-size:14px;font-weight:550}
  .times button:hover:enabled,.wide:hover:enabled{background:var(--app-surface-3)}button:disabled{opacity:.45}
  .wide{width:100%;margin-top:14px}.muted{margin-top:8px;color:var(--app-fg-secondary);font-size:13px;line-height:1.45}.error{color:var(--app-danger);font-size:14px}
  li{display:flex;align-items:center;gap:12px;min-height:44px;border-top:1px solid var(--app-outline);font-size:15px}li span:first-child{flex:1;min-width:0}li span+span{color:var(--app-fg-secondary);font-size:14px;font-variant-numeric:tabular-nums}
  li.out span:first-child{color:var(--app-fg-muted);text-decoration:line-through}li button{min-height:44px;padding:0 4px;color:var(--app-accent);font-size:14px}
  label{display:block;margin-top:18px;font-size:13px;color:var(--app-fg-secondary)}
  textarea{width:100%;margin-top:6px;padding:10px;border:1px solid var(--app-outline);border-radius:var(--app-radius-compact);background:var(--app-canvas);color:var(--app-fg-primary);font-size:16px;line-height:1.4;resize:vertical}
</style>
