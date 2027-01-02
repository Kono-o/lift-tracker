<script lang="ts">
  import { untrack } from 'svelte';
  import { haptic } from '$lib/haptics';
  import Glyph from '$lib/ui/Glyph.svelte';
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { nice, timer } from '$lib/app/fmt';
  import { targetText } from '$lib/app/routines';
  import { PHASES, type Phase } from '$lib/coach/block';
  import { coaching } from '$lib/coach/store.svelte';
  import { formatLoad, fromDisplayLoad, toDisplayLoad } from '$lib/units';
  import { kit } from '$lib/training/kit.svelte';
  import { loadsFor, sideOf } from '$lib/training/places';
  import { setKey, setLoad, setTotal } from '$lib/workout/detail';
  import { choose, confirm } from '$lib/ui/ask.svelte';
  import Readout from '$lib/ui/Readout.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import { heat, calm } from '$lib/ui/heat';
  import { ignite } from '$lib/ui/ignite';
  import Num from '$lib/ui/Num.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import SessionSheet from './SessionSheet.svelte';
  import SetSheet from './SetSheet.svelte';
  import Taken from './Taken.svelte';
  import GymPick from '../shared/GymPick.svelte';
  /** The running workout, one lift in front at a time and all of them in the strip above. Tap an empty set to log it as planned, tap a done one to change it. The dock below always knows what is next. */
  const app = useApp(), template = $derived(app.activeWorkoutTemplate), detail = $derived(app.sessionDetail);
  let adjusting = $state(false), menu = $state(false), editing = $state<{ id: string; index: number } | null>(null), taken = $state<string | null>(null), moving = $state(false);
  const block = $derived(detail.plan?.block ?? null), why = $derived(detail.plan?.why ?? []);
  const linked = (ex: Exercise) => !!template?.superset_with_next?.includes(ex.id) || !!ex.superset_with_next;
  const held = (ex: Exercise) => (!!app.activeRestExerciseId && app.activeRestExerciseId !== ex.id) || !!app.restFadeExerciseId;
  const label = (ex: Exercise, i: number, done: boolean) => {
    const key = setKey(ex.id, i), timed = ex.exercise_type === 'time';
    if (done) return timed ? timer(app.liveSeconds[key] ?? 0) : String(app.trackedReps[key]);
    return timed ? timer(ex.target_minutes * 60 + ex.target_seconds) : `${ex.target_reps}`;
  };
  const kind = (ex: Exercise, i: number) => ({ warmup: 'W', drop: 'D', failure: 'F' } as Record<string, string>)[detail.sets[setKey(ex.id, i)]?.type ?? ''] ?? '';
  function tap(ex: Exercise, i: number, done: boolean) {
    if (done) { editing = { id: ex.id, index: i }; return; }
    if (ex.exercise_type === 'time') return app.activateOrSwitchTimeSet(ex.id, i);
    if (setLoad(detail, ex, i) === null) return lift(ex);
    app.logTarget(ex.id, i, ex.target_reps);
  }
  const lift = (ex: Exercise) => { app.openLift = { id: ex.id, name: ex.name, catalog_key: ex.catalog_key, setup_label: ex.setup_label }; };
  const stopsOf = (ex: Exercise) => { const list = loadsFor(ex, kit.place); return list && [...new Set(list.map((kg) => toDisplayLoad(kg, app.units)))]; };
  const sideText = (ex: Exercise) => { const side = sideOf(ex, ex.current_weight, kit.place, toDisplayLoad(app.preferences.bar_kg, app.units), app.units); return !side || side.belowBar ? '' : side.plates.length ? `${side.plates.join(' + ')}${side.unit === app.units ? '' : ` ${side.unit}`} a side${side.off > 0 ? `, ${side.off} ${side.unit} short` : ''}` : 'Empty bar'; };
  const backup = (ex: Exercise) => { const to = kit.backupFor(ex, app.exerciseLibrary); return to && !template?.exercises.some((other) => other.id === to.id) ? to : null; };
  async function occupied(ex: Exercise) {
    const to = backup(ex);
    if (!to) { taken = ex.id; return; }
    await app.useBackup(ex, to);
    if (app.sheetError) app.workoutActionError = app.sheetError;
  }
  const edited = $derived(editing ? template?.exercises.find((ex) => ex.id === editing!.id) ?? null : null);
  let deck = $state<HTMLElement>(), front = $state(0), wide = $state(false);
  $effect(() => { const m = matchMedia('(min-width: 900px)'), set = () => wide = m.matches; set(); m.addEventListener('change', set); return () => m.removeEventListener('change', set); });
  /** How hot a set burns: the later in the lift, the hotter, and hotter still when it went past the target. */
  const reach = (ex: Exercise, i: number) => { const n = setTotal(detail, ex), over = ex.exercise_type === 'time' ? 0 : (app.trackedReps[setKey(ex.id, i)] ?? 0) - (ex.target_reps_max ?? ex.target_reps); return Math.max(0, Math.min(1, (n > 1 ? i / (n - 1) : 1) * .8 + over * .1)); };
  function show(n: number) {
    const el = deck?.children[n] as HTMLElement | undefined;
    if (!el || !deck) return;
    if (wide) el.scrollIntoView({ block: 'center', behavior: calm() ? 'instant' : 'smooth' });
    else deck.scrollLeft = el.offsetLeft - (deck.children[0] as HTMLElement).offsetLeft;
  }
  function jump(n: number) {
    if (!deck) return;
    if (!wide) app.selectLift(template?.exercises[n]?.id ?? null);
    show(n);
    if (deck.getBoundingClientRect().top < 0) deck.scrollIntoView({ block: 'start', behavior: calm() ? 'instant' : 'smooth' });
  }
  const due = $derived(app.upcoming?.exercise.id);
  function scrolled() {
    if (!deck || wide || deck.children.length < 2) return;
    const stride = (deck.children[1] as HTMLElement).offsetLeft - (deck.children[0] as HTMLElement).offsetLeft;
    if (!stride) return;
    const n = Math.max(0, Math.min(deck.children.length - 1, Math.round(deck.scrollLeft / stride)));
    if (n === front) return;
    front = n;
    haptic('select');
    const lift = template?.exercises[n];
    if (lift && lift.id !== due) app.selectLift(lift.id);
  }
  $effect(() => () => app.selectLift(null));
  // Follow the next planned set without interrupting a horizontal swipe.
  $effect(() => {
    const id = due;
    if (!id || !deck || wide) return;
    untrack(() => {
      const n = template?.exercises.findIndex(ex => ex.id === id) ?? -1;
      if (n >= 0 && n !== front) show(n);
    });
  });
  async function finish(e?: MouseEvent) {
    const from = e?.currentTarget as Element | undefined;
    menu = false;
    if (app.setCounts.done && app.setCounts.done < app.setCounts.total && (await choose({ title: 'Finish now?', body: `${app.setCounts.total - app.setCounts.done} sets are not logged. The workout is saved with what you did.`, yes: 'Finish', no: 'Keep going' })) !== 'yes') return;
    if (from?.isConnected) ignite(from);
    app.finishWorkout();
  }
  async function cancel() {
    menu = false;
    if (await confirm({ title: 'Cancel this workout?', body: app.setCounts.done ? `The ${app.setCounts.done} logged sets are thrown away.` : 'Nothing is logged yet.', yes: 'Cancel workout', no: 'Keep going' })) app.beginCancelRevert();
  }
