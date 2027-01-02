<script lang="ts">
  import Glyph from '$lib/ui/Glyph.svelte';
  import type { Template } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { useDays } from '$lib/app/days.svelte';
  import { clock, daysFrom, many, muscles, nearBy, nice } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { sheets } from '$lib/app/sheets.svelte';
  import { targetsOf } from '$lib/coach/session';
  import { coaching } from '$lib/coach/store.svelte';
  import { haptic } from '$lib/haptics';
  import { confirm } from '$lib/ui/ask.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import { calm } from '$lib/ui/heat';
  import { ignite } from '$lib/ui/ignite';
  import { estimateSeconds } from '$lib/workout/detail';
  import LiftList from './LiftList.svelte';
  import WorkoutFace from './WorkoutFace.svelte';
  /** Today before training. The deck opens on what is planned; swipe it for any other workout, and the button starts whichever is in front. */
  const app = useApp(), days = useDays();
  const template = $derived(app.shownTemplate && app.shownTemplate.exercises.length ? app.shownTemplate as Template : null), coach = $derived(coaching.ready ? coaching.coach : null);
  const step = $derived(coach?.next ?? null), usable = $derived(app.trainableTemplates);
  const nextDay = $derived(daysFrom(app.REAL_TODAY_STR, 15).slice(1).find((d) => days.plan(d)));
  const swapped = $derived(app.daySwap?.date === app.REAL_TODAY_STR || !!coaching.swapOn(app.REAL_TODAY_STR));
  type Card = { key: string; name: string; t: Template | null; rest?: boolean };
  const cards = $derived<Card[]>([
    template ? { key: template.id, name: nice(template.name), t: template } : { key: 'rest', name: 'Rest', t: null, rest: true },
    ...usable.filter((t) => t.id !== template?.id).map((t) => ({ key: t.id, name: nice(t.name), t })), { key: 'free', name: 'Empty', t: null }
  ]);
  let deck = $state<HTMLElement>(), tabs = $state<HTMLElement>(), at = $state(0);
  const front = $derived(cards[Math.min(at, cards.length - 1)]);
  const day = $derived(front.t ? coach?.routine?.days.find((d) => d.id === front.t!.id) ?? null : null), brief = $derived(coach && day ? coach.brief(app.REAL_TODAY_STR, day) : null);
  const planned = $derived(at === 0 && !!template);
  const advice = $derived(planned && (brief?.title || step?.why) ? { title: brief?.title || step!.title, lines: brief?.lines ?? [step!.why] } : null);
  function selectCard(n: number) {
    if (n !== at) { at = n; haptic('select'); }
  }
  function scrolled() {
    if (!deck) return;
    const n = Math.max(0, Math.min(cards.length - 1, Math.round(deck.scrollLeft / ((deck.children[1] as HTMLElement)?.offsetLeft - (deck.children[0] as HTMLElement).offsetLeft || 1))));
    selectCard(n);
  }
  $effect(() => {
    const el = tabs?.children[at] as HTMLElement | undefined;
    if (el && tabs) tabs.scrollTo({ left: el.offsetLeft - (tabs.clientWidth - el.offsetWidth) / 2, behavior: calm() ? 'instant' : 'smooth' });
  });
  function show(n: number) {
    const el = deck?.children[n] as HTMLElement | undefined;
    if (!el || !deck) return;
    // A quick tap on Start must use the selected workout even during a transition.
    deck.scrollLeft = el.offsetLeft - (deck.children[0] as HTMLElement).offsetLeft;
    selectCard(n);
  }
  async function skip() { if (await confirm({ title: 'Skip this workout?', body: 'It is marked as skipped. You can undo that, or train later.', yes: 'Skip it', no: 'Keep it' })) app.beginSkipRevert(); }
  function start(e: MouseEvent) {
    haptic('heavy'); ignite(e.currentTarget as Element);
    if (!front.t) return void app.startFree();
    if (front.t.id === template?.id) return app.startWorkout();
    const chosen = front.t; // Changing the day can immediately reorder the cards.
    app.setDaySwap(chosen.id); app.startWorkout(chosen);
  }
  /** Which of its muscles are still tired. */
  function ready(t: Template): string {
    const plan = coach?.routine?.days.find((d) => d.id === t.id);
    if (!coach || !plan) return many(t.exercises.length, 'exercise');
    const tired = targetsOf(plan).filter((id) => (coach.freshness.find((f) => f.muscle === id)?.fresh ?? 100) < coaching.athlete.tuning.ready_from).slice(0, 2);
    return tired.length ? `Still recovering: ${muscles(tired).toLowerCase()}` : 'Recovered and ready';
  }
  const minutes = (t: Template, n: number) => n === at && brief ? brief.minutes : Math.round(t.exercises.reduce((sum, ex) => sum + estimateSeconds(ex), 0) / 60);
