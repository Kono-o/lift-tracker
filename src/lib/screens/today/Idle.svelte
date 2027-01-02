<script lang="ts">
  import { tick, untrack } from 'svelte';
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
  import Athlete from '$lib/ui/Athlete.svelte';
  import Bar from '$lib/ui/Bar.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import { canShine, type Box } from '$lib/ui/alive';
  import { person, within } from '$lib/ui/Glow.svelte';
  import Poster from '$lib/ui/Poster.svelte';
  import { ringOf } from '$lib/ui/ring';
  import { kit } from '$lib/training/kit.svelte';
  import { asked, ringLifts } from './planned';
  import Item from '$lib/ui/Item.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import Stand from '$lib/ui/Stand.svelte';
  import { foot, useStage } from '$lib/app/stage.svelte';
  import { calm } from '$lib/ui/heat';
  import { ignite } from '$lib/ui/ignite';
  import { estimateSeconds } from '$lib/workout/detail';
  import LiftList from './LiftList.svelte';
  import WorkoutFace from './WorkoutFace.svelte';
  /** Today before training. The deck opens on what is planned; swipe it for any other workout, and the button starts whichever is in front. */
  let { ready: score = null, settled = true }: { /** How rested someone is today. */ ready?: { score: number; title: string } | null; /** Everything that stands on this page is known. */ settled?: boolean } = $props();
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
  let options = $state(false), deck = $state<HTMLElement>(), tabs = $state<HTMLElement>(), at = $state(0);
  const front = $derived(cards[Math.min(at, cards.length - 1)]);
  /** Everything under the deck follows once the finger has let go and the card stands still. Working it out in the middle of a swipe makes the swipe stutter, and moves the page under it. */
  let still = $state(0);
  $effect(() => { const n = at; if (n === untrack(() => still)) return; const wait = setTimeout(() => still = n, 160); return () => clearTimeout(wait); });
  const resting = $derived(cards[Math.min(still, cards.length - 1)]);
  const day = $derived(resting.t ? coach?.routine?.days.find((d) => d.id === resting.t!.id) ?? null : null), brief = $derived(coach && day ? coach.brief(app.REAL_TODAY_STR, day) : null);
  /** What burns behind the card in front: the ring of its sets, or somebody at work. It stays where it is while the cards slide over it, and turns into the next one. */
  const lit = canShine(), rings = $derived(cards.map((card, n) => card.t ? ringLifts(card.t.exercises, asked(n === still ? brief : null), kit.place, app.units) : []));
  let held = $state(-1), nodes = $state<Record<string, HTMLElement | undefined>>({});
  const place = (key: string) => (field: HTMLElement): Box | null => { const node = nodes[key], at = within(node)(field), card = node?.closest('article'); return at && card ? [at[0] - card.getBoundingClientRect().left + field.getBoundingClientRect().left, at[1], at[2], at[3]] : null; };
  const figure = $derived.by(() => { void nodes[front.key]; return front.t ? ringOf(rings[at] ?? [], place(front.key), held) : person(front.rest ? 'run' : 'lift', place(front.key), [.8, .5]); });
  const stage = useStage(() => usable.length || template ? { heat: front.rest ? 'jade' : front.t ? 'ember' : 'silver', tall: true, figure } : null);
  const planned = $derived(still === 0 && !!template);
  const advice = $derived(planned && (brief?.title || step?.why) ? { title: brief?.title || step!.title, lines: brief?.lines ?? [step!.why] } : null);
  /** The card someone chose stays in front when the list around it changes, as it does when the server answers. */
  let chosen = '';
  function selectCard(n: number) { if (n === at) return; at = n; held = -1; chosen = n ? cards[n].key : ''; }
  $effect(() => { const n = chosen ? cards.findIndex((card) => card.key === chosen) : -1; if (n > 0 && n !== untrack(() => at)) void tick().then(() => show(n)); });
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
    const picked = front.t; // Changing the day can immediately reorder the cards.
    app.setDaySwap(picked.id); app.startWorkout(picked);
  }
  /** Which of its muscles are still tired. */
  function ready(t: Template): string {
    const plan = coach?.routine?.days.find((d) => d.id === t.id);
    if (!coach || !plan) return many(t.exercises.length, 'exercise');
    const tired = targetsOf(plan).filter((id) => (coach.freshness.find((f) => f.muscle === id)?.fresh ?? 100) < coaching.athlete.tuning.ready_from).slice(0, 2);
    return tired.length ? `Still recovering: ${muscles(tired).toLowerCase()}` : 'Recovered and ready';
  }
  const trains = (t: Template) => { const plan = coach?.routine?.days.find((d) => d.id === t.id); const all = plan ? muscles(targetsOf(plan).slice(0, 3)) : ''; return all.charAt(0) + all.slice(1).toLowerCase(); };
  const minutes = (t: Template, n: number) => n === still && brief ? brief.minutes : Math.round(t.exercises.reduce((sum, ex) => sum + estimateSeconds(ex), 0) / 60);
