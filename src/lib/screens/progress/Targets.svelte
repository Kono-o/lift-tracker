<script lang="ts">
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, nice, round } from '$lib/app/fmt';
  import type { LiftTarget } from '$lib/coach/athlete';
  import { coaching } from '$lib/coach/store.svelte';
  import type { Variation } from '$lib/training/library';
  import { formatBodyMass, formatLoad, fromDisplayLoad, fromDisplayMass, massUnit, toDisplayLoad, toDisplayMass } from '$lib/units';
  import Empty from '$lib/ui/Empty.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import Coached from '../shared/Coached.svelte';
  import Picker from '../shared/Picker.svelte';
  /** Weights to lift, a body weight to reach and a day to be ready for, each with an honest forecast. */
  const app = useApp(), task = new Task(), today = $derived(app.REAL_TODAY_STR), mass = $derived(app.preferences.body_units);
  let open = $state<{ kind: 'lift'; at: number; row: LiftTarget | null } | { kind: 'weight'; kg: number | null; by: string } | { kind: 'event'; name: string; date: string } | null>(null);
  const choose = (choice: Exercise | Variation) => { if (open?.kind !== 'lift') return; const key = 'key' in choice ? choice.key : choice.catalog_key ?? null, now = coaching.coach?.maxOf(key ?? choice.name) ?? 0; open.row = { name: nice(choice.name), catalog_key: key, kg: now ? Math.ceil(now * 1.05 / 2.5) * 2.5 : 60, reps: 1, by: null }; };
  const put = async (work: Parameters<typeof coaching.setGoals>[0], done: string) => { if (await task.run(() => coaching.setGoals(work), done)) open = null; };
  const saveLift = (erase = false) => { if (open?.kind !== 'lift' || !open.row) return; const list = [...coaching.athlete.targets]; if (erase) list.splice(open.at, 1); else if (open.at < 0) list.push($state.snapshot(open.row)); else list[open.at] = $state.snapshot(open.row); return put({ targets: list }, erase ? 'Deleted' : 'Target saved'); };
  const start = (o: NonNullable<typeof open>) => { task.error = ''; open = o; };
