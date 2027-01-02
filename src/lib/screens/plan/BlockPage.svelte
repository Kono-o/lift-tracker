<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, near, nearBy, nice, round } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { blockEnd, MODELS, modelFor, PHASES, weekAt, type Adjustment, type Block, type Model } from '$lib/coach/block';
  import { chart } from '$lib/coach/charts';
  import { coaching } from '$lib/coach/store.svelte';
  import { addDays } from '$lib/dates';
  import { confirm } from '$lib/ui/ask.svelte';
  import Chart from '$lib/ui/Chart.svelte';
  import DotNum from '$lib/ui/DotNum.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import { heat as colour } from '$lib/ui/heat';
  import Field from '$lib/ui/Field.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Options from '$lib/ui/Options.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import { formatLoad } from '$lib/units';
  /** Weeks that build on each other. Look at the whole plan first, bend it when life gets in the way. */
  const app = useApp(), task = new Task(), today = $derived(app.REAL_TODAY_STR), coach = $derived(coaching.ready ? coaching.coach : null), running = $derived(coaching.block), week = $derived(running ? weekAt(running, today) : null), over = $derived(!!running && today > blockEnd(running));
  /** How hard each kind of week is, as warmth. */
  const HEAT: Record<string, number> = { base: .42, build: .55, peak: .72, deload: .24, taper: .36, hold: .46 };
  let making = $state(false), weeks = $state(8), starts = $state(''), model = $state<Model | null>(null), event = $state(''), day = $state('');
  const monday = $derived.by(() => { const at = new Date(`${today}T12:00`).getDay(), first = app.preferences.week_starts_on ?? 0; return addDays(today, (first - at + 7) % 7); });
  const draft = $derived(coach && making ? coaching.draftBlock({ weeks, starts_on: starts || monday, ...(model ? { model } : {}), ...(event.trim() && day ? { event: { name: event.trim(), date: day } } : {}) }) : null);
  const suits = $derived(coach ? modelFor(coaching.athlete.goal, coach.level, weeks, !!day) : null);
  const shown = $derived<Block | null>(making ? draft : running), preview = $derived(coach && shown ? coach.preview(making ? shown.starts_on : today, 14, shown) : []);
  const aims = (w: Block['weeks'][number]) => w.main.map((a) => `${a.sets === 1 ? '' : `${Math.round(a.sets * 100)}% sets, `}${a.reps ? `${a.reps} reps` : 'your reps'}, ${a.rir} left`).filter((v, i, all) => all.indexOf(v) === i).join(' / ');
  async function bend(change: Adjustment, title: string, body: string) { if (await confirm({ title, body, yes: 'Do it', no: 'Cancel' })) await task.run(() => coaching.changeBlock(change), 'Block changed'); }
  async function end(status: 'done' | 'stopped') { if (status === 'done' || await confirm({ title: 'Stop this block?', body: 'Your routine goes on with its own loads and reps.', yes: 'Stop it', no: 'Keep going' })) await task.run(() => coaching.changeBlock(status), status === 'done' ? 'Block finished' : 'Block stopped'); }
  async function start() {
    if (!draft || (running && !over && !(await confirm({ title: 'Replace the running block?', body: `${running.name} stops today.`, yes: 'Replace it', no: 'Cancel' })))) return;
    if (await task.run(() => coaching.startBlock(draft!), 'Block started')) making = false;
  }