</script>
{#if usable.length || template}<Stand host={stage.host}>{@render deckview()}</Stand>{/if}
{#snippet deckview()}<div class="deck" bind:this={deck} onscroll={scrolled} role="group" aria-label="Choose a workout">
  {#each cards as card, i (card.key)}
    <article aria-label={card.name} inert={i !== at}>
      {#if card.t}<WorkoutFace name={card.name} exercises={card.t.exercises} lifts={rings[i]} minutes={minutes(card.t, i)} {lit} bind:chosen={() => i === at ? held : -1, (n) => { if (i === at) held = n; }} bind:node={nodes[card.key]} notes={[trains(card.t) || (settled ? '' : '\u00a0'), ready(card.t)]} more={[...(score ? [{ value: score.score, label: 'readiness', href: to('progress', 'recovery'), say: `Readiness ${score.score} of 100. ${score.title}` }] : []), ...(brief?.start != null && i === still ? [{ value: clock(brief.start), label: 'start' }] : [])]} />
      {:else}<Poster name={card.rest ? step?.step === 'rest' ? step.title : 'Rest day' : 'Empty workout'} notes={[card.rest ? nextDay ? `Next: ${nice(days.plan(nextDay))}, ${nearBy(nextDay, app.REAL_TODAY_STR)}` : 'Nothing is scheduled' : 'Add exercises as you go']}><div class="who" bind:this={nodes[card.key]}>{#if !lit}<Athlete who={card.rest ? 'run' : 'lift'} />{/if}</div></Poster>{/if}
    </article>
  {/each}
</div>{/snippet}
{#if usable.length || template}
  <div class="next">
    {#if cards.length > 1}<div class="switch"><button type="button" class="round desk-only" aria-label="Previous workout" onclick={() => show((at + cards.length - 1) % cards.length)}><Glyph name="chevronLeft" size={20} /></button>
      <div class="edges"><div class="words" bind:this={tabs} role="group" aria-label="Workouts">{#each cards as card, i (card.key)}<button type="button" aria-pressed={i === at} onclick={() => show(i)}>{card.name}</button>{/each}</div></div>
      <button type="button" class="round desk-only" aria-label="Next workout" onclick={() => show((at + 1) % cards.length)}><Glyph name="chevronRight" size={20} /></button></div>{/if}
    <div class="start"><Bar left={{ icon: 'list', label: 'Options for today', onclick: () => options = true }} right={{ icon: 'plus', label: 'Add', onclick: () => foot.adding = true }} disabled={!front.rest && (app.starterBusy || app.finishSyncPending || app.skipSyncPending)} onclick={front.rest ? () => show(1) : start} label={front.rest ? 'Train today anyway' : app.starterBusy ? 'Starting…' : front.t ? 'Start workout' : 'Start an empty workout'} /></div>
  </div>
  {#if settled}{#if resting.rest && step && step.step !== 'start'}<div class="say"><p>{step.why}</p>{#each step.points as line}<p class="small">{line}</p>{/each}{#if !nextDay}<p class="small"><a href={to('plan', 'routines')}>Set up the schedule</a></p>{/if}</div>{/if}
  {#if advice}<div class="say"><h3>{advice.title}</h3>{#each advice.lines as line}<p class="small">{line}</p>{/each}</div>{/if}
  {#if resting.t}<LiftList exercises={resting.t.exercises} {brief} />{/if}{/if}
  {#if options}<Sheet title="Today" onclose={() => options = false}><ul class="list">
    {#if planned}<Item icon="forward" title="Skip today" sub="Marked as skipped. You can undo it" disabled={app.skipSyncPending} onclick={() => { options = false; void skip(); }} />{/if}
    {#if swapped}<Item icon="undo" title="Restore plan" sub="Back to what was scheduled" onclick={() => { options = false; void app.setDaySwap(null); }} />{/if}
    <Item icon="back" title="Add a workout I already did" onclick={() => { options = false; sheets.open({ kind: 'add_log', date: app.REAL_TODAY_STR, plan: null }); }} />
    {#if coach && app.schemaVersion >= 20261231}<Item icon="calendar" title="Add a session" sub="A second workout, a run, a match" onclick={() => { options = false; sheets.open({ kind: 'plan', date: app.REAL_TODAY_STR, planned: null }); }} />{/if}
    {#if front.t}<Item icon="edit" title={`Edit ${front.name}`} href={to('plan', 'workout', front.t.id)} />{/if}</ul></Sheet>{/if}
{:else}
  <Empty heat="ember" tall title={app.activeRoutineId ? 'This routine has no exercises yet' : 'No routine yet'} text="Build your own, let the coach write one, or just start and add exercises as you go." />
  <div class="act"><Bar label={app.activeRoutineId ? 'Add exercises' : 'Create a routine'} onclick={() => nav.go(app.activeRoutineId && !app.activeRoutineIsReadonly ? `plan/routine/${app.activeRoutineId}` : 'plan/new')} right={{ icon: 'plus', label: 'Add', onclick: () => foot.adding = true }} /></div>
  <div class="stack tight else"><button type="button" class="btn big wide" disabled={app.starterBusy} onclick={() => app.startFree()}>{app.starterBusy ? 'Starting…' : 'Start an empty workout'}</button>
    <button type="button" class="btn big wide" onclick={() => sheets.open({ kind: 'add_log', date: app.REAL_TODAY_STR, plan: null })}>Add a workout I already did</button></div>
{/if}
<style>
  .deck { flex: 1; display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; overscroll-behavior-x: contain; } .deck::-webkit-scrollbar { display: none; }
  .deck article { position: relative; isolation: isolate; flex: 0 0 100%; display: flex; min-width: 0; overflow-x: clip; scroll-snap-align: start; scroll-snap-stop: always; } .who { position: absolute; z-index: -1; inset: 0 10px 22px; }
  .switch { display: flex; align-items: center; } .words { position: relative; padding-inline: 30px; }
  /* The ends of the line fade into the page. */
  .edges { position: relative; flex: 1; min-width: 0; } .edges::before, .edges::after { content: ''; position: absolute; z-index: 1; inset: 0 auto 0 0; width: 34px; background: linear-gradient(90deg, #000, transparent); pointer-events: none; } .edges::after { inset: 0 0 0 auto; transform: scaleX(-1); }
  .say { display: flex; flex-direction: column; gap: 2px; padding: 4px var(--side) 6px; }
  .act { display: contents; } .else { padding: 46px var(--side) 0; }
  @media (min-width: 900px) { .act { display: block; max-width: 480px; } .else { max-width: 480px; padding: 0; } .next { padding-bottom: 10px; } .who { inset: 14px 0; } }
</style>