</script>
{#if usable.length || template}
  <section class="chooser" aria-label="Choose a workout">
    <div class="deck" bind:this={deck} onscroll={scrolled}>
      {#each cards as card, i (card.key)}
        <article aria-label={card.name}>
          {#if card.t}<WorkoutFace name={card.name} exercises={card.t.exercises} minutes={minutes(card.t, i)} live={i === at} note={brief?.start != null && i === at ? `At ${clock(brief.start)}. ${ready(card.t)}` : ready(card.t)} />
          {:else if card.rest}<WorkoutFace name={step?.step === 'rest' ? step.title : 'Rest day'} exercises={[]} minutes={0} live={i === at} family="jade" note={nextDay ? `Next: ${nice(days.plan(nextDay))}, ${nearBy(nextDay, app.REAL_TODAY_STR)}` : 'Nothing is scheduled'} />
          {:else}<WorkoutFace name="Empty workout" exercises={[]} minutes={0} live={i === at} family="silver" note="Add exercises as you go" />{/if}
        </article>
      {/each}
    </div>
    <div class="switcher">
    <button type="button" class="arrow desk-only" data-haptic="off" aria-label="Previous workout" onclick={() => show((at + cards.length - 1) % cards.length)}><Glyph name="chevronLeft" size={20} /></button>
      {#if cards.length > 1}<div class="names" bind:this={tabs} role="group" aria-label="Workouts">{#each cards as card, i (card.key)}<button type="button" data-haptic="off" aria-pressed={i === at} onclick={() => show(i)}>{card.name}</button>{/each}</div>{/if}
    <button type="button" class="arrow desk-only" data-haptic="off" aria-label="Next workout" onclick={() => show((at + 1) % cards.length)}><Glyph name="chevronRight" size={20} /></button>
    </div>
    {#if front.rest}<button type="button" class="btn solid big wide go" onclick={() => show(1)}>Train today anyway</button>
    {:else}<button type="button" class="btn solid big wide go" data-haptic="off" disabled={app.starterBusy || app.finishSyncPending || app.skipSyncPending} onclick={start}>{app.starterBusy ? 'Starting…' : front.t ? 'Start workout' : 'Start an empty workout'}</button>{/if}
  </section>
  {#if front.rest && step && step.step !== 'start'}<div class="say"><p>{step.why}</p>{#each step.points as line}<p class="small">{line}</p>{/each}{#if !nextDay}<p class="small"><a href={to('plan', 'routines')}>Set up the schedule</a></p>{/if}</div>{/if}
  {#if advice}<div class="say"><h3>{advice.title}</h3>{#each advice.lines as line}<p class="small">{line}</p>{/each}</div>{/if}
  {#if front.t}<LiftList exercises={front.t.exercises} {brief} />{/if}
  <div class="row wrap more">
    {#if planned}<button type="button" class="btn" disabled={app.skipSyncPending} onclick={skip}>Skip today</button>{/if}
    {#if swapped}<button type="button" class="btn" onclick={() => app.setDaySwap(null)}>Restore plan</button>{/if}
    <button type="button" class="btn" onclick={() => sheets.open({ kind: 'add_log', date: app.REAL_TODAY_STR, plan: null })}>Add a workout I already did</button>
  </div>
{:else}
  <Empty title={app.activeRoutineId ? 'This routine has no exercises yet' : 'No routine yet'} text="Build your own, let the coach write one, or just start and add exercises as you go.">
    <div class="stack tight" style="width:100%;max-width:360px">
      <button type="button" class="btn solid big wide" onclick={() => nav.go(app.activeRoutineId && !app.activeRoutineIsReadonly ? `plan/routine/${app.activeRoutineId}` : 'plan/new')}>{app.activeRoutineId ? 'Add exercises' : 'Create a routine'}</button>
      <button type="button" class="btn big wide" disabled={app.starterBusy} onclick={() => app.startFree()}>{app.starterBusy ? 'Starting…' : 'Start an empty workout'}</button>
      <button type="button" class="btn big wide" onclick={() => sheets.open({ kind: 'add_log', date: app.REAL_TODAY_STR, plan: null })}>Add a workout I already did</button></div></Empty>
{/if}
<style>
  .chooser { min-width: 0; margin-inline: -12px; }
  .deck { display: flex; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; overscroll-behavior-x: contain; } .deck::-webkit-scrollbar { display: none; }
  .deck article { flex: 0 0 100%; min-width: 0; scroll-snap-align: start; scroll-snap-stop: always; }
  .names { position: relative; display: flex; gap: 22px; padding: 0 24px; overflow-x: auto; scrollbar-width: none; mask: linear-gradient(90deg, transparent, #000 24px calc(100% - 24px), transparent); }
  .names button { flex: none; min-height: 44px; max-width: 80%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 1.07rem; color: var(--faint); transition: color .25s; } .names button[aria-pressed='true'] { color: #fff; font-weight: 560; }
  .switcher { display: flex; align-items: center; margin: 12px 0 14px; } .names { flex: 1; min-width: 0; }
  .arrow { width: 44px; height: 44px; display: grid; place-items: center; color: var(--soft); border-radius: 50%; transition: color .2s, background-color .2s; } .arrow:hover { color: #fff; background: var(--well); }
  .go { min-height: 62px; font-size: 1.16rem; }
  .say { display: flex; flex-direction: column; gap: 5px; }
  .more .btn { font-weight: 500; }
  @media (min-width: 900px) { .chooser { margin-inline: 0; } .names { justify-content: center; } }
</style>
