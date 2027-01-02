<script lang="ts">
  import type { Exercise } from '$lib/db';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { to } from '$lib/app/nav.svelte';
  import { dateShort, nice, round, timer } from '$lib/app/fmt';
  import { JOINTS } from '$lib/catalog/vocab';
  import { coaching } from '$lib/coach/store.svelte';
  import { advise, describeSets, estimated1rm, exerciseHistory, lastSession, records, setRecords } from '$lib/training/analytics';
  import { identityOf, muscleName, musclesFor } from '$lib/training/library';
  import { BARS, PLATES, platesPerSide, warmupSets } from '$lib/training/plates';
  import { kit } from '$lib/training/kit.svelte';
  import { barOf, fitTip, hasStack, loadsFor, nearest, plateSide, readSteps, showSteps } from '$lib/training/places';
  import { training } from '$lib/training/store.svelte';
  import { distanceUnit, formatDistance, formatLoad, formatVolume, fromDisplayDistance, fromDisplayLoad, toDisplayDistance, toDisplayLoad } from '$lib/units';
  import { MAX_DISTANCE, MAX_SETS_LOGGED, plannedIdFor, setKey, setLoad, setTotal, type SetTag } from '$lib/workout/detail';
  import Chart from '$lib/ui/Chart.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import Tabs from '$lib/ui/Tabs.svelte';
  import Backup from '../shared/Backup.svelte';
  import ExerciseInfo from '../shared/ExerciseInfo.svelte';
  import Picker from '../shared/Picker.svelte';
  import { fieldsOf, RECORD_NAMES, TAG_NAMES } from './set';
  /** One exercise from every side: its sets now, its past, what to put on the bar, what to do instead, how to do it. */
  let { lift: exercise }: { lift: Exercise } = $props();
  const app = useApp(), units = $derived(app.units), live = $derived(!!app.liveLift), detail = $derived(app.sessionDetail);
  const today = $derived(app.selectedDateStr > app.REAL_TODAY_STR ? app.REAL_TODAY_STR : app.selectedDateStr);
  const history = $derived(exerciseHistory(training.logs, exercise)), past = $derived(history.filter((s) => s.date < today)), last = $derived(lastSession(history, today)), best = $derived(records(past)), all = $derived(records(history));
  const has = $derived(fieldsOf(exercise, app.withCatalog, all)), v = $derived(has.v), timed = $derived(has.timed);
  const far = (metres: number) => formatDistance(metres, units, has.long), show = (kg: number | null) => formatLoad(kg, units);
  const advice = $derived(coaching.tipFor(exercise, detail, app.trackedReps, today, live) ?? fitTip(advise(history, today, { kg: exercise.current_weight, increment: exercise.increment, targetReps: exercise.target_reps, targetRepsMax: exercise.target_reps_max, timed }), exercise, kit.place, units));
  const tabs = $derived([...(live ? ['Sets'] : []), 'History', ...(timed ? [] : ['Loading']), ...(live ? ['Swap'] : []), ...(v ? ['How to'] : [])]);
  // svelte-ignore state_referenced_locally
  let tab = $state(live ? 'Sets' : 'History');
  const total = $derived(setTotal(detail, exercise)), values = $derived(timed ? app.liveSeconds : app.trackedReps);
  // Warm-ups happen first, whatever order they were added in.
  const order = $derived(Array.from({ length: total }, (_, i) => i).sort((a, b) => Number(detail.sets[setKey(exercise.id, b)]?.type === 'warmup') - Number(detail.sets[setKey(exercise.id, a)]?.type === 'warmup') || a - b));
  const parse = (value: string) => { const n = Number(value.trim().replace(',', '.')); return value.trim() && Number.isFinite(n) && n >= 0 ? n : null; };
  const patch = (index: number, change: Parameters<typeof app.patchLiveSet>[2]) => app.patchLiveSet(exercise, index, change);
  const describe = (set: { kg: number; reps: number | null; seconds: number | null; distance?: number }) => set.seconds ? [set.kg ? show(set.kg) : '', set.distance ? far(set.distance) : '', timer(set.seconds)].filter(Boolean).join(' × ') : set.kg ? `${show(set.kg)} × ${set.reps}` : `${set.reps} reps`;
  function setWeight(index: number, input: HTMLInputElement) {
    const value = parse(input.value);
    if (value == null) { if (!input.value.trim()) patch(index, { weight: null }); } else patch(index, { weight: Math.min(500, fromDisplayLoad(value, units)) });
    input.value = String(toDisplayLoad(setLoad(detail, exercise, index) ?? 0, units));
  }
  /** The bar of this lift in the gym someone is in. */
  const place = $derived(kit.place), barKind = $derived(barOf(exercise)), here = $derived(place && barKind ? { place, kind: barKind } : null);
  const stack = $derived(place?.stacks[identityOf(exercise)] ?? []);
  let stackError = $state('');
  function setStack(text: string) {
    const list = readSteps(text);
    stackError = !list ? 'Write the weights like 5, 10, 15 or 5-100/5.' : list.length === 1 ? 'Enter at least two weights.' : '';
    if (stackError) return;
    kit.setStack(exercise, list!); app.refitSession(exercise.id);
  }
  const barOptions = $derived(BARS[units]);
  const bar = $derived.by(() => { if (here) return toDisplayLoad(fromDisplayLoad(here.place.bars[here.kind], here.place.unit), units); const shown = toDisplayLoad(app.preferences.bar_kg, units); return barOptions.reduce<number>((a, b) => Math.abs(b - shown) < Math.abs(a - shown) ? b : a, barOptions[0]); });
  let loadText = $state('');
  const loadTarget = $derived(parse(loadText) ?? toDisplayLoad(exercise.current_weight ?? 0, units)), sideUnit = $derived(here?.place.unit ?? units), sizes = $derived(here ? here.place.plates.length ? here.place.plates.map(([size]) => size) : PLATES[here.place.unit] : PLATES[units]);
  const side = $derived(here?.place.plates.length ? plateSide(fromDisplayLoad(loadTarget, units), here.place, here.kind) : here ? platesPerSide(toDisplayLoad(fromDisplayLoad(loadTarget, units), sideUnit), here.place.bars[here.kind], PLATES[sideUnit]) : platesPerSide(loadTarget, bar, PLATES[units]));
  /** Warm-ups use loads that exist here too, each once. */
  const ramp = $derived.by(() => { const list = loadsFor(exercise, place), sets = warmupSets(loadTarget, barKind || !place ? bar : 0, units === 'lb' ? 2.5 : 1.25); return list ? [...new Map(sets.map((set) => { const load = toDisplayLoad(nearest(list, fromDisplayLoad(set.load, units)), units); return [load, { ...set, load }]; })).values()].filter((set) => set.load < loadTarget * .95) : sets; });
  const bars = $derived(!place || !!barKind);
  const kind = $derived(timed ? 'time' : history.some((s) => s.e1rm) ? 'e1rm' : 'reps');
  const chart = $derived({ title: { time: 'Longest set', e1rm: 'Estimated one-rep max', reps: 'Most reps in a set' }[kind], kind: 'line' as const, unit: { time: 's', e1rm: 'kg', reps: 'reps' }[kind], x: 'date' as const, series: [{ key: 'v', label: '', unit: { time: 's', e1rm: 'kg', reps: 'reps' }[kind], band: null, points: [...new Map(history.slice(-60).map((s) => [s.date, { x: s.date, y: kind === 'time' ? s.seconds : kind === 'e1rm' ? s.e1rm : s.topReps }])).values()].filter((p) => p.y > 0) }] });
  const swappedFrom = $derived(detail.swaps[plannedIdFor(detail, exercise.id)] ? app.sessionBase?.exercises.find((ex) => ex.id === plannedIdFor(detail, exercise.id)) ?? null : null);
  const inSession = $derived([...(app.activeWorkoutTemplate?.exercises ?? []), ...(app.sessionBase?.exercises ?? [])].map((ex) => ex.id));
  const pain = $derived(detail.pain?.[exercise.id] ?? null);
  const joints = $derived(Object.entries(JOINTS).sort((a, b) => (v?.stress[b[0]] ?? 0) - (v?.stress[a[0]] ?? 0)));
  const close = () => { app.openLift = null; };
  const untouched = $derived(!Object.keys(app.trackedReps).some((key) => key.startsWith(exercise.id)));
