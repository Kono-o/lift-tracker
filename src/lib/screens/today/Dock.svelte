<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { nice, timer } from '$lib/app/fmt';
  import { choose } from '$lib/ui/ask.svelte';
  import DotNum from '$lib/ui/DotNum.svelte';
  import Glow from '$lib/ui/Glow.svelte';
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
<section class="set-dock" class:lit={!!resting || !!timing} aria-label="Next set" data-heat={resting ? 'jade' : 'ember'}>
  {#if timing}
    <Glow peaks={[.5, .95, .6]} warm={Math.min(1, .25 + held * .75)} name={timing.name} />
    <div class="line"><span class="grow clip"><b>{nice(timing.name)}</b>, set {(app.activeTimerSetIndex ?? 0) + 1}</span><span class="num">goal {timer(app.activeTimerTargetSeconds)}</span></div>
    <p class="clock" role="timer" aria-label={timer(app.countdownSeconds)}><DotNum text={timer(app.countdownSeconds)} size={62} label="" /></p>
    <div class="row acts"><button type="button" class="btn glass" onclick={app.cancelActiveTimer}>Discard</button><button type="button" class="btn glass" onclick={app.toggleExerciseTimer}>{app.countdownRunning ? 'Pause' : 'Resume'}</button>
      <button type="button" class="btn solid" onclick={() => app.stopAndSaveTimedSet(timing.id, app.activeTimerSetIndex ?? 0, app.activeTimerTargetSeconds)}>Save time</button></div>
  {:else if resting}
    <Glow deep family="jade" peaks={[.55, .85, .5, .7]} warm={Math.max(.12, left)} name="rest" />
    <div class="line"><span class="grow clip">{#if next}Next: <b>{title}</b>, set {next.index + 1}{load ? `, ${formatLoad(load, app.units)}` : ''}{:else}Rest{/if}</span></div>
    <p class="clock turn" role="timer" aria-label={`Rest, ${timer(app.restCountdownSeconds)}`} {@attach turn}><DotNum text={timer(app.restCountdownSeconds + pull)} size={62} label="" />{#if pull}<b>{pull > 0 ? '+' : '−'}{Math.abs(pull)} s</b>{/if}</p>
    <div class="row acts"><button type="button" class="btn glass num" aria-label="15 seconds less" onclick={() => app.adjustRest(-15)}>−15</button><button type="button" class="btn glass num" aria-label="15 seconds more" onclick={() => app.adjustRest(15)}>+15</button><button type="button" class="btn solid" onclick={app.stopRestTimer}>Skip rest</button></div>
    {#if last}<div class="left" role="group" aria-label="Reps you had left"><span>Reps you had left</span>{#each [0, 1, 2, 3, 4, 5] as n}<button type="button" aria-label={`${n}${n === 5 ? ' or more' : ''} left`} aria-pressed={last.rir === n} onclick={() => app.patchLiveSet(last!.ex, last!.i, { rir: last!.rir === n ? null : n })}>{n}{n === 5 ? '+' : ''}</button>{/each}</div>{/if}
  {:else if next}
    <div class="line"><span class="grow clip"><b>{title}</b>, set {next.index + 1} of {next.exercise.target_sets}</span><b class="num">{goal}</b></div>
    {#if next.exercise.exercise_type !== 'time' && load !== null}{#key `${next.exercise.id}-${next.index}`}<LogPad bind:this={pad} reps={next.exercise.target_reps} high={next.exercise.target_reps_max} disabled={!!app.restFadeExerciseId} onlog={(reps) => app.quickLog(reps)} />{/key}
    {:else}<button type="button" class="btn solid big wide one" disabled={!!app.restFadeExerciseId} onclick={() => app.quickLog()}>{next.exercise.exercise_type === 'time' ? `Start ${timer(seconds)}` : 'Set weight'}</button>{/if}
  {:else}
    <div class="line"><span class="grow"><b>{title}</b></span><DotNum text={timer(app.workoutDuration)} size={18} /></div>
    <button type="button" class="btn solid big wide one" disabled={app.finishSyncPending} onclick={finish}>Finish</button>
  {/if}
</section>
<style>
  .set-dock { position: relative; isolation: isolate; overflow: hidden; margin: 0 12px 10px; padding: 14px; border-radius: 40px; display: flex; flex-direction: column; gap: 12px; background: #1b1b1e; } .lit { padding: 20px 16px 16px; background: #05100e; }
  .line { display: flex; gap: 12px; align-items: center; padding: 2px 12px 0; color: rgb(255 255 255 / .8); } .line b { color: #fff; font-weight: 560; }
  .one { min-height: 66px; font-size: 1.2rem; }
  .clock { display: flex; align-items: center; gap: 16px; padding: 6px 12px 10px; } .turn { cursor: ew-resize; } .clock b { font-size: 1.2rem; font-weight: 520; }
  .acts { gap: 8px; } .acts .btn { flex: 1; min-height: 52px; } .acts .solid { flex: 1.8; } .glass { background: rgb(0 0 0 / .5); }
  .left { display: flex; align-items: center; gap: 5px; padding: 2px 0 0 12px; } .left span { flex: 1; font-size: .93rem; line-height: 1.2; }
  .left button { position: relative; width: 38px; height: 38px; border-radius: 50%; text-align: center; font-weight: 540; background: rgb(0 0 0 / .5); transition: transform .2s var(--spring), background-color .2s, color .2s; } .left button::after { content: ''; position: absolute; inset: -4px -2px; } .left button:active { transform: scale(.88); } .left button[aria-pressed='true'] { background: #fff; color: #000; }
  @media (min-width: 900px) { .set-dock { width: min(540px, calc(100% - 48px)); margin: 0 auto 28px; box-shadow: 0 24px 80px #000; } }
</style>
