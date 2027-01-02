<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, many } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { foot } from '$lib/app/stage.svelte';
  import { GOALS, LEVELS, pausedOn } from '$lib/coach/athlete';
  import { coaching } from '$lib/coach/store.svelte';
  import { isFinished, weekStreaks } from '$lib/training/analytics';
  import { kit } from '$lib/training/kit.svelte';
  import { training } from '$lib/training/store.svelte';
  import Cells from '$lib/ui/Cells.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import SignOut from '../SignOut.svelte';
  import SyncSheet from '../SyncSheet.svelte';
  import Profile from './Profile.svelte';
  import { SECTIONS } from './sections';
  /** Who is training, what the plan is built around, and the way into every setting. */
  const app = useApp(), a = $derived(coaching.athlete), pause = $derived(pausedOn(a, app.REAL_TODAY_STR)), waiting = $derived(app.waitingFinishes.length + app.changes.length);
  const logs = $derived(training.logs.filter((log) => isFinished(log)));
  const targets = $derived([a.targets.length ? many(a.targets.length, 'lift') : '', a.weight_target ? 'body weight' : '', a.event?.name].filter(Boolean).join(', '));
  const streak = $derived(coaching.ready && coaching.coach ? weekStreaks(logs, app.REAL_TODAY_STR, coaching.coach.facts.weekStart, coaching.coach.facts.weeklyGoal).current : 0);
  let sync = $state(false), leaving = $state(false);
</script>
<Page title="You">
  {#snippet actions()}<button type="button" class="round phone-only" aria-label="Find anything" onclick={() => foot.finding = true}><Glyph name="find" size={21} /></button><a class="round" href="#/you/settings" aria-label="Settings"><Glyph name="gear" size={22} /></a>{/snippet}
  <Profile id={app.currentUser?.id ?? ''} seed={app.avatarSeed} name={app.accountDisplayName ?? 'You'} since={app.accountMemberSince ? `Training here since ${app.accountMemberSince}` : ''} stats={[{ value: logs.length, label: logs.length === 1 ? 'workout' : 'workouts' }, { value: streak, label: streak === 1 ? 'week in a row' : 'weeks in a row' }, ...(a.days_per_week ? [{ value: a.days_per_week, label: 'days a week' }] : [])]} />
  <div class="top">
    <Section title="What the plan is built around" bare><Cells label="What the plan is built around" items={[
      { icon: 'target', title: 'Goals', sub: coaching.ready ? `${GOALS[a.goal]}${a.level ? `, ${LEVELS[a.level].toLowerCase()}` : ''}` : 'What you train for', href: '#/you/goals' },
      { icon: 'trophy', title: 'Targets', sub: targets || 'A lift, a body weight, an event', href: to('progress', 'targets') },
      { icon: 'body', title: 'Body details', sub: 'Height, age, everyday activity', href: '#/you/body' },
      { icon: 'pin', title: 'Gyms', sub: kit.place?.name ?? (kit.places.length ? 'Somewhere else' : 'Plates, dumbbells, machines'), href: '#/you/gyms' },
      { icon: 'spark', title: 'Coach', sub: 'How it plans, and how much it says', href: '#/you/coach' },
      { icon: 'pause', title: 'Breaks', sub: pause ? `On a break until ${dateShort(pause.to)}` : 'Holidays, illness, injuries', href: '#/you/pauses' }
    ]} /></Section>
  <Section title="Settings" href="#/you/settings" more="Open all"><ul class="list">
    {#each SECTIONS as [key, name, icon, about]}<Item {icon} title={name} sub={about} href={to('you', key)} />{/each}
    <Item icon="sync" title="Sync" sub={app.offlineMode ? 'You are offline' : waiting ? `${many(waiting, 'entry', 'entries')} waiting` : 'Everything is saved'} onclick={() => sync = true} />
    <Item icon="out" title="Sign out" sub={app.accountDisplayName} onclick={() => leaving = true} /></ul></Section></div>
  <Notice text={app.accountError} />
</Page>
{#if sync}<SyncSheet onclose={() => sync = false} />{/if}
{#if leaving}<SignOut onclose={() => leaving = false} />{/if}
<style>.top { display: flex; flex-direction: column; gap: 8px; } @media (min-width: 900px) { .top { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; align-items: start; } }</style>
