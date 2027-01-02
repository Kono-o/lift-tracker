<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { many, nice, round, span } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { asRoutine, readShared, readSlots, saveChanges, saveDesign } from '$lib/app/routines';
  import { analyze, applyChanges, improve, type Change, type Finding } from '$lib/coach/analyze';
  import { JOINTS } from '$lib/catalog/vocab';
  import { PARTS, type Part } from '$lib/coach/athlete';
  import type { Routine } from '$lib/coach/routine';
  import { coaching } from '$lib/coach/store.svelte';
  import { muscleName } from '$lib/training/library';
  import DotNum from '$lib/ui/DotNum.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import { explain, Task } from '$lib/ui/task.svelte';
  import RoutinePreview from '../shared/RoutinePreview.svelte';
  /** What is good and what is missing in a routine, with fixes that can be applied one at a time or together. */
  let { id }: { id: string } = $props();
  const app = useApp(), task = new Task(), key = $derived(id || app.activeRoutineId || ''), item = $derived(app.preloadedRoutineList.find((r) => r.id === key) ?? null), coach = $derived(coaching.ready ? coaching.coach : null);
  let loaded = $state.raw<Routine | null>(null), failed = $state('');
  // The active one is known already and follows every change.
  const routine = $derived(key === app.activeRoutineId && coach?.routine?.id === key ? coach.routine : loaded);
  async function open() { failed = ''; try { loaded = item?.source === 'owned' ? asRoutine(app, item, await readSlots(app, item)) : await readShared(key); } catch (cause) { failed = explain(cause); } }
  $effect(() => { if (coach && item && !routine && !failed) void open(); });
  const setting = $derived(coach?.setting ?? null), check = $derived(routine && setting ? analyze(routine, setting) : null);
  let better = $state.raw<ReturnType<typeof improve> | undefined>(undefined), chosen = $state<number[]>([]), every = $state(false);
  const GRADE = { excellent: 'Excellent', good: 'Good', fair: 'Fair', needs_work: 'Needs work' }, LEVEL = { fix: 'Fix this', improve: 'Could be better', note: 'Good to know' };
  function find() { better = routine && setting ? improve(routine, setting) : null; chosen = better?.steps.map((_, i) => i) ?? []; }
  const result = $derived(better && routine ? applyChanges(routine, better.steps.filter((_, i) => chosen.includes(i)).flatMap((s) => s.changes)) : null), after = $derived(result && setting ? analyze(result, setting) : null);
  const mine = $derived(item?.source === 'owned');
  async function write(changes: Change[]) {
    const before = routine!, next = applyChanges(before, changes);
    if (await task.run(async () => { await saveChanges(app, item!, before, next); if (key !== app.activeRoutineId) await open(); }, 'Routine changed')) better = undefined;
  }
  const saveNew = () => task.run(async () => { await saveDesign(result!, `${result!.name.slice(0, 16)} 2`, app.REAL_TODAY_STR); await app.refresh(); better = undefined; }, 'Saved as a new routine');
  const STATE = { none: 'nothing', low: 'too little', good: 'good', high: 'a lot', too_high: 'too much' };
  const place = (f: Finding) => [f.day ? nice(routine?.days.find((d) => d.id === f.day)?.name) : '', f.muscle != null ? muscleName(f.muscle) : ''].filter(Boolean).join(', ');
