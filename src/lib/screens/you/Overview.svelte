<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, many } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { GOALS, LEVELS, pausedOn } from '$lib/coach/athlete';
  import { coaching } from '$lib/coach/store.svelte';
  import { isFinished } from '$lib/training/analytics';
  import { kit } from '$lib/training/kit.svelte';
  import { training } from '$lib/training/store.svelte';
  import Avatar from '$lib/ui/Avatar.svelte';
  import DotNum from '$lib/ui/DotNum.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import SignOut from '../SignOut.svelte';
  import SyncSheet from '../SyncSheet.svelte';
  import { SECTIONS } from './sections';
  /** Who is training, what the plan is built around, and the way into every setting. */
  const app = useApp(), a = $derived(coaching.athlete), pause = $derived(pausedOn(a, app.REAL_TODAY_STR)), waiting = $derived(app.waitingFinishes.length + app.changes.length);
  const logs = $derived(training.logs.filter((log) => isFinished(log)));
  /** The last ten weeks, drawn as the skyline behind the name. */
  const weeks = $derived.by(() => { const counts = Array.from({ length: 10 }, () => 0), now = Date.parse(app.REAL_TODAY_STR); for (const log of logs) { const ago = Math.floor((now - Date.parse(log.workout_date)) / 6048e5); if (ago >= 0 && ago < 10) counts[9 - ago]++; } const top = Math.max(1, ...counts); return counts.map((n) => .25 + n / top * .7); });
  const targets = $derived([a.targets.length ? many(a.targets.length, 'lift') : '', a.weight_target ? 'body weight' : '', a.event?.name].filter(Boolean).join(', '));
  let sync = $state(false), leaving = $state(false);
</script>
<Page title="You">
  {#snippet actions()}<a class="btn icon box" href="#/you/settings" aria-label="Settings"><Glyph name="gear" size={20} /></a>{/snippet}
  <div class="top">
    <section class="field me" aria-label="Profile"><Glow family="iris" peaks={weeks} warm={logs.length ? 1 : .35} name={app.accountDisplayName} />
      <Avatar id={app.currentUser?.id ?? ''} seed={app.avatarSeed} size={72} />
      <div class="name"><h2>{app.accountDisplayName}</h2>{#if app.accountMemberSince}<p>Training here since {app.accountMemberSince}</p>{/if}</div>
      <dl><div><dd><DotNum text={logs.length} size={30} /></dd><dt>{logs.length === 1 ? 'workout' : 'workouts'}</dt></div>{#if a.days_per_week}<div><dd><DotNum text={a.days_per_week} size={30} /></dd><dt>days a week</dt></div>{/if}</dl>
      <button type="button" class="btn edit" onclick={() => nav.go('you/account')}>Edit</button></section>
    <Section title="What the plan is built around"><ul class="list">
      <Item icon="target" title="Goals" sub={coaching.ready ? `${GOALS[a.goal]}${a.level ? `, ${LEVELS[a.level].toLowerCase()}` : ''}` : 'What you train for'} href="#/you/goals" />
      <Item icon="trophy" title="Targets" sub={targets || 'A lift, a body weight, an event'} href={to('progress', 'targets')} />
      <Item icon="body" title="Body details" sub="Height, age, everyday activity" href="#/you/body" />
      <Item icon="pin" title="Gyms" sub={kit.place?.name ?? (kit.places.length ? 'Somewhere else' : 'Plates, dumbbells, machines')} href="#/you/gyms" />
      <Item icon="spark" title="Coach" sub="How it plans, and how much it says" href="#/you/coach" />
      <Item icon="pause" title="Breaks" sub={pause ? `On a break until ${dateShort(pause.to)}` : 'Holidays, illness, injuries'} href="#/you/pauses" />
    </ul></Section></div>
  <Notice text={app.accountError} />
  <Section title="Settings" href="#/you/settings" more="Open all"><ul class="list even">
    {#each SECTIONS as [key, name, icon, about]}<Item {icon} title={name} sub={about} href={to('you', key)} />{/each}
    <Item icon="sync" title="Sync" sub={app.offlineMode ? 'You are offline' : waiting ? `${many(waiting, 'entry', 'entries')} waiting` : 'Everything is saved'} onclick={() => sync = true} />
    <Item icon="out" title="Sign out" sub={app.accountDisplayName} onclick={() => leaving = true} /></ul></Section>
</Page>
{#if sync}<SyncSheet onclose={() => sync = false} />{/if}
{#if leaving}<SignOut onclose={() => leaving = false} />{/if}
<style>
  .top { display: flex; flex-direction: column; gap: 34px; margin-bottom: 20px; }
  .me { min-height: 400px; display: flex; flex-direction: column; padding: 24px; margin-inline: -12px; border-radius: 38px; } .name { margin-top: auto; } h2 { font-size: clamp(2.2rem, 11vw, 3.1rem); font-weight: 480; letter-spacing: -.045em; line-height: 1; overflow-wrap: anywhere; } .name p { margin-top: 8px; }
  dl { display: flex; gap: 34px; margin-top: 24px; } dd { margin-bottom: 8px; } .edit { position: absolute; top: 24px; right: 24px; background: rgb(0 0 0 / .45); backdrop-filter: blur(14px); }
  @media (min-width: 900px) { .top { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 64px; margin-bottom: 44px; align-items: stretch; } .me { margin: 0; padding: 32px; min-height: 460px; } .even { columns: 2; column-gap: 64px; } .even > :global(li) { break-inside: avoid; border-top: var(--line); } }
</style>
