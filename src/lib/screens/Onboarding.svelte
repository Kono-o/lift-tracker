<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { nav } from '$lib/app/nav.svelte';
  import { clip, many, nice, shortLift, timer, toMinutes, toTime, WEEKDAYS, weekOrder } from '$lib/app/fmt';
  import { saveDesign } from '$lib/app/routines';
  import { JOINTS, SPORTS } from '$lib/catalog/vocab';
  import { GOALS, LEVELS, type Goal, type Level } from '$lib/coach/athlete';
  import { coaching } from '$lib/coach/store.svelte';
  import { MUSCLES } from '$lib/training/library';
  import { db } from '$lib/db';
  import { formatLoad, fromDisplayHeight, fromDisplayMass, massUnit, toDisplayHeight, toDisplayMass } from '$lib/units';
  import type { Sex } from '$lib/bodyComp';
  import { minutesOf } from '$lib/coach/routine';
  import { MUSCLES as DRAWN } from '$lib/catalog/vocab';
  import { canShine } from '$lib/ui/alive';
  import Athlete from '$lib/ui/Athlete.svelte';
  import BodyMap from '$lib/ui/BodyMap.svelte';
  import Burn from '$lib/ui/Burn.svelte';
  import Glow, { person, within, type Who } from '$lib/ui/Glow.svelte';
  import type { Family } from '$lib/ui/heat';
  import { canBurn, ridge, SAMPLES } from '$lib/ui/plot';
  import { ringOf, type Lift } from '$lib/ui/ring';
  import Ring from '$lib/ui/Ring.svelte';
  import Slide from '$lib/ui/Slide.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Options from '$lib/ui/Options.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Switch from '$lib/ui/Switch.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import GymEditor from './shared/GymEditor.svelte';
  import RoutinePreview from './shared/RoutinePreview.svelte';
  /** From a new account to a first routine. Every question has something in the field above it that moves with the answer: an athlete, a curve, the days of a week, a body, the workout that comes out of it. Every answer can be skipped and changed later, and a reload picks up where it stopped. */
  let { onfinish }: { onfinish: () => void } = $props();
  const app = useApp(), task = new Task();
  const STEPS = ['Goal', 'Experience', 'Days', 'Equipment', 'You', 'Routine', 'Start times'] as const;
  type Answers = { step: number; goal: Goal; sport: string; level: Level | 'unsure'; weekdays: number[]; minutes: number; gym: string[]; focus: number[]; protect: string[]; sex: Sex | null; born: string; height: number | null; weight: number | null; load: 'kg' | 'lb'; body: 'metric' | 'imperial'; week: 0 | 1; time: string; remind: boolean };
  const KEY = untrack(() => `lift:onboarding:${app.currentUser?.id}`);
  const american = typeof navigator !== 'undefined' && /-(US|LR|MM)$/.test(navigator.language);
  const FIRST: Answers = { step: 0, goal: 'muscle', sport: '', level: 'beginner', weekdays: [1, 3, 5], minutes: 60, gym: [], focus: [], protect: [], sex: null, born: '', height: null, weight: null, load: american ? 'lb' : 'kg', body: american ? 'imperial' : 'metric', week: american ? 0 : 1, time: '18:00', remind: false };
  const saved = (): Partial<Answers> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };
  let a = $state<Answers>({ ...FIRST, ...saved() });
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
  /** What stands in the field. */
  const LOOK: Record<Goal, [Family, Who]> = { muscle: ['ember', 'lift'], strength: ['cobalt', 'press'], power: ['orchid', 'press'], general: ['jade', 'run'], endurance: ['cobalt', 'run'], sport: ['iris', 'run'], maintain: ['silver', 'lift'] };
  const FIELD: Family[] = ['ember', 'cobalt', 'ember', 'iris', 'orchid', 'ember', 'jade'], family = $derived(a.step ? FIELD[a.step] : LOOK[a.goal][0]);
  const lit = canShine(), able = canBurn(); let spot = $state<HTMLElement>(), ringSpot = $state<HTMLElement>(), day = $state(0), held = $state(-1);
  const who = $derived<Who>(a.step === 0 ? LOOK[a.goal][1] : a.step === 6 ? 'run' : !a.gym.length || a.gym.includes('barbell') ? 'lift' : a.gym.includes('dumbbell') ? 'press' : 'run');
  const first = $derived(design?.routine.days[Math.min(day, design.routine.days.length - 1)]);
  const lifts = $derived<Lift[]>((first?.lifts ?? []).map((l) => ({ id: l.id, name: nice(l.name), short: shortLift(l.name), load: l.kg ? formatLoad(l.kg, a.load) : '', goal: `${l.sets} × ${l.timed ? timer(l.seconds) : `${l.reps}${l.repsMax ? `–${l.repsMax}` : ''}`}`, sets: Array.from({ length: l.sets }, (_, i) => .95 - .16 * (i % 3)) })));
  const figure = $derived(a.step === 0 || a.step === 3 || a.step === 6 ? person(who, within(spot), who === 'press' ? [0, .2] : [.75, .2]) : a.step === 5 && lifts.length ? ringOf(lifts, within(ringSpot), held) : null);
  $effect(() => { void first; held = -1; });
  /** Fast at first and slower every year: how strength comes. */
  const PLACE: Record<Level | 'unsure', number> = { beginner: .09, intermediate: .36, advanced: .68, elite: .95, unsure: .5 };
  const gain = (x: number) => .1 + .8 * (1 - Math.exp(-3.1 * x)) / (1 - Math.exp(-3.1)), here = $derived(PLACE[a.level]);
  const path = Array.from({ length: SAMPLES }, (_, i) => gain(i / (SAMPLES - 1))), walked = $derived(path.map((y, i) => a.level !== 'unsure' && i / (SAMPLES - 1) <= here ? y : null));
  /** The light of a day, with its top in the afternoon. */
  const sun = (at: number | null) => Array.from({ length: SAMPLES }, (_, i) => { const x = i / (SAMPLES - 1), base = .1 + .5 * Math.max(0, Math.sin((x - .22) / .62 * Math.PI)) ** 1.4 * +(x > .22 && x < .84); return at == null ? base : Math.max(base, .1 + .84 * Math.exp(-(((x - at) / .045) ** 2))); });
  const wanted = $derived.by(() => { const map = new Map<number, number>(); for (const id of a.focus) { const place = DRAWN[id]?.diagram; if (place) map.set(place, .85); } return map; });
  const ASKS = ['What are you training for?', 'How long have you been lifting?', 'When can you train?', 'What can you train with?', 'A little about you', 'Your first routine', 'When do you usually start?'];
  const canGo = $derived(a.step !== 2 || a.weekdays.length > 0);