</script>
<Page title="Routine check" sub={nice(item?.name)} parent="plan">
  {#if !item}<Empty heat="iris" title="No active routine" text="Choose a routine and the check shows what it does well and what is missing."><a class="btn solid" href={to('plan', 'routines')}>My routines</a></Empty>
  {:else if !coach}<Empty heat="iris" title="The coach is not reachable" text="It needs the server once."><button type="button" class="btn" onclick={() => coaching.sync(true)}>Try again</button></Empty>
  {:else if failed}<Notice text={failed} retry={open} />
  {:else if !routine}<p role="status">Loading…</p>
  {:else if !check}<Empty heat="iris" title="Nothing to check yet" text="Add exercises to a workout and put it on the schedule."><a class="btn solid" href={to('plan', 'routine', key)}>Open the routine</a></Empty>
  {:else}
    <Notice text={task.error} />
    <div class="cols"><div class="stack loose">
      <section class="field score"><Glow family="iris" peaks={Object.values(check.parts).map((n) => .2 + n / 125)} warm={.2 + check.score / 125} name={nice(item?.name)} /><DotNum text={Math.round(check.score)} size={76} label={`${Math.round(check.score)} of 100`} /><h2>{GRADE[check.grade]}</h2><p>{round(check.weekly.sessions)} sessions, {round(check.weekly.sets)} sets and {span(check.weekly.minutes)} a week.</p>
        {#if better === undefined}{#if check.findings.some((f) => f.changes.length)}<button type="button" class="btn solid" onclick={find}>Improve it for me</button>{/if}
        {:else if !better?.steps.length}<p>There is nothing to change that would raise the score.</p>{/if}</section>
      {#if better?.steps.length}<Section title="Suggested changes" about="Untick what you do not want. Nothing changes until you apply it."><ul class="list">{#each better.steps as step, i}<li><label class="item"><input type="checkbox" checked={chosen.includes(i)} onchange={() => chosen = chosen.includes(i) ? chosen.filter((n) => n !== i) : [...chosen, i].sort((a, b) => a - b)} /><span class="grow"><span class="b">{step.fix}</span><span class="small">{step.title}</span></span><span class="num">+{round(step.gain)}</span></label></li>{/each}</ul>
        {#if after}<Meter label="Then" value={after.score} max={100} text={`${Math.round(after.score)} of 100, now ${Math.round(check.score)}`} />{/if}{#if result}<details><summary class="link">See the changed routine</summary><RoutinePreview routine={result} units={app.units} /></details>{/if}
        <div class="stack tight">{#if mine}<button type="button" class="btn solid wide" disabled={!chosen.length || task.busy || app.workoutState === 'active'} onclick={() => write(better!.steps.filter((_, i) => chosen.includes(i)).flatMap((s) => s.changes))}>{task.busy ? 'Saving…' : app.workoutState === 'active' ? 'Finish your workout first' : `Apply ${many(chosen.length, 'change')}`}</button>{/if}<button type="button" class="btn wide" disabled={!chosen.length || task.busy} onclick={saveNew}>Save as a new routine</button><button type="button" class="link" onclick={() => better = undefined}>Never mind</button></div></Section>{/if}
      {#if check.strengths.length}<Section title="What is good"><ul class="good">{#each check.strengths as line}<li><Glyph name="check" size={17} />{line}</li>{/each}</ul></Section>{/if}
      <Section title="What to look at">{#each check.findings.slice(0, every ? undefined : 5) as f (f.id)}<article><div class="row between top"><h3 class="grow">{f.title}</h3><span class="tag" class:solid={f.level === 'fix'}>{LEVEL[f.level]}</span></div>{#if place(f)}<p class="small b">{place(f)}</p>{/if}<p class="small">{f.why}</p>
        {#if f.fix}<div class="row between wrap"><p class="small grow"><b>Fix:</b> {f.fix}</p>{#if f.changes.length && mine}<button type="button" class="btn" disabled={task.busy || app.workoutState === 'active'} onclick={() => write(f.changes)}>Apply</button>{/if}</div>{/if}</article>{:else}<p>No complaints.</p>{/each}{#if check.findings.length > 5}<button type="button" class="btn wide" onclick={() => every = !every}>{every ? 'Show fewer' : `Show all ${check.findings.length}`}</button>{/if}</Section>
    </div><div class="stack loose">
      <Section title="Parts">{#each Object.entries(PARTS) as [part, title]}<Meter label={title} value={check.parts[part as Part]} max={100} text={`${Math.round(check.parts[part as Part])}`} />{/each}</Section>
      <Section title="Weekly sets per muscle" about="The white line marks the useful range for your goal and level.">{#each check.muscles.filter((m) => m.sets || m.span.key) as m (m.muscle)}<Meter label={muscleName(m.muscle)} value={m.sets} max={Math.max(m.span.max, m.sets)} low={m.span.low} high={m.span.high} text={`${round(m.sets)} of ${m.span.low}–${m.span.high}, ${STATE[m.state]}`} />{/each}</Section>
      <Section title="Days"><ul class="list">{#each check.days as d (d.id)}<li class="item"><span class="grow"><span class="b">{nice(d.name)}</span><span class="small">{round(d.times)}× a week, {d.sets} sets</span></span><span class="num">{span(d.minutes)}</span></li>{/each}</ul></Section>
      {#if check.joints.length}<Section title="Stress on joints">{#each check.joints as j}<Meter label={(JOINTS as Record<string, string>)[j.joint] ?? j.joint} value={j.stress} max={Math.max(j.stress, j.limit) * 1.1} low={0} high={j.limit} text={j.stress > j.limit ? 'above the limit' : 'fine'} />{/each}</Section>{/if}
    </div></div>
  {/if}
</Page>
<style>
  .score { min-height: 300px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 28px 26px; } .score h2 { margin-top: auto; font-size: 1.9rem; font-weight: 480; letter-spacing: -.035em; } .score .btn { margin-top: 12px; }
  .good { display: grid; gap: 10px; } .good li { display: flex; gap: 12px; } .good li > :global(svg) { margin-top: 2px; color: var(--h5); } article { display: flex; flex-direction: column; gap: 7px; padding: 16px 0; border-top: var(--line); }
</style>
