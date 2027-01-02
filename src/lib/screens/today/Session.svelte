<script lang="ts">
  import { untrack } from 'svelte';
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
  import Glow, { within } from '$lib/ui/Glow.svelte';
  import Ring from '$lib/ui/Ring.svelte';
  import { ringOf } from '$lib/ui/ring';
  import { asked, ringLifts } from './planned';
  import Empty from '$lib/ui/Empty.svelte';
  import { warmSounds } from '$lib/sounds';
  import { canShine, pulse } from '$lib/ui/alive';
  import { calm } from '$lib/ui/heat';
  import { ignite } from '$lib/ui/ignite';
  import Item from '$lib/ui/Item.svelte';
  import { wide as screen } from '$lib/app/stage.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Switch from '$lib/ui/Switch.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import Clock from './Clock.svelte';
  import SessionSheet from './SessionSheet.svelte';
  import SetSheet from './SetSheet.svelte';
  import Taken from './Taken.svelte';
  import GymPick from '../shared/GymPick.svelte';
  /** The running workout, one lift in front at a time. The field warms up with every set and cools down to green while resting. The bar below always knows what is next; every set of the lift is listed under the field. */
  const app = useApp(), template = $derived(app.activeWorkoutTemplate), detail = $derived(app.sessionDetail);
  let adjusting = $state(false), menu = $state(false), editing = $state<{ id: string; index: number } | null>(null), taken = $state<string | null>(null), moving = $state(false);
  /** The whole workout as a ring: sets that are logged burn, the lift in front glows, the rest waits. */
  const lit = canShine(), ring = $derived(ringLifts((template?.exercises ?? []).map((ex) => ({ ...ex, target_sets: setTotal(detail, ex) })), asked(null), null, app.units).map((lift) => { const ex = template!.exercises.find((row) => row.id === lift.id)!; return { ...lift, done: lift.sets.map((_, i) => app.getSetBubbleStatus(ex, i) !== 'empty') }; }));
  let heart = $state<HTMLElement>();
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
  let deck = $state<HTMLElement>(), front = $state(0);
  const wide = $derived(screen.current);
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
    const lift = template?.exercises[n];
    if (lift && lift.id !== due) app.selectLift(lift.id);
  }
  let names = $state<HTMLElement>();
  $effect(() => { const el = names?.children[front] as HTMLElement | undefined; if (el && names) names.scrollTo({ left: el.offsetLeft - (names.clientWidth - el.offsetWidth) / 2, behavior: calm() ? 'instant' : 'smooth' }); });
  $effect(() => { const wait = setTimeout(warmSounds, 900); return () => { clearTimeout(wait); app.selectLift(null); }; });
  // Follow the next planned set without interrupting a horizontal swipe.
  $effect(() => {
    const id = due;
    if (!id || !deck || wide) return;
    untrack(() => {
      const n = template?.exercises.findIndex(ex => ex.id === id) ?? -1;
      if (n >= 0 && n !== front) show(n);
    });
  });
  /** While a rest or a timed set runs, the clock takes the field. One tap shows the lift again. */
  const counting = $derived(!!app.activeRestExerciseId || !!app.activeTimerExerciseId), run = $derived(`${app.activeRestExerciseId}/${app.activeRestSetIndex}/${app.activeTimerExerciseId}`);
  let peek = $state('');
  const clockUp = $derived(counting && peek !== run);
  const figure = $derived(clockUp ? null : ringOf(ring, within(heart), ring.findIndex((lift) => lift.id === template?.exercises[front]?.id)));
  /** Reps in reserve of the set just done, asked where the names of the lifts usually are. */
  const rested = $derived.by(() => { const ex = template?.exercises.find((row) => row.id === app.activeRestExerciseId), i = app.activeRestSetIndex; return ex && app.detailed && ex.exercise_type !== 'time' && i != null ? { ex, i, rir: detail.sets[setKey(ex.id, i)]?.rir ?? null } : null; });
  const LEFT = [[4, 'Easy', '4 or more left'], [3, '3 left', '3 left'], [2, '2 left', '2 left'], [1, '1 left', '1 left'], [0, 'Limit', '0 left']] as const;
  const range = (ex: Exercise) => ex.exercise_type === 'time' ? timer(ex.target_minutes * 60 + ex.target_seconds) : `${ex.target_reps}${ex.target_reps_max ? `–${ex.target_reps_max}` : ''}`;
  /** Every logged set sends a ring through the light. */
  let logged = untrack(() => app.setCounts.done);
  $effect(() => { const n = app.setCounts.done; if (n > logged) pulse(1.1); logged = n; });
  let below = $state<HTMLElement[]>([]);
  const toSets = (n: number) => below[n]?.scrollIntoView({ block: 'center', behavior: calm() ? 'instant' : 'smooth' });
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
<div class="session" class:counting={clockUp}>
<header class="sky tall top">
  <Glow live family={app.activeRestExerciseId ? 'jade' : 'ember'} warm={app.activeRestExerciseId ? .9 : .7 + .3 * (app.setCounts.total ? app.setCounts.done / app.setCounts.total : 0)} {figure} />
  <div class="sky-top"><div class="grow"><h1>{nice(template?.name) || 'Workout'} <small class="num">{timer(app.workoutDuration)}</small></h1></div>
    <button type="button" class="btn done" disabled={app.finishSyncPending} onclick={finish}>Finish</button>
    <button type="button" class="round" aria-label="Workout menu" onclick={() => menu = true}><Glyph name="more" size={24} /></button></div>
  <div class="map">
    <span class="sr" role="progressbar" aria-label="Sets done" aria-valuemin="0" aria-valuemax={app.setCounts.total} aria-valuenow={app.setCounts.done}></span>
    {#each template?.exercises ?? [] as ex, n (ex.id)}{@const total = setTotal(detail, ex)}<button type="button" aria-label={`Go to ${nice(ex.name)}`} aria-current={front === n ? 'true' : undefined} style:flex-grow={total} onclick={() => jump(n)}>{#each Array.from({ length: total }) as _, i (i)}{@const status = app.getSetBubbleStatus(ex, i)}<i class={status} class:next={app.upcoming?.exercise.id === ex.id && app.upcoming?.index === i}></i>{/each}</button>{/each}
  </div>
  {#if wide && app.upcoming && !clockUp}<p class="lead" aria-hidden="true">{nice(app.upcoming.exercise.name)}</p>{/if}
  <p class="tally num">{#if !ring.length || clockUp}{app.setCounts.done} of {app.setCounts.total} sets{block ? '. ' : ''}{/if}{#if block}{block.name}, week {block.week} of {block.weeks}, {(PHASES[block.phase as Phase] ?? block.phase).toLowerCase()}{/if}</p>
  {#if ring.length && !clockUp}<div class="heart"><Ring bare {lit} lifts={ring} value={app.setCounts.done} label={`of ${app.setCounts.total} sets`} bind:node={heart} /></div>{/if}
  {#if clockUp}<Clock onpeek={() => peek = run} />{/if}
</header>
<ul class="lifts" bind:this={deck} onscroll={scrolled}>
  {#each template?.exercises ?? [] as ex, n (ex.id)}
    {@const side = sideText(ex)}{@const last = app.lastTimeLine(ex)}{@const tip = coaching.tipFor(ex, detail, app.trackedReps, app.REAL_TODAY_STR, true)}{@const now = app.upcoming?.exercise.id === ex.id}
    {@const logged = Array.from({length: setTotal(detail, ex)}, (_, i) => app.getSetBubbleStatus(ex, i))
      .filter(status => status === 'green' || status === 'yellow').length}
    <li class="lift" class:now id={`exercise-${ex.id}`}>
      <div class="front" inert={clockUp && !wide}>
        <dl class="stats num"><button type="button" onclick={() => toSets(n)} aria-label={`${logged} of ${setTotal(detail, ex)} sets, show them`}><dd>{logged}</dd><dt>of {setTotal(detail, ex)} sets</dt></button><div><dd>{range(ex)}</dd><dt>{ex.exercise_type === 'time' ? 'each' : 'reps'}</dt></div>{#if ex.current_weight != null && side}<div class="plates"><dd class="side">{side}</dd></div>{/if}</dl>
        <button type="button" class="head" onclick={() => lift(ex)}>
          <span class="name" class:long={ex.name.length > 15}>{nice(ex.name)}</span>
          <span class="goal num">{[ex.setup_label, last ? `Last time ${last}` : ''].filter(Boolean).join(', ') || targetText(ex)}</span>
          <span class="row wrap tags">{#if app.showPrBadge(ex, null)}<span class="tag"><Glyph name="trophy" size={14} />Record</span>{/if}{#if linked(ex)}<span class="tag"><Glyph name="link" size={14} />Superset</span>{/if}<span class="details">Details<Glyph name="chevronRight" size={15} /></span></span>
        </button>
        {#if ex.exercise_type !== 'time'}<div class="weight"><Num label="Working weight" unit={app.units} hide dial major={ex.increment && toDisplayLoad(ex.increment, app.units) >= 5 ? 2 : 4} value={ex.current_weight == null ? null : toDisplayLoad(ex.current_weight, app.units)} max={toDisplayLoad(500, app.units)} stops={stopsOf(ex)} step={ex.increment ? toDisplayLoad(ex.increment, app.units) : app.units === 'lb' ? 5 : 2.5} placeholder="Weight" onchange={(n) => { if (n != null) app.setWorkingWeight(ex.id, fromDisplayLoad(n, app.units)); }} /></div>{/if}
      </div>
      <div class="rest" bind:this={below[n]}>
        <div class="bubbles" aria-label={`${logged} of ${setTotal(detail, ex)} sets done`} role="group">
          {#each Array.from({ length: setTotal(detail, ex) }) as _, i (i)}
            {@const status = app.getSetBubbleStatus(ex, i)}{@const done = status !== 'empty'}{@const open = app.isSetUnlockedForLogging(ex.id, i, ex.exercise_type === 'time')}{@const own = detail.sets[setKey(ex.id, i)]?.weight}
            <div class="set-bubble" class:set-bubble--logged={done} class:short={status === 'yellow'} class:next={now && app.upcoming?.index === i}>
              <button type="button" disabled={!done && (!open || held(ex))} aria-label={`${nice(ex.name)}, set ${i + 1}, ${done ? 'logged' : 'log'} ${label(ex, i, done)}${done && status === 'yellow' ? ', below target' : ''}`} onclick={() => tap(ex, i, done)}>
                <span class="num">{label(ex, i, done)}</span><span class="tiny num">{[kind(ex, i), own != null && own !== ex.current_weight ? formatLoad(own, app.units) : ''].filter(Boolean).join(' ') || (done ? 'done' : `set ${i + 1}`)}</span></button></div>
          {/each}
        </div>
        {#if tip}<div class="tip"><p class="b">{tip.title}</p><p class="small">{tip.why}</p>{#if tip.kg != null && ex.current_weight != null && Math.abs(tip.kg - ex.current_weight) > .01}<button type="button" class="btn use" onclick={() => app.setWorkingWeight(ex.id, tip.kg!)}>Use {formatLoad(tip.kg, app.units)}</button>{/if}</div>{/if}
        {#if logged < setTotal(detail, ex)}{@const to = backup(ex)}<button type="button" class="taken" disabled={app.sheetBusy} onclick={() => occupied(ex)}><Glyph name="swap" size={20} /><span>Taken?</span>{#if to}<span class="clip to">{nice(to.name)}</span>{:else}<span class="to">Do something else</span>{/if}</button>{/if}
        {#if detail.notes[ex.id]}<p class="small">Note: {detail.notes[ex.id]}</p>{/if}
      </div>
    </li>
  {:else}<li class="none"><Empty title="Nothing in this workout yet" text="Add the first exercise and it is ready to log."><button type="button" class="btn solid" onclick={() => adjusting = true}>Add an exercise</button></Empty></li>{/each}
</ul>
{#if rested}<div class="words left" role="group" aria-label="Reps you had left">{#each LEFT as [value, word, say] (value)}<button type="button" aria-label={say} aria-pressed={value === 4 ? (rested.rir ?? -1) >= 4 : rested.rir === value} onclick={() => app.patchLiveSet(rested!.ex, rested!.i, { rir: rested!.rir === value ? null : value })}>{word}</button>{/each}</div>{/if}
{#if !wide && template && template.exercises.length > 1}
  <nav class="words queue" class:away={!!rested} aria-label="Exercises in this workout" bind:this={names}>
    {#each template.exercises as ex, i (ex.id)}
      {@const total = setTotal(detail, ex)}
      {@const logged = Array.from({length: total}, (_, k) => app.getSetBubbleStatus(ex,k)).filter(status => status !== 'empty').length}
      <button type="button" aria-current={front === i ? 'true' : undefined} onclick={() => jump(i)}><span class="sr">{logged} of {total} sets, </span>{nice(ex.name)}</button>
    {/each}
  </nav>
{/if}
</div>
{#each why as line}<p class="small why">{line}</p>{/each}
<div class="grid2 last"><button type="button" class="btn" onclick={() => adjusting = true}>Adjust this session</button><button type="button" class="btn" onclick={cancel}>Cancel workout</button></div>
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
  /* On a phone the field stands still while the lifts slide across it. What is over the field and what is under it belong to the same slide. */
  .session { position: relative; --sky: max(430px, calc(var(--screen, 100svh) - var(--safe-t) - var(--dock, 156px) - var(--above, 0px) - 32px)); }
  .top { height: var(--sky); } small { margin-left: 4px; font-size: 1.05rem; font-weight: 480; opacity: .8; } .done { min-height: 42px; padding-inline: 17px; background: rgb(0 0 0 / .34); } .tally { display: none; } .lead { margin: auto 360px 0 34px; font-size: clamp(2.6rem, 5vw, 4.6rem); font-stretch: 125%; font-weight: 420; letter-spacing: -.045em; line-height: .96; text-wrap: balance; } .lead + .tally { margin-top: 12px !important; }
  /* Every set of the workout on one line: what is done and where you are. */
  .map { position: relative; z-index: 3; display: flex; gap: 10px; margin: 8px 28px 0; } .map button { position: relative; flex: 1 1 0; display: flex; gap: 5px; padding: 5px 0; } .map button::after { content: ''; position: absolute; inset: -12px -5px; }
  .map i { flex: 1; height: 5px; border-radius: 3px; background: rgb(255 255 255 / .28); transition: background-color .35s; } .map .green { background: #fff; } .map .yellow { background: rgb(255 255 255 / .66); } .map .next { background: var(--now); }
  .heart { position: absolute; top: 112px; bottom: 318px; left: 16px; right: 112px; pointer-events: none; }
  .lifts { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; overscroll-behavior-x: contain; } .lifts::-webkit-scrollbar { display: none; }
  .session { display: flex; flex-direction: column; } .lifts { position: relative; z-index: 2; margin: calc(84px - var(--sky)) -10px 0; order: 1; } .top { order: 0; }
  .words { position: absolute; z-index: 3; top: var(--sky); left: 0; right: 0; } .left { justify-content: space-between; gap: 4px; padding: 0 20px; } .left > * { margin: 0 !important; } .away { display: none; }
  .lift, .none { flex: 0 0 100%; scroll-snap-align: start; scroll-snap-stop: always; min-width: 0; } .none { padding: 0 10px; }
  .lift { display: flex; flex-direction: column; scroll-margin: 120px 0 190px; }
  .front { position: relative; height: calc(var(--sky) - 84px); display: flex; flex-direction: column; justify-content: flex-end; gap: clamp(8px, 2.2svh, 22px); padding: 0 0 12px; transition: opacity .35s; } .counting .front { opacity: 0; visibility: hidden; transition: opacity .2s, visibility 0s .2s; }
  .stats { position: absolute; right: 26px; top: 12px; display: grid; gap: clamp(8px, 1.9svh, 20px); text-align: right; } .stats > * { display: flex; flex-direction: column; align-items: flex-end; text-align: right; } dd { font-size: clamp(1.71rem, 3.87svh, 2.25rem); font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; line-height: 1; } dt { margin-top: 2px; font-size: .9rem; line-height: 1.25; opacity: .86; } .side { max-width: 10em; text-wrap: balance; font-size: .9rem; font-weight: 500; letter-spacing: -.01em; line-height: 1.25; opacity: .86; }
  .head { padding: 0 28px; display: flex; flex-direction: column; align-items: flex-start; text-align: left; transition: opacity .2s; } .head:active { opacity: .7; }
  .name { max-width: 7.6em; font-size: clamp(1.98rem, 9.72vw, 2.66rem); font-stretch: 125%; line-height: .98; font-weight: 430; letter-spacing: -.032em; overflow-wrap: anywhere; text-wrap: balance; } .long { font-size: clamp(1.62rem, 7.56vw, 2.07rem); font-stretch: 125%; max-width: 8.6em; } .goal { margin-top: 7px; font-weight: 500; line-height: 1.3; } .tags { gap: 6px; margin-top: 3px; } .tags .tag { background: rgb(0 0 0 / .3); }
  .details { display: flex; align-items: center; gap: 2px; min-height: 24px; font-weight: 580; }
  .rest { display: flex; flex-direction: column; gap: 12px; padding: 62px 28px 4px; }
  .bubbles { display: flex; flex-wrap: wrap; gap: 8px; }
  .set-bubble { position: relative; flex: 1 1 64px; max-width: 170px; height: 66px; min-width: 58px; border-radius: 22px; background: #151517; transition: background-color .3s, color .3s; }
  .set-bubble button { width: 100%; height: 100%; border-radius: inherit; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font-weight: 360; font-size: 1.58rem; font-stretch: 125%; letter-spacing: -.012em; line-height: 1; transition: transform .25s var(--spring); } .set-bubble button:active { transform: scale(.88); } .set-bubble button:disabled { opacity: .5; }
  .set-bubble.next { box-shadow: inset 0 0 0 1.5px var(--now); } .set-bubble.next button { opacity: 1; }
  .set-bubble--logged { background: #fff; color: #000; animation: load .45s var(--spring); } @keyframes load { from { transform: scale(.8); } } .set-bubble--logged.short { background: #b9b9bf; }
  .tiny { font-size: .78rem; font-weight: 520; letter-spacing: 0; opacity: .66; }
  .tip { display: flex; flex-direction: column; gap: 1px; } .use { align-self: flex-start; margin-top: 8px; }
  .taken { position: relative; display: flex; align-items: center; gap: 10px; min-height: 48px; width: 100%; border-top: var(--line); font-weight: 540; } .taken > :global(svg) { color: var(--soft); } .to { min-width: 0; margin-left: auto; font-weight: 450; color: var(--soft); } .taken:disabled { opacity: .5; }
  .why { padding: 0 var(--side); } .last { padding: 6px 0; }
  @media (min-width: 900px) {
    .session { gap: 14px; --sky: 320px; } .top { min-height: 320px !important; } .tally { display: block; margin: auto 34px 30px; font-size: 1.1rem; font-weight: 500; } .map { margin: 14px 34px 0; } h1 { font-size: 1.49rem !important; font-stretch: 125%; } .counting .tally { visibility: hidden; }
    .heart { top: 92px; bottom: 18px; left: auto; right: 34px; width: 300px; }
    .lifts { margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); overflow: visible; gap: 12px; align-items: start; } .none { grid-column: 1 / -1; padding: 0; }
    .lift { padding: 20px 22px 12px; border-radius: 30px; background: #0f0f11; transition: background-color .3s; } .lift.now { background: #19191c; }
    .front { height: auto; gap: 8px; padding: 0; opacity: 1 !important; visibility: visible !important; } .stats { display: none; } .head { padding: 0; } .name, .long { font-size: 1.58rem; font-stretch: 125%; max-width: none; }
    .rest { padding: 6px 0 0; } .set-bubble { background: #232327; } .set-bubble--logged { background: #fff; } .set-bubble--logged.short { background: #b9b9bf; }
    .words { position: static; } .left { order: 0; justify-content: center; gap: 34px; }
  }
</style>
