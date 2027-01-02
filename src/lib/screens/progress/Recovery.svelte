<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { clock, many, percent, round, span } from '$lib/app/fmt';
  import { sheets } from '$lib/app/sheets.svelte';
  import { chart, type ChartName } from '$lib/coach/charts';
  import { FAMILY_OF } from '$lib/ui/heat';
  import { muscleName } from '$lib/training/library';
  import Chart from '$lib/ui/Chart.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Hero from '$lib/ui/Hero.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Coached from '../shared/Coached.svelte';
  /** How ready someone is today and why, how they sleep, and what the app has learned about them. */
  const app = useApp(), today = $derived(app.REAL_TODAY_STR);
  const PART = { load: 'Training load', muscles: 'Muscles', sleep: 'Sleep', feeling: 'How you feel', heart: 'Resting pulse', variability: 'Heart rate variability', health: 'Health' };
  const KIND = { typed: 'typed in', measured: 'measured', guess: 'guessed from your phone' };
</script>
<Page title="Recovery" parent="progress">
  {#snippet actions()}<button type="button" class="btn" onclick={() => sheets.open({ kind: 'check_in', day: today })}>Check in</button>{/snippet}
  <Coached heat="jade">{#snippet children(coach)}
    {@const r = coach.readiness}{@const s = coach.sleep}{@const load = coach.load.at(-1)}{@const drivers = coach.drivers}{@const lost = coach.dropOff}{@const speed = coach.learnedSpeed}{@const effort = coach.effortError}{@const reserve = coach.usualReserve}
    <div data-heat="jade" class="cols half"><div class="stack loose">
      <Hero heat="jade" value={Math.round(r.score)} title={r.title} text={r.advice} peaks={r.parts.map((p) => .2 + p.score / 130)} warm={.25 + r.score / 130} name="recovery" />
      <Section title="Why">
        {#if !r.certain}<p class="small">Based on little data. A check-in makes it surer.</p>{/if}
        {#if r.expect && Math.abs(r.expect.change) >= .005}<p class="small b">Expect about {percent(r.expect.change, true)} strength. {r.expect.why}</p>{/if}
        {#each r.parts as part (part.key)}<div><Meter label={PART[part.key]} value={part.score} max={100} text={`${Math.round(part.score)}`} /><p class="small">{part.why}</p></div>{/each}
        {#if r.avoid.length}<p class="small">Not ready yet: {r.avoid.map(muscleName).join(', ')}.</p>{/if}
        {#each coach.fatigue as line}<p class="small">{line}</p>{/each}
      </Section>
      <Section title="Training load" about="The last week next to the four before it.">
        {#if load?.ratio != null}<p class="b">{load.unusual != null && load.unusual > 2 ? 'Far more than you are used to' : load.unusual != null && load.unusual > 1 ? 'More than usual' : load.ratio < .8 ? 'Less than usual' : 'About what you are used to'} ({round(load.ratio, 2)}×)</p>{#if load.monotony != null && load.monotony > 2}<p class="small">Your days are much alike. An easier day in between helps more than an easier week.</p>{/if}{:else}<p class="small">Needs three weeks of training.</p>{/if}
        {@render draw('load')}</Section>
      <Section title="Mornings">{@render draw('readiness')}</Section>
    </div><div class="stack loose">
      <Section title="Sleep">{#snippet action()}<button type="button" class="link small" onclick={() => sheets.open({ kind: 'activity', day: today, numbers: true })}>Add a night</button>{/snippet}
        {#if s.nights}<dl class="tiles"><div><dt>Last night</dt><dd>{s.last ? span(s.last.minutes) : '–'}</dd>{#if s.last}<span class="small">{KIND[s.last.kind]}</span>{/if}</div><div><dt>Average</dt><dd>{span(s.average)}</dd><span class="small">you want {span(s.need)}</span></div><div><dt>Owed</dt><dd>{span(s.debt)}</dd></div>{#if s.regular != null}<div><dt>Regularity</dt><dd>{Math.round(s.regular)}</dd><span class="small">100 is every night alike</span></div>{/if}{#if s.bedtime != null}<div><dt>Usually</dt><dd>{clock(s.bedtime)}</dd><span class="small">to {clock(s.wake)}</span></div>{/if}{#if s.late_screen != null}<div><dt>Late screen</dt><dd>{span(s.late_screen)}</dd></div>{/if}</dl>
          {#if s.tonight}<p><span class="b">Tonight: in bed by {clock(s.tonight.bed)}.</span> {s.tonight.why}</p>{/if}
          {@render draw('sleep')}{@render draw('bedtimes', (n) => clock(n))}
        {:else}<p>Add how you slept in the check-in, or let your phone work it out.</p><a class="btn" style="align-self:flex-start" href="#/you/phone">Connect phone</a>{/if}</Section>
      <Section title="What goes with your strong days" about="Found in your own log. Together does not mean one causes the other.">
        {#if drivers.length}<ul class="list">{#each drivers as d (d.key)}<Item title={d.better[0].toUpperCase() + d.better.slice(1)} sub={`${many(d.n, 'day')}${d.sure ? '' : ', not sure yet'}`} value={percent(d.effect, true)} />{/each}</ul>{:else}<p class="small">Nothing clear yet. Check in on training days and this fills up.</p>{/if}</Section>
      <Section title="Learned about you"><ul class="list">
        <Item title="Recovery speed" sub={speed.n ? `From ${many(speed.n, 'sore muscle')} you named` : 'Name sore muscles in check-ins to teach it'} value={`${round(coach.speed, 2)}×`} />
        <Item title="Judging effort" sub={effort ? `You usually have ${Math.abs(round(effort.off))} ${Math.abs(effort.off) === 1 ? 'rep' : 'reps'} ${effort.off > 0 ? 'more' : 'fewer'} left than you think` : 'Say how many reps were left, then take a set to the limit now and then'} value={effort ? `${effort.off > 0 ? '+' : ''}${round(effort.off)}` : '–'} />
        <Item title="Usually left in reserve" value={reserve ? `${round(reserve)} reps` : '–'} />
        <Item title="Lost from set to set" sub={lost.enough ? `Resting past ${span(lost.enough / 60)} changed little` : ''} value={lost.n ? percent(lost.per_set) : '–'} />
      </ul></Section>
    </div></div>
    {#snippet draw(name: ChartName, say?: (n: number) => string)}{@const c = chart(coach, name, {})}{#if c}<Chart family={FAMILY_OF[name]} chart={c} title={name === 'bedtimes'} {say} />{/if}{/snippet}
  {/snippet}</Coached>
</Page>
