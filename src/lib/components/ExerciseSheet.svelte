<script lang="ts">
  import type { Exercise } from '$lib/db';
  import { Plus, Trash2, Check } from '@lucide/svelte';
  import Sheet from './Sheet.svelte';
  import ExercisePicker from './ExercisePicker.svelte';
  import SeriesChart from './SeriesChart.svelte';
  import { advise, describeSets, estimated1rm, exerciseHistory, lastSession, records, setRecords } from '$lib/training/analytics';
  import { findMovement, muscleName, musclesFor, type Movement } from '$lib/training/library';
  import { BARS, PLATES, platesPerSide, warmupSets } from '$lib/training/plates';
  import { shortDateLabel } from '$lib/dates';
  import { formatLoad, formatVolume, fromDisplayLoad, toDisplayLoad, type LoadUnits } from '$lib/units';
  import { MAX_SETS_LOGGED, setKey, setLoad, setTotal, type SessionDetail, type SetTag } from '$lib/workout/detail';
  import type { WorkoutHistory } from '$lib/db';

  export type SetPatch = { reps?: number | null; seconds?: number | null; weight?: number | null; type?: SetTag | null; rir?: number | null };
  let { exercise, detail, reps, seconds, live, detailed, logs, library, inSession = [], today, units, barKg, busy = false, error = null, swappedFrom = null,
    onset, onadd, onremove, onnote, onload, onbar, onswap, onskip, onclose }: {
    exercise: Exercise; detail: SessionDetail; reps: Record<string, number>; seconds: Record<string, number>;
    live: boolean; detailed: boolean; logs: WorkoutHistory[]; library: Exercise[]; inSession?: string[]; today: string; units: LoadUnits; barKg: number;
    busy?: boolean; error?: string | null; swappedFrom?: string | null;
    onset: (index: number, patch: SetPatch) => void; onadd: (warmup?: { kg: number; reps: number }) => void; onremove: (index: number) => void;
    onnote: (text: string) => void; onload: (kg: number) => void; onbar: (kg: number) => void;
    onswap: (to: Exercise | Movement | null) => void; onskip: () => void; onclose: () => void;
  } = $props();

  const timed = $derived(exercise.exercise_type === 'time');
  const history = $derived(exerciseHistory(logs, exercise));
  const past = $derived(history.filter((s) => s.date < today));
  const last = $derived(lastSession(history, today));
  const best = $derived(records(past));
  const all = $derived(records(history));
  const muscles = $derived(musclesFor(exercise));
  const tip = $derived(findMovement(exercise.name)?.cue ?? '');
  const advice = $derived(advise(history, today, {
    kg: exercise.current_weight, increment: exercise.increment, targetReps: exercise.target_reps, targetRepsMax: exercise.target_reps_max, timed
  }));
  const tabs = $derived([...(live ? ['Sets'] : []), 'History', ...(timed ? [] : ['Loading']), ...(live ? ['Swap'] : [])]);
  // svelte-ignore state_referenced_locally
  let tab = $state(live ? 'Sets' : 'History');
  const total = $derived(setTotal(detail, exercise));
  // Warm-ups happen first, whatever order they were added in.
  const order = $derived(Array.from({ length: total }, (_, i) => i).sort((a, b) =>
    Number(detail.sets[setKey(exercise.id, b)]?.type === 'warmup') - Number(detail.sets[setKey(exercise.id, a)]?.type === 'warmup') || a - b));
  const show = (kg: number | null) => formatLoad(kg, units);
  const parse = (value: string) => { const n = Number(value.trim().replace(',', '.')); return value.trim() && Number.isFinite(n) && n >= 0 ? n : null; };
  const TAG_NAMES: Record<string, string> = { '': 'Work', warmup: 'Warm-up', drop: 'Drop', failure: 'Failure' };
  const RECORD_NAMES: Record<string, string> = { weight: 'Heaviest', reps: 'Most reps', e1rm: 'Best est. max', time: 'Longest' };
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const describe = (set: { kg: number; reps: number | null; seconds: number | null }) =>
    set.seconds ? clock(set.seconds) : set.kg ? `${show(set.kg)} × ${set.reps}` : `${set.reps} reps`;

  function setWeight(index: number, input: HTMLInputElement) {
    const value = parse(input.value);
    if (value == null) { if (!input.value.trim()) onset(index, { weight: null }); }
    else onset(index, { weight: Math.min(500, fromDisplayLoad(value, units)) });
    input.value = String(toDisplayLoad(setLoad(detail, exercise, index) ?? 0, units));
  }

  // Loading tab
  const barOptions = $derived(BARS[units]);
  const bar = $derived.by(() => {
    const shown = toDisplayLoad(barKg, units);
    return barOptions.reduce<number>((a, b) => Math.abs(b - shown) < Math.abs(a - shown) ? b : a, barOptions[0]);
  });
  let loadText = $state('');
  const loadTarget = $derived(parse(loadText) ?? toDisplayLoad(exercise.current_weight ?? 0, units));
  const side = $derived(platesPerSide(loadTarget, bar, PLATES[units]));
  const ramp = $derived(warmupSets(loadTarget, bar, units === 'lb' ? 2.5 : 1.25));

  const chart = $derived(history.slice(-40).map((s) => ({
    label: shortDateLabel(s.date), value: timed ? s.seconds : s.e1rm || s.topReps, detail: timed || !s.topKg ? '' : `${show(s.topKg)} × ${s.topReps}`
  })));
  const chartName = $derived(timed ? 'Longest set' : history.some((s) => s.e1rm) ? 'Estimated one-rep max' : 'Most reps in a set');