</script>
<header class="stack tight">
  <div class="row"><div class="grow"><h1>{nice(template?.name) || 'Workout'}</h1><p class="small num">{app.setCounts.done} of {app.setCounts.total} sets{block ? `. ${block.name}, week ${block.week} of ${block.weeks}, ${(PHASES[block.phase as Phase] ?? block.phase).toLowerCase()}` : ''}</p></div><span class="clock"><Readout text={timer(app.workoutDuration)} size={17} label={`Training for ${timer(app.workoutDuration)}`} /></span>
    <button type="button" class="btn" disabled={app.finishSyncPending} onclick={finish}>Finish</button>
    <button type="button" class="btn icon box" aria-label="Workout menu" onclick={() => menu = true}><Glyph name="more" size={18} /></button></div>
  <div class="map" style:--n={app.setCounts.total}>
    <span class="sr" role="progressbar" aria-label="Sets done" aria-valuemin="0" aria-valuemax={app.setCounts.total} aria-valuenow={app.setCounts.done}></span>
    {#each template?.exercises ?? [] as ex, n (ex.id)}{@const total = setTotal(detail, ex)}<button type="button" aria-label={`Go to ${nice(ex.name)}`} aria-current={front === n ? 'true' : undefined} style:flex-grow={total} onclick={() => jump(n)}>{#each Array.from({ length: total }) as _, i (i)}{@const status = app.getSetBubbleStatus(ex, i)}<i class={status} class:next={app.upcoming?.exercise.id === ex.id && app.upcoming?.index === i} style:--w={heat(.42 + reach(ex, i) * .48)}></i>{/each}</button>{/each}
  </div>
  {#each why as line}<p class="small">{line}</p>{/each}
</header>
<ul class="lifts" bind:this={deck} onscroll={scrolled}>
  {#each template?.exercises ?? [] as ex, n (ex.id)}
    {@const last = app.lastTimeLine(ex)}{@const tip = coaching.tipFor(ex, detail, app.trackedReps, app.REAL_TODAY_STR, true)}{@const now = app.upcoming?.exercise.id === ex.id}
    {@const logged = Array.from({length: setTotal(detail, ex)}, (_, i) => app.getSetBubbleStatus(ex, i))
      .filter(status => status === 'green' || status === 'yellow').length}
    <li class="lift" class:now id={`exercise-${ex.id}`}>
      <button type="button" class="head" onclick={() => lift(ex)}>
        <span class="say"><span class="name">{nice(ex.name)}</span><span class="num">{[targetText(ex), ex.setup_label].filter(Boolean).join(', ')}</span>{#if last}<span class="num last">Last · {last}</span>{/if}
          <span class="row wrap" style="gap:4px">{#if app.showPrBadge(ex, null)}<span class="tag solid">Record</span>{/if}{#if linked(ex)}<span class="tag">Superset</span>{/if}<span class="details">Details <Glyph name="chevronRight" size={12} /></span></span></span>
        <span class="who"><strong>{logged}</strong> of {setTotal(detail, ex)} sets</span>
      </button>
      <div class="desk">
        {#if ex.exercise_type !== 'time'}<Num label="Working weight" unit={app.units} hide dial major={ex.increment && toDisplayLoad(ex.increment, app.units) >= 5 ? 2 : 4} value={ex.current_weight == null ? null : toDisplayLoad(ex.current_weight, app.units)} max={toDisplayLoad(500, app.units)} stops={stopsOf(ex)} step={ex.increment ? toDisplayLoad(ex.increment, app.units) : app.units === 'lb' ? 5 : 2.5} placeholder="Weight" onchange={(n) => { if (n != null) app.setWorkingWeight(ex.id, fromDisplayLoad(n, app.units)); }} />{@const side = sideText(ex)}{#if side}<p class="side num">{side}</p>{/if}{/if}
        <div class="bubbles">
          {#each Array.from({ length: setTotal(detail, ex) }) as _, i (i)}
            {@const status = app.getSetBubbleStatus(ex, i)}{@const done = status !== 'empty'}{@const open = app.isSetUnlockedForLogging(ex.id, i, ex.exercise_type === 'time')}{@const own = detail.sets[setKey(ex.id, i)]?.weight}
            <div class="set-bubble" class:set-bubble--logged={done} class:short={status === 'yellow'} class:next={now && app.upcoming?.index === i}>
              <button type="button" disabled={!done && (!open || held(ex))} aria-label={`${nice(ex.name)}, set ${i + 1}, ${done ? 'logged' : 'log'} ${label(ex, i, done)}${done && status === 'yellow' ? ', below target' : ''}`} onclick={() => tap(ex, i, done)}>
                <span class="num">{label(ex, i, done)}</span><span class="tiny num">{kind(ex, i) ? `${kind(ex, i)} ` : ''}{own != null && own !== ex.current_weight ? formatLoad(own, app.units) : done ? '' : `set ${i + 1}`}{#if done && status === 'green' && !kind(ex, i) && own == null}<Glyph name="check" size={11} />{/if}</span></button></div>
          {/each}
        </div>
        {#if tip}<p class="small"><b style="color:var(--fg)">{tip.title}.</b> {tip.why}</p>{#if tip.kg != null && ex.current_weight != null && Math.abs(tip.kg - ex.current_weight) > .01}<button type="button" class="btn use" onclick={() => app.setWorkingWeight(ex.id, tip.kg!)}>Use {formatLoad(tip.kg, app.units)}</button>{/if}{/if}
        {#if logged < setTotal(detail, ex)}{@const to = backup(ex)}<button type="button" class="taken" disabled={app.sheetBusy} onclick={() => occupied(ex)}>Taken?{#if to}<span class="clip">{nice(to.name)}</span>{:else}<span>Do something else</span>{/if}<Glyph name="chevronRight" size={12} /></button>{/if}
        {#if detail.notes[ex.id]}<p class="small">Note: {detail.notes[ex.id]}</p>{/if}
      </div>
    </li>
  {:else}<li class="none"><Empty title="Nothing in this workout yet" text="Add the first exercise and it is ready to log."><button type="button" class="btn solid" onclick={() => adjusting = true}>Add an exercise</button></Empty></li>{/each}
</ul>
{#if !wide && template && template.exercises.length > 1}
  <nav class="queue" aria-label="Exercises in this workout">
    {#each template.exercises as ex, i (ex.id)}
      {@const total = setTotal(detail, ex)}
      {@const logged = Array.from({length: total}, (_, k) => app.getSetBubbleStatus(ex,k)).filter(status => status !== 'empty').length}
      <button type="button" aria-current={front === i ? 'true' : undefined} onclick={() => jump(i)}>
        <span class="index">{String(i+1).padStart(2,'0')}</span>
        <span class="grow">{nice(ex.name)}</span>
        {#if logged === total}<Glyph name="check" size={16} />{/if}
        <span class="count">{logged} / {total}</span>
      </button>
    {/each}
  </nav>
{/if}
<div class="grid2 session-controls"><button type="button" class="btn" onclick={() => adjusting = true}>Adjust this session</button><button type="button" class="btn" onclick={cancel}>Cancel workout</button></div>
{#if menu}<Sheet title="This workout" onclose={() => menu = false}><ul class="list">
  <li><button type="button" class="item b" onclick={() => { menu = false; adjusting = true; }}>Add, shorten or write a note</button></li>
  <li><button type="button" class="item b" onclick={() => app.setPreference('auto_rest_timer', !app.preferences.auto_rest_timer)}>{app.preferences.auto_rest_timer ? 'Turn off the rest timer' : 'Turn on the rest timer'}</button></li>
  <li><button type="button" class="item b" onclick={() => app.setPreference('sounds', !app.preferences.sounds)}>{app.preferences.sounds ? 'Turn sounds off' : 'Turn sounds on'}</button></li>
  <li><button type="button" class="item b" onclick={() => { menu = false; moving = true; }}><span class="grow">Gym</span><span class="small">{kit.place?.name ?? 'Not set'}</span></button></li>
  <li><button type="button" class="item b" onclick={finish}>Finish now</button></li><li><button type="button" class="item b" onclick={cancel}>Cancel workout</button></li></ul></Sheet>{/if}
{#if moving}<GymPick onclose={() => moving = false} />{/if}
{#if taken}{@const ex = template?.exercises.find((row) => row.id === taken)}{#if ex}<Taken exercise={ex} onclose={() => taken = null} />{/if}{/if}
{#if adjusting}<SessionSheet onclose={() => adjusting = false} />{/if}
{#if editing && edited}{#key `${editing.id}-${editing.index}`}<SetSheet exercise={edited} index={editing.index} onclose={() => editing = null} onmore={() => { const ex = edited!; editing = null; lift(ex); }} />{/key}{/if}
<style>
  .queue button { display:flex; align-items:center; gap:14px; min-height:46px; width:100%; padding:6px; text-align:left; border-top:var(--line); color:var(--soft); }
  .queue button[aria-current] { color:var(--h5); }
  .queue button:active { background:var(--well); }
  .count, .index { font: .82rem var(--mono); }
  .queue .grow { overflow-wrap:anywhere; }
  .details { display:flex; align-items:center; color:var(--h5); font-size:.86rem; gap:3px; min-height:24px; }
  .session-controls button:last-child { background: transparent; color:var(--soft); }
  h1 { font-size: 1.5rem; } .clock { color: var(--h5); margin-right: 4px; }
  /* Every set of the workout on one line: what is done, how it went, and where you are. */
  .map { display: flex; gap: 7px; } .map button { position: relative; flex: 1 1 0; display: flex; gap: 2px; padding: 6px 0; } .map button::after { content: ''; position: absolute; inset: -6px -3px; }
  .map i { flex: 1; height: 7px; border-radius: 3px; background: rgb(255 255 255 / .15); transition: background .3s, box-shadow .3s, height .25s var(--spring); } .map .green, .map .yellow { background: var(--w); box-shadow: 0 0 9px -1px var(--w); } .map .yellow { opacity: .62; }
  .map .next { animation: blink 1.1s ease-in-out infinite alternate; } @keyframes blink { from { background: rgb(255 255 255 / .22); } to { background: var(--fg); } }
  .map [aria-current] i { height: 11px; margin-block: -2px; }
  .lifts { display: flex; gap: 20px; scroll-margin-top:var(--safe-t); overflow-x: auto; scroll-snap-type: x mandatory;  scrollbar-width: none; overscroll-behavior-x: contain; } .lifts::-webkit-scrollbar { display: none; }
  .lift, .none { flex: 0 0 100%; scroll-snap-align: start; scroll-snap-stop: always; min-width: 0; } .lift:only-child, .none { flex-basis: 100%; }
  .lift { border-radius: var(--r); background: var(--plate); display: flex; flex-direction: column; }
  .head { display: flex; flex-direction: row; align-items: center; padding: 12px; gap: 8px; min-height: 150px; background: transparent; text-align: left; transition: transform .25s var(--out); } .head:active { transform: scale(.985); }
  .who { color:var(--soft); font-size:.86rem; text-align:right; }
  .who strong { display:block; font:500 3.35rem/1 var(--display); color:var(--fg); margin-bottom:4px; }

  .say { flex: 1; min-width: 0; overflow-wrap: anywhere; display: flex; flex-direction: column; gap: 4px;  font-size: .95rem; line-height: 1.25; } .name { font:600 2rem/1.04 var(--display); letter-spacing:-.015em; } .last { color: rgb(233 246 255 / .8); font-size: .88rem; } .say .row { margin-top:4px; }
  .desk { padding: 10px; display: flex; flex-direction: column; gap: 10px; }
  .desk :global(.num-field) { height: 50px; } .desk :global(.num-field input) { font-size: 1.6rem; letter-spacing: -.04em; }
  /* Sets are plates, loaded on a bar one after another. */
  .bubbles { position: relative; display: grid; grid-template-columns: repeat(auto-fit, minmax(58px, 1fr)); gap: 7px 4px; justify-items: center; padding: 3px 0; }
  .set-bubble { position: relative; width: 100%; height: 58px; border-radius: 12px; background: var(--control); }
  .set-bubble button { width: 100%; height: 100%; border-radius: inherit; display: flex; flex-direction: column; align-items: center; justify-content: center; font-weight: 580; font-size: 1.34rem; letter-spacing: -.03em; line-height: 1; transition: transform .2s var(--spring); } .set-bubble button:active { transform: scale(.88); } .set-bubble button:disabled { opacity: .45; }
  .set-bubble.next { box-shadow: inset 0 0 0 1px var(--h4); color: var(--h5); } .set-bubble.next button { opacity: 1; }
  .set-bubble--logged { color: #061525; background: var(--h5); animation: load .28s var(--spring); }
  @keyframes load { from { transform: scale(.94); filter: brightness(1.4); } }
  .set-bubble--logged.short { background: #183754; color: #bae5ff; }
  .side { text-align:center; color:var(--soft); font-size:.88rem; margin-top:-4px; }
  .taken { display:flex; align-items:center; gap:7px; min-height:40px; max-width:100%; align-self:flex-start; padding:0 2px; color:var(--soft); font-size:.92rem; } .taken span { color:var(--h5); min-width:0; } .taken:disabled { opacity:.5; }
  .use { align-self: flex-start; min-height: 34px; margin-top: -4px; }
  .tiny { font-size: .72rem; font-weight: 520; letter-spacing: 0; display: inline-flex; align-items: center; min-height: 12px; margin-top: 2px; opacity: .85; }
  @media (max-width:899px) {
    .lift { padding:8px 8px 12px; }
    .head { padding:0 5px; min-height:110px; }
    .desk { padding:10px 4px 4px; }
    .desk :global(.num-field) { background:transparent; box-shadow:none; height:54px; padding:3px 0; }
    .desk :global(.num-field input) { font-size:1.96rem; }
    .desk :global(.num-field button) { border-radius:50%; width:48px; background:#29292d; }
    .desk :global(.num-field small) { left:calc(50% + 46px); }
    .desk :global(.num-field i) { display:none; }
    .set-bubble:not(.set-bubble--logged) { background:#222226; }
    .set-bubble.next { background:#0b2135; }
    .session-controls .btn { background:transparent; }
    .session-controls .btn:first-child { color:var(--h5); }
  }
  @media (min-width: 900px) { .lifts { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); overflow: visible; margin: 0; padding: 0; gap: 12px; align-items: start; } .lift.now { box-shadow: 0 0 0 1px #59b9ff77; } .none { grid-column: 1 / -1; } }
</style>
