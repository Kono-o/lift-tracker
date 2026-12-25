<script lang="ts">
  import type { WorkoutHistory } from '$lib/db';
  import { addDays, parseDateStr, shortDateLabel } from '$lib/dates';
  import { exerciseSession, isFinished, liftTrends, muscleSets, weeklyTotals, weekStartOf, weekStreak } from '$lib/training/analytics';
  import { MUSCLES, muscleName } from '$lib/training/library';
  import { formatLoad, formatVolume, type LoadUnits } from '$lib/units';
  import MuscleDiagram from './MuscleDiagram.svelte';
  import SeriesChart from './SeriesChart.svelte';
  let { logs, today, weekStartsOn, units, goal, stale, ready, muscleIds, ongoal, onlift, onday, onretry }: {
    logs: WorkoutHistory[]; today: string; weekStartsOn: 0 | 1; units: LoadUnits; goal: number; stale: boolean; ready: boolean;
    muscleIds: (id: string) => number[] | null | undefined;
    ongoal: (n: number) => void; onlift: (id: string, name: string) => void; onday: (date: string) => void; onretry: () => void;
  } = $props();
  const finished = $derived(logs.filter(isFinished));
  const weeks = $derived(weeklyTotals(logs, today, 12, weekStartsOn));
  const current = $derived(weeks[weeks.length - 1]);
  const streak = $derived(weekStreak(logs, today, weekStartsOn, goal));
  const metrics = {
    sets: { label: 'Sets', format: (n: number) => `${n} sets` }, volume: { label: 'Volume', format: (n: number) => formatVolume(n, units) },
    minutes: { label: 'Time', format: (n: number) => n >= 60 ? `${Math.floor(n / 60)} h ${n % 60} min` : `${n} min` }, sessions: { label: 'Workouts', format: (n: number) => `${n} ${n === 1 ? 'workout' : 'workouts'}` }
  } as const;
  let metric = $state<keyof typeof metrics>('sets');
  let span = $state<7 | 28>(7);
  // Per week in both views, so the 10-20 range applies to each.
  const muscles = $derived(new Map([...muscleSets(logs, addDays(today, 1 - span), today, muscleIds)].map(([id, n]) => [id, Math.round(n * 7 / span * 2) / 2])));
  const muscleRows = $derived(Object.keys(MUSCLES).map(Number).map((id) => ({ id, sets: muscles.get(id) ?? 0 })).sort((a, b) => b.sets - a.sets));
  const levels = $derived(new Map([...muscles].map(([id, n]) => [id, n / 20])));
  const lifts = $derived(liftTrends(logs, today, 90).filter((row) => row.sessions > 1).slice(0, 12));
  const year = $derived.by(() => {
    const counts = new Map(finished.map((log) => [log.workout_date, (log.workout_snapshot?.exercises ?? []).reduce((sum, ex) => sum + exerciseSession(ex, '').sets.filter((s) => s.kind !== 'warmup').length, 0)]));
    const start = addDays(weekStartOf(today, weekStartsOn), -52 * 7);
    return Array.from({ length: 53 * 7 }, (_, i) => addDays(start, i)).filter((d) => d <= today).map((date) => ({ date, sets: counts.get(date) ?? 0 }));
  });
  const months = $derived(year.filter((d, i) => i % 7 === 0).map((d, col) => ({ col, name: parseDateStr(d.date)!.toLocaleDateString('en-US', { month: 'short' }), day: Number(d.date.slice(8)) })).filter((m) => m.day <= 7));
  const shade = (sets: number) => !sets ? 0 : sets < 8 ? 1 : sets < 16 ? 2 : sets < 24 ? 3 : 4;
  let scroller = $state<HTMLDivElement>();
  $effect(() => { if (scroller) scroller.scrollLeft = scroller.scrollWidth; });
</script>

