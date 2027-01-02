<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { nav } from '$lib/app/nav.svelte';
  import { clip, WEEKDAYS, weekOrder } from '$lib/app/fmt';
  import { saveDesign } from '$lib/app/routines';
  import { JOINTS, SPORTS } from '$lib/catalog/vocab';
  import { GOALS, LEVELS, type Goal, type Level } from '$lib/coach/athlete';
  import { coaching } from '$lib/coach/store.svelte';
  import { MUSCLES } from '$lib/training/library';
  import { db } from '$lib/db';
  import { fromDisplayHeight, fromDisplayMass, massUnit, toDisplayHeight, toDisplayMass } from '$lib/units';
  import type { Sex } from '$lib/bodyComp';
  import Glow from '$lib/ui/Glow.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Options from '$lib/ui/Options.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Switch from '$lib/ui/Switch.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import GymEditor from './shared/GymEditor.svelte';
  import RoutinePreview from './shared/RoutinePreview.svelte';
  /** From a new account to a first routine. Every answer can be skipped and changed later, and a reload picks up where it stopped. */
  let { onfinish }: { onfinish: () => void } = $props();
  const app = useApp(), task = new Task();
  const STEPS = ['Goal', 'Experience', 'Days', 'Equipment', 'You', 'Routine', 'Start times'] as const;
  type Answers = { step: number; goal: Goal; sport: string; level: Level | 'unsure'; weekdays: number[]; minutes: number; gym: string[]; focus: number[]; protect: string[]; sex: Sex | null; born: string; height: number | null; weight: number | null; load: 'kg' | 'lb'; body: 'metric' | 'imperial'; week: 0 | 1; time: string; remind: boolean };
  const KEY = untrack(() => `lift:onboarding:${app.currentUser?.id}`);
  const american = typeof navigator !== 'undefined' && /-(US|LR|MM)$/.test(navigator.language);
  const FIRST: Answers = { step: 0, goal: 'muscle', sport: '', level: 'beginner', weekdays: [1, 3, 5], minutes: 60, gym: [], focus: [], protect: [], sex: null, born: '', height: null, weight: null, load: american ? 'lb' : 'kg', body: american ? 'imperial' : 'metric', week: american ? 0 : 1, time: '18:00', remind: false };
  const held = (): Partial<Answers> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };
  let a = $state<Answers>({ ...FIRST, ...held() });
  $effect(() => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* Only a convenience. */ } });
  let heading = $state<HTMLElement>();
  const go = (step: number) => { a.step = step; task.error = ''; scrollTo(0, 0); requestAnimationFrame(() => heading?.focus()); };
  onMount(() => { void coaching.sync(); });

  /** Answers reach the account before the routine is written, because the routine is made from them. */
  const save = () => task.run(async () => {
    app.setPreferences({ load_units: a.load, body_units: a.body, week_starts_on: a.week, weekly_goal: Math.max(1, a.weekdays.length), gym: [...a.gym] });
    const profile = { sex: a.sex, date_of_birth: a.born || null, height_cm: a.height, activity: app.bodyProfile.activity };
    if (profile.sex || profile.date_of_birth || profile.height_cm) await app.persistBodyProfile(profile);
    if (a.weight && !app.bodyReadings.length) await app.persistBodyReading({ weight_kg: a.weight, source: 'manual', measured_at: new Date().toISOString() });
    await coaching.setGoals({ goal: a.goal, sport: a.goal === 'sport' ? a.sport.trim() || null : null, level: a.level === 'unsure' ? null : a.level, days_per_week: a.weekdays.length, minutes: a.minutes, focus: [...a.focus], protect: [...a.protect] });
  });
  async function next() {
    if (a.step === 4 && !(await save())) return;
    go(a.step + 1);
  }
  let choice = $state<'coach' | 'starter' | 'own' | 'import' | 'later'>('coach');
  const design = $derived(a.step === 5 && choice === 'coach' && coaching.ready && coaching.coach ? coaching.coach.design({ weekdays: [...a.weekdays].sort(), minutes: a.minutes }) : null);
  let file = $state<HTMLInputElement>();
  async function finish(path: string) {
    try { localStorage.removeItem(KEY); } catch { /* Gone with the tab. */ }
    onfinish(); nav.go(path);
  }
  async function useRoutine() {
    if (choice === 'later') return go(6);
    if (choice === 'own') return void finish('plan/new');
    if (choice === 'import') return file?.click();
    const ok = await task.run(async () => {
      if (choice === 'starter') { await app.startWithExample(); if (app.workoutActionError) throw new Error(app.workoutActionError); return; }
      if (!design) throw new Error('The routine is not ready yet. Try again in a moment.');
      await app.activateRoutine((await saveDesign(design.routine, design.routine.name, app.REAL_TODAY_STR)).id);
    });
    if (ok) go(6);
  }
  async function imported() {
    const chosen = file?.files?.[0];
    if (!chosen) return;
    if (await task.run(async () => app.activateRoutine((await db.importRoutineFromText(await chosen.text())).id))) go(6);
    if (file) file.value = '';
  }
  const start = () => task.run(async () => {
    app.setPreferences({ reminder_time: a.time, reminder_days: [...a.weekdays] });
    if (a.remind) await app.toggleNotificationPreference('workout_reminders', true);
    if (coaching.ready) await coaching.setTuning({ start_time: a.time || null });
    await finish('today');
  });
  const LEVEL_TEXT: Record<Level, string> = { beginner: 'New to lifting, or less than half a year', intermediate: 'Six months to a few years', advanced: 'Several years of steady training', elite: 'Competing at a high level' };
  const toggle = <T,>(list: T[], item: T) => list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
  const canGo = $derived(a.step !== 2 || a.weekdays.length > 0);