</script>
<Sheet title={nice(exercise.name)} subtitle={[exercise.setup_label, musclesFor(exercise).primary.map(muscleName).join(', ')].filter(Boolean).join(', ')} onclose={close} busy={app.sheetBusy} tall>
  <Tabs names={tabs} value={tab} onpick={(name) => tab = name} />
  <Notice text={app.sheetError} />
  {#if tab === 'Sets'}
    <div class="advice"><h3>{advice.title}</h3><p class="small">{advice.why}</p>
      {#if advice.kg != null && advice.kg !== exercise.current_weight && untouched}<button type="button" class="btn" onclick={() => app.setWorkingWeight(exercise.id, advice.kg!)}>Use {show(advice.kg)}</button>{/if}</div>
    {#if last}<p class="small"><b>Last time, {dateShort(last.date)}.</b> {describeSets(last, show, timer, far)}{last.note ? ` “${last.note}”` : ''}</p>{/if}
    <table class="sets"><thead><tr><th>Set</th>{#if has.loads}<th>{units}</th>{/if}{#if has.covers}<th>{distanceUnit(units, has.long)}</th>{/if}<th>{timed ? 'Seconds' : 'Reps'}</th>{#if app.detailed && !timed}<th>Left</th>{/if}{#if total > exercise.target_sets}<th><span class="sr">Remove</span></th>{/if}</tr></thead>
      <tbody>{#each order as i (i)}
        {@const key = setKey(exercise.id, i)}{@const row = detail.sets[key]}{@const kg = setLoad(detail, exercise, i)}{@const value = values[key]}
        {@const prs = value && row?.type !== 'warmup' && past.length ? setRecords(best, timed ? { kg: kg ?? 0, seconds: value, distance: row?.distance } : { kg: kg ?? 0, reps: value }, v?.counts === 'assist') : []}
        <tr>
          <td>{#if app.detailed}<select aria-label={`Set ${i + 1} type`} value={row?.type ?? ''} onchange={(e) => patch(i, { type: (e.currentTarget.value || null) as SetTag | null })}>{#each Object.entries(TAG_NAMES).filter(([tag]) => tag !== 'warmup' || i >= exercise.target_sets) as [tag, label]}<option value={tag}>{tag ? label : `Set ${i + 1}`}</option>{/each}</select>{:else}Set {i + 1}{/if}
            {#if prs.length}<span class="tag solid">{RECORD_NAMES[prs[0]]}</span>{/if}</td>
          {#if has.loads}<td><input inputmode="decimal" autocomplete="off" disabled={!app.detailed} aria-label={`Set ${i + 1} weight in ${units}`} value={toDisplayLoad(kg ?? 0, units)} onfocus={(e) => e.currentTarget.select()} onchange={(e) => setWeight(i, e.currentTarget)} /></td>{/if}
          {#if has.covers}<td><input inputmode="decimal" autocomplete="off" disabled={!app.detailed} aria-label={`Set ${i + 1} distance in ${distanceUnit(units, has.long)}`} value={row?.distance ? toDisplayDistance(row.distance, units, has.long) : ''} placeholder="–" onfocus={(e) => e.currentTarget.select()}
            onchange={(e) => { const n = parse(e.currentTarget.value), metres = n ? Math.min(MAX_DISTANCE, fromDisplayDistance(n, units, has.long)) : null; patch(i, { distance: metres }); e.currentTarget.value = metres ? String(toDisplayDistance(metres, units, has.long)) : ''; }} /></td>{/if}
          <td><input inputmode="numeric" autocomplete="off" aria-label={`Set ${i + 1} ${timed ? 'seconds' : 'reps'}`} value={value ?? ''} placeholder={String(timed ? exercise.target_minutes * 60 + exercise.target_seconds : exercise.target_reps)} onfocus={(e) => e.currentTarget.select()}
            onchange={(e) => { const n = Math.min(timed ? 5999 : 999, Math.round(parse(e.currentTarget.value) ?? 0)); patch(i, timed ? { seconds: n || null } : { reps: n || null }); e.currentTarget.value = n ? String(n) : ''; }} /></td>
          {#if app.detailed && !timed}<td><select aria-label={`Set ${i + 1} reps left in reserve`} value={row?.rir ?? ''} onchange={(e) => patch(i, { rir: e.currentTarget.value === '' ? null : Number(e.currentTarget.value) })}><option value="">–</option>{#each [0, 1, 2, 3, 4, 5] as n}<option value={n}>{n === 5 ? '5+' : n}</option>{/each}</select></td>{/if}
          {#if total > exercise.target_sets}<td>{#if i >= exercise.target_sets}<button type="button" class="btn icon" aria-label={`Remove set ${i + 1}`} onclick={() => app.removeLiveSet(exercise, i)}><Glyph name="trash" size={17} /></button>{/if}</td>{/if}
        </tr>{/each}</tbody></table>
    {#if app.detailed}
      <button type="button" class="btn wide" disabled={total >= MAX_SETS_LOGGED} onclick={() => app.addLiveSet(exercise)}>Add a set</button>
      <Field label="Note for this exercise"><textarea rows="2" maxlength="500" placeholder="Grip, seat height, how it felt" value={detail.notes[exercise.id] ?? ''} onchange={(e) => app.setLiftNote(exercise.id, e.currentTarget.value)}></textarea></Field>
      <details open={!!pain}><summary class="link">{pain ? 'Pain noted' : 'Did something hurt?'}</summary><div class="stack tight" style="padding-top:8px">
        <Pick label="How much" options={[[0, 'None'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']]} value={pain?.level ?? 0} onpick={(level) => app.setLiftPain(exercise.id, level ? { level, joint: pain?.joint } : null)} />
        {#if pain}<Field label="Where"><select value={pain.joint ?? ''} onchange={(e) => app.setLiftPain(exercise.id, { level: pain.level, joint: e.currentTarget.value || undefined })}><option value="">Not sure</option>{#each joints as [code, name]}<option value={code}>{name}</option>{/each}</select></Field><p class="small">Next time you get a gentler suggestion for this lift.</p>{/if}</div></details>
    {/if}
    {#if v?.record.c}<p class="small">{v.record.c}</p>{/if}{#if exercise.notes}<p class="small">{exercise.notes}</p>{/if}
  {:else if tab === 'History'}
    {#if history.length}
      <Chart {chart} {units} say={timed ? (n) => timer(n) : undefined} />
      <dl class="tiles">
        {#if timed}<div><dt>Longest</dt><dd>{timer(all.seconds)}</dd></div>{#if all.topKg}<div><dt>Heaviest</dt><dd>{show(all.topKg)}</dd></div>{/if}{#if all.distance}<div><dt>Furthest</dt><dd>{far(all.distance)}</dd></div>{/if}
        {:else}<div><dt>Best set</dt><dd>{describe({ kg: all.topKg, reps: all.topReps, seconds: null })}</dd></div>{#if all.e1rm}<div><dt>Est. max</dt><dd>{show(round(all.e1rm))}</dd></div>{/if}{#if all.volume}<div><dt>Best volume</dt><dd>{formatVolume(all.volume, units)}</dd></div>{/if}{/if}
        <div><dt>Sessions</dt><dd>{history.length}</dd></div></dl>
      <a class="btn wide" href={to('progress', 'lift', identityOf(exercise))} onclick={close}>Everything about this lift</a>
      {#if all.repMax.length > 1}<Section title="Rep records"><div class="tiles reps">{#each all.repMax.slice(0, 10) as row}<div><p class="label">{row.reps} {row.reps === 1 ? 'rep' : 'reps'}</p><p class="value">{show(row.kg)}</p></div>{/each}</div></Section>{/if}
      <Section title="Sessions"><ul class="list">{#each [...history].reverse().slice(0, 30) as session, i (i)}<li class="item top"><span class="small" style="width:58px;flex:none">{dateShort(session.date).replace(/,? ?\d{4}$/, '')}</span><span class="grow num">{session.sets.map((set) => `${set.kind === 'warmup' ? 'w ' : ''}${describe(set)}${set.rir != null ? ` @${set.rir}` : ''}${set.prs.length ? ' ★' : ''}`).join(', ')}{#if session.note}<span class="small">{session.note}</span>{/if}</span></li>{/each}</ul>
        <p class="small">w is a warm-up, @ is reps left, ★ is a record.</p></Section>
    {:else}<p>Finish a session with this exercise to see its progress and records.</p>{/if}
  {:else if tab === 'Loading'}
    <div class="grid2"><Field label={`Total (${units})`}><input inputmode="decimal" autocomplete="off" placeholder={String(toDisplayLoad(exercise.current_weight ?? 0, units))} bind:value={loadText} /></Field>
      {#if here}<Field label={`Bar (${here.place.unit})`}><input readonly value={here.place.bars[here.kind]} /></Field>{:else if bars}<Field label="Bar"><select value={String(bar)} onchange={(e) => app.setPreference('bar_kg', fromDisplayLoad(Number(e.currentTarget.value), units))}>{#each barOptions as option}<option value={String(option)}>{option ? `${option} ${units}` : 'No bar'}</option>{/each}</select></Field>{/if}</div>
    {#if hasStack(exercise)}<Section title="This machine">{#if place}<Notice text={stackError} /><Field label={`Weights on its stack (${place.unit})`}><input autocomplete="off" placeholder="5-100/5 or 7, 14, 21" value={showSteps(stack)} onchange={(e) => setStack(e.currentTarget.value)} /></Field><p class="small">{stack.length ? `At ${place.name}. Your weight moves from one to the next.` : `5-100/5 means 5 to 100 in steps of 5. Kept for ${place.name}.`}</p>
      {:else}<p class="small"><a href={to('you', 'gyms')} onclick={close}>Add your gym</a> to keep the weights this machine has.</p>{/if}</Section>{/if}
    {#if bars}<Section title="Plates per side">
      {#if side.belowBar}<p>Lighter than the bar.</p>{:else if side.plates.length}<div class="plates" role="img" aria-label={`${side.plates.join(', ')} ${sideUnit} per side`}>{#each side.plates as plate}<span class="num" style:height={`${44 + 44 * Math.min(1, plate / sizes[0])}px`}>{plate}</span>{/each}</div>{:else}<p>Empty bar.</p>{/if}
      {#if side.off > 0}<p class="small">{side.off} {sideUnit} cannot be loaded with these plates.</p>{/if}</Section>{/if}
    <Section title="Warm-up">
      {#if ramp.length}<ul class="list">{#each ramp as set}{@const kg = fromDisplayLoad(set.load, units)}{@const added = order.some((i) => { const d = detail.sets[setKey(exercise.id, i)]; return d?.type === 'warmup' && d.weight === kg; })}
        <li class="item"><span class="grow num"><span><b>{set.load} {units}</b> × {set.reps}</span></span>{#if live && app.detailed}<button type="button" class="btn" disabled={added || total >= MAX_SETS_LOGGED} onclick={() => app.addLiveSet(exercise, { kg, reps: set.reps })}>{added ? 'Logged' : 'Log'}</button>{/if}</li>{/each}</ul>
        <p class="small">Warm-ups are saved but never count toward volume, targets or records.</p>{:else}<p>This load is light enough to start with.</p>{/if}</Section>
    {#if all.e1rm}<Section title="What to expect" about="Loads for a hard set of that many reps, estimated from your best set."><div class="tiles reps">{#each [1, 3, 5, 8, 10, 12] as n}<div><p class="label">{n} {n === 1 ? 'rep' : 'reps'}</p><p class="value">{show(Math.round(all.e1rm / (n === 1 ? 1 : estimated1rm(1, n))))}</p></div>{/each}</div></Section>{/if}
  {:else if tab === 'How to' && v}<ExerciseInfo {v} />
  {:else}
    {#if swappedFrom}<button type="button" class="btn wide" disabled={app.sheetBusy} onclick={() => app.swapLift(exercise, null)}>Go back to {nice(swappedFrom.name)}</button>{/if}
    <Backup lift={exercise} />
    <p class="small">These train the same muscles. The change is for today only.</p>
    <Picker exclude={[exercise.id, ...inSession]} like={exercise} busy={app.sheetBusy} onpick={(choice) => app.swapLift(exercise, choice)} />
    <button type="button" class="btn wide" disabled={app.sheetBusy} onclick={() => app.leaveOutLift(exercise)}>Leave this out today</button>
  {/if}
</Sheet>
<style>
  .advice { display: flex; flex-direction: column; gap: 4px; } .advice .btn { align-self: flex-start; margin-top: 8px; }
  .sets :global(tr > *) { border: 0 !important; } .sets td { padding: 4px 8px 4px 0; vertical-align: top; } .sets td:first-child { width: 116px; line-height: 48px; } .sets td:last-child { padding-right: 0; } .sets :is(input, select) { padding-inline: 12px; line-height: 1.4; font-weight: 520; } .sets input { text-align: center; } .sets select { padding-right: 28px; background-position: calc(100% - 7px) 50%; } .sets .tag { line-height: 1.4; margin-top: 4px; }
  /* Plates as they sit on the bar: bigger ones taller, all on one sleeve. */
  .plates { position: relative; display: flex; align-items: center; gap: 4px; min-height: 96px; padding: 0 26px 0 18px; align-self: flex-start; } .plates::before { content: ''; position: absolute; inset: calc(50% - 5px) 0; border-radius: 3px; background: #5d5d66; } .plates span { position: relative; min-width: 40px; border-radius: 10px; display: grid; place-items: center; font-weight: 600; background: #f4f4f6; color: #000; }
  .reps { grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); }
  .top { align-items: flex-start; }
</style>