</script>
<Page title="Training block" parent="plan">
  {#if !coach}<Empty heat="iris" title="The coach is not reachable" text="It needs the server once."><button type="button" class="btn" onclick={() => coaching.sync(true)}>Try again</button></Empty>
  {:else if !coach.routine}<Empty heat="iris" title="A block needs a routine" text="It changes sets, reps and loads of your active routine from week to week."><a class="btn solid" href={to('plan', 'routines')}>Choose a routine</a></Empty>
  {:else}<Notice text={task.error} />
    {#if making}
      <Section title="New block" about={`Built on ${nice(coach.routine.name)}.`}><Num label="Weeks" whole min={2} max={24} value={weeks} onchange={(n) => weeks = n ?? 8} /><Field label="Starts on"><input type="date" min={today} value={starts || monday} onchange={(e) => starts = e.currentTarget.value} /></Field>
        <Options label="Style" options={[[null, 'Best for my goal', suits ? `${MODELS[suits].name}: ${MODELS[suits].about}` : ''], ...Object.entries(MODELS).map(([key, m]) => [key as Model, m.name, m.about] as const)]} value={model} onpick={(v) => model = v} />
        <details><summary class="link">Peak for a date</summary><div class="grid2" style="padding-top:8px"><Field label="What"><input maxlength="60" placeholder="Meet, test day" bind:value={event} /></Field><Field label="When"><input type="date" min={today} bind:value={day} /></Field></div></details></Section>
    {:else if !running || over}
      <Empty heat="iris" title={over ? `${running!.name} is finished` : 'No block running'} text={over ? 'Well done. Start the next one, or go on with your routine as it is.' : 'A block plans several weeks: volume builds up, loads climb, and an easy week lets it sink in.'}><button type="button" class="btn solid big" onclick={() => making = true}>Plan a block</button>{#if over}<button type="button" class="btn" disabled={task.busy} onclick={() => end('done')}>Close it</button>{/if}</Empty>
    {:else}
      <section class="field now-block"><Glow family="iris" peaks={running.weeks.slice(0, 12).map((w) => HEAT[w.phase] ?? .6)} warm={week ? .4 + .6 * (HEAT[week.phase] ?? .6) : .3} name={running.name} />{#if week}<DotNum text={`${week.n}/${running.weeks.length}`} size={44} label={`Week ${week.n} of ${running.weeks.length}`} />{/if}<div><h2>{running.name}</h2><p class="small">{dateShort(running.starts_on)} to {dateShort(blockEnd(running))}</p></div><p>{week ? `Week ${week.n} of ${running.weeks.length}, ${PHASES[week.phase].toLowerCase()}. ${week.why}` : `Starts ${nearBy(running.starts_on, today)}.`}</p></section>
      {#if week}<Section title="Bend it"><div class="stack tight"><button type="button" class="btn wide" disabled={task.busy} onclick={() => bend('repeat_week', 'Repeat this week?', 'Everything after it moves back by a week.')}>Repeat this week</button>{#if week.phase === 'deload'}<button type="button" class="btn wide" disabled={task.busy} onclick={() => bend('skip_deload', 'Skip the easy week?', 'The next week starts now. Do this only when you feel fresh.')}>Skip the easy week</button>{:else}<button type="button" class="btn wide" disabled={task.busy} onclick={() => bend('deload_now', 'Take an easy week now?', 'The week you are in becomes an easy one and the rest follows.')}>Easy week now</button>{/if}</div></Section>{/if}{/if}
    {#if shown}<div class="cols"><div class="stack loose"><Section title="Weeks"><ol class="list">{#each shown.weeks as w (w.n)}<li class="item" class:now={!making && w.n === week?.n}><span class="num week-no" style:background={colour(HEAT[w.phase] ?? .5, 'iris', .9)}>{w.n}</span><span class="grow"><span class="b">{PHASES[w.phase]}</span><span class="small">{aims(w)}</span></span><span class="small">{dateShort(addDays(shown.starts_on, (w.n - 1) * 7))}</span></li>{/each}</ol></Section>
        {#if !making}{@const plot = chart(coach, 'plan')}{#if plot}<Chart chart={plot} />{/if}{/if}</div>
      <Section title={making ? 'The first two weeks' : 'Next two weeks'}><ul class="list">{#each preview as p (p.date)}<li><details><summary class="item"><span class="grow"><span class="b">{nice(p.day.name)}</span><span class="small">{near(p.date, today)}, {PHASES[p.week.phase].toLowerCase()}</span></span></summary><ul class="stack tight small" style="padding-bottom:12px">{#each p.targets as t (t.lift.id)}<li class="row between"><span class="grow">{nice(t.lift.name)}</span><span class="num">{t.lift.sets} × {t.lift.timed ? `${t.lift.seconds} s` : `${t.lift.reps}${t.lift.repsMax ? `–${t.lift.repsMax}` : ''}`}{t.lift.kg ? `, ${formatLoad(t.lift.kg, app.units)}` : ''}{t.rir != null ? `, ${round(t.rir)} left` : ''}</span></li>{/each}</ul></details></li>{:else}<li class="item">No training days in this time.</li>{/each}</ul></Section></div>{/if}
    {#if making}<div class="stack tight"><button type="button" class="btn solid big wide" disabled={!draft || task.busy} onclick={start}>{task.busy ? 'Starting…' : 'Start this block'}</button><button type="button" class="btn wide" onclick={() => making = false}>Cancel</button></div>
    {:else if running && !over}<div class="grid2"><button type="button" class="btn" onclick={() => making = true}>Plan another</button><button type="button" class="btn" disabled={task.busy} onclick={() => end('stopped')}>Stop this block</button></div>{/if}
  {/if}
</Page>
<style>
  .now-block { min-height: 260px; display: flex; flex-direction: column; gap: 12px; justify-content: flex-end; padding: 26px 24px; } .now-block > :global(.dots) { margin-bottom: auto; } .now-block h2 { font-size: 2.1rem; font-weight: 480; letter-spacing: -.04em; line-height: 1.05; } .now-block .small { color: #fff; }
  .week-no { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font-weight: 560; } .now .week-no { box-shadow: 0 0 0 2px #000, 0 0 0 4px #fff; }
</style>
