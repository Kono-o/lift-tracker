<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { isNativeApp } from '$lib/native';
  import { diagnostics } from '$lib/reliability';
  import { siteOrigin } from '$lib/site';
  import { APP_VERSION } from '$lib/version';
  import { many } from '$lib/app/fmt';
  import Item from '$lib/ui/Item.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  const app = useApp(), REPO = 'https://github.com/Kono-o/lift-tracker';
  const LINKS = $derived([[`${REPO}`, 'Source code', 'Open source. Read it, change it, run your own.'], [`${REPO}/issues`, 'Report a problem', 'Or ask for something that is missing'], [`${REPO}/releases`, 'What is new', 'Notes for every version'], [`${siteOrigin()}/api`, 'API documentation', 'For your own programs']]);
  const NAMES = { read: 'Loading', write: 'Saving', autosave: 'Saving a running workout', finish: 'Finishing a workout', import: 'Adding a routine', export: 'API' };
  /** Requests since the app was opened. Kept in memory only. */
  let requests = $state.raw(diagnostics.snapshot());
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
</script>
<Page title="About" parent="you">
  <div class="cols half"><Section title="Lift Tracker"><p>Version {APP_VERSION}</p><p>A workout tracker that plans, logs and explains. Free, open source, without ads or tracking.</p>
    {#if !isNativeApp()}<div class="card"><h3>On your phone</h3><p class="small">The Android app adds notifications, step and sleep tracking, and a scale over Bluetooth.</p><button type="button" class="btn" onclick={() => app.openGitHubReleases()}>Get the Android app</button></div>{/if}
    <ul class="list"><Item title="What the coach is based on" sub="Research behind the advice" href="#/you/coach/science" /></ul></Section>
  <Section title="Links"><ul class="list">{#each LINKS as [href, title, about]}<li><a class="item" {href} target="_blank" rel="noreferrer"><span class="grow"><span class="b">{title}</span><span class="small">{about}</span></span></a></li>{/each}</ul>
    <p class="small">Your training is stored on the server of this site and on your devices. Nobody else gets it. It is not medical advice.</p>
    <details ontoggle={() => requests = diagnostics.snapshot()}><summary class="link">Connection</summary><p class="small" style="margin-top:8px">How long the server took since you opened the app. Useful when you report a problem.</p>
      <ul class="list">{#each requests.filter((r) => r.requests) as r (r.op)}{@const failed = r.failures + r.timeouts}<Item title={NAMES[r.op]} sub={`${many(r.requests, 'request')}${failed ? `, ${failed} failed` : ''}${r.p95 != null && r.p95 > r.budget ? ', slow' : ''}`} value={r.p95 == null ? '–' : seconds(r.p95)} />{:else}<li class="item">No requests yet.</li>{/each}</ul></details></Section></div>
</Page>
