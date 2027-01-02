<script lang="ts">
  import { onMount } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { clock, dateShort } from '$lib/app/fmt';
  import { sheets } from '$lib/app/sheets.svelte';
  import { phones, removePhone } from '$lib/coach/data';
  import { hasPhone, phone, type Access, type PhoneStatus } from '$lib/coach/phone';
  import { coaching } from '$lib/coach/store.svelte';
  import { confirm } from '$lib/ui/ask.svelte';
  import { nav } from '$lib/app/nav.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import { explain, Task } from '$lib/ui/task.svelte';
  /** Steps, sleep and workouts from Android, one permission at a time, and which phones send to this account. */
  const app = useApp(), task = new Task(), here = hasPhone();
  let status = $state.raw<PhoneStatus | null>(null), list = $state.raw<{ id: string; name: string; created_at: string; last_seen_at: string | null }[] | null>(null), problem = $state('');
  const KINDS: [Access, string, string][] = [
    ['steps', 'Steps', 'Also when the app is closed.'], ['motion', 'Walks and runs', 'Noticed by themselves, and counted as training for your legs.'], ['more', 'Sleep, pulse and distance', 'From a watch or another health app, through Health Connect.'],
    ['usage', 'Sleep from phone use', 'Without a watch: works out your nights from when the screen was off. It never sees what you do.'], ['workouts', 'Save workouts to Health Connect', 'So other health apps know you trained.'], ['background', 'Work in the background', 'Keeps counting while the app is closed.']
  ];
  const read = async () => {
    if (here) status = await phone.status().catch(() => null);
    try { list = await phones() as typeof list; problem = ''; } catch (cause) { problem = explain(cause); }
  };
  onMount(() => { void read(); const back = () => { if (!document.hidden) void read(); }; document.addEventListener('visibilitychange', back); return () => document.removeEventListener('visibilitychange', back); });
  const connect = (ask?: Access[]) => task.run(async () => { status = await coaching.connectPhone(ask) ?? status; await read(); });
  const stop = async () => { if (await confirm({ title: 'Stop using this phone?', body: 'Counting stops. What your account already has stays.', yes: 'Stop', no: 'Keep it' })) await task.run(async () => { await coaching.disconnectPhone(); await read(); }, 'Stopped'); };
  const drop = async (row: { id: string; name: string }) => { if (await confirm({ title: `Remove ${row.name}?`, body: 'It stops sending until it is connected again. What it sent stays.', yes: 'Remove', no: 'Keep it' })) await task.run(async () => { await removePhone(row.id); await read(); }, 'Removed'); };
  const facts = $derived(coaching.ready ? coaching.coach?.facts : null), day = $derived(facts?.days.find((d) => d.day === app.REAL_TODAY_STR)), goal = $derived(coaching.coach?.stepGoal ?? 8000);
  const some = $derived(!!status && (status.counting || status.usage || status.more || status.steps));
  const ago = (at: number) => at ? new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'not yet';
</script>
<Page title="Phone data" parent="you">
  <Notice text={task.error} />
  <div class="cols half"><div class="stack loose">
    {#if !here}<section class="card"><h2>Your phone can do this for you</h2><p>The Android app counts steps, notices walks and runs, and works out how you slept. It needs no other app.</p><a class="btn" href="https://github.com/Kono-o/lift-tracker/releases/latest" target="_blank" rel="noreferrer">Get the Android app</a><p class="small">Without it, type steps and sleep in by hand.</p></section>
    {:else if !status}<p role="status">Asking your phone…</p>
    {:else}
      {#if status.refused}<Notice text="This phone was removed from another device. Connect it again to use it." retry={() => void connect()} />{/if}
      {#if !some}<section class="card"><h2>Let your phone fill this in</h2><p>Steps and sleep make readiness and advice much better. You decide about each kind, and can take it back at any time.</p><button type="button" class="btn solid big wide" disabled={task.busy || !coaching.ready} onclick={() => connect()}>{task.busy ? 'Waiting for Android…' : 'Connect this phone'}</button></section>{/if}
      <Section title="What this phone may do"><ul class="list">{#each KINDS as [key, title, about]}<li class="item"><span class="grow"><span class="b">{title}</span><span class="small">{about}</span></span>{#if status[key]}<span class="tag solid">On</span>{:else}<button type="button" class="btn" disabled={task.busy || !coaching.ready} aria-label={`Allow ${title}`} onclick={() => connect([key])}>Allow</button>{/if}</li>{/each}</ul>
        {#if !status.health}<p class="small">Health Connect is not on this phone. Steps then come from its own sensor{status.sensor ? '.' : ', which it does not have either.'}</p>{/if}
        <button type="button" class="btn wide" onclick={() => phone.settings().catch(() => { task.error = 'Open Android Settings, then Health Connect, then App permissions.'; })}>Android permissions</button></Section>
      {#if some}<Section title="Status"><ul class="list"><Item title="Last sent" value={ago(status.sentAt)} /><Item title="Last checked" value={ago(status.ranAt)} />{#if status.alarm}<Item title="Next alarm" sub="Used to plan your bedtime" value={clock(status.alarm)} />{/if}</ul><button type="button" class="btn wide" disabled={task.busy} onclick={stop}>Stop using this phone</button></Section>{/if}
    {/if}
  </div><div class="stack loose">
    <Section title="Today"><Meter label="Steps" value={day?.steps ?? 0} max={goal} text={day?.steps == null ? 'no reading yet' : `${day.steps.toLocaleString()} of ${goal.toLocaleString()}`} /><div class="grid2"><button type="button" class="btn" onclick={() => sheets.open({ kind: 'activity', day: app.REAL_TODAY_STR, numbers: true })}>Type it in</button><button type="button" class="btn" onclick={() => nav.go('progress/habits')}>See history</button></div></Section>
    <Section title="Phones on this account"><Notice text={problem} retry={() => void read()} />{#if list}<ul class="list">{#each list as row (row.id)}<li class="item"><span class="grow"><span class="b">{row.name}</span><span class="small">{row.last_seen_at ? `Last seen ${dateShort(row.last_seen_at.slice(0, 10))}` : `Added ${dateShort(row.created_at.slice(0, 10))}`}</span></span><button type="button" class="link small" disabled={task.busy} onclick={() => drop(row)}>Remove</button></li>{:else}<li class="item">No phone sends to this account.</li>{/each}</ul>{:else if !problem}<p role="status">Loading…</p>{/if}</Section>
  </div></div>
</Page>
