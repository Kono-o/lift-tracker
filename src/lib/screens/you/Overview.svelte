<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, many } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { GOALS, LEVELS, pausedOn } from '$lib/coach/athlete';
  import { coaching } from '$lib/coach/store.svelte';
  import { hasPhone } from '$lib/coach/phone';
  import { notificationsAvailable } from '$lib/notifications';
  import { isFinished } from '$lib/training/analytics';
  import { kit } from '$lib/training/kit.svelte';
  import { training } from '$lib/training/store.svelte';
  import { APP_VERSION } from '$lib/version';
  import { confirm } from '$lib/ui/ask.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Contour from '$lib/ui/Contour.svelte';
  import GeneratedAvatar from '$lib/ui/Avatar.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import SyncSheet from '../SyncSheet.svelte';
  /** Everything about the person and their app, in groups. */
  const app = useApp(), a = $derived(coaching.athlete), pause = $derived(pausedOn(a, app.REAL_TODAY_STR)), waiting = $derived(app.waitingFinishes.length + app.changes.length);
  const done = $derived(training.logs.filter((log) => isFinished(log)).length), on = $derived([app.preferences.rest_notifications && 'rest timer', (app.preferences.workout_reminders || app.extraReminders.length > 0) && 'reminders', a.nudges.on && 'coach'].filter(Boolean).join(', '));
  let sync = $state(false);
  const leave = async () => { if (await confirm({ title: 'Sign out?', body: waiting ? `${many(waiting, 'entry', 'entries')} on this device ${waiting === 1 ? 'has' : 'have'} not been sent. Sync first, or sign in here again to send ${waiting === 1 ? 'it' : 'them'}.` : 'Everything is saved to your account.', yes: 'Sign out', no: 'Stay' })) await app.handleSignOut(); };
</script>
<Page title="You">
  {#snippet actions()}<a class="btn" href="#/you/settings"><Glyph name="filters" size={16} />Settings</a>{/snippet}
  <a class="identity" href="#/you/account"><span class="seal"><Contour seed={app.accountDisplayName} /></span><GeneratedAvatar id={app.currentUser?.id ?? ''} seed={app.avatarSeed} size={48} /><span class="grow"><span class="big">{app.accountDisplayName}</span><br /><span class="small">{[app.accountMemberSince ? `Since ${app.accountMemberSince}` : '', done ? many(done, 'workout') : ''].filter(Boolean).join(' · ')}</span></span></a>
  <Notice text={app.accountError} />
  <div class="cols half groups"><div class="stack loose">
    <Section title="Training"><ul class="list">
      <Item icon="target" title="Goals" sub={coaching.ready ? `${GOALS[a.goal]}${a.level ? `, ${LEVELS[a.level].toLowerCase()}` : ''}${a.days_per_week ? `, ${many(a.days_per_week, 'day')} a week` : ''}` : 'What you train for'} href="#/you/goals" />
      <Item icon="scale" title="Body details" href="#/you/body" />
      <Item icon="bar" title="Gyms" sub={kit.place?.name ?? (kit.places.length ? 'Somewhere else' : '')} href="#/you/gyms" />
      <Item icon="today" title="Targets" sub={a.targets.length || a.weight_target || a.event ? [a.targets.length ? many(a.targets.length, 'lift') : '', a.weight_target ? 'body weight' : '', a.event?.name].filter(Boolean).join(', ') : ''} href={to('progress', 'targets')} />
      <Item icon="pulse" title="Coach" href="#/you/coach" />
      <Item icon="pause" title="Breaks" sub={pause ? `On a break until ${dateShort(pause.to)}` : ''} href="#/you/pauses" />
    </ul></Section>
    <Section title="Devices & alerts"><ul class="list">
      <Item icon="bell" title="Notifications" sub={notificationsAvailable() ? on ? `On: ${on}` : 'All off' : 'In the Android app'} href="#/you/notifications" />
      <Item icon="phone" title="Phone data" sub={hasPhone() ? 'Steps, sleep and workouts' : 'Android · Steps and sleep'} href="#/you/phone" />
    </ul></Section>
  </div><div class="stack loose">
    <Section title="Data & sharing"><ul class="list">
      <Item icon="you" title="Public profile" href="#/you/sharing" />
      <Item icon="code" title="API keys" href="#/you/api" />
      <Item icon="arrowDown" title="Import, export and backup" href="#/you/data" />
      <Item icon="sync" title="Sync" sub={app.offlineMode ? 'Offline' : waiting ? `${many(waiting, 'entry', 'entries')} waiting` : 'Up to date'} onclick={() => sync = true} />
    </ul></Section>
    <Section title="Account"><ul class="list">
      <Item icon="lock" title="Username and password" href="#/you/account" />
      <Item icon="bar" title="About" sub={`Version ${APP_VERSION}`} href="#/you/about" />
    </ul><button type="button" class="btn wide" disabled={app.accountBusy} onclick={leave}>{app.accountBusy ? 'Signing out…' : 'Sign out'}</button></Section>
  </div></div>
</Page>
{#if sync}<SyncSheet onclose={() => sync = false} />{/if}

<style>
  .seal { position:absolute; inset:0; z-index:-1; opacity:.68; mask-image:linear-gradient(90deg,transparent,#000 62%); }
  .identity { position:relative; isolation:isolate; overflow:hidden; background:linear-gradient(118deg,#0b0e12 25%,#0e1f33); border-radius:18px; display:flex; align-items:center; gap:14px; padding:27px 18px; text-decoration:none; overflow-wrap:anywhere; }
  .identity .grow { text-shadow:0 1px 5px black; }
  .identity::after { content:''; width:8px; height:8px; border:solid var(--soft); border-width:1.5px 1.5px 0 0; transform:rotate(45deg); margin-right:6px; }
  .groups :global(.list) { background:none; border-radius:0; }
  .groups :global(.item) { padding:9px 2px; min-height:47px; }
  .groups :global(.symbol) { color:var(--soft); }
  .groups :global(.item:hover .symbol) { color:var(--h5); }
  .groups :global(.item .b) { font-weight:480; }
</style>
