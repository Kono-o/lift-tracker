<script lang="ts">
  import { untrack } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { APP_VERSION } from '$lib/version';
  import { RELEASES_URL } from '$lib/updater';
  import { notesHtml, updates } from '$lib/updates.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  /** Android only: a newer version to install, and what changed once it is in. */
  const app = useApp();
  $effect(() => { if (app.currentUser && app.hasInitialLoad) untrack(() => void updates.start(() => app.workoutState === 'active' || !app.currentUser || app.sheetBusy)); });
  const found = $derived(updates.found), stage = $derived(updates.stage), percent = $derived(Math.round(updates.progress * 100));
  const size = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;
  const title = $derived(!found ? '' : { offered: `Version ${found.version} is out`, fetching: `Fetching ${found.version}`, ready: `Version ${found.version} is ready`, permission: 'One thing first', installing: 'Almost there', failed: 'That did not work' }[stage]);
</script>
{#snippet notes(text: string)}{#await notesHtml(text) then html}<div class="notes">{@html html}</div>{:catch}<p class="plain">{text}</p>{/await}{/snippet}
{#snippet art(version: string, warm: number)}<div class="field art"><Glow family="silver" {warm} /><p class="num"><span class="sr">Version </span>{version}</p></div>{/snippet}

{#if updates.news}
  <Sheet title="What’s new" onclose={() => updates.finishNews()}>
    {@render art(updates.news.version, 1)}{@render notes(updates.news.notes)}
    {#snippet footer()}<a class="btn" href={RELEASES_URL} target="_blank" rel="noreferrer">All versions</a><button type="button" class="btn solid" onclick={() => updates.finishNews()}>Continue</button>{/snippet}
  </Sheet>
{:else if found && updates.open}
  <Sheet {title} busy={stage === 'installing'} onclose={() => updates.hide()}>
    {@render art(found.version, stage === 'offered' || stage === 'failed' ? .25 : stage === 'fetching' ? .25 + updates.progress * .75 : 1)}
    {#if stage === 'offered'}<p class="small">You have {APP_VERSION}. The download is {size(found.size)}.</p>{@render notes(found.notes)}
    {:else if stage === 'fetching'}
      <div class="row between num"><b>{percent}%</b><span class="small">{size(found.size * updates.progress)} of {size(found.size)}</span></div>
      <div class="bar" role="progressbar" aria-label="Downloading" aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent}><i style:width={`${percent}%`}></i></div>
      <p class="small">Carry on if you like. It downloads without you.</p>
    {:else if stage === 'ready'}<p class="small">{updates.silent && updates.auto ? 'The app closes for a moment. Or leave it, and it goes in by itself while you are away.' : 'The app closes for a moment while Android installs it.'}</p>{@render notes(found.notes)}
    {:else if stage === 'permission'}
      <div class="allow" aria-hidden="true"><Glyph name="bar" size={24} /><span class="grow"><b>Lift Tracker</b><span class="small">Allow from this source</span></span><em></em></div>
      <p>Android wants your word before an app may update itself. Allow it for Lift Tracker on the next screen, then come back here. It asks only once.</p>
    {:else if stage === 'installing'}<div class="bar run"><i></i></div><p role="status">The app closes when it is done. Open it again and you have the new one.</p>
    {:else}<Notice text={updates.error} />{/if}
    {#snippet footer()}{#if stage !== 'installing'}<button type="button" class="btn" onclick={() => updates.hide(stage !== 'fetching')}>{stage === 'fetching' ? 'Hide' : 'Later'}</button>{/if}
      {#if stage === 'permission'}<button type="button" class="btn solid" onclick={() => updates.allow()}>Open settings</button>
      {:else}<button type="button" class="btn solid" disabled={stage === 'fetching' || stage === 'installing'} onclick={() => updates.update()}>{{ offered: 'Update now', ready: 'Update now', failed: 'Try again', fetching: 'Fetching…', installing: 'Installing…' }[stage]}</button>{/if}{/snippet}
  </Sheet>
{:else if found && updates.working}
  <button type="button" class="pill" onclick={() => updates.open = true}><i style:--done={`${updates.progress * 360}deg`}></i>{stage === 'ready' ? `Version ${found.version} is ready` : `Fetching ${found.version}, ${percent}%`}</button>
{/if}
<style>
  .art { height: 148px; display: flex; align-items: flex-end; padding: 20px 24px; flex: none; } .art p { font-size: 3.51rem; font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; line-height: .9; }
  .notes { line-height: 1.5; color: rgb(255 255 255 / .8); } .notes :global(:is(ul, ol)) { display: grid; gap: 7px; } .notes :global(li) { padding-left: 16px; position: relative; } .notes :global(li::before) { content: ''; position: absolute; left: 2px; top: .62em; width: 5px; height: 5px; border-radius: 50%; background: #fff; opacity: .5; }
  .notes :global(:is(h1, h2, h3, h4)) { font-size: 1.05rem; font-weight: 560; letter-spacing: -.01em; margin: 18px 0 8px; color: #fff; } .notes :global(:first-child) { margin-top: 0; } .notes :global(strong) { color: #fff; font-weight: 560; } .notes :global(p + *) { margin-top: 8px; } .plain { white-space: pre-line; }
  .bar { height: 6px; border-radius: 9px; background: var(--control); overflow: hidden; } .bar i { display: block; height: 100%; border-radius: 9px; background: #fff; transition: width .4s var(--out); } .run i { width: 35%; animation: run 1.3s ease-in-out infinite alternate; } @keyframes run { to { transform: translateX(186%); } }
  .allow { display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-radius: 20px; background: var(--control); } .allow .grow { display: flex; flex-direction: column; }
  .allow em { position: relative; width: 46px; height: 27px; border-radius: 99px; background: #fff; animation: on 3.4s .5s var(--out) infinite backwards; } .allow em::after { content: ''; position: absolute; inset: 3px 3px auto auto; width: 21px; height: 21px; border-radius: 50%; background: #000; animation: slid 3.4s .5s var(--out) infinite backwards; }
  @keyframes on { 0%, 20% { background: #48484e; } 32%, 100% { background: #fff; } } @keyframes slid { 0%, 20% { transform: translateX(-19px); background: #fff; } 32%, 100% { transform: none; background: #000; } }
  .pill { position: fixed; z-index: 7; left: 50%; translate: -50% 0; bottom: calc(var(--safe-b) + var(--tabs) + 34px); display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 18px 0 12px; border-radius: 99px; background: #2a2a2e; font-weight: 540; white-space: nowrap; box-shadow: 0 10px 40px #000; animation: up .4s var(--spring); } @keyframes up { from { transform: translateY(30px); opacity: 0; } }
  .pill i { width: 20px; height: 20px; border-radius: 50%; background: conic-gradient(#fff var(--done), rgb(255 255 255 / .2) 0); mask: radial-gradient(circle, transparent 6.5px, #000 7px); }
  @media (min-width: 900px) { .pill { bottom: 24px; } }
</style>