</script>
<svelte:head><title>Set up · Lift Tracker</title></svelte:head>
<main>
  <aside class="field"><Glow live family="iris" warm={.22 + .78 * a.step / (STEPS.length - 1)} />
    <div class="row between"><b class="num">Step {a.step + 1} of {STEPS.length}</b><button type="button" class="btn skip" disabled={task.busy} onclick={() => finish('today')}>Skip setup</button></div>
    <ol class="desk-only">{#each STEPS as name, i}<li class:on={i === a.step} class:past={i < a.step}>{name}</li>{/each}</ol>
    <div class="steps" aria-hidden="true">{#each STEPS as _, i}<i class:on={i <= a.step}></i>{/each}</div></aside>
  {#key a.step}<section class="stack loose">

  {#if a.step === 0}
    <h1 bind:this={heading} tabindex="-1">What are you training for?</h1>
    <Options label="Goal" options={Object.entries(GOALS) as [Goal, string][]} value={a.goal} onpick={(v) => a.goal = v} />
    {#if a.goal === 'sport'}<label class="stack" style="gap:6px"><span class="b">Which sport?</span><input list="sports" maxlength="40" bind:value={a.sport} placeholder="Climbing" /></label><datalist id="sports">{#each Object.values(SPORTS) as name}<option value={name}></option>{/each}</datalist>{/if}
  {:else if a.step === 1}
    <h1 bind:this={heading} tabindex="-1">How long have you been lifting?</h1>
    <Options label="Experience" options={[...(Object.entries(LEVELS) as [Level, string][]).map(([key, name]) => [key, name, LEVEL_TEXT[key]] as const), ['unsure', 'Not sure', 'Work it out from what I log']]} value={a.level} onpick={(v) => a.level = v} />
    <Pick label="Weights on the bar" options={[['kg', 'Kilograms'], ['lb', 'Pounds']]} value={a.load} onpick={(v) => a.load = v} />
    <Pick label="Body weight and height" options={[['metric', 'kg and cm'], ['imperial', 'lb and in']]} value={a.body} onpick={(v) => a.body = v} />
    <Pick label="Weeks start on" options={[[1, 'Monday'], [0, 'Sunday']]} value={a.week} onpick={(v) => a.week = v} />
  {:else if a.step === 2}
    <h1 bind:this={heading} tabindex="-1">When can you train?</h1>
    <div class="stack tight"><span class="small b">Days</span><div class="days" role="group" aria-label="Training days">{#each weekOrder(a.week) as day}<button type="button" class="btn" aria-pressed={a.weekdays.includes(day)} aria-label={WEEKDAYS[day]} disabled={!a.weekdays.includes(day) && a.weekdays.length >= 6} onclick={() => a.weekdays = toggle(a.weekdays, day)}>{clip(WEEKDAYS[day])}</button>{/each}</div>
      <p class="small">{a.weekdays.length ? `${a.weekdays.length} ${a.weekdays.length === 1 ? 'day' : 'days'} a week. You can move single days later, or use a cycle that ignores weekdays.` : 'Pick at least one day.'}</p></div>
    <Pick label="Time for one session" wrap options={[[20, '20 min'], [30, '30 min'], [45, '45 min'], [60, '1 h'], [75, '1 h 15'], [90, '1 h 30'], [120, '2 h']]} value={a.minutes} onpick={(v) => a.minutes = v} />
  {:else if a.step === 3}
    <h1 bind:this={heading} tabindex="-1">What can you train with?</h1>
    <GymEditor gym={a.gym} onchange={(gym) => a.gym = gym} />
  {:else if a.step === 4}
    <div class="stack tight"><h1 bind:this={heading} tabindex="-1">A little about you</h1><p>All optional. It makes starting weights, strength comparisons and body numbers better. Only you can see it.</p></div>
    <Pick label="Sex" options={[['female', 'Female'], ['male', 'Male'], ['other', 'Other']]} value={a.sex ?? undefined} onpick={(v) => a.sex = a.sex === v ? null : v as Sex} />
    <label class="stack" style="gap:6px"><span class="small b">Date of birth</span><input type="date" min="1900-01-01" max={app.REAL_TODAY_STR} bind:value={a.born} /></label>
    <div class="grid2"><Num label="Height" unit={a.body === 'metric' ? 'cm' : 'in'} empty min={a.body === 'metric' ? 90 : 36} max={a.body === 'metric' ? 250 : 98} step={1} value={a.height == null ? null : toDisplayHeight(a.height, a.body)} onchange={(v) => a.height = v == null ? null : fromDisplayHeight(v, a.body)} />
      <Num label="Weight" unit={massUnit(a.body)} empty min={a.body === 'metric' ? 25 : 55} max={a.body === 'metric' ? 350 : 770} step={1} value={a.weight == null ? null : toDisplayMass(a.weight, a.body)} onchange={(v) => a.weight = v == null ? null : fromDisplayMass(v, a.body)} /></div>
    <div class="stack tight"><span class="small b">Joints to go easy on</span><div class="chips">{#each Object.entries(JOINTS) as [code, name]}<button type="button" class="btn" aria-pressed={a.protect.includes(code)} onclick={() => a.protect = toggle(a.protect, code)}>{name}</button>{/each}</div></div>
    <details><summary class="link">Muscles that should get more work{a.focus.length ? ` (${a.focus.length})` : ''}</summary><div class="chips" style="padding-top:8px">{#each Object.entries(MUSCLES) as [id, row]}<button type="button" class="btn" aria-pressed={a.focus.includes(Number(id))} onclick={() => a.focus = toggle(a.focus, Number(id))}>{row.name}</button>{/each}</div></details>
  {:else if a.step === 5}
    <h1 bind:this={heading} tabindex="-1">Your first routine</h1>
    <Options label="Routine" options={[['coach', 'Write one for me', 'From your answers'], ['starter', 'A simple full body routine', 'Four exercises, three times a week'], ['own', 'Build my own', 'Start with an empty routine'], ['import', 'Import a file', 'A routine exported from this app'], ['later', 'Not now', 'Look around or train without a plan']]} value={choice} onpick={(v) => choice = v} />
    {#if choice === 'coach'}
      {#if design}<div class="stack tight"><h2>{design.routine.name}</h2><p>{design.about}</p></div><RoutinePreview routine={design.routine} units={a.load} /><p class="small">Everything in it can be changed afterwards.</p>
      {:else}<p role="status">{coaching.ready ? 'Writing…' : 'Waiting for the server. You can also pick another option.'}</p>{/if}
    {/if}
    <input bind:this={file} type="file" accept=".json,.csv,application/json,text/csv" hidden onchange={imported} />
  {:else}
    <div class="stack tight"><h1 bind:this={heading} tabindex="-1">When do you usually start?</h1><p>Used for reminders and to show whether you started on time.</p></div>
    <label class="stack" style="gap:6px"><span class="small b">Start time</span><input type="time" bind:value={a.time} /></label>
    <div class="list"><Switch label="Remind me on training days" help="At this time, on the days you picked. Only in the Android app." on={a.remind} onchange={(on) => a.remind = on} /></div>
  {/if}
  <Notice text={task.error} /></section>{/key}
  <footer class="row">
    {#if a.step > 0}<button type="button" class="btn big" disabled={task.busy} onclick={() => go(a.step - 1)}>Back</button>{/if}
    {#if a.step < 5}<button type="button" class="btn solid big grow" disabled={!canGo || task.busy} onclick={next}>{task.busy ? 'Saving…' : 'Next'}</button>
    {:else if a.step === 5}<button type="button" class="btn solid big grow" disabled={task.busy || (choice === 'coach' && !design)} onclick={useRoutine}>{task.busy ? 'Saving…' : { coach: 'Use this routine', starter: 'Use this routine', own: 'Start building', import: 'Choose a file', later: 'Go on without one' }[choice]}</button>
    {:else}<button type="button" class="btn solid big grow" disabled={task.busy} onclick={start}>Go to today</button>{/if}
  </footer>
</main>
<style>
  main { max-width: 640px; margin: 0 auto; min-height: 100dvh; padding: 0 10px calc(var(--safe-b) + 100px); display: flex; flex-direction: column; gap: 22px; }
  aside { min-height: calc(var(--safe-t) + 112px); margin: 0 -10px; border-radius: 0 0 38px 38px; padding: calc(var(--safe-t) + 12px) 18px 20px 28px; display: flex; flex-direction: column; justify-content: space-between; } aside b { font-size: 1.14rem; font-weight: 580; letter-spacing: -.025em; } .skip { background: rgb(0 0 0 / .34); } h1 { font-size: 2.07rem; font-stretch: 125%; }
  section { padding: 0 var(--side); animation: step .5s var(--out); } @keyframes step { from { opacity: 0; transform: translateX(22px); } }
  h1:focus { outline: none; }
  .steps { display: flex; gap: 5px; } .steps i { flex: 1; height: 4px; border-radius: 9px; background: rgb(255 255 255 / .28); transition: background-color .4s; } .steps .on { background: #fff; }
  .days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; } .days .btn { padding: 0; min-width: 0; min-height: 54px; border-radius: 17px; }
  footer { position: fixed; z-index: 5; inset: auto 0 0; background: linear-gradient(transparent, #000 34%); padding: 34px 20px calc(var(--safe-b) + 16px); justify-content: center; } footer .grow { max-width: 480px; }
  @media (min-width: 900px) {
    main { max-width: none; display: grid; grid-template-columns: 380px minmax(0, 620px); justify-content: start; gap: 0 clamp(40px, 8vw, 130px); padding: 16px 16px 130px; align-items: start; }
    aside { position: sticky; top: 16px; height: calc(100dvh - 32px); margin: 0; padding: 24px 24px 30px 32px; border-radius: 38px; } h1 { font-size: 2.7rem; font-stretch: 125%; } aside ol { margin-top: auto; margin-bottom: 26px; display: grid; gap: 6px; font-size: 1.4rem; font-stretch: 125%; letter-spacing: -.028em; line-height: 1.25; } aside li { color: rgb(255 255 255 / .5); transition: color .3s; } aside .past { color: rgb(255 255 255 / .8); } aside .on { color: #fff; font-weight: 560; }
    section { padding: 7vh 0 40px; } footer { left: calc(396px + clamp(40px, 8vw, 130px)); right: auto; width: min(620px, calc(100vw - 480px)); padding-inline: 0; justify-content: flex-start; }
  }
</style>
