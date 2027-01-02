<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { nice, timer } from '$lib/app/fmt';
  import { choose } from '$lib/ui/ask.svelte';
  import { wide } from '$lib/app/stage.svelte';
  import Bar from '$lib/ui/Bar.svelte';
  import { ignite } from '$lib/ui/ignite';
  import LogPad from '$lib/ui/LogPad.svelte';
  import { formatLoad } from '$lib/units';
  import { setLoad } from '$lib/workout/detail';
  /** The next thing to do in a running workout, always under the thumb: log, time, rest or finish. */
  const app = useApp();
  const lift = (id: string | null) => app.activeWorkoutTemplate?.exercises.find((ex) => ex.id === id);
  const resting = $derived(lift(app.activeRestExerciseId)), timing = $derived(lift(app.activeTimerExerciseId)), next = $derived(app.upcoming);
  const load = $derived(next ? setLoad(app.sessionDetail, next.exercise, next.index) : null);
  const seconds = $derived(next ? next.exercise.target_minutes * 60 + next.exercise.target_seconds : 0);
  const title = $derived(next ? nice(next.exercise.name) : 'Every set is logged');
  const goal = $derived(!next ? '' : [load ? formatLoad(load, app.units) : '', next.exercise.exercise_type === 'time' ? timer(seconds) : `${next.exercise.target_reps}${next.exercise.target_reps_max ? `–${next.exercise.target_reps_max}` : ''} reps`].filter(Boolean).join(' × '));
  let pad = $state<ReturnType<typeof LogPad>>();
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
<section class="set-dock" aria-label="Next set">
  <p class="sr">{title}{next ? `, set ${next.index + 1} of ${next.exercise.target_sets}, ${goal}` : ''}</p>
  {#if timing}<Bar here left={{ icon: 'close', label: 'Discard', onclick: app.cancelActiveTimer }} right={{ icon: app.countdownRunning ? 'pause' : 'play', label: app.countdownRunning ? 'Pause' : 'Resume', onclick: app.toggleExerciseTimer }} label="Save time" note={wide.current ? timer(app.countdownSeconds) : ''} onclick={() => app.stopAndSaveTimedSet(timing.id, app.activeTimerSetIndex ?? 0, app.activeTimerTargetSeconds)} />
  {:else if resting}<Bar here left={{ text: '−15', label: '15 seconds less', onclick: () => app.adjustRest(-15) }} right={{ text: '+15', label: '15 seconds more', onclick: () => app.adjustRest(15) }} label="Skip rest" note={wide.current ? timer(app.restCountdownSeconds) : ''} onclick={app.stopRestTimer} />
  {:else if next}
    {#if next.exercise.exercise_type !== 'time' && load !== null}{#key `${next.exercise.id}-${next.index}`}<LogPad bind:this={pad} reps={next.exercise.target_reps} disabled={!!app.restFadeExerciseId} onlog={(reps) => app.quickLog(reps)} />{/key}
    {:else}<Bar here disabled={!!app.restFadeExerciseId} onclick={() => app.quickLog()} label={next.exercise.exercise_type === 'time' ? `Start ${timer(seconds)}` : 'Set weight'} />{/if}
  {:else}<Bar here disabled={app.finishSyncPending} onclick={finish} label="Finish" />{/if}
</section>
