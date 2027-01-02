<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { clip, WEEKDAYS, weekOrder } from '$lib/app/fmt';
  import { Later } from '$lib/app/later.svelte';
  import { NUDGES, type NudgeChoices, type NudgeKind } from '$lib/coach/athlete';
  import { coaching } from '$lib/coach/store.svelte';
  import { exactAlarmAccess, MAX_REMINDERS, notificationsAvailable, reminderTypes, type Reminder } from '$lib/notifications';
  import Field from '$lib/ui/Field.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Saved from '$lib/ui/Saved.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Switch from '$lib/ui/Switch.svelte';
  /** Every message the phone may show, each with its own switch. */
  const app = useApp(), p = $derived(app.preferences), here = notificationsAvailable();
  const later = new Later<{ nudges: NudgeChoices }>((change) => coaching.setGoals(change)), n = $derived(later.pending.nudges ?? coaching.athlete.nudges), days = $derived(weekOrder(p.week_starts_on));
  const tune = new Later<{ per_day: number }>((change) => coaching.setTuning(change));
  // Also asks Android whether exact alarms are allowed.
  $effect(() => { app.settingsOpen = true; return () => { app.settingsOpen = false; }; });
  const NAMES: Record<Reminder['kind'], string> = { train: 'Training', weigh: 'Weigh-in', walk: 'Walk', review: 'Training review', stretch: 'Stretching' };
  const set = (change: Partial<NudgeChoices>) => later.set({ nudges: { ...n, ...change } });
  const GROUPS: [string, NudgeKind[]][] = [['Training', ['session', 'late', 'missed', 'streak', 'comeback', 'block', 'target', 'review']], ['Body and sleep', ['check_in', 'bedtime', 'weigh', 'metric']], ['Movement', ['steps', 'move']]];
</script>
<Page title="Notifications" parent="you">
  {#if !here}<Notice info text="Notifications come from the Android app. What you choose here applies there." />{/if}
  {#if app.notificationPermissionHint}<Notice text={app.notificationPermissionHint} />{/if}
  <div class="cols half"><div class="stack loose">
    <Section title="During a workout">
      <Switch label="Rest is over" help="Also with the screen off." on={p.rest_notifications} disabled={!here} onchange={(v) => void app.toggleNotificationPreference('rest_notifications', v)} />
      <Switch label="Workout in the notification bar" help="Log sets and see the timer without opening the app." on={p.live_workout_notification} disabled={!here} onchange={(v) => void app.toggleNotificationPreference('live_workout_notification', v)} />
      {#if here && app.preciseAlarms === false}<div class="card"><p>Android may delay timers. Allow exact alarms to get them on time.</p><button type="button" class="btn" onclick={() => void exactAlarmAccess(true)}>Allow exact alarms</button></div>{/if}</Section>
    <Section title="At fixed times">
      <Switch label="Reminder to train" on={p.workout_reminders} disabled={!here} onchange={(v) => void app.toggleNotificationPreference('workout_reminders', v)} />
      {#if p.workout_reminders}<Field label="Time"><input type="time" value={p.reminder_time} onchange={(e) => { if (e.currentTarget.value) app.setPreference('reminder_time', e.currentTarget.value); }} /></Field>
        <div class="join" role="group" aria-label="Days to remind">{#each days as d}<button type="button" class="btn" aria-pressed={p.reminder_days.includes(d)} aria-label={WEEKDAYS[d]} onclick={() => app.toggleReminderDay(d)}>{clip(WEEKDAYS[d])}</button>{/each}</div>{/if}
        {#each app.extraReminders as slot, i}<section class="card" aria-label={`Reminder ${i + 1}`}><div class="grid2"><select aria-label="What for" value={slot.kind} onchange={(e) => void app.changeReminder(i, { ...slot, kind: e.currentTarget.value as Reminder['kind'] })}>{#each Object.keys(reminderTypes) as kind}<option value={kind}>{NAMES[kind as Reminder['kind']]}</option>{/each}</select><input type="time" aria-label="Time" value={slot.time} onchange={(e) => { if (e.currentTarget.value) void app.changeReminder(i, { ...slot, time: e.currentTarget.value }); }} /></div>
          <div class="join" role="group" aria-label="Days">{#each days as d}<button type="button" class="btn" aria-pressed={slot.days.includes(d)} aria-label={WEEKDAYS[d]} onclick={() => app.changeReminderDay(i, slot, d)}>{clip(WEEKDAYS[d])}</button>{/each}</div>
          <button type="button" class="link small" onclick={() => void app.changeReminder(i, null)}>Remove</button></section>{/each}
        {#if app.extraReminders.length < MAX_REMINDERS}<button type="button" class="btn wide" onclick={() => void app.changeReminder(app.extraReminders.length, { kind: 'weigh', time: '08:00', days: [1] })}>Add another reminder</button>{/if}</Section>
  </div><div class="stack loose">{#if coaching.ready}
    <Section title="When the coach has something to say"><Saved of={later} />
      <Switch label="Messages from the coach" on={n.on} onchange={(on) => set({ on })} />
      {#if n.on}<div class="grid2"><Field label="From"><input type="time" value={n.from} onchange={(e) => { if (e.currentTarget.value) set({ from: e.currentTarget.value }); }} /></Field><Field label="Until"><input type="time" value={n.to} onchange={(e) => { if (e.currentTarget.value) set({ to: e.currentTarget.value }); }} /></Field></div>
        <Num label="Tips a day at most" value={tune.pending.per_day ?? coaching.athlete.tuning.per_day} max={5} whole onchange={(v) => tune.set({ per_day: v ?? 1 })} /><p class="small">Training days, late starts and bedtime come on top when switched on.</p><p class="error" hidden={!tune.error}>{tune.error}</p>{/if}</Section>
    {#if n.on}{#each GROUPS as [title, kinds]}<Section {title}>{#each kinds as kind}<Switch label={NUDGES[kind]} on={n.kinds[kind]} onchange={(v) => set({ kinds: { ...n.kinds, [kind]: v } })} />{/each}</Section>{/each}{/if}
  {/if}</div></div>
</Page>
