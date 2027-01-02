<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { nav, to } from '$lib/app/nav.svelte';
  import { many, nice, timer } from '$lib/app/fmt';
  import { coaching } from '$lib/coach/store.svelte';
  import { logKey } from '$lib/training/analytics';
  import Avatar from '$lib/ui/Avatar.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { pulse } from '$lib/ui/alive';
  import { calm } from '$lib/ui/heat';
  import Host from '$lib/ui/Host.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Logo from '$lib/ui/Logo.svelte';
  import Menu from '$lib/ui/Menu.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import { DEMO } from '$lib/demo/mode';
  import Today from './today/Today.svelte';
  import Dock from './today/Dock.svelte';
  import LiftSheet from './today/LiftSheet.svelte';
  import LogSheet from './today/LogSheet.svelte';
  import { choices } from './add';
  import Find from './Find.svelte';
  import AddSheet from './AddSheet.svelte';
  import { heatOf } from '$lib/app/about';
  import { bars, foot as base, hosts, wide } from '$lib/app/stage.svelte';
  import Pull from './Pull.svelte';
  import Sheets from './shared/Sheets.svelte';
  import SignOut from './SignOut.svelte';
  import { typing } from '$lib/app/screen.svelte';
  import SyncSheet from './SyncSheet.svelte';
  import Plan from './plan/Plan.svelte';
  import Progress from './progress/Progress.svelte';
  import You from './you/You.svelte';
  /** The frame around every page: where to go, what is running, and what still has to reach the server. */
  const app = useApp();
  const TABS = [['today', 'Today'], ['plan', 'Plan'], ['progress', 'Progress'], ['you', 'You']] as const;
  /** The pages of each tab, in one line under the top bar on desktop. */
  const SUB: Record<string, [string, string][]> = {
    today: [], plan: [['', 'This week'], ['routines', 'Routines'], ['schedule', 'Schedule'], ['exercises', 'Exercises'], ['analysis', 'Routine check'], ['block', 'Training block'], ['browse', 'Find routines']],
    progress: [['', 'Overview'], ['history', 'History'], ['lifts', 'Lifts'], ['muscles', 'Muscles'], ['body', 'Body'], ['recovery', 'Recovery'], ['habits', 'Habits'], ['metrics', 'Metrics'], ['charts', 'Charts']],
    you: [['', 'Profile'], ['goals', 'Goals'], ['gyms', 'Gyms'], ['settings', 'Settings']]
  };
  const family = $derived(heatOf(nav.path));
  const SETTINGS = ['settings', 'notifications', 'coach', 'phone', 'sharing', 'api', 'data', 'account', 'about'];
  const inSub = (path: string) => path === (nav.path[1] ?? '') || (nav.tab === 'you' && path === 'settings' && SETTINGS.includes(nav.path[1])) || (path === 'gyms' && nav.path[1] === 'gym') || (path === 'lifts' && nav.path[1] === 'lift') || (path === 'metrics' && nav.path[1] === 'metric');
  const active = $derived(app.workoutState === 'active');
  const inSession = $derived(active && nav.tab === 'today' && app.isViewingToday);
  const waiting = $derived(app.waitingFinishes.length + app.changes.length);
  const refused = $derived(app.waitingFinishes.filter((item) => item.refused).length + app.changes.filter((item) => item.refused).length);
  let sync = $state(false), leaving = $state(false), main = $state<HTMLElement>();
  /** A page below or above this one slides in from its side. Tabs change at once: fading a whole page in from black only looks like a flash. */
  let was = nav.path;
  $effect(() => {
    const now = nav.path, before = was;
    was = now;
    if (now === before || !main || calm()) return;
    const side = now[0] === before[0] ? Math.sign(now.length - before.length) : 0;
    if (side) main.animate([{ transform: `translateX(${side * 22}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  });
  /** The line under the current tab slides to the next one. */
  let tabs = $state<HTMLElement>(), mark = $state({ x: 0, w: 0 });
  $effect(() => { void nav.tab; const el = tabs?.querySelector<HTMLElement>('[aria-current]'); if (el) mark = { x: el.offsetLeft, w: el.offsetWidth }; });
  /** Someone with music on sees that the rest is over. */
  let flash = $state(false), seen = app.restsEnded;
  $effect(() => { const n = app.restsEnded; if (n !== seen) { seen = n; pulse(1.3); if (app.preferences.rest_flash) flash = true; } });
  const seek = (e: KeyboardEvent) => {
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !(e.target as Element).closest('input, textarea, select, dialog'))) { e.preventDefault(); base.finding = true; }
  };
  /** What Plan and Progress open with takes the coach a while. Work it out while nobody is touching the screen, one piece at a time, so those pages are there at once. */
  $effect(() => {
    const coach = coaching.ready && !active ? coaching.coach : null;
    if (!coach || !('requestIdleCallback' in window)) return;
    const jobs = [() => coach.freshness, () => coach.readiness, () => coach.histories, () => coach.analysis, () => coach.stalls, () => coach.agenda, () => coach.audit, () => coach.insights];
    let id = 0;
    const next = (left: IdleDeadline) => { if (left.timeRemaining() > 4) { try { jobs.shift()?.(); } catch { /* The page that asks for it says what is wrong. */ } } if (jobs.length) id = requestIdleCallback(next); };
    const wait = setTimeout(() => id = requestIdleCallback(next), 900);
    return () => { clearTimeout(wait); cancelIdleCallback(id); };
  });
  const openSession = () => { app.selectDate(app.REAL_TODAY); nav.go('today'); };
  $effect(() => { app.settingsOpen = nav.tab === 'you'; });
  /** A gap of a moment in the connection is not worth pushing the page down for, nor is opening on saved data while the server answers. */
  let cut = $state(false);
  $effect(() => { if (!app.offlineMode || app.opening) { cut = false; return; } const wait = setTimeout(() => cut = true, 4000); return () => clearTimeout(wait); });
  /** Lines above the page, so a field knows how much of the screen is left. What stands at the foot is known, not measured: the field has its height before anything is drawn. */
  let above = $state(0);
  const rows = $derived((active ? 1 : 0) + (!wide.current && !inSession && bars.last ? 1 : 0)), foot = $derived(wide.current ? `${rows * 96}px` : `calc(${84 + rows * 72}px + var(--safe-b))`);
  $effect.pre(() => { const root = document.documentElement.style; root.setProperty('--dock', foot); root.setProperty('--above', `${above}px`); });
</script>
<svelte:window onkeydown={seek} />
<div class="shell" style:--foot={foot} class:typing={typing.on}>
  <header class="top desk-only">
    <div class="bar">
      <a href={to('today')} class="brand" aria-label="Lift Tracker, home"><Logo size={30} /></a>
      <nav class="main" aria-label="Main" bind:this={tabs}>{#each TABS as [key, name]}<a href={to(key)} aria-current={nav.tab === key ? 'page' : undefined}>{name}</a>{/each}<i style:transform={`translateX(${mark.x}px)`} style:width={`${mark.w}px`}></i></nav>
      <span class="grow"></span>
      {#if cut || waiting}<button type="button" class="chip" onclick={() => sync = true}><Glyph name={cut ? 'offline' : 'sync'} size={16} />{cut ? 'Offline' : 'Syncing'}{waiting ? `, ${waiting} waiting` : ''}</button>{/if}
      <button type="button" class="seek" onclick={() => base.finding = true}><Glyph name="find" size={17} /><span class="grow">Find anything</span><kbd>/</kbd></button>
      <Menu label="Write something down">{#snippet trigger()}<span class="plus"><Glyph name="plus" size={18} /></span>{/snippet}<ul class="list">{#each choices(app) as c (c.name)}<Item icon={c.glyph} title={c.name} sub={c.about} onclick={c.go} />{/each}</ul></Menu>
      <Menu label="Your account">{#snippet trigger()}<Avatar id={app.currentUser?.id ?? ''} seed={app.avatarSeed} size={38} />{/snippet}<ul class="list"><Item title={app.accountDisplayName ?? 'You'} sub="Profile and goals" href={to('you')} /><Item icon="gear" title="Settings" href={to('you', 'settings')} /><Item icon="download" title="Your data" href={to('you', 'data')} /><Item icon="code" title="API" href={to('you', 'api')} /><Item icon="out" title={DEMO ? 'Leave the demo' : 'Sign out'} onclick={() => leaving = true} /></ul></Menu>
    </div>
    {#if SUB[nav.tab].length}<nav class="sub" aria-label={`${nav.tab} pages`}>{#each SUB[nav.tab] as [path, title]}<a href={path ? to(nav.tab, path) : to(nav.tab)} aria-current={inSub(path) ? 'page' : undefined}>{title}</a>{/each}</nav>{/if}
  </header>
  <div class="page" data-heat={family}>
    <div bind:clientHeight={above}>{#if DEMO}<a class="strip" href="/" data-sveltekit-reload><span class="grow">This is a demo. Nothing is saved.</span><span class="b">Create an account</span></a>{/if}
    {#if cut || refused}<button type="button" class="strip phone-only" onclick={() => sync = true}>
      <Glyph name={cut ? 'offline' : 'alert'} size={16} />{#if cut}<span class="offline-chip b" role="status">Offline</span>{/if}
      <span class="grow clip">{refused ? `${many(refused, 'change')} could not be saved` : waiting ? `${many(waiting, 'change')} will sync later` : 'Showing your saved data'}</span><Glyph name="chevronRight" size={15} /></button>{/if}</div>
    <main class="stack" bind:this={main}>
      {#if app.workoutActionError}<Notice text={app.workoutActionError} /><button type="button" class="link small" onclick={() => app.workoutActionError = null}>Close message</button>{/if}
      {#if nav.tab === 'today'}<Today />{:else if nav.tab === 'plan'}<Plan />{:else if nav.tab === 'progress'}<Progress />{:else}<You />{/if}
    </main>
  </div>
  <div class="foot" data-heat="ember">
    {#if inSession}<div class="act"><Dock /></div>
    {:else if active}<button type="button" class="mini" onclick={openSession}><span class="time num">{timer(app.activeRestExerciseId ? app.restCountdownSeconds : app.workoutDuration)}</span><span class="grow clip"><b>{nice(app.activeWorkoutTemplate?.name)}</b><span>{app.activeRestExerciseId ? 'Resting' : `${app.setCounts.done} of ${app.setCounts.total} sets`}</span></span><span class="b">Open</span></button>{/if}
    {#if !wide.current && !inSession && bars.last}<div class="act" {@attach hosts(bars)}></div>{/if}
    <nav class="tabs phone-only" aria-label="Main">{#each TABS as [key, name]}<a href={to(key)} aria-label={name} aria-current={nav.tab === key ? 'page' : undefined}><Glyph name={key} size={26} filled={nav.tab === key} /></a>{/each}</nav>
  </div>
</div>
<Pull onrefresh={() => app.refresh()} enabled={!inSession && !DEMO} />
{#if app.shownLift}{#key app.shownLift.id}<LiftSheet lift={app.shownLift} />{/key}{/if}
{#if app.openLog}{#key logKey(app.openLog.log)}<LogSheet log={app.openLog.log} fresh={app.openLog.fresh} onclose={() => app.openLog = null} />{/key}{/if}
{#if base.finding}<Find onclose={() => base.finding = false} />{/if}
{#if base.adding}<AddSheet />{/if}
{#if sync}<SyncSheet onclose={() => sync = false} />{/if}
{#if leaving}<SignOut onclose={() => leaving = false} />{/if}
<Sheets />
<Host />
{#if flash}{#key app.restsEnded}<div class="flash" aria-hidden="true" onanimationend={() => flash = false}></div>{/key}{/if}
<style>
  .page { padding-top: var(--safe-t); overflow-x: clip; }
  main { padding: 0 10px calc(var(--foot) + 14px); gap: 8px; } .time { font-size: 1.58rem; font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; }
  .flash { position: fixed; inset: 0; z-index: 40; pointer-events: none; background: #fff; opacity: 0; animation: flash .5s ease-out 3; } @keyframes flash { from { opacity: .9; } to { opacity: 0; } }
  /* One slow fade instead of blinking. */
  @media (prefers-reduced-motion: reduce) { .flash { animation: flash 1.6s ease-out 1 !important; } }
  .strip { display: flex; align-items: center; gap: 10px; width: calc(100% - 20px); min-height: 36px; margin: 4px 10px 0; padding: 5px 16px; border-radius: 99px; text-align: left; text-decoration: none; font-size: .93rem; background: var(--control); }
  .foot { position: fixed; inset: auto 0 0; z-index: 5; padding: 22px 10px var(--safe-b); background: linear-gradient(transparent, rgb(0 0 0 / .9) 34%, #000 60%); pointer-events: none; } .foot > :global(*) { pointer-events: auto; }
  /* The keyboard takes the lower half of the screen. What stood at the foot would sit on top of it, over the field someone is typing in. */
  .typing .foot { visibility: hidden; }
  .mini { display: flex; align-items: center; gap: 16px; width: 100%; margin-bottom: 8px; min-height: 64px; padding: 6px 26px; border-radius: 99px; text-align: left; background: #151517; } .mini .grow { display: flex; flex-direction: column; line-height: 1.25; } .mini .grow span { font-size: .93rem; opacity: .7; }
  /* Four bare icons. The one you are on is filled. */
  .tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-items: center; height: var(--tabs); }
  .tabs a { height: 100%; display: grid; place-items: center; text-decoration: none; color: rgb(255 255 255 / .5); transition: color .25s; } .tabs a[aria-current] { color: #fff; }
  .tabs a :global(svg) { transition: transform .35s var(--spring); } .tabs a:active :global(svg) { transform: scale(.8); }
  @media (min-width: 900px) {
    .top { position: sticky; top: 0; z-index: 6; background: #000; }
    .bar { display: flex; align-items: center; gap: 14px; height: 62px; }
    .bar, .sub, main { max-width: 1320px; margin-inline: auto; padding-inline: 32px; }
    .brand { display: grid; margin-right: 18px; }
    .main { position: relative; display: flex; gap: 30px; height: 100%; } .main a { display: flex; align-items: center; text-decoration: none; font-size: 1.07rem; font-weight: 520; color: var(--soft); transition: color .2s; } .main a:is(:hover, [aria-current]) { color: #fff; }
    .main i { position: absolute; left: 0; bottom: 13px; height: 2px; border-radius: 2px; background: #fff; transition: transform .45s var(--out), width .45s var(--out); }
    .seek { display: flex; align-items: center; gap: 10px; width: clamp(180px, 20vw, 280px); height: 42px; padding: 0 14px 0 16px; border-radius: 99px; background: var(--well); color: var(--soft); transition: background-color .2s; } .seek:hover { background: var(--control); }
    kbd { font: 500 .85rem var(--sans); padding: 1px 8px; border-radius: 7px; background: rgb(255 255 255 / .1); }
    .plus { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; background: #fff; color: #000; }
    .chip { display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 16px; border-radius: 99px; background: var(--control); font-size: .93rem; }
    .sub { display: flex; gap: 26px; height: 38px; align-items: flex-start; overflow-x: auto; scrollbar-width: none; } .sub a { position: relative; padding: 4px 0; white-space: nowrap; text-decoration: none; color: var(--faint); transition: color .2s; } .sub a:is(:hover, [aria-current]) { color: #fff; } .sub a::after { content: ''; position: absolute; inset: -6px -12px; }
    .strip { width: auto; max-width: 1240px; margin: 0 auto; }
    main { padding-top: 10px; padding-bottom: calc(var(--foot) + 50px); gap: 12px; }
    .foot { padding: 0; background: none; } .mini, .act { width: min(520px, calc(100% - 48px)); margin: 0 auto 24px; box-shadow: 0 20px 60px #000; border-radius: 99px; } .mini { background: #1c1c1f; }
  }
</style>
