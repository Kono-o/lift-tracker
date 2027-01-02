<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { nice, timer } from '$lib/app/fmt';
  import DotNum from '$lib/ui/DotNum.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Gauge from '$lib/ui/Gauge.svelte';
  import { clamp } from '$lib/ui/heat';
  import { scrub } from '$lib/ui/scrub';
  import { formatLoad } from '$lib/units';
  import { setLoad } from '$lib/workout/detail';
  /** The one clock that counts, in dots: how long to rest, or how long to hold. Pull a rest sideways to make it longer or shorter. */
  let { onpeek }: { /** Show the lift instead. */ onpeek: () => void } = $props();
  const app = useApp(), lift = (id: string | null) => app.activeWorkoutTemplate?.exercises.find((ex) => ex.id === id);
  const resting = $derived(!!app.activeRestExerciseId), timing = $derived(lift(app.activeTimerExerciseId)), next = $derived(app.upcoming), load = $derived(next ? setLoad(app.sessionDetail, next.exercise, next.index) : null);
  const left = $derived(resting ? app.restCountdownSeconds / (app.restCurrentTargetSeconds || 1) : app.countdownSeconds / (app.activeTimerTargetSeconds || 1));
  const goal = $derived(!next ? 'Finish' : next.exercise.exercise_type === 'time' ? timer(next.exercise.target_minutes * 60 + next.exercise.target_seconds) : `${load ? `${formatLoad(load, app.units)} for ` : ''}${next.exercise.target_reps}${load ? '' : ' reps'}`);
  let pull = $state(0);
  const turn = scrub({ gap: 16, enabled: () => resting, start: () => { pull = 0; }, move: (steps) => { pull = Math.max(5 - app.restCountdownSeconds, Math.round(steps) * 5); }, end: (ok) => { const by = pull; pull = 0; if (ok && by) app.adjustRest(by); } });
</script>
<div class="clock">
  <div class="count">
    <div class="dial"><Gauge share={clamp(left)} ticks={60} heat={resting ? 'jade' : 'ember'}><span class="what">{resting ? 'Rest' : nice(timing?.name)}{#if pull}<b class="num">{pull > 0 ? '+' : '−'}{Math.abs(pull)} s</b>{/if}</span>
    <p class="turn" role="timer" aria-label={resting ? `Rest, ${timer(app.restCountdownSeconds)}` : timer(app.countdownSeconds)} {@attach turn}><DotNum text={timer(resting ? app.restCountdownSeconds + pull : app.countdownSeconds)} size={62} label="" /></p></Gauge></div>
  </div>
  <button type="button" class="next" onclick={onpeek}>
    {#if resting}<span>Next</span><b class="num">{goal}</b>{#if next}<span>{nice(next.exercise.name)}, {next.index + 1 === next.exercise.target_sets ? 'last set' : `set ${next.index + 1} of ${next.exercise.target_sets}`}<Glyph name="chevronRight" size={15} /></span>{/if}
    {:else}<span>Goal</span><b class="num">{timer(app.activeTimerTargetSeconds)}</b><span>Set {(app.activeTimerSetIndex ?? 0) + 1}<Glyph name="chevronRight" size={15} /></span>{/if}
  </button>
</div>
<style>
  .clock { position: relative; z-index: 3; flex: 1; display: flex; flex-direction: column; justify-content: space-between; animation: in .45s var(--out); } @keyframes in { from { opacity: 0; transform: translateY(14px); } }
  .count { display: flex; flex-direction: column; align-items: center; gap: 16px; margin: auto 0; } .what { display: flex; gap: 8px; font-size: 1.2rem; font-weight: 520; } .what b { color: var(--now); font-weight: 560; } .turn { padding: 4px 30px; cursor: ew-resize; } .dial { width: min(80vw, 46svh, 330px); } .dial :global(.in) { gap: 12px; padding-bottom: 20px; }
  .next { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 0 28px 24px; text-align: left; } .next b { font-size: clamp(1.89rem, 9vw, 2.43rem); font-stretch: 125%; font-weight: 430; letter-spacing: -.032em; line-height: 1.04; } .next span { display: flex; align-items: center; gap: 3px; font-size: 1.05rem; font-weight: 500; }
  @media (min-width: 900px) { .clock { flex-direction: row; align-items: flex-end; } .next { order: -1; padding: 0 0 28px 34px; } .count { margin: 0 34px 22px auto; gap: 8px; align-items: flex-end; } .dial { width: 236px; margin: -40px 0 0; } .dial :global(.dots) { height: 40px !important; width: auto !important; } }
</style>
