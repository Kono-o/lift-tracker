<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { many } from '$lib/app/fmt';
  import Avatar from '$lib/ui/Avatar.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** Who signs out, and whether anything here has not reached the account yet. */
  let { onclose }: { onclose: () => void } = $props();
  const app = useApp(), task = new Task();
  const unsent = $derived(app.waitingFinishes.length + app.changes.length), live = $derived(app.workoutState === 'active');
  const risky = $derived(unsent > 0 || live);
  const out = () => task.run(async () => { await app.handleSignOut(); onclose(); });
  const sync = () => task.run(() => app.refresh());
</script>
<Sheet title="Sign out?" {onclose} busy={task.busy} small>
  <div class="row"><Avatar id={app.currentUser?.id ?? ''} seed={app.avatarSeed} size={48} /><div class="grow"><p class="b">{app.accountDisplayName}</p><p class="small">Your training stays in your account.</p></div></div>
  <Notice text={task.error} />
  {#if live}<p>A workout is running. Finish it first, or its sets may be lost.</p>{/if}
  {#if unsent}<p>{many(unsent, 'change')} {unsent === 1 ? 'is' : 'are'} only on this device so far. Sync before you sign out to keep {unsent === 1 ? 'it' : 'them'}.</p>{/if}
  <div class="stack tight">
    {#if unsent && !app.offlineMode}<button type="button" class="btn big wide solid" disabled={task.busy || app.isSyncing} onclick={sync}>{task.busy || app.isSyncing ? 'Syncing…' : 'Sync first'}</button>{/if}
    <button type="button" class="btn big wide" class:solid={!risky} class:danger={risky} disabled={task.busy} onclick={out}>{risky ? 'Sign out anyway' : task.busy ? 'Signing out…' : 'Sign out'}</button>
    <button type="button" class="btn big wide" disabled={task.busy} onclick={onclose}>Stay signed in</button>
  </div>
</Sheet>
