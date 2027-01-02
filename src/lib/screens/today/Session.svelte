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
  import { peaksOf } from '$lib/app/peaks';
  import DotNum from '$lib/ui/DotNum.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import { heat, calm } from '$lib/ui/heat';
  import { ignite } from '$lib/ui/ignite';
  import Item from '$lib/ui/Item.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Switch from '$lib/ui/Switch.svelte';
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
    // On a wide screen every lift is there at once: only go to one whose name is out of sight.
    if (wide) { const top = el.getBoundingClientRect().top; if (top < 70 || top > innerHeight - 320) el.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' }); }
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
<header class="field top">
  <Glow name={nice(template?.name) || 'Workout'} peaks={peaksOf(template?.exercises ?? [])} warm={.16 + .84 * (app.setCounts.total ? app.setCounts.done / app.setCounts.total : 0)} />
  <div class="row top-row"><span class="clock"><DotNum text={timer(app.workoutDuration)} size={34} label={`Training for ${timer(app.workoutDuration)}`} /></span><span class="grow"></span>
    <button type="button" class="btn glass" disabled={app.finishSyncPending} onclick={finish}>Finish</button>
    <button type="button" class="btn icon glass" aria-label="Workout menu" onclick={() => menu = true}><Glyph name="more" size={20} /></button></div>
  <div class="name-row"><h1>{nice(template?.name) || 'Workout'}</h1><p class="num">{app.setCounts.done} of {app.setCounts.total} sets{block ? `. ${block.name}, week ${block.week} of ${block.weeks}, ${(PHASES[block.phase as Phase] ?? block.phase).toLowerCase()}` : ''}</p></div>
  <div class="map">
    <span class="sr" role="progressbar" aria-label="Sets done" aria-valuemin="0" aria-valuemax={app.setCounts.total} aria-valuenow={app.setCounts.done}></span>
    {#each template?.exercises ?? [] as ex, n (ex.id)}{@const total = setTotal(detail, ex)}<button type="button" aria-label={`Go to ${nice(ex.name)}`} aria-current={front === n ? 'true' : undefined} style:flex-grow={total} onclick={() => jump(n)}>{#each Array.from({ length: total }) as _, i (i)}{@const status = app.getSetBubbleStatus(ex, i)}<i class={status} class:next={app.upcoming?.exercise.id === ex.id && app.upcoming?.index === i}></i>{/each}</button>{/each}
  </div>
</header>
{#each why as line}<p class="small">{line}</p>{/each}
<ul class="lifts" bind:this={deck} onscroll={scrolled}>
  {#each template?.exercises ?? [] as ex, n (ex.id)}
    {@const side = sideText(ex)}{@const last = app.lastTimeLine(ex)}{@const tip = coaching.tipFor(ex, detail, app.trackedReps, app.REAL_TODAY_STR, true)}{@const now = app.upcoming?.exercise.id === ex.id}
    {@const logged = Array.from({length: setTotal(detail, ex)}, (_, i) => app.getSetBubbleStatus(ex, i))
      .filter(status => status === 'green' || status === 'yellow').length}
    <li class="lift" class:now id={`exercise-${ex.id}`}>
      <button type="button" class="head" onclick={() => lift(ex)}>
        <span class="name">{nice(ex.name)}</span><span class="num goal">{[targetText(ex), ex.setup_label].filter(Boolean).join(', ')}</span>{#if last}<span class="num goal">Last time {last}</span>{/if}
        <span class="row wrap tags">{#if app.showPrBadge(ex, null)}<span class="tag solid"><Glyph name="trophy" size={13} />Record</span>{/if}{#if linked(ex)}<span class="tag"><Glyph name="link" size={13} />Superset</span>{/if}<span class="details">Details<Glyph name="chevronRight" size={15} /></span></span>
      </button>
      {#if ex.exercise_type !== 'time'}<div class="weight"><Num label="Working weight" unit={app.units} hide dial major={ex.increment && toDisplayLoad(ex.increment, app.units) >= 5 ? 2 : 4} value={ex.current_weight == null ? null : toDisplayLoad(ex.current_weight, app.units)} max={toDisplayLoad(500, app.units)} stops={stopsOf(ex)} step={ex.increment ? toDisplayLoad(ex.increment, app.units) : app.units === 'lb' ? 5 : 2.5} placeholder="Weight" onchange={(n) => { if (n != null) app.setWorkingWeight(ex.id, fromDisplayLoad(n, app.units)); }} />{#if side}<p class="side num">{side}</p>{/if}</div>{/if}
      <div class="bubbles" aria-label={`${logged} of ${setTotal(detail, ex)} sets done`} role="group">
        {#each Array.from({ length: setTotal(detail, ex) }) as _, i (i)}
          {@const status = app.getSetBubbleStatus(ex, i)}{@const done = status !== 'empty'}{@const open = app.isSetUnlockedForLogging(ex.id, i, ex.exercise_type === 'time')}{@const own = detail.sets[setKey(ex.id, i)]?.weight}
          <div class="set-bubble" class:set-bubble--logged={done} class:short={status === 'yellow'} class:next={now && app.upcoming?.index === i} style:--a={heat(.4 + reach(ex, i) * .45)} style:--b={heat(.26 + reach(ex, i) * .24)}>
            <button type="button" disabled={!done && (!open || held(ex))} aria-label={`${nice(ex.name)}, set ${i + 1}, ${done ? 'logged' : 'log'} ${label(ex, i, done)}${done && status === 'yellow' ? ', below target' : ''}`} onclick={() => tap(ex, i, done)}>
              <span class="num">{label(ex, i, done)}</span>{#if kind(ex, i) || own != null && own !== ex.current_weight}<span class="tiny num">{[kind(ex, i), own != null && own !== ex.current_weight ? formatLoad(own, app.units) : ''].filter(Boolean).join(' ')}</span>{/if}</button></div>
        {/each}
      </div>
      {#if tip}<div class="tip"><p class="b">{tip.title}</p><p class="small">{tip.why}</p>{#if tip.kg != null && ex.current_weight != null && Math.abs(tip.kg - ex.current_weight) > .01}<button type="button" class="btn use" onclick={() => app.setWorkingWeight(ex.id, tip.kg!)}>Use {formatLoad(tip.kg, app.units)}</button>{/if}</div>{/if}
      {#if logged < setTotal(detail, ex)}{@const to = backup(ex)}<button type="button" class="taken" disabled={app.sheetBusy} onclick={() => occupied(ex)}><Glyph name="swap" size={17} /><span>Taken?</span>{#if to}<span class="clip to">{nice(to.name)}</span>{:else}<span class="to">Do something else</span>{/if}</button>{/if}
      {#if detail.notes[ex.id]}<p class="small">Note: {detail.notes[ex.id]}</p>{/if}
    </li>
  {:else}<li class="none"><Empty title="Nothing in this workout yet" text="Add the first exercise and it is ready to log."><button type="button" class="btn solid" onclick={() => adjusting = true}>Add an exercise</button></Empty></li>{/each}
</ul>
{#if !wide && template && template.exercises.length > 1}
  <nav class="queue" aria-label="Exercises in this workout">
    {#each template.exercises as ex, i (ex.id)}
      {@const total = setTotal(detail, ex)}
      {@const logged = Array.from({length: total}, (_, k) => app.getSetBubbleStatus(ex,k)).filter(status => status !== 'empty').length}
      <button type="button" aria-current={front === i ? 'true' : undefined} onclick={() => jump(i)}><span class="sr">{logged} of {total} sets, </span>
        <span class="grow">{nice(ex.name)}</span>
        <span class="count" aria-hidden="true">{#each Array.from({ length: total }) as _, k}<i class:on={k < logged}></i>{/each}</span>
      </button>
    {/each}
  </nav>
{/if}
<div class="row wrap"><button type="button" class="btn" onclick={() => adjusting = true}>Adjust this session</button><button type="button" class="btn" onclick={cancel}>Cancel workout</button></div>
{#if menu}<Sheet title="This workout" onclose={() => menu = false}><ul class="list">
  <Item icon="edit" title="Add, shorten or write a note" onclick={() => { menu = false; adjusting = true; }} />
  <Item icon="pin" title="Gym" sub={kit.place?.name ?? 'Not set'} onclick={() => { menu = false; moving = true; }} />
  <li><Switch label="Rest timer" help="Starts after each set" on={app.preferences.auto_rest_timer} onchange={(on) => app.setPreference('auto_rest_timer', on)} /></li>
  <li><Switch label="Sounds" on={app.preferences.sounds} onchange={(on) => app.setPreference('sounds', on)} /></li></ul>
  <div class="grid2"><button type="button" class="btn big danger" onclick={cancel}>Cancel workout</button><button type="button" class="btn big solid" onclick={finish}>Finish now</button></div></Sheet>{/if}
{#if moving}<GymPick onclose={() => moving = false} />{/if}
{#if taken}{@const ex = template?.exercises.find((row) => row.id === taken)}{#if ex}<Taken exercise={ex} onclose={() => taken = null} />{/if}{/if}
{#if adjusting}<SessionSheet onclose={() => adjusting = false} />{/if}
{#if editing && edited}{#key `${editing.id}-${editing.index}`}<SetSheet exercise={edited} index={editing.index} onclose={() => editing = null} onmore={() => { const ex = edited!; editing = null; lift(ex); }} />{/key}{/if}
<style>
  .top { display: flex; flex-direction: column; min-height: 216px; padding: 20px 20px 16px 24px; margin-inline: -12px; }
  .glass { background: rgb(0 0 0 / .46); backdrop-filter: blur(14px); } .top-row { gap: 8px; }
  .name-row { margin-top: auto; padding-top: 14px; } h1 { font-size: 2.1rem; line-height: 1.02; } .name-row p { margin-top: 5px; color: rgb(255 255 255 / .84); }
  /* Every set of the workout on one line: what is done, how it went, and where you are. */
  .map { display: flex; gap: 9px; margin-top: 14px; } .map button { position: relative; flex: 1 1 0; display: flex; gap: 3px; padding: 6px 0; } .map button::after { content: ''; position: absolute; inset: -10px -4px; }
  .map i { flex: 1; height: 4px; border-radius: 9px; background: rgb(255 255 255 / .3); transition: background-color .3s, opacity .3s; } .map .green { background: #fff; } .map .yellow { background: #fff; opacity: .66; }
  .map .next { animation: blink 1.1s ease-in-out infinite alternate; } @keyframes blink { from { background: rgb(255 255 255 / .3); } to { background: #fff; } }
  .lifts > :global(*) { scroll-margin: 120px 0 190px; }
  .lifts { display: flex; gap: 40px; scroll-margin-top: var(--safe-t); overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; overscroll-behavior-x: contain; } .lifts::-webkit-scrollbar { display: none; }
  .lift, .none { flex: 0 0 100%; scroll-snap-align: start; scroll-snap-stop: always; min-width: 0; }
  .lift { display: flex; flex-direction: column; gap: 20px; }
  .head { display: flex; flex-direction: column; gap: 3px; text-align: left; transition: opacity .2s; } .head:active { opacity: .7; }
  .name { font-size: 1.75rem; line-height: 1.1; font-weight: 500; letter-spacing: -.034em; overflow-wrap: anywhere; margin-bottom: 4px; } .goal { color: var(--soft); } .tags { margin-top: 5px; gap: 6px; }
  .details { display: flex; align-items: center; gap: 2px; min-height: 26px; }
  .weight { display: flex; flex-direction: column; gap: 4px; } .side { text-align: center; color: var(--soft); font-size: .95rem; }
  .bubbles { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; }
  .set-bubble { position: relative; flex: 0 1 68px; aspect-ratio: 1; min-width: 56px; border-radius: 50%; background: var(--control); transition: background-color .3s; }
  .set-bubble button { width: 100%; height: 100%; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; font-weight: 520; font-size: 1.5rem; letter-spacing: -.04em; line-height: 1; transition: transform .25s var(--spring); } .set-bubble button:active { transform: scale(.88); } .set-bubble button:disabled { opacity: .5; }
  .set-bubble.next { background: #000; box-shadow: inset 0 0 0 2px #fff; } .set-bubble.next button { opacity: 1; }
  /* A logged set glows from below, hotter the later it came and the further past its target. */
  .set-bubble--logged { background: radial-gradient(circle at 50% 108%, var(--a), var(--b) 88%); animation: load .5s var(--spring); } @keyframes load { from { transform: scale(.7); filter: brightness(2); } }
  .set-bubble--logged.short { background: radial-gradient(circle at 50% 125%, var(--a), #2a0507 84%); }
  .tiny { font-size: .74rem; font-weight: 520; letter-spacing: 0; margin-top: 4px; }
  .tip { display: flex; flex-direction: column; gap: 3px; padding-top: 16px; border-top: var(--line); } .use { align-self: flex-start; margin-top: 8px; }
  .taken { position: relative; display: flex; align-items: center; gap: 8px; min-height: 44px; max-width: 100%; align-self: flex-start; } .taken > :global(svg) { color: var(--soft); } .to { min-width: 0; color: var(--soft); } .taken:disabled { opacity: .5; }
  .queue { border-top: var(--line); } .queue button { display: flex; align-items: center; gap: 14px; min-height: 52px; width: 100%; text-align: left; color: var(--soft); transition: color .2s; } .queue button + button { border-top: var(--line); } .queue button[aria-current] { color: #fff; } .queue button:active { opacity: .6; } .queue .grow { overflow-wrap: anywhere; }
  .count { display: flex; gap: 5px; } .count i { width: 8px; height: 8px; border-radius: 50%; background: rgb(255 255 255 / .2); } .count .on { background: #ff6a14; }
  @media (min-width: 900px) {
    .top { margin-inline: 0; min-height: 280px; padding: 30px 34px 24px; border-radius: 40px; } h1 { font-size: 3.2rem; }
    .lifts { display: grid; grid-template-columns: repeat(auto-fill, minmax(350px, 1fr)); overflow: visible; gap: 20px; align-items: start; } .lift { padding: 26px; border-radius: 32px; background: var(--plate); transition: background-color .3s; } .lift.now { background: #19191c; } .none { grid-column: 1 / -1; }
  }
</style>