{#if stale}<p class="notice">Showing what is saved on this device. <button onclick={onretry}>Try again</button></p>{/if}
{#if !ready}<p class="empty">Loading your training history…</p>
{:else if !finished.length}<div class="empty"><h2>Your progress shows up here</h2><p>Finish a workout, or import your history from Strong or Hevy in Settings.</p></div>
{:else}
  <section class="week">
    <div><strong>{current.sessions} of {goal}</strong><span>workouts this week</span>
      <i role="img" aria-label={`${current.sessions} of ${goal} workouts`}>{#each Array(goal) as _, n}<b class:on={n < current.sessions}></b>{/each}</i></div>
    <div><strong>{streak} {streak === 1 ? 'week' : 'weeks'}</strong><span>in a row at your goal</span></div>
    <label>Weekly goal<select value={goal} onchange={(e) => ongoal(Number(e.currentTarget.value))}>{#each [1, 2, 3, 4, 5, 6, 7] as n}<option value={n}>{n}</option>{/each}</select></label>
  </section>

  <section>
    <header><h2>Last 12 weeks</h2><div class="seg" role="group" aria-label="Measure">{#each Object.entries(metrics) as [key, m]}<button aria-pressed={metric === key} onclick={() => metric = key as keyof typeof metrics}>{m.label}</button>{/each}</div></header>
    <SeriesChart kind="bar" name="Per week" format={metrics[metric].format} points={weeks.map((w) => ({ label: shortDateLabel(w.start), value: Math.round(w[metric]) }))} />
  </section>

  <section>
    <header><h2>Sets per muscle</h2><div class="seg" role="group" aria-label="Period"><button aria-pressed={span === 7} onclick={() => span = 7}>7 days</button><button aria-pressed={span === 28} onclick={() => span = 28}>4-week average</button></div></header>
    <div class="muscles">
      <MuscleDiagram {levels} />
      <ul>{#each muscleRows as row (row.id)}
        <li><span>{muscleName(row.id)}</span><i><b style:width={`${Math.min(100, row.sets / 25 * 100)}%`}></b></i><span>{row.sets}</span></li>
      {/each}</ul>
    </div>
    <p class="muted">The marked band is 10 to 20 hard sets a week, a common range for growth. Supporting muscles count as half a set and warm-ups don't count.</p>
  </section>

  {#if lifts.length}
    <section>
      <h2>Lifts, last 90 days</h2>
      <ul class="lifts">{#each lifts as lift (lift.name)}
        <li><button onclick={() => onlift(lift.id, lift.name)}><span><strong>{lift.name}</strong><small>{lift.stalled ? 'No new best in 4 sessions' : `${lift.sessions} sessions`}</small></span>
          <span class="right"><strong>{formatLoad(Math.round(lift.latest * 10) / 10, units)}</strong><small class:up={lift.change > .005}>{lift.change > .005 ? '+' : lift.change < -.005 ? '−' : ''}{Math.abs(Math.round(lift.change * 1000) / 10)}%</small></span></button></li>
      {/each}</ul>
      <p class="muted">Estimated one-rep max, from sets of up to 12 reps.</p>
    </section>
  {/if}

  <section>
    <h2>{finished.length} {finished.length === 1 ? 'workout' : 'workouts'} since {parseDateStr(finished[0].workout_date)?.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2>
    <div class="year" bind:this={scroller}>
      <div class="months">{#each months as m}<span style:grid-column={m.col + 1}>{m.name}</span>{/each}</div>
      <div class="days">{#each year as day (day.date)}
        {#if day.sets}<button class={`s${shade(day.sets)}`} title={`${shortDateLabel(day.date)}: ${day.sets} sets`} aria-label={`${shortDateLabel(day.date)}, ${day.sets} sets`} onclick={() => onday(day.date)}></button>{:else}<i class:now={day.date === today}></i>{/if}
      {/each}</div>
    </div>
    <p class="key muted">Fewer sets <i></i><i class="s1"></i><i class="s2"></i><i class="s3"></i><i class="s4"></i> More sets</p>
  </section>
{/if}

<style>
  section{padding:18px 16px;border:1px solid var(--app-outline-subtle);border-radius:var(--app-radius-card);background:var(--app-surface-0);min-width:0}section+section{margin-top:12px}
  h2{font-size:17px;font-weight:600;letter-spacing:-.01em}header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}
  .week{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:16px;align-items:start}.week strong{display:block;font-size:24px;font-weight:600;letter-spacing:-.02em}.week span,.week label{font-size:13px;color:var(--app-fg-secondary)}
  .week i{display:flex;gap:4px;margin-top:8px}.week b{flex:1;max-width:26px;height:6px;border-radius:3px;background:var(--app-outline-strong)}.week b.on{background:var(--app-accent)}
  select{display:block;min-width:76px;min-height:44px;margin-top:4px;padding:0 10px;border:1px solid var(--app-outline);border-radius:var(--app-radius-compact);background:var(--app-canvas);color:var(--app-fg-primary);font-size:16px}
  .seg{display:flex;padding:2px;border-radius:var(--app-radius-control);background:var(--app-surface-3)}.seg button{min-height:38px;padding:0 11px;border-radius:calc(var(--app-radius-control) - 2px);font-size:13px;color:var(--app-fg-secondary)}.seg [aria-pressed=true]{background:var(--app-surface-4);color:var(--app-fg-primary);box-shadow:0 0 0 1px var(--app-outline-strong)}
  .muscles{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:20px;align-items:center}.muscles li{display:grid;grid-template-columns:88px 1fr 32px;align-items:center;gap:8px;min-height:26px;font-size:13px}.muscles li>span:last-child{text-align:right;font-variant-numeric:tabular-nums}
  .muscles li i{position:relative;height:8px;border-radius:2px;background:linear-gradient(90deg,var(--app-surface-3) 40%,var(--app-outline-strong) 40% 80%,var(--app-surface-3) 80%)}.muscles li b{position:absolute;inset:0 auto 0 0;border-radius:0 4px 4px 0;background:var(--app-accent)}
  @media(max-width:560px){.muscles{grid-template-columns:1fr}.muscles :global(.muscle-diagram){max-width:300px;margin:auto}}
  .muted{margin-top:12px;font-size:13px;line-height:1.45;color:var(--app-fg-secondary)}
  .lifts{margin-top:8px}.lifts button{display:flex;justify-content:space-between;gap:12px;width:100%;min-height:56px;align-items:center;border-top:1px solid var(--app-outline);text-align:left}.lifts li:first-child button{border:0}.lifts button:hover{background:var(--app-surface-2)}
  .lifts strong{display:block;font-size:15px;font-weight:500}.lifts small{font-size:13px;color:var(--app-fg-secondary)}.lifts small.up{color:var(--app-accent)}.right{text-align:right;flex:none;font-variant-numeric:tabular-nums}
  .year{overflow-x:auto;margin-top:12px;padding-bottom:6px;scrollbar-width:thin}.days,.months{display:grid;grid-template-columns:repeat(53,14px);gap:3px;width:max-content}.months{margin-bottom:4px;font-size:11px;color:var(--app-fg-muted)}.months span{white-space:nowrap;width:0}
  .days{grid-auto-flow:column;grid-template-rows:repeat(7,14px)}.days button,.days i,.key i{width:14px;height:14px;border-radius:3px;background:var(--app-surface-3)}.days .now{outline:1px solid var(--app-fg-secondary)}.days button:hover,.days button:focus-visible{outline:2px solid var(--app-fg-primary)}
  .days .s1,.key .s1{background:#1d5a43}.days .s2,.key .s2{background:#2d8a66}.days .s3,.key .s3{background:#45b98a}.days .s4,.key .s4{background:var(--app-accent)}
  .key{display:flex;align-items:center;gap:4px;margin-top:8px}.notice{margin-bottom:10px;font-size:13px;color:var(--app-fg-secondary)}.notice button{min-height:44px;padding:0 6px;color:var(--app-accent)}
  .empty{padding:48px 20px;text-align:center;font-size:14px;color:var(--app-fg-secondary)}.empty h2{color:var(--app-fg-primary);margin-bottom:6px}
</style>
