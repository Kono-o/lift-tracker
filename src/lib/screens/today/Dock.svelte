<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { nice, timer } from '$lib/app/fmt';
  import { choose } from '$lib/ui/ask.svelte';
  import Readout from '$lib/ui/Readout.svelte';
  import { heat } from '$lib/ui/heat';
  import { ignite } from '$lib/ui/ignite';
  import LogPad from '$lib/ui/LogPad.svelte';
  import { scrub } from '$lib/ui/scrub';
  import { formatLoad } from '$lib/units';
  import { setKey, setLoad } from '$lib/workout/detail';
  /** The next thing to do in a running workout, always under the thumb: log, time, rest or finish. */
  const app = useApp();
  const lift = (id: string | null) => app.activeWorkoutTemplate?.exercises.find((ex) => ex.id === id);
  const resting = $derived(lift(app.activeRestExerciseId)), timing = $derived(lift(app.activeTimerExerciseId)), next = $derived(app.upcoming);
  const load = $derived(next ? setLoad(app.sessionDetail, next.exercise, next.index) : null);
  const seconds = $derived(next ? next.exercise.target_minutes * 60 + next.exercise.target_seconds : 0);
  const title = $derived(next ? nice(next.exercise.name) : 'Every set is logged');
  const goal = $derived(!next ? '' : [load ? formatLoad(load, app.units) : '', next.exercise.exercise_type === 'time' ? timer(seconds) : `${next.exercise.target_reps}${next.exercise.target_reps_max ? `–${next.exercise.target_reps_max}` : ''} reps`].filter(Boolean).join(' × '));
  /** How much of the rest is still to go. It starts hot and cools down. */
  const left = $derived(app.restCurrentTargetSeconds ? app.restCountdownSeconds / app.restCurrentTargetSeconds : 0);
  const held = $derived(app.activeTimerTargetSeconds ? app.countdownSeconds / app.activeTimerTargetSeconds : 0);
  const last = $derived(resting && app.detailed && resting.exercise_type !== 'time' && app.activeRestSetIndex != null ? { ex: resting, i: app.activeRestSetIndex, rir: app.sessionDetail.sets[setKey(resting.id, app.activeRestSetIndex)]?.rir ?? null } : null);
  let pull = $state(0), pad = $state<ReturnType<typeof LogPad>>();
  const turn = scrub({ gap: 16, start: () => { pull = 0; }, move: (steps) => { pull = Math.max(5 - app.restCountdownSeconds, Math.round(steps) * 5); }, end: (ok) => { const by = pull; pull = 0; if (ok && by) app.adjustRest(by); } });
  async function finish(e: MouseEvent) {
    const open = app.setCounts.total - app.setCounts.done, from = e.currentTarget as Element;
    if (open > 0 && app.setCounts.done > 0) {
      const answer = await choose({ title: 'Finish now?', body: `${open} ${open === 1 ? 'set is' : 'sets are'} not logged. The workout is saved with what you did.`, yes: 'Finish', no: 'Keep going' });
      if (answer !== 'yes') return;
    }
    ignite(from); app.finishWorkout();
  }
  /** On a keyboard: Enter logs, arrows change the number, S skips the rest. */
  function key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest('input, textarea, select, button, a, dialog, [role=slider]') || document.querySelector('dialog[open]')) return;
    if (resting) { if (e.key.toLowerCase() === 's') app.stopRestTimer(); return; }
    if (timing || !next) return;
    if (e.key === 'Enter') { e.preventDefault(); if (pad) pad.log(); else app.quickLog(); }
    else if (pad && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); pad.nudge(e.key === 'ArrowRight' ? 1 : -1); }
  }
