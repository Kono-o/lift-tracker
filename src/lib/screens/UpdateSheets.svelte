<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { APP_VERSION } from '$lib/version';
  import Notice from '$lib/ui/Notice.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  /** Android only: a newer version to install, and what changed once it is in. */
  const app = useApp();
</script>
{#if app.showUpdatePrompt && app.updateInfo}
  {@const info = app.updateInfo}
  <Sheet title="Update available" subtitle={`${APP_VERSION} to ${info.version}${info.size ? ` · ${(info.size / 1048576).toFixed(1)} MB` : ''}`} busy={app.updateInstalling} onclose={app.closeUpdatePrompt}>
    {#if info.notes}<div class="notes">{#if app.updateNotesHtml}{@html app.updateNotesHtml}{:else}<p role="status">Loading what changed…</p>{/if}</div>{:else}<p>A new version of Lift Tracker is ready.</p>{/if}
    <Notice text={app.updateInstalling ? '' : app.updateError} />
    {#if app.updateInstalling}<p role="status">{app.isWaitingForUpdatePermission ? 'Allow installs from Lift Tracker in the screen that opened, then come back.' : `Downloading ${Math.round(app.updateDownloadProgress)}%`}</p>{/if}
    {#snippet footer()}<button type="button" class="btn" disabled={app.updateInstalling} onclick={app.closeUpdatePrompt}>Later</button><button type="button" class="btn solid" disabled={app.updateInstalling} onclick={app.startUpdateInstall}>{app.updateInstalling ? 'Installing…' : 'Install'}</button>{/snippet}
  </Sheet>
{:else if app.showPostUpdate}
  <Sheet title={`Updated to ${app.postUpdateVersion}`} onclose={app.closePostUpdate}>
    <div class="notes">{#if app.postUpdateNotesHtml}{@html app.postUpdateNotesHtml}{:else}<p>You are on the newest version.</p>{/if}</div>
    {#snippet footer()}<button type="button" class="btn" onclick={app.openGitHubReleases}>All releases</button><button type="button" class="btn solid" onclick={app.closePostUpdate}>Done</button>{/snippet}
  </Sheet>
{/if}
<style>.notes :global(ul) { list-style: disc; padding-left: 1.2em; } .notes :global(:is(h1, h2, h3)) { font-size: 1rem; margin: 12px 0 4px; }</style>
