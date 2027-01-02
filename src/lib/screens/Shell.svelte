<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { nav, to } from '$lib/app/nav.svelte';
  import { many, nice, timer } from '$lib/app/fmt';
  import { logKey } from '$lib/training/analytics';
  import Readout from '$lib/ui/Readout.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { calm } from '$lib/ui/heat';
  import Host from '$lib/ui/Host.svelte';
  import Logo from '$lib/ui/Logo.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import { DEMO } from '$lib/demo/mode';
  import Today from './today/Today.svelte';
  import Dock from './today/Dock.svelte';
  import LiftSheet from './today/LiftSheet.svelte';
  import LogSheet from './today/LogSheet.svelte';
  import Find from './Find.svelte';
  import Orb from './Orb.svelte';
  import Sheets from './shared/Sheets.svelte';
  import SyncSheet from './SyncSheet.svelte';
  import Daylight from '$lib/ui/Daylight.svelte';
  import TabIcon from '$lib/ui/TabIcon.svelte';
  import Plan from './plan/Plan.svelte';
  import Progress from './progress/Progress.svelte';
  import You from './you/You.svelte';
  /** The frame around every page: where to go, what is running, and what still has to reach the server. */
  const app = useApp();
  const TABS = [['today', 'Today'], ['plan', 'Plan'], ['progress', 'Progress'], ['you', 'You']] as const;
  const SUB: Record<string, [string, string][]> = {
    today: [], plan: [['routines', 'My routines'], ['exercises', 'Exercises'], ['schedule', 'Schedule'], ['analysis', 'Routine check'], ['block', 'Training block'], ['browse', 'Find routines']],
    progress: [['history', 'History'], ['lifts', 'Lifts'], ['muscles', 'Muscles'], ['body', 'Body'], ['recovery', 'Recovery'], ['habits', 'Habits'], ['metrics', 'Metrics'], ['charts', 'All charts']],
    you: [['goals', 'Goals'], ['gyms', 'Gyms'], ['settings', 'Settings'], ['notifications', 'Notifications'], ['coach', 'Coach'], ['phone', 'Phone'], ['sharing', 'Sharing'], ['api', 'API'], ['data', 'Your data'], ['account', 'Account']]
  };
  const active = $derived(app.workoutState === 'active');
  const inSession = $derived(active && nav.tab === 'today' && app.isViewingToday);
  const waiting = $derived(app.waitingFinishes.length + app.changes.length);
  const refused = $derived(app.waitingFinishes.filter((item) => item.refused).length + app.changes.filter((item) => item.refused).length);
  let sync = $state(false), find = $state(false), foot = $state(0), main = $state<HTMLElement>();
  /** Pages arrive from the side they live on: deeper from the right, back from the left. */
  let was = nav.path;
  $effect(() => {
    const now = nav.path, before = was;
    was = now;
    if (now === before || !main || calm()) return;
    const order = TABS.map(([key]) => key as string), side = now[0] !== before[0] ? Math.sign(order.indexOf(now[0]) - order.indexOf(before[0])) : Math.sign(now.length - before.length);
    main.animate([{ opacity: 0, transform: `translateX(${side * 22}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  });
  /** Someone with music on sees that the rest is over. */
  let flash = $state(false), seen = app.restsEnded;
  $effect(() => { const n = app.restsEnded; if (n !== seen) { seen = n; if (app.preferences.rest_flash) flash = true; } });
  const seek = (e: KeyboardEvent) => {
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !(e.target as Element).closest('input, textarea, select, dialog'))) { e.preventDefault(); find = true; }
  };
  const openSession = () => { app.selectDate(app.REAL_TODAY); nav.go('today'); };
  $effect(() => { app.settingsOpen = nav.tab === 'you'; });
  $effect(() => { document.documentElement.style.setProperty('--dock', `${foot}px`); });
</script>
<svelte:window onkeydown={seek} />
<div class="shell" style:--foot={`${foot}px`}>
  <nav class="side desk-only" aria-label="Main">
    <a href={to('today')} class="brand" aria-label="Lift Tracker, home"><Logo size={34} /><span class="b">Lift Tracker</span></a>
    <button type="button" class="seek" onclick={() => find = true}><Glyph name="find" size={14} /><span class="grow">Find</span><kbd>/</kbd></button>
    {#each TABS as [key, name]}
      <a href={to(key)} class="tab" aria-current={nav.tab === key ? 'page' : undefined}><TabIcon name={key} />{name}</a>
      {#if nav.tab === key && SUB[key].length}<div class="sub">{#each SUB[key] as [path, title]}<a href={to(key, path)} aria-current={nav.path[1] === path ? 'page' : undefined}>{title}</a>{/each}</div>{/if}
    {/each}
    <span class="grow"></span>
    {#if app.offlineMode || waiting}<button type="button" class="btn" onclick={() => sync = true}>{app.offlineMode ? 'Offline' : 'Syncing'}{waiting ? `, ${waiting} waiting` : ''}</button>{/if}
  </nav>
  <div class="page">
    <Daylight page={nav.tab} />
    {#if DEMO}<a class="strip" href="/" data-sveltekit-reload><span class="grow small">Demo. Nothing is saved.</span><span class="small b">Create an account</span></a>{/if}
    {#if app.offlineMode || refused}<button type="button" class="strip" onclick={() => sync = true}>
      {#if app.offlineMode}<Glyph name="offline" size={14} /><span class="offline-chip" role="status">Offline</span>{/if}
      <span class="grow small">{refused ? `${many(refused, 'change')} could not be saved` : waiting ? `${many(waiting, 'change')} will sync later` : 'Showing your saved data'}</span><span class="small b">Details</span></button>{/if}
    <main class="stack" bind:this={main}>
      {#if app.workoutActionError}<Notice text={app.workoutActionError} /><button type="button" class="link small" onclick={() => app.workoutActionError = null}>Close message</button>{/if}
      {#if nav.tab === 'today'}<Today />{:else if nav.tab === 'plan'}<Plan />{:else if nav.tab === 'progress'}<Progress />{:else}<You />{/if}
    </main>
  </div>
  <div class="foot" bind:clientHeight={foot}>
    {#if inSession}<Dock />
    {:else if active}<button type="button" class="mini" onclick={openSession}><i style:width={`${app.setCounts.total ? app.setCounts.done / app.setCounts.total * 100 : 0}%`}></i><span class="grow clip"><b>{nice(app.activeWorkoutTemplate?.name)}</b> {app.setCounts.done} of {app.setCounts.total} sets</span>
      {#if app.activeRestExerciseId}<span class="small">Rest</span>{/if}<Readout text={timer(app.activeRestExerciseId ? app.restCountdownSeconds : app.workoutDuration)} size={15} /><span class="b">Open</span></button>{/if}
    <nav class="tabs phone-only" aria-label="Main">{#each TABS as [key, name], i}{#if i === 2}<Orb onfind={() => find = true} />{/if}<a href={to(key)} aria-current={nav.tab === key ? 'page' : undefined}><TabIcon name={key} /><span>{name}</span></a>{/each}</nav>
  </div>
</div>
{#if app.shownLift}{#key app.shownLift.id}<LiftSheet lift={app.shownLift} />{/key}{/if}
{#if app.openLog}{#key logKey(app.openLog.log)}<LogSheet log={app.openLog.log} fresh={app.openLog.fresh} onclose={() => app.openLog = null} />{/key}{/if}
{#if find}<Find onclose={() => find = false} />{/if}
{#if sync}<SyncSheet onclose={() => sync = false} />{/if}
<Sheets />
<Host />
{#if flash}{#key app.restsEnded}<div class="flash" aria-hidden="true" onanimationend={() => flash = false}></div>{/key}{/if}
<style>
  .page { isolation:isolate; position:relative; overflow-x:clip; }
  .page { padding-top: var(--safe-t); }
  main { padding: 14px clamp(12px,4vw,22px) calc(var(--foot) + 24px); max-width: 1220px; margin: 0 auto; }
  .flash { position:fixed; inset:0; z-index:40; pointer-events:none; background:var(--h5); opacity:0; animation:flash .5s ease-out 3; } @keyframes flash { from { opacity:.85; } to { opacity:0; } }
  /* One slow fade instead of blinking. */
  @media (prefers-reduced-motion: reduce) { .flash { animation:flash 1.6s ease-out 1 !important; } }
  .strip { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 34px; padding: 4px 16px; text-align: left; text-decoration:none; background: linear-gradient(90deg, rgb(15 56 100 / .55), rgb(94 134 255 / .16)); }
  .foot { position: fixed; inset: auto 0 0; z-index: 5; background: linear-gradient(transparent, #000 26px); }
  .mini { position: relative; isolation: isolate; overflow: hidden; display: flex; align-items: center; gap: 10px; width: calc(100% - 24px); margin: 0 12px 8px; min-height: 46px; padding: 6px 16px; border-radius: 16px; background: var(--control); box-shadow: inset 0 1px 0 rgb(255 255 255 / .16), 0 12px 30px #000; }
  .mini i { position: absolute; z-index: -1; inset: 0 auto 0 0; background: linear-gradient(90deg, rgb(20 82 179 / .5), rgb(69 165 255 / .6)); transition: width .5s var(--out); }
  .tabs { position: relative; display: grid; grid-template-columns:repeat(5,minmax(0,1fr)); padding: 0 6px var(--safe-b); background: #000; }
  .tabs::before { content: ''; position: absolute; inset: 0 0 auto; height: 24px; background:linear-gradient(transparent,#000); translate:0 -100%; pointer-events:none; }
  .tabs a { height: var(--tabs); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; text-decoration: none; font-size: .78rem; font-weight: 520; color: var(--faint); transition: color .2s; }
  .tabs a { position:relative; isolation:isolate; font-size:.75rem; gap:6px; }
  .tabs a::before { content:''; width:48px; height:29px; position:absolute; top:5px; border-radius:99px; z-index:-1; background:#242428; opacity:0; transform:scale(.85); transition:transform .25s var(--out),opacity .2s; }
  .tabs a[aria-current]::before { opacity:1; transform:none; }
  .tabs a[aria-current] { color:var(--fg); } .tabs a[aria-current] :global(svg) { --glyph-accent: var(--h4); }
  .tabs a :global(svg) { transition: transform .35s var(--spring); } .tabs a:active :global(svg) { transform: scale(.8); }
  @media (min-width: 900px) {
    .page, .foot { margin-left: 196px; }
    .side { position: fixed; inset: 0 auto 0 0; width: 196px; padding: 24px 12px; display:flex; flex-direction:column; gap:4px; background:#07080a; overflow-y: auto; box-shadow: inset -1px 0 0 var(--hair); scrollbar-width: none; }
    .side a { display: flex; align-items: center; gap: 11px; min-height: 36px; padding: 0 11px; text-decoration: none; border-radius: 12px; color: var(--soft); transition: background-color .15s, color .15s; }
    .side a:hover { color: var(--fg); background: rgb(255 255 255 / .04); }
    .side .brand { gap: 9px; margin-bottom: 12px; padding: 0 4px; color: var(--fg); background: none; }
    .seek { display: flex; align-items: center; gap: 9px; min-height: 36px; padding: 0 11px; margin-bottom: 8px; border-radius: 12px; background: var(--well); box-shadow: var(--sink); color: var(--soft); }
    kbd { font: .8rem var(--mono); padding: 0 6px; border-radius: 5px; background: rgb(255 255 255 / .09); }
    .side .tab { font-weight: 540; }
    .side .tab[aria-current] { color: var(--fg); background: var(--plate); } .side .tab[aria-current] :global(svg) { --glyph-accent: var(--h4); }
    .sub { display: flex; flex-direction: column; margin: 4px 0 8px 19px; padding-left: 9px; box-shadow: inset 1px 0 0 var(--hair); } .sub a { min-height: 33px; font-size: .91rem; padding: 0 9px; } .sub a[aria-current] { color: var(--h5); }
    main { padding: 28px clamp(24px,3vw,56px) calc(var(--foot) + 42px); }
    main:not(:has(.cols, .lifts, .planner)) { max-width:850px; }
    .mini { width: min(560px, calc(100% - 48px)); margin: 0 24px 18px; }
  }
</style>