</script>
<Page title="Targets" parent="progress"><Coached heat="cobalt">{#snippet children(coach)}{@const a = coach.facts.athlete}
  <div data-heat="cobalt" class="cols"><Section title="Strength">
    {#each coach.targets as t, i}{@const need = t.target.kg * (1 + (t.target.reps > 1 ? t.target.reps / 30 : 0))}{@const f = t.result}<section class="goal"><div class="row between top"><div class="grow"><h3 class="big">{nice(t.name)}</h3><p>{formatLoad(t.target.kg, app.units)}{t.target.reps > 1 ? ` × ${t.target.reps}` : ''}{t.target.by ? ` by ${dateShort(t.target.by)}` : ''}</p></div><button type="button" class="link small" onclick={() => start({ kind: 'lift', at: i, row: { ...t.target } })}>Edit</button></div>
      {#if f}<Meter label="Now" value={f.now} max={f.target?.value ?? need} text={`${formatLoad(round(f.now), app.units)} of ${formatLoad(round(f.target?.value ?? need), app.units)}`} />
        <p class="b">{f.target && f.now >= f.target.value ? 'Reached. Time for the next one.' : f.target?.date ? `At this pace around ${dateShort(f.target.date)}${f.target.on_time === false ? ', later than you want' : f.target.on_time ? ', in time' : ''}.` : 'Not moving toward it right now.'}</p>
        <p class="small">{f.per_week > 0 ? '+' : ''}{formatLoad(round(f.per_week, 2), app.units)} a week.{#if f.in.length}{@const next = f.in[f.in.length - 1]}{' '}In {next.weeks} weeks likely {formatLoad(round(next.likely), app.units)}, between {formatLoad(round(next.low), app.units)} and {formatLoad(round(next.high), app.units)}.{/if}</p>
      {:else}<p class="small">A forecast starts after a few sessions of this lift.</p>{/if}</section>
    {:else}<Empty heat="cobalt" title="No strength target" text="Pick a lift and a weight. You will see when you are likely to get there." />{/each}
    {#if a.targets.length < 20}<button type="button" class="btn" style="align-self:flex-start" onclick={() => start({ kind: 'lift', at: -1, row: null })}>Add a lift</button>{/if}
  </Section><div class="stack loose">
    <Section title="Body weight">{#if a.weight_target}<section class="goal"><p class="big">{formatBodyMass(a.weight_target.kg, mass)}</p>{#if a.weight_target.by}<p class="small">by {dateShort(a.weight_target.by)}</p>{/if}{#if coach.facts.weights.length}{@const now = coach.facts.weights[coach.facts.weights.length - 1].value}<p class="small">{formatBodyMass(Math.abs(now - a.weight_target.kg), mass)} to {now > a.weight_target.kg ? 'lose' : 'gain'}{coach.body.weight ? `, ${coach.body.weight > 0 ? '+' : '−'}${formatBodyMass(Math.abs(coach.body.weight), mass)} a week now` : ''}.</p>{/if}</section>{/if}
      <button type="button" class="btn" style="align-self:flex-start" onclick={() => start({ kind: 'weight', kg: a.weight_target?.kg ?? null, by: a.weight_target?.by ?? '' })}>{a.weight_target ? 'Edit' : 'Set a weight'}</button></Section>
    <Section title="Event" about="A meet, race or trip to be in shape for. Training blocks can peak for it.">{#if a.event}<section class="goal"><p class="big">{a.event.name}</p><p class="small">{dateShort(a.event.date)}</p></section>{/if}<button type="button" class="btn" style="align-self:flex-start" onclick={() => start({ kind: 'event', name: a.event?.name ?? '', date: a.event?.date ?? '' })}>{a.event ? 'Edit' : 'Add an event'}</button></Section>
  </div></div>
{/snippet}</Coached></Page>
{#if open?.kind === 'lift'}<Sheet title={open.row ? open.row.name : 'Which lift?'} onclose={() => open = null} busy={task.busy} tall={!open.row}>
  <Notice text={task.error} />
  {#if !open.row}<Picker exclude={[]} onpick={choose} />
  {:else}<Num label="Weight" value={toDisplayLoad(open.row.kg, app.units)} unit={app.units} min={1} max={toDisplayLoad(600, app.units)} step={app.units === 'lb' ? 5 : 2.5} onchange={(n) => { if (n && open?.kind === 'lift') open.row!.kg = fromDisplayLoad(n, app.units); }} /><Num label="Reps" value={open.row.reps} min={1} max={50} whole onchange={(n) => { if (n && open?.kind === 'lift') open.row!.reps = n; }} />
    <Field label="By" help="Optional"><input type="date" min={today} value={open.row.by ?? ''} onchange={(e) => { if (open?.kind === 'lift') open.row!.by = e.currentTarget.value || null; }} /></Field>{/if}
  {#snippet footer()}{#if open?.kind === 'lift' && open.at >= 0}<button type="button" class="btn" disabled={task.busy} onclick={() => saveLift(true)}>Delete</button>{:else}<button type="button" class="btn" onclick={() => open = null}>Cancel</button>{/if}<button type="button" class="btn solid" disabled={task.busy || open?.kind !== 'lift' || !open.row} onclick={() => saveLift()}>Save</button>{/snippet}</Sheet>
{:else if open?.kind === 'weight'}<Sheet title="Body weight goal" onclose={() => open = null} busy={task.busy}>
  <Notice text={task.error} /><Num label="Weight" value={open.kg == null ? null : round(toDisplayMass(open.kg, mass))} unit={massUnit(mass)} empty min={round(toDisplayMass(20, mass))} max={round(toDisplayMass(400, mass))} step={.5} onchange={(n) => { if (open?.kind === 'weight') open.kg = n == null ? null : fromDisplayMass(n, mass); }} />
  <Field label="By" help="Optional"><input type="date" min={today} bind:value={open.by} /></Field>
  {#snippet footer()}{#if coaching.athlete.weight_target}<button type="button" class="btn" disabled={task.busy} onclick={() => put({ weight_target: null }, 'Removed')}>Remove</button>{:else}<button type="button" class="btn" onclick={() => open = null}>Cancel</button>{/if}<button type="button" class="btn solid" disabled={task.busy || open?.kind !== 'weight' || open.kg == null} onclick={() => { if (open?.kind === 'weight' && open.kg != null) void put({ weight_target: { kg: open.kg, by: open.by || null } }, 'Goal saved'); }}>Save</button>{/snippet}</Sheet>
{:else if open?.kind === 'event'}<Sheet title="Event" onclose={() => open = null} busy={task.busy}>
  <Notice text={task.error} /><Field label="Name"><input maxlength="60" bind:value={open.name} /></Field><Field label="Day"><input type="date" min={today} bind:value={open.date} /></Field>
  {#snippet footer()}{#if coaching.athlete.event}<button type="button" class="btn" disabled={task.busy} onclick={() => put({ event: null }, 'Removed')}>Remove</button>{:else}<button type="button" class="btn" onclick={() => open = null}>Cancel</button>{/if}<button type="button" class="btn solid" disabled={task.busy || open?.kind !== 'event' || !open.name.trim() || !open.date} onclick={() => { if (open?.kind === 'event') void put({ event: { name: open.name.trim(), date: open.date } }, 'Event saved'); }}>Save</button>{/snippet}</Sheet>{/if}
<style>.goal { display: flex; flex-direction: column; gap: 12px; padding: 4px 0 24px; } .goal + .goal { border-top: var(--line); padding-top: 24px; }</style>
