<script lang="ts">
  import { untrack } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { MAX_PASSWORD_LEN, MAX_USERNAME_LEN } from '$lib/db';
  import { confirm } from '$lib/ui/ask.svelte';
  import Avatar from '$lib/ui/Avatar.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  /** Name, picture, password, and the way out. */
  const app = useApp();
  untrack(() => { app.accountNameEditValue = app.accountDisplayName; app.accountError = null; app.changePasswordError = null; app.changePasswordSuccess = null; });
  let shown = $state(false), erasing = $state(false), typed = $state(''), renamed = $state(false);
  const changed = $derived(app.accountNameEditValue.trim().toLowerCase() !== app.accountDisplayName.toLowerCase() && !!app.accountNameEditValue.trim());
  async function rename(e: SubmitEvent) { e.preventDefault(); renamed = false; await app.commitAccountNameEdit(); renamed = !app.accountError; }
  const leave = async () => { if (await confirm({ title: 'Sign out?', body: 'You can sign in again with your username and password.', yes: 'Sign out', no: 'Stay' })) await app.handleSignOut(); };
</script>
<Page title="Account" parent="you">
  <div class="cols half"><div class="stack loose">
    <Section title="Picture"><div class="row"><Avatar id={app.currentUser?.id ?? ''} seed={app.avatarSeed} size={72} /><div class="grow"><p class="small">Only you see this one.</p></div><button type="button" class="btn" onclick={() => app.shuffleAvatarSeed()}>New one</button></div></Section>
    <Section title="Username"><form class="stack tight" onsubmit={rename}>
      <Field label="Username" help="This is what you sign in with. Your profile link changes too."><input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength={MAX_USERNAME_LEN} bind:value={app.accountNameEditValue} /></Field>
      <Notice text={erasing ? '' : app.accountError} />{#if renamed && !changed}<p class="small b" role="status">Username changed.</p>{/if}
      <button class="btn wide" disabled={!changed || app.accountBusy || app.offlineMode}>{app.accountBusy ? 'Working…' : 'Change username'}</button></form></Section>
  </div><div class="stack loose">
    {#if app.accountCanChangePassword}<Section title="Password"><form class="stack tight" onsubmit={(e) => { e.preventDefault(); void app.handleChangePassword(); }}>
      <input class="sr" type="text" name="username" autocomplete="username" value={app.accountDisplayName} readonly tabindex="-1" aria-hidden="true" />
      <Field label="New password"><input type={shown ? 'text' : 'password'} autocomplete="new-password" maxlength={MAX_PASSWORD_LEN} bind:value={app.changePasswordNew} /></Field>
      <Field label="Again"><input type={shown ? 'text' : 'password'} autocomplete="new-password" maxlength={MAX_PASSWORD_LEN} bind:value={app.changePasswordConfirm} /></Field>
      <button type="button" class="link" style="align-self:flex-start" onclick={() => shown = !shown}>{shown ? 'Hide passwords' : 'Show passwords'}</button>
      <Notice text={app.changePasswordError} />{#if app.changePasswordSuccess}<p class="small b" role="status">{app.changePasswordSuccess}</p>{/if}
      <button class="btn wide" disabled={app.accountBusy || app.offlineMode || !app.changePasswordNew || !app.changePasswordConfirm}>Change password</button>
      <p class="small">There is no email on file, so nobody can reset a lost password. Keep it somewhere safe.</p></form></Section>{/if}
    <Section title="Leave"><button type="button" class="btn wide" disabled={app.accountBusy} onclick={leave}>Sign out</button><button type="button" class="btn wide" disabled={app.accountBusy || app.offlineMode} onclick={() => { typed = ''; app.accountError = null; erasing = true; }}>Delete account</button></Section>
  </div></div>
</Page>
{#if erasing}<Sheet title="Delete your account?" onclose={() => erasing = false} busy={app.accountBusy}>
  <p>Workouts, routines, weigh-ins, everything. It cannot be undone, and nobody can bring it back.</p><p>Want to keep your history? <a href="#/you/data">Make a backup first</a>.</p>
  <Field label={`Type ${app.accountDisplayName} to confirm`}><input autocapitalize="none" autocomplete="off" spellcheck="false" bind:value={typed} /></Field><Notice text={app.accountError} />
  {#snippet footer()}<button type="button" class="btn" disabled={app.accountBusy} onclick={() => erasing = false}>Keep it</button><button type="button" class="btn solid" disabled={app.accountBusy || typed.trim().toLowerCase() !== app.accountDisplayName.toLowerCase()} onclick={() => void app.handleDeleteAccount()}>{app.accountBusy ? 'Deleting…' : 'Delete forever'}</button>{/snippet}</Sheet>{/if}
