<script lang="ts">
  import { isNativeApp } from '$lib/native';
  import { diagnostics } from '$lib/reliability';
  import { siteOrigin } from '$lib/site';
  import { APP_VERSION } from '$lib/version';
  import { many } from '$lib/app/fmt';
  import { updates } from '$lib/updates.svelte';
  import Glyph, { type GlyphName } from '$lib/ui/Glyph.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Switch from '$lib/ui/Switch.svelte';
  const REPO = 'https://github.com/Kono-o/lift-tracker';
  const LINKS: [string, string, string, GlyphName][] = [[`${REPO}/issues`, 'Report a problem', 'Or ask for something that is missing', 'help'], [REPO, 'Source code', 'Read it, change it, run your own', 'code'], [`${REPO}/releases`, 'All versions', 'With notes for every one', 'layers'], [`${siteOrigin()}/api`, 'API documentation', 'For your own programs', 'book']];
  let said = $state('');
  const check = async () => { said = ''; try { if (!await updates.check(true)) said = 'You have the newest version'; } catch (e) { said = e instanceof Error ? e.message : 'Could not check. Try again later.'; } };
  const NAMES = { read: 'Loading', write: 'Saving', autosave: 'Saving a running workout', finish: 'Finishing a workout', import: 'Adding a routine', export: 'API' };
  /** Requests since the app was opened. Kept in memory only. */
  let requests = $state.raw(diagnostics.snapshot());
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
</script>
<Page title="About" parent="you">
  {#if isNativeApp()}<Section title="Updates"><div class="row between wrap"><div class="grow"><p class="b">Version {APP_VERSION}</p><p class="small" role="status">{said || (updates.found ? `Version ${updates.found.version} is out` : 'New versions come from GitHub')}</p></div><button type="button" class="btn" class:solid={!!updates.found} disabled={updates.checking} onclick={check}>{updates.checking ? 'Looking…' : updates.found ? 'Update' : 'Check now'}</button></div>
    <div class="list"><Switch label="Update by itself" help="Downloads on Wi-Fi and installs while you are away. Never during a workout." on={updates.auto} onchange={(on) => updates.setAuto(on)} />
      <Item title="What is new" sub={`In version ${APP_VERSION}`} disabled={updates.loadingNotes} onclick={() => updates.readNews(true).catch((e) => said = e.message)} /></div></Section>
  {:else}<Section title="On your phone" about="The Android app adds notifications, step and sleep tracking, and a scale over Bluetooth."><a class="btn solid" style="align-self:flex-start" href={`${REPO}/releases/latest`} target="_blank" rel="noreferrer">Get the Android app</a></Section>{/if}
  <Section title="Lift Tracker"><p>A workout tracker that plans, logs and explains. Free, open source, without ads or tracking.{isNativeApp() ? '' : ` Version ${APP_VERSION}.`}</p><p class="small">Your training is stored on the server of this site and on your devices. Nobody else gets it. It is not medical advice.</p>
    <ul class="list"><Item icon="book" title="What the coach is based on" sub="The research behind the advice" href="#/you/coach/science" />
      {#each LINKS as [href, title, about, icon]}<li><a class="item" {href} target="_blank" rel="noreferrer"><Glyph name={icon} size={20} /><span class="grow"><span class="b">{title}</span><span class="small">{about}</span></span><Glyph name="external" size={16} /></a></li>{/each}</ul>
    <details ontoggle={() => requests = diagnostics.snapshot()}><summary class="link">Connection</summary><p class="small" style="margin-top:8px">How long the server took since you opened the app. Useful when you report a problem.</p>
      <ul class="list">{#each requests.filter((r) => r.requests) as r (r.op)}{@const failed = r.failures + r.timeouts}<Item title={NAMES[r.op]} sub={`${many(r.requests, 'request')}${failed ? `, ${failed} failed` : ''}${r.p95 != null && r.p95 > r.budget ? ', slow' : ''}`} value={r.p95 == null ? '–' : seconds(r.p95)} />{:else}<li class="item">No requests yet.</li>{/each}</ul></details></Section>
</Page>
