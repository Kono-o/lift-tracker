<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { nav } from '$lib/app/nav.svelte';
  import { embed } from '$lib/ui/embed';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { SECTIONS } from './sections';
  import About from './About.svelte';
  import Account from './Account.svelte';
  import Api from './Api.svelte';
  import Data from './Data.svelte';
  import General from './General.svelte';
  import Notifications from './Notifications.svelte';
  import Phone from './Phone.svelte';
  import Sharing from './Sharing.svelte';
  /** All settings on one page, so nothing hides behind a menu. Addresses such as #/you/data open it at that place. */
  let { at }: { at: string } = $props();
  embed();
  const PARTS = { settings: General, notifications: Notifications, phone: Phone, sharing: Sharing, api: Api, data: Data, account: Account, about: About } as const;
  let here = $state(untrack(() => at)), root = $state<HTMLElement>(), rail = $state<HTMLElement>(), going = 0;
  const spot = (key: string) => root?.querySelector<HTMLElement>(`[data-part="${key}"]`);
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function go(key: string, smooth = true) { here = key; going = Date.now(); spot(key)?.scrollIntoView({ block: 'start', behavior: smooth && !calm() ? 'smooth' : 'instant' }); }
  // The router puts a new page at its top first. What loads above may still push this part down once.
  $effect(() => { const key = at; if (key === 'settings') { here = key; return; } void tick().then(() => requestAnimationFrame(() => go(key, false))); const again = setTimeout(() => { if (here === key && Date.now() - going < 900) go(key, false); }, 450); return () => clearTimeout(again); });
  /** The part at the top of the screen is the one the menu points at. */
  function look() {
    if (Date.now() - going < 700 || !root) return;
    const parts = [...root.querySelectorAll<HTMLElement>('[data-part]')], end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    here = (end ? parts.at(-1) : parts.findLast((el) => el.getBoundingClientRect().top < innerHeight * .34))?.dataset.part ?? 'settings';
  }
  $effect(() => { const link = rail?.querySelector<HTMLElement>(`[data-to="${here}"]`); if (link && rail) rail.scrollTo({ left: link.offsetLeft - 46, behavior: calm() ? 'instant' : 'smooth' }); });
</script>
<svelte:head><title>Settings · Lift Tracker</title></svelte:head>
<svelte:window onscroll={look} />
<header><button type="button" class="btn icon" aria-label="Back" onclick={() => nav.back('you')}><Glyph name="arrowLeft" size={19} /></button><h1>Settings</h1></header>
<div class="page" bind:this={root}>
  <nav aria-label="Settings" bind:this={rail}>{#each SECTIONS as [key, name, icon]}<button type="button" data-to={key} aria-current={here === key ? 'true' : undefined} onclick={() => go(key)}><Glyph name={icon} size={18} />{name}</button>{/each}</nav>
  <div class="parts">{#each SECTIONS as [key, name, , about]}{@const Part = PARTS[key as keyof typeof PARTS]}
    <section data-part={key} aria-labelledby={`part-${key}`}><div><h2 id={`part-${key}`}>{name}</h2><p class="small">{about}</p></div><div class="body stack"><Part /></div></section>{/each}</div>
</div>
<style>
  header { display: flex; align-items: center; gap: 14px; margin-bottom: 4px; } header h1 { font-size: 1.51rem; font-stretch: 125%; }
  nav { position: sticky; top: var(--safe-t); z-index: 5; display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; margin: 0 -20px; padding: 10px 14px; background: linear-gradient(#000 78%, transparent); } nav::-webkit-scrollbar { display: none; }
  nav button { position: relative; flex: none; display: flex; align-items: center; gap: 9px; min-height: 44px; padding: 0 12px; font-size: 1.1rem; font-weight: 500; letter-spacing: -.02em; white-space: nowrap; color: var(--soft); transition: color .25s, background-color .25s; } nav button[aria-current] { color: #fff; font-weight: 600; } nav button > :global(svg) { display: none; }
  .parts { display: flex; flex-direction: column; gap: 38px; padding: 8px var(--side) 0; }
  [data-part] { display: flex; flex-direction: column; gap: 10px; scroll-margin-top: calc(var(--safe-t) + 74px); min-width: 0; } [data-part] > div > h2 { font-size: 1.63rem; font-stretch: 125%; font-weight: 430; letter-spacing: -.028em; line-height: 1.1; margin-bottom: 3px; }
  .body { gap: 20px; } .body :global(:is(.cols, .cols.half)) { display: flex; flex-direction: column; align-items: stretch; gap: 20px; } .body :global(.stack.loose) { gap: 20px; } .body :global(section h2) { font-size: 1.06rem; font-weight: 560; letter-spacing: -.01em; } .body :global(section.stack) { gap: 8px; }
  @media (min-width: 900px) {
    header { margin-bottom: 14px; } header h1 { font-size: 2.43rem; font-stretch: 125%; }
    .page { display: grid; grid-template-columns: 210px minmax(0, 640px); gap: 0 clamp(50px, 9vw, 130px); align-items: start; }
    nav { top: 124px; flex-direction: column; margin: 0 0 0 -15px; padding: 0; background: none; } nav button { min-height: 44px; } nav button > :global(svg) { display: block; }  nav button:hover { color: #fff; }
    .parts { gap: 56px; padding: 0 0 30vh; } [data-part] { scroll-margin-top: 124px; }
  }
</style>