</script>

<Sheet title={exercise.name} subtitle={muscles.primary.map(muscleName).join(', ')} {onclose} {busy}>
  <div class="tabs" role="tablist">
    {#each tabs as name}<button type="button" role="tab" aria-selected={tab === name} onclick={() => tab = name}>{name}</button>{/each}
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}

  {#if tab === 'Sets'}
    <section class="advice">
      <div><strong>{advice.title}</strong><p>{advice.why}</p></div>
      {#if advice.kg != null && live && advice.kg !== exercise.current_weight && !Object.keys(reps).some((key) => key.startsWith(exercise.id))}
        <button type="button" class="primary" onclick={() => onload(advice.kg!)}>Use {show(advice.kg)}</button>
      {/if}
    </section>
    {#if last}<p class="last"><span>Last, {shortDateLabel(last.date)}</span> {describeSets(last, show, clock)}{last.note ? ` · “${last.note}”` : ''}</p>{/if}
    <table class="sets">
      <thead><tr><th>Set</th>{#if !timed}<th>{units}</th>{/if}<th>{timed ? 'Seconds' : 'Reps'}</th>{#if detailed}<th><abbr title="Reps left in reserve">Left</abbr></th>{/if}{#if total > exercise.target_sets}<th class="last"><span class="sr-only">Remove</span></th>{/if}</tr></thead>
      <tbody>
        {#each order as i (i)}
          {@const key = setKey(exercise.id, i)}
          {@const row = detail.sets[key]}
          {@const kg = setLoad(detail, exercise, i)}
          {@const value = timed ? seconds[key] : reps[key]}
          {@const prs = value && row?.type !== 'warmup' && past.length ? setRecords(best, timed ? { kg: 0, seconds: value } : { kg: kg ?? 0, reps: value }) : []}
          <tr class:done={!!value}>
            <td>
              {#if detailed}
                <select aria-label={`Set ${i + 1} type`} value={row?.type ?? ''} onchange={(e) => onset(i, { type: (e.currentTarget.value || null) as SetTag | null })}>
                  {#each Object.entries(TAG_NAMES).filter(([tag]) => tag !== 'warmup' || i >= exercise.target_sets) as [tag, label]}<option value={tag}>{tag ? label : `Set ${i + 1}`}</option>{/each}
                </select>
              {:else}Set {i + 1}{/if}
              {#if prs.length}<em>{RECORD_NAMES[prs[0]]}</em>{/if}
            </td>
            {#if !timed}<td><input inputmode="decimal" autocomplete="off" disabled={!detailed} aria-label={`Set ${i + 1} weight in ${units}`} value={toDisplayLoad(kg ?? 0, units)}
              onfocus={(e) => e.currentTarget.select()} onchange={(e) => setWeight(i, e.currentTarget)} /></td>{/if}
            <td><input inputmode="numeric" autocomplete="off" aria-label={`Set ${i + 1} ${timed ? 'seconds' : 'reps'}`} value={value ?? ''} placeholder={String(timed ? exercise.target_minutes * 60 + exercise.target_seconds : exercise.target_reps)}
              onfocus={(e) => e.currentTarget.select()} onchange={(e) => {
                const n = Math.min(timed ? 5999 : 999, Math.round(parse(e.currentTarget.value) ?? 0));
                onset(i, timed ? { seconds: n || null } : { reps: n || null });
                e.currentTarget.value = n ? String(n) : '';
              }} /></td>
            {#if detailed}<td><select aria-label={`Set ${i + 1} reps left in reserve`} value={row?.rir ?? ''} onchange={(e) => onset(i, { rir: e.currentTarget.value === '' ? null : Number(e.currentTarget.value) })}>
              <option value="">–</option>{#each [0, 1, 2, 3, 4, 5] as n}<option value={n}>{n === 5 ? '5+' : n}</option>{/each}
            </select></td>{/if}
            {#if total > exercise.target_sets}<td>{#if i >= exercise.target_sets}<button type="button" class="icon" aria-label={`Remove set ${i + 1}`} onclick={() => onremove(i)}><Trash2 size={17} /></button>{/if}</td>{/if}
          </tr>
        {/each}
      </tbody>
    </table>
    {#if detailed}
      <button type="button" class="wide" disabled={total >= MAX_SETS_LOGGED} onclick={() => onadd()}><Plus size={17} /> Add a set</button>
      <label class="note">Note for this exercise
        <textarea rows="2" maxlength="500" placeholder="Grip, seat height, how it felt" value={detail.notes[exercise.id] ?? ''} onchange={(e) => onnote(e.currentTarget.value)}></textarea>
      </label>
    {/if}
    {#if tip}<p class="muted">{tip}</p>{/if}
    {#if exercise.notes}<p class="muted">{exercise.notes}</p>{/if}
  {:else if tab === 'History'}
    {#if history.length}
      <SeriesChart points={chart} name={chartName} format={(v) => timed ? clock(Math.round(v)) : all.e1rm ? show(Math.round(v * 10) / 10) : `${v} reps`} />
      <dl class="tiles">
        {#if timed}<div><dt>Longest</dt><dd>{clock(all.seconds)}</dd></div>
        {:else}
          <div><dt>Best set</dt><dd>{describe({ kg: all.topKg, reps: all.topReps, seconds: null })}</dd></div>
          {#if all.e1rm}<div><dt>Est. max</dt><dd>{show(Math.round(all.e1rm * 10) / 10)}</dd></div>{/if}
          {#if all.volume}<div><dt>Best volume</dt><dd>{formatVolume(all.volume, units)}</dd></div>{/if}
        {/if}
        <div><dt>Sessions</dt><dd>{history.length}</dd></div>
      </dl>
      {#if all.repMax.length > 1}
        <h3>Rep records</h3>
        <div class="reps">{#each all.repMax.slice(0, 10) as row}<div title={row.date}><b>{row.reps}</b><span>{show(row.kg)}</span></div>{/each}</div>
      {/if}
      <h3>Sessions</h3>
      <ul class="log">
        {#each [...history].reverse().slice(0, 30) as session (session.date)}
          <li><time>{shortDateLabel(session.date)}</time><div>
            {#each session.sets as set}<span class:warm={set.kind === 'warmup'} class:pr={set.prs.length}>{describe(set)}{set.rir != null ? ` @${set.rir}` : ''}</span>{/each}
            {#if session.note}<p>{session.note}</p>{/if}
          </div></li>
        {/each}
      </ul>
      {#if history.some((s) => s.sets.some((set) => set.rir != null))}<p class="muted">@ is reps left in reserve.</p>{/if}
    {:else}<p class="empty">Finish a session with this exercise to see its progress and records.</p>{/if}
  {:else if tab === 'Loading'}
    <div class="fields">
      <label>Total ({units})<input inputmode="decimal" autocomplete="off" placeholder={String(toDisplayLoad(exercise.current_weight ?? 0, units))} bind:value={loadText} /></label>
      <label>Bar<select value={String(bar)} onchange={(e) => onbar(fromDisplayLoad(Number(e.currentTarget.value), units))}>
        {#each barOptions as option}<option value={String(option)}>{option ? `${option} ${units}` : 'No bar'}</option>{/each}
      </select></label>
    </div>
    <h3>Plates per side</h3>
    {#if side.belowBar}<p class="empty">Lighter than the bar.</p>
    {:else if side.plates.length}<div class="plates" role="img" aria-label={side.plates.join(', ') + ' ' + units + ' per side'}>
      {#each side.plates as plate}<span style:height={`${44 + 44 * Math.min(1, plate / PLATES[units][0])}px`}>{plate}</span>{/each}
    </div>{:else}<p class="empty">Empty bar.</p>{/if}
    {#if side.off > 0}<p class="muted">{side.off} {units} cannot be loaded with these plates.</p>{/if}
    <h3>Warm-up</h3>
    {#if ramp.length}
      <ul class="ramp">{#each ramp as set}
        {@const kg = fromDisplayLoad(set.load, units)}
        {@const added = order.some((i) => { const d = detail.sets[setKey(exercise.id, i)]; return d?.type === 'warmup' && d.weight === kg; })}
        <li><b>{set.load} {units}</b> × {set.reps}
          {#if live && detailed}<button type="button" disabled={added || total >= MAX_SETS_LOGGED} onclick={() => onadd({ kg, reps: set.reps })}>{#if added}<Check size={16} /> Logged{:else}Log{/if}</button>{/if}</li>
      {/each}</ul>
      <p class="muted">Warm-ups are saved but never count toward volume, targets or records.</p>
    {:else}<p class="empty">This load is light enough to start with.</p>{/if}
    {#if all.e1rm}
      <h3>What to expect</h3>
      <div class="reps">{#each [1, 3, 5, 8, 10, 12] as n}<div><b>{n}</b><span>{show(Math.round(all.e1rm / (n === 1 ? 1 : estimated1rm(1, n))))}</span></div>{/each}</div>
      <p class="muted">Loads for a hard set of that many reps, estimated from your best set.</p>
    {/if}
  {:else}
    {#if swappedFrom}<button type="button" class="wide" disabled={busy} onclick={() => onswap(null)}>Go back to {swappedFrom}</button>{/if}
    <p class="muted before">These train the same muscles. The change is for today only.</p>
    <ExercisePicker {library} exclude={[exercise.id, ...inSession]} like={exercise.name} {units} {busy} onpick={onswap} />
    <button type="button" class="wide danger" disabled={busy} onclick={onskip}>Leave this out today</button>
  {/if}
</Sheet>

<style>
  .tabs{display:flex;gap:4px;margin-bottom:14px;padding:3px;border-radius:var(--app-radius-control);background:var(--app-canvas)}
  .tabs button{flex:1;min-height:40px;border-radius:calc(var(--app-radius-control) - 3px);font-size:14px;color:var(--app-fg-secondary)}
  .tabs [aria-selected=true]{background:var(--app-surface-4);color:var(--app-fg-primary);font-weight:600}
  .advice{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 14px;border-radius:var(--app-radius-control);background:var(--app-surface-2);font-size:14px}
  .advice p{color:var(--app-fg-secondary);line-height:1.4;margin-top:2px}
  .last{margin-top:10px;font-size:14px;line-height:1.45;font-variant-numeric:tabular-nums}.last span,.muted{color:var(--app-fg-secondary)}
  .muted{font-size:13px;line-height:1.45;margin-top:10px}.error{margin-bottom:10px;color:var(--app-danger);font-size:14px}
  .sets{width:100%;margin-top:12px;border-collapse:collapse;table-layout:fixed}
  th{padding:4px;text-align:left;font-size:12px;font-weight:500;color:var(--app-fg-secondary)}th:first-child{width:34%}th.last{width:44px}
  abbr{text-decoration:none}td{padding:3px;vertical-align:top}
  em{display:block;padding:3px 0 0 6px;color:var(--app-warning);font-size:12px;font-style:normal}
  input,select,textarea{width:100%;min-width:0;min-height:44px;padding:0 10px;border:1px solid var(--app-outline);border-radius:var(--app-radius-compact);background:var(--app-canvas);color:var(--app-fg-primary);font-size:16px;font-variant-numeric:tabular-nums}
  select{padding-inline:6px}textarea{padding-block:10px;resize:vertical;line-height:1.4}
  input:disabled{border-color:transparent;background:none;color:var(--app-fg-secondary)}
  .done input,.done select{border-color:color-mix(in srgb,var(--app-accent) 45%,var(--app-outline))}
  .icon{display:grid;place-items:center;width:40px;height:44px;color:var(--app-fg-secondary)}
  .wide{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:46px;margin-top:10px;border:1px solid var(--app-outline-strong);border-radius:var(--app-radius-control);font-size:14px;font-weight:550}
  .wide.danger{color:var(--app-danger);margin-top:18px}
  .primary{flex:none;min-height:44px;padding:0 14px;border-radius:var(--app-radius-control);background:var(--app-accent);color:#071610;font-weight:650}
  button:disabled{opacity:.5}.wide:hover:enabled{background:var(--app-surface-3)}
  .note,.fields label{display:block;margin-top:14px;font-size:13px;color:var(--app-fg-secondary)}.note textarea,.fields input,.fields select{margin-top:6px}
  .fields{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  h3{margin:20px 0 8px;font-size:15px;font-weight:600}
  .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:14px;margin-top:16px}dt{font-size:12px;color:var(--app-fg-secondary)}dd{font-size:17px;font-weight:600;font-variant-numeric:tabular-nums}
  .reps{display:grid;grid-template-columns:repeat(auto-fill,minmax(82px,1fr));gap:6px}.reps div{display:flex;flex-direction:column;padding:8px 10px;border-radius:var(--app-radius-compact);background:var(--app-surface-2);font-size:14px;font-variant-numeric:tabular-nums}.reps b{font-size:12px;font-weight:500;color:var(--app-fg-secondary)}.reps b::after{content:' rep'}.reps div:not(:first-child) b::after{content:' reps'}
  .log li{display:flex;gap:14px;padding:10px 0;border-top:1px solid var(--app-outline);font-size:14px}.log time{flex:0 0 52px;color:var(--app-fg-secondary);white-space:nowrap}.log div{display:flex;flex-wrap:wrap;gap:4px 12px;font-variant-numeric:tabular-nums}.log p{width:100%;color:var(--app-fg-secondary)}
  .warm{color:var(--app-fg-muted)}.pr{color:var(--app-warning)}
  .plates{display:flex;align-items:center;gap:4px;min-height:92px;padding-left:18px;background:linear-gradient(var(--app-outline-strong),var(--app-outline-strong)) left center/100% 8px no-repeat}.plates span{display:grid;place-items:center;min-width:34px;border-radius:5px;background:var(--app-fg-secondary-strong);color:var(--app-canvas);font-size:13px;font-weight:650}
  .ramp li{display:flex;align-items:center;gap:6px;min-height:48px;border-top:1px solid var(--app-outline);font-size:15px;font-variant-numeric:tabular-nums}.ramp button{display:flex;align-items:center;gap:6px;min-height:40px;margin-left:auto;padding:0 14px;color:var(--app-accent);font-weight:600}
  .before{margin:14px 0 8px}
  .empty{padding:14px 0;color:var(--app-fg-secondary);font-size:14px}
</style>