</script>
<svelte:window onkeydown={key} />
<section class="set-dock" class:rest={!!resting} aria-label="Next set" style:--warm={heat(.14 + left * .56)} style:--edge={heat(.3 + left * .62)}>
  {#if timing}
    <div class="fill" style:transform={`scaleX(${Math.min(1, held)})`} class:done={held >= 1}></div>
    <div class="line"><span class="grow clip"><b>{nice(timing.name)}</b>, set {(app.activeTimerSetIndex ?? 0) + 1}</span><span>goal {timer(app.activeTimerTargetSeconds)}</span></div>
    <div class="row"><p class="grow" role="timer" aria-label={timer(app.countdownSeconds)}><Readout text={timer(app.countdownSeconds)} size={38} /></p><button type="button" class="btn" onclick={app.cancelActiveTimer}>Discard</button><button type="button" class="btn" onclick={app.toggleExerciseTimer}>{app.countdownRunning ? 'Pause' : 'Resume'}</button>
      <button type="button" class="btn hot" onclick={() => app.stopAndSaveTimedSet(timing.id, app.activeTimerSetIndex ?? 0, app.activeTimerTargetSeconds)}>Save time</button></div>
  {:else if resting}
    <div class="fill cool" style:transform={`scaleX(${left})`}></div>
    <div class="line"><span class="grow clip">{#if next}Next: <b>{title}</b>, set {next.index + 1}{load ? `, ${formatLoad(load, app.units)}` : ''}{:else}Rest{/if}</span></div>
    <div class="row"><p class="grow clock" role="timer" aria-label={`Rest, ${timer(app.restCountdownSeconds)}`} {@attach turn}><Readout text={timer(app.restCountdownSeconds + pull)} size={38} />{#if pull}<b>{pull > 0 ? '+' : '−'}{Math.abs(pull)} s</b>{/if}</p>
      <button type="button" class="btn" aria-label="15 seconds less" onclick={() => app.adjustRest(-15)}>−15</button><button type="button" class="btn" aria-label="15 seconds more" onclick={() => app.adjustRest(15)}>+15</button><button type="button" class="btn solid" onclick={app.stopRestTimer}>Skip rest</button></div>
    {#if last}<div class="left" role="group" aria-label="Reps you had left"><span class="small">Reps you had left</span>{#each [0, 1, 2, 3, 4, 5] as n}<button type="button" aria-label={`${n}${n === 5 ? ' or more' : ''} left`} aria-pressed={last.rir === n} style:--w={heat(.86 - n * .12)} onclick={() => app.patchLiveSet(last!.ex, last!.i, { rir: last!.rir === n ? null : n })}>{n}{n === 5 ? '+' : ''}</button>{/each}</div>{/if}
  {:else if next}
    <div class="line"><span class="grow clip"><b>{title}</b>, set {next.index + 1} of {next.exercise.target_sets}</span><b class="num">{goal}</b></div>
    {#if next.exercise.exercise_type !== 'time' && load !== null}{#key `${next.exercise.id}-${next.index}`}<LogPad bind:this={pad} reps={next.exercise.target_reps} high={next.exercise.target_reps_max} disabled={!!app.restFadeExerciseId} onlog={(reps) => app.quickLog(reps)} />{/key}
    {:else}<button type="button" class="btn hot big wide one" disabled={!!app.restFadeExerciseId} onclick={() => app.quickLog()}>{next.exercise.exercise_type === 'time' ? `Start ${timer(seconds)}` : 'Set weight'}</button>{/if}
  {:else}
    <div class="line"><span class="grow"><b>{title}</b></span><Readout text={timer(app.workoutDuration)} size={15} /></div>
    <button type="button" class="btn hot big wide one" disabled={app.finishSyncPending} onclick={finish}>Finish</button>
  {/if}
</section>
<style>
  .set-dock { position: relative; isolation: isolate; overflow: hidden; margin: 0 8px 6px; padding: 10px; border-radius: 22px; display: flex; flex-direction: column; gap: 8px; background: #0e1319; }
  .line { display: flex; gap: 10px; align-items: center; padding: 1px 8px 0; font-size: .95rem; color: rgb(225 239 255 / .8); } .line b { color: var(--fg); font-weight: 570; }
  .row { padding: 0 2px 2px 8px; gap: 6px; } .row .btn { padding-inline: 13px; min-height: 44px; }
  .one { min-height: 58px; border-radius: 20px; font-size: 1.18rem; }
  .fill { position: absolute; z-index: -1; inset: 0; transform-origin: left; background: #59b9ff35; transition: transform 1s linear; } .fill.done { background: #59b9ff40; }
  .cool { background: radial-gradient(60px 120% at 100% 50%, var(--edge), transparent), linear-gradient(90deg, color-mix(in srgb, var(--warm) 25%, transparent), var(--warm)); opacity: .36; transition: transform 1s linear; }
  .clock { display: flex; align-items: center; gap: 10px; cursor: ew-resize; min-height: 44px; } .clock b { font-size: 1.05rem; }
  .left { display: flex; align-items: center; gap: 5px; padding: 0 2px 0 8px; } .left .small { flex: 1; color: var(--fg); opacity: .8; }
  .left button { position: relative; width: 38px; height: 34px; border-radius: 12px; text-align: center; font-weight: 570; background: rgb(0 0 0 / .42); transition: transform .2s var(--spring), background .2s; } .left button::after { content: ''; position: absolute; inset: -5px -2px; } .left button:active { transform: scale(.88); }
  .left button[aria-pressed='true'] { background: var(--w); color: #061525; }
  @media (min-width: 900px) { .set-dock { width: min(560px, calc(100% - 48px)); margin: 0 auto 16px; } }
</style>
