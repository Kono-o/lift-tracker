<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { nav, to } from '$lib/app/nav.svelte';
  import { many, nice, timer } from '$lib/app/fmt';
  import { logKey } from '$lib/training/analytics';
  import Avatar from '$lib/ui/Avatar.svelte';
  import DotIcon from '$lib/ui/DotIcon.svelte';
  import DotNum from '$lib/ui/DotNum.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { calm, type Family } from '$lib/ui/heat';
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
  import Orb from './Orb.svelte';
  import Pull from './Pull.svelte';
  import Sheets from './shared/Sheets.svelte';
  import SignOut from './SignOut.svelte';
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
  /** What a page is about decides its colours. */
  const ABOUT: Record<string, Family> = { body: 'orchid', metrics: 'orchid', metric: 'orchid', recovery: 'jade', muscles: 'ember', history: 'ember', year: 'ember', habits: 'iris' };
  const family = $derived<Family>(nav.tab === 'today' ? 'ember' : nav.tab === 'plan' ? 'iris' : nav.tab === 'you' ? 'silver' : ABOUT[nav.path[1]] ?? 'cobalt');
  const SETTINGS = ['settings', 'notifications', 'coach', 'phone', 'sharing', 'api', 'data', 'account', 'about'];
  const inSub = (path: string) => path === (nav.path[1] ?? '') || (nav.tab === 'you' && path === 'settings' && SETTINGS.includes(nav.path[1])) || (path === 'gyms' && nav.path[1] === 'gym') || (path === 'lifts' && nav.path[1] === 'lift') || (path === 'metrics' && nav.path[1] === 'metric');
  const active = $derived(app.workoutState === 'active');
  const inSession = $derived(active && nav.tab === 'today' && app.isViewingToday);
  const waiting = $derived(app.waitingFinishes.length + app.changes.length);
  const refused = $derived(app.waitingFinishes.filter((item) => item.refused).length + app.changes.filter((item) => item.refused).length);
  const done = $derived(app.setCounts.total ? app.setCounts.done / app.setCounts.total : 0);
  let sync = $state(false), find = $state(false), leaving = $state(false), foot = $state(0), main = $state<HTMLElement>();
  /** One crossfade, with a nudge towards where the page lives. */
  let was = nav.path;
  $effect(() => {
    const now = nav.path, before = was;
    was = now;
    if (now === before || !main || calm()) return;
    const order = TABS.map(([key]) => key as string), side = now[0] !== before[0] ? Math.sign(order.indexOf(now[0]) - order.indexOf(before[0])) : Math.sign(now.length - before.length);
    main.animate([{ opacity: 0, transform: `translateX(${side * 14}px)` }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  });
  /** The line under the current tab slides to the next one. */
  let tabs = $state<HTMLElement>(), mark = $state({ x: 0, w: 0 });
  $effect(() => { void nav.tab; const el = tabs?.querySelector<HTMLElement>('[aria-current]'); if (el) mark = { x: el.offsetLeft, w: el.offsetWidth }; });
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
  <header class="top desk-only">
    <div class="bar">
      <a href={to('today')} class="brand" aria-label="Lift Tracker, home"><Logo size={30} /></a>
      <nav class="main" aria-label="Main" bind:this={tabs}>{#each TABS as [key, name]}<a href={to(key)} aria-current={nav.tab === key ? 'page' : undefined}>{name}</a>{/each}<i style:transform={`translateX(${mark.x}px)`} style:width={`${mark.w}px`}></i></nav>
      <span class="grow"></span>
      {#if app.offlineMode || waiting}<button type="button" class="chip" onclick={() => sync = true}><Glyph name={app.offlineMode ? 'offline' : 'sync'} size={16} />{app.offlineMode ? 'Offline' : 'Syncing'}{waiting ? `, ${waiting} waiting` : ''}</button>{/if}
      <button type="button" class="seek" onclick={() => find = true}><Glyph name="find" size={17} /><span class="grow">Find anything</span><kbd>/</kbd></button>
      <Menu label="Write something down">{#snippet trigger()}<span class="plus"><DotIcon name="plus" size={17} /></span>{/snippet}<ul class="list">{#each choices(app) as c (c.name)}<Item icon={c.glyph} title={c.name} sub={c.about} onclick={c.go} />{/each}</ul></Menu>
      <Menu label="Your account">{#snippet trigger()}<Avatar id={app.currentUser?.id ?? ''} seed={app.avatarSeed} size={38} />{/snippet}<ul class="list"><Item title={app.accountDisplayName ?? 'You'} sub="Profile and goals" href={to('you')} /><Item icon="gear" title="Settings" href={to('you', 'settings')} /><Item icon="download" title="Your data" href={to('you', 'data')} /><Item icon="code" title="API" href={to('you', 'api')} /><Item icon="out" title={DEMO ? 'Leave the demo' : 'Sign out'} onclick={() => leaving = true} /></ul></Menu>
    </div>
    {#if SUB[nav.tab].length}<nav class="sub" aria-label={`${nav.tab} pages`}>{#each SUB[nav.tab] as [path, title]}<a href={path ? to(nav.tab, path) : to(nav.tab)} aria-current={inSub(path) ? 'page' : undefined}>{title}</a>{/each}</nav>{/if}
  </header>
  <div class="page" data-heat={family}>
    {#if DEMO}<a class="strip" href="/" data-sveltekit-reload><span class="grow">This is a demo. Nothing is saved.</span><span class="b">Create an account</span></a>{/if}
    {#if app.offlineMode || refused}<button type="button" class="strip phone-only" onclick={() => sync = true}>
      <Glyph name={app.offlineMode ? 'offline' : 'alert'} size={16} />{#if app.offlineMode}<span class="offline-chip b" role="status">Offline</span>{/if}
      <span class="grow clip">{refused ? `${many(refused, 'change')} could not be saved` : waiting ? `${many(waiting, 'change')} will sync later` : 'Showing your saved data'}</span><Glyph name="chevronRight" size={15} /></button>{/if}
    <main class="stack" bind:this={main}>
      {#if app.workoutActionError}<Notice text={app.workoutActionError} /><button type="button" class="link small" onclick={() => app.workoutActionError = null}>Close message</button>{/if}
      {#if nav.tab === 'today'}<Today />{:else if nav.tab === 'plan'}<Plan />{:else if nav.tab === 'progress'}<Progress />{:else}<You />{/if}
    </main>
  </div>
  <div class="foot" bind:clientHeight={foot} data-heat="ember">
    {#if inSession}<Dock />
    {:else if active}<button type="button" class="mini field" onclick={openSession}><Glow warm={.25 + done * .75} name={app.activeWorkoutTemplate?.name} /><DotNum text={timer(app.activeRestExerciseId ? app.restCountdownSeconds : app.workoutDuration)} size={20} /><span class="grow clip"><b>{nice(app.activeWorkoutTemplate?.name)}</b><span>{app.activeRestExerciseId ? 'Resting' : `${app.setCounts.done} of ${app.setCounts.total} sets`}</span></span><span class="b">Open</span></button>{/if}
    <nav class="tabs phone-only" aria-label="Main">{#each TABS as [key, name], i}{#if i === 2}<Orb onfind={() => find = true} />{/if}<a href={to(key)} aria-current={nav.tab === key ? 'page' : undefined}><DotIcon name={key} size={22} /><span>{name}</span></a>{/each}</nav>
  </div>
</div>
<Pull onrefresh={() => app.refresh()} enabled={!inSession && !DEMO} />
{#if app.shownLift}{#key app.shownLift.id}<LiftSheet lift={app.shownLift} />{/key}{/if}
{#if app.openLog}{#key logKey(app.openLog.log)}<LogSheet log={app.openLog.log} fresh={app.openLog.fresh} onclose={() => app.openLog = null} />{/key}{/if}
{#if find}<Find onclose={() => find = false} />{/if}
{#if sync}<SyncSheet onclose={() => sync = false} />{/if}
{#if leaving}<SignOut onclose={() => leaving = false} />{/if}
<Sheets />
<Host />
{#if flash}{#key app.restsEnded}<div class="flash" aria-hidden="true" onanimationend={() => flash = false}></div>{/key}{/if}
<style>
  .page { padding-top: var(--safe-t); overflow-x: clip; }
  main { padding: 16px 20px calc(var(--foot) + 34px); gap: 30px; }
  .flash { position: fixed; inset: 0; z-index: 40; pointer-events: none; background: #fff; opacity: 0; animation: flash .5s ease-out 3; } @keyframes flash { from { opacity: .9; } to { opacity: 0; } }
  /* One slow fade instead of blinking. */
  @media (prefers-reduced-motion: reduce) { .flash { animation: flash 1.6s ease-out 1 !important; } }
  .strip { display: flex; align-items: center; gap: 10px; width: calc(100% - 24px); min-height: 42px; margin: 8px 12px 0; padding: 6px 18px; border-radius: 99px; text-align: left; text-decoration: none; font-size: .93rem; background: var(--control); }
  .foot { position: fixed; inset: auto 0 0; z-index: 5; padding-bottom: calc(10px + var(--safe-b)); background: linear-gradient(transparent, rgb(0 0 0 / .86) 42%, #000); pointer-events: none; } .foot > :global(*) { pointer-events: auto; }
  .mini { display: flex; align-items: center; gap: 16px; width: calc(100% - 24px); margin: 0 12px 10px; min-height: 62px; padding: 8px 22px; border-radius: 99px; text-align: left; } .mini .grow { display: flex; flex-direction: column; line-height: 1.25; } .mini .grow span { font-size: .88rem; opacity: .8; }
  .tabs { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); align-items: center; height: var(--tabs); margin: 0 12px; padding: 0 6px; border-radius: 99px; background: #1b1b1e; }
  .tabs a { position: relative; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; text-decoration: none; font-size: .78rem; font-weight: 520; line-height: 1; color: rgb(255 255 255 / .5); transition: color .25s; }
  .tabs a[aria-current] { color: #fff; }
  .tabs a :global(svg) { transition: transform .35s var(--spring); } .tabs a:active :global(svg) { transform: scale(.82); }
  @media (min-width: 900px) {
    .top { position: sticky; top: 0; z-index: 6; background: #000; }
    .bar { display: flex; align-items: center; gap: 14px; height: 76px; }
    .bar, .sub, main { max-width: 1320px; margin-inline: auto; padding-inline: 40px; }
    .brand { display: grid; margin-right: 18px; }
    .main { position: relative; display: flex; gap: 30px; height: 100%; } .main a { display: flex; align-items: center; text-decoration: none; font-size: 1.07rem; font-weight: 520; color: var(--soft); transition: color .2s; } .main a:is(:hover, [aria-current]) { color: #fff; }
    .main i { position: absolute; left: 0; bottom: 18px; height: 2px; border-radius: 2px; background: #fff; transition: transform .45s var(--out), width .45s var(--out); }
    .seek { display: flex; align-items: center; gap: 10px; width: clamp(180px, 20vw, 280px); height: 42px; padding: 0 14px 0 16px; border-radius: 99px; background: var(--well); color: var(--soft); transition: background-color .2s; } .seek:hover { background: var(--control); }
    kbd { font: 500 .85rem var(--sans); padding: 1px 8px; border-radius: 7px; background: rgb(255 255 255 / .1); }
    .plus { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; background: #fff; color: #000; }
    .chip { display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 16px; border-radius: 99px; background: var(--control); font-size: .93rem; }
    .sub { display: flex; gap: 26px; height: 46px; align-items: flex-start; overflow-x: auto; scrollbar-width: none; } .sub a { position: relative; padding: 4px 0; white-space: nowrap; text-decoration: none; color: var(--faint); transition: color .2s; } .sub a:is(:hover, [aria-current]) { color: #fff; } .sub a::after { content: ''; position: absolute; inset: -6px -12px; }
    .strip { width: auto; max-width: 1240px; margin: 0 auto; }
    main { padding-top: 26px; padding-bottom: calc(var(--foot) + 90px); gap: 40px; }
    .foot { padding-bottom: 0; background: none; } .mini { width: min(520px, calc(100% - 48px)); margin: 0 auto 24px; box-shadow: 0 20px 60px #000; }
  }
</style>