</script>
<svelte:head><title>Set up · Lift Tracker</title></svelte:head>
<main data-heat={family}>
  <aside class="field lively"><Glow live {family} {figure} warm={a.step !== 1 && a.step !== 2 && a.step !== 4 ? .9 : .55} />
    <div class="row between head"><div class="steps" role="img" aria-label={`Step ${a.step + 1} of ${STEPS.length}`}>{#each STEPS as name, i}<i class:on={i <= a.step} class:now={i === a.step}></i>{/each}</div><button type="button" class="btn skip" disabled={task.busy} onclick={() => finish('today')}>Skip setup</button></div>
    {#key a.step}<div class="show comes">
      {#if a.step === 0 || a.step === 3 || a.step === 6}<div class="who" class:press={who === 'press'} bind:this={spot}>{#if !lit}<Athlete {who} />{/if}</div>
      {:else if a.step === 1}<div class="curve">{#if able}<Burn plot={{ shape: 'ridge', rows: [walked, path], inks: ['cobalt', 'iris'], weights: [1, 0], inset: [0, 10, 0, 0] }} />{/if}{#if a.level !== 'unsure'}<b class="you" style:left={`${here * 100}%`} style:bottom={`${gain(here) * 100}%`} class:end={here > .8}>{#key a.level}<span class="opens">{LEVELS[a.level]}</span>{/key}</b>{/if}</div>
      {:else if a.step === 2}<div class="week" role="group" aria-label="Training days">{#if able}<Burn plot={{ shape: 'bars', rows: [weekOrder(a.week).map((d) => a.weekdays.includes(d) ? .3 + .7 * Math.min(1, a.minutes / 120) : 0)], inks: ['ember'], bed: true, fill: .74, inset: [0, 10, 0, 40] }} />{/if}{#each weekOrder(a.week) as d}<button type="button" class:plain={!able} aria-pressed={a.weekdays.includes(d)} aria-label={WEEKDAYS[d]} disabled={!a.weekdays.includes(d) && a.weekdays.length >= 6} onclick={() => a.weekdays = toggle(a.weekdays, d)}>{clip(WEEKDAYS[d])}</button>{/each}</div>
      {:else if a.step === 4}<div class="body"><BodyMap family="orchid" label="Muscles that should get more work" levels={wanted} onpick={(id) => { if (a.focus.includes(id) || a.focus.length < 6) a.focus = toggle(a.focus, id); }} /></div>
      {:else if a.step === 5 && lifts.length}<div class="ring"><Ring {lifts} {lit} bind:chosen={held} bind:node={ringSpot} value={first ? minutesOf(first) : 0} label="minutes" /></div>{/if}
    </div>{/key}
    {#key a.step}<h1 class="opens" bind:this={heading} tabindex="-1">{ASKS[a.step]}</h1>{/key}</aside>
  {#key a.step}<section class="stack loose">

  {#if a.step === 0}
    <Options label="Goal" heat={family} options={Object.entries(GOALS) as [Goal, string][]} value={a.goal} onpick={(v) => a.goal = v} />
    {#if a.goal === 'sport'}<label class="stack" style="gap:6px"><span class="b">Which sport?</span><input list="sports" maxlength="40" bind:value={a.sport} placeholder="Climbing" /></label><datalist id="sports">{#each Object.values(SPORTS) as name}<option value={name}></option>{/each}</datalist>{/if}
  {:else if a.step === 1}
    <Options label="Experience" heat="cobalt" options={[...(Object.entries(LEVELS) as [Level, string][]).map(([key, name]) => [key, name, LEVEL_TEXT[key]] as const), ['unsure', 'Not sure', 'Work it out from what I log']]} value={a.level} onpick={(v) => a.level = v} />
    <div><Pick inline label="Weights on the bar" options={[['kg', 'Kilograms'], ['lb', 'Pounds']]} value={a.load} onpick={(v) => a.load = v} />
    <Pick inline label="Body weight and height" options={[['metric', 'kg and cm'], ['imperial', 'lb and in']]} value={a.body} onpick={(v) => a.body = v} />
    <Pick inline label="Weeks start on" options={[[1, 'Monday'], [0, 'Sunday']]} value={a.week} onpick={(v) => a.week = v} /></div>
  {:else if a.step === 2}
    <p>{a.weekdays.length ? `${many(a.weekdays.length, 'day')} a week, about ${Math.round(a.weekdays.length * a.minutes / 6) / 10} hours. You can move single days later, or use a cycle that ignores weekdays.` : 'Tap the days above. Pick at least one.'}</p>
    <Slide label="Time for one session" min={20} max={120} step={5} value={a.minutes} text={(n) => n < 60 ? `${n} min` : n % 60 ? `${Math.floor(n / 60)} h ${n % 60}` : `${n / 60} h`} onchange={(n) => a.minutes = n} />
  {:else if a.step === 3}
    <GymEditor gym={a.gym} onchange={(gym) => a.gym = gym} />
  {:else if a.step === 4}
    <p>Tap the muscles that should get more work. All of this is optional, and only you can see it. It makes starting weights and body numbers better.</p>
    {#if a.focus.length}<div class="chips" role="group" aria-label="Muscles that get more work">{#each a.focus as id}<button type="button" class="btn" aria-pressed="true" onclick={() => a.focus = toggle(a.focus, id)}>{MUSCLES[id]?.name ?? DRAWN[id]?.name}</button>{/each}</div>{/if}
    <Pick label="Sex" options={[['female', 'Female'], ['male', 'Male'], ['other', 'Other']]} value={a.sex ?? undefined} onpick={(v) => a.sex = a.sex === v ? null : v as Sex} />
    <div class="grid2"><Num label="Height" unit={a.body === 'metric' ? 'cm' : 'in'} empty min={a.body === 'metric' ? 90 : 36} max={a.body === 'metric' ? 250 : 98} step={1} value={a.height == null ? null : toDisplayHeight(a.height, a.body)} onchange={(v) => a.height = v == null ? null : fromDisplayHeight(v, a.body)} />
      <Num label="Weight" unit={massUnit(a.body)} empty min={a.body === 'metric' ? 25 : 55} max={a.body === 'metric' ? 350 : 770} step={1} value={a.weight == null ? null : toDisplayMass(a.weight, a.body)} onchange={(v) => a.weight = v == null ? null : fromDisplayMass(v, a.body)} /></div>
    <label class="stack" style="gap:6px"><span class="b">Date of birth</span><input type="date" min="1900-01-01" max={app.REAL_TODAY_STR} bind:value={a.born} /></label>
    <div class="stack tight"><span class="b">Joints to go easy on</span><div class="chips">{#each Object.entries(JOINTS) as [code, name]}<button type="button" class="btn" aria-pressed={a.protect.includes(code)} onclick={() => a.protect = toggle(a.protect, code)}>{name}</button>{/each}</div></div>
    <details><summary class="link">All muscles</summary><div class="chips" style="padding-top:8px">{#each Object.entries(MUSCLES) as [id, row]}<button type="button" class="btn" aria-pressed={a.focus.includes(Number(id))} disabled={a.focus.length >= 6 && !a.focus.includes(Number(id))} onclick={() => a.focus = toggle(a.focus, Number(id))}>{row.name}</button>{/each}</div></details>
  {:else if a.step === 5}
    {#if choice === 'coach' && design && design.routine.days.length > 1}<div class="words days" role="group" aria-label="Workouts of this routine">{#each design.routine.days as d, i (d.id)}<button type="button" aria-pressed={i === day} onclick={() => day = i}>{d.name}</button>{/each}</div>{/if}
    <Options label="Routine" heat="ember" options={[['coach', 'Write one for me', 'From your answers'], ['starter', 'A simple full body routine', 'Four exercises, three times a week'], ['own', 'Build my own', 'Start with an empty routine'], ['import', 'Import a file', 'A routine exported from this app'], ['later', 'Not now', 'Look around or train without a plan']]} value={choice} onpick={(v) => choice = v} />
    {#if choice === 'coach'}
      {#if design}<div class="stack tight"><h2>{design.routine.name}</h2><p>{design.about}</p></div><RoutinePreview routine={design.routine} units={a.load} /><p class="small">Everything in it can be changed afterwards.</p>
      {:else}<p role="status">{coaching.ready ? 'Writing…' : 'Waiting for the server. You can also pick another option.'}</p>{/if}
    {/if}
    <input bind:this={file} type="file" accept=".json,.csv,application/json,text/csv" hidden onchange={imported} />
  {:else}
    <p>Used for reminders and to show whether you started on time.</p>
    <Slide label="Start" heat="ember" min={300} max={1380} step={15} value={toMinutes(a.time)} text={(n) => toTime(n)} ground={sun} onchange={(n) => a.time = toTime(n)} />
    <div class="hours small num" aria-hidden="true">{#each [5, 9.5, 14, 18.5, 23] as h}<span>{toTime(h * 60)}</span>{/each}</div>
    <label class="row between"><span class="b">Or type it</span><input class="typed" type="time" bind:value={a.time} /></label>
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
  main { max-width: 640px; margin: 0 auto; min-height: 100dvh; padding: 0 10px calc(var(--safe-b) + 100px); display: flex; flex-direction: column; gap: 16px; }
  aside { height: calc(var(--safe-t) + clamp(300px, 46svh, 460px)); margin: 0 -10px; border-radius: 0 0 38px 38px; padding: calc(var(--safe-t) + 12px) 28px 22px; display: flex; flex-direction: column; } .head { position: relative; z-index: 2; flex: none; gap: 22px; margin-right: -10px; } .skip { background: rgb(0 0 0 / .34); }
  h1 { position: relative; z-index: 1; font-size: clamp(2.1rem, 10.4vw, 2.9rem); font-weight: 420; letter-spacing: -.045em; line-height: .96; pointer-events: none; } h1:focus { outline: none; }
  section { padding: 0 var(--side); animation: step .5s var(--out); } @keyframes step { from { opacity: 0; transform: translateX(22px); } }
  .steps { flex: 1; display: flex; gap: 6px; align-items: center; } .steps i { width: 6px; height: 6px; border-radius: 99px; background: rgb(255 255 255 / .34); transition: background-color .4s, flex-grow .5s var(--out); } .steps .on { background: #fff; } .steps .now { flex: 0 1 34px; }
  .show { position: relative; flex: 1; min-height: 0; margin: 6px 0 12px; } .who { position: absolute; inset: -12px -10px -70px 12%; } .who.press { inset: -60px 0 -96px -28px; }
  .curve { position: absolute; inset: 6px -28px -40px; } .you { position: absolute; width: 10px; height: 10px; margin: 0 0 -5px -5px; border-radius: 50%; background: var(--now); box-shadow: 0 0 0 3px #000; transition: left .5s var(--out), bottom .5s var(--out); } .you span { position: absolute; left: 14px; top: 10px; font-size: 1.15rem; font-stretch: 112%; font-weight: 500; white-space: nowrap; } .end span { left: auto; right: 4px; top: 16px; }
  .week { position: absolute; inset: 0 -8px; display: grid; grid-template-columns: repeat(7, 1fr); } .week button { position: relative; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 8px; font-size: .95rem; font-weight: 540; color: rgb(255 255 255 / .62); transition: color .2s; } .week [aria-pressed='true'] { color: #fff; } .week .plain[aria-pressed='true'] { background: var(--h3); border-radius: 14px; } .week button:disabled { opacity: .4; }
  .body { position: absolute; inset: -14px 0 -8px; display: flex; justify-content: center; } .body > :global(.burning) { width: auto; height: 100%; margin: 0; }
  .ring { position: absolute; inset: -4px 0 0; } .typed { width: 130px !important; } .hours { display: flex; justify-content: space-between; margin-top: -14px; } .days { margin: -14px 0 -10px; }
  footer { position: fixed; z-index: 5; inset: auto 0 0; background: linear-gradient(transparent, #000 34%); padding: 34px 20px calc(var(--safe-b) + 16px); justify-content: center; } footer .grow { max-width: 480px; }
  @media (min-width: 900px) {
    main { max-width: none; display: grid; grid-template-columns: minmax(420px, 46vw) minmax(0, 560px); justify-content: start; gap: 0 clamp(40px, 6vw, 110px); padding: 16px 16px 130px; align-items: start; }
    aside { position: sticky; top: 16px; height: calc(100dvh - 32px); margin: 0; padding: 24px 24px 38px 38px; border-radius: 38px; } .head { margin-right: 0; } h1 { font-size: clamp(3rem, 5vw, 5.2rem); } .show { margin: 20px 14px 26px 0; } .curve { inset: 20% -38px -30px; } .week { inset: 16% 0 0; } .who { inset: -10px 0 -120px 6%; } .who.press { inset: -10px 0 -130px -38px; } .ring { inset: 10px 20px; }
    section { padding: 7vh 0 40px; } footer { left: calc(max(420px, 46vw) + 16px + clamp(40px, 6vw, 110px)); right: auto; width: min(560px, calc(50vw - 60px)); padding-inline: 0; justify-content: flex-start; }
  }
</style>
