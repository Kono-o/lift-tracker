<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { clock, dated, dateShort, many, round, span } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { sheets } from '$lib/app/sheets.svelte';
  import { chart, type ChartName } from '$lib/coach/charts';
  import { FAMILY_OF } from '$lib/ui/heat';
  import Chart from '$lib/ui/Chart.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Console from '$lib/ui/Console.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Coached from '../shared/Coached.svelte';
  /** How steadily someone trains: the discipline score and what moves it, usual days and times, and steps. */
  const app = useApp(), today = $derived(app.REAL_TODAY_STR);
</script>
<Page title="Habits" parent="progress">
  <Coached heat="iris">{#snippet children(coach)}{@const d = coach.discipline}{@const h = coach.habits}{@const day = coach.facts.days.find((row) => row.day === today)}
    <div data-heat="iris" class="cols half"><div class="stack loose">
      {#if d?.score != null}<Console heat="iris" value={Math.round(d.score)} share={d.score / 100} title={d.level ?? ''} text={d.change ? `${d.change > 0 ? 'Up' : 'Down'} ${Math.abs(round(d.change))} in four weeks.` : ''} parts={d.parts.filter((p) => p.weight).map((p) => ({ label: p.label, value: p.score == null ? '–' : Math.round(p.score), share: p.score == null ? null : p.score / 100 }))} />{/if}
      {#if d}<Section title="Discipline" href={to('you', 'coach', 'discipline')} more="Rules">
        {#if d.score == null}<p>Your score starts after {many(d.needs, 'more planned session')}.</p>{/if}
        {#if d.next}<p class="b">{d.next.text}{d.next.points ? ` (+${round(d.next.points)})` : ''}</p>{/if}
        {#if d.score == null}{#each d.parts.filter((p) => p.weight) as p (p.key)}<Meter label={p.label} value={p.score ?? 0} max={100} text={p.score == null ? 'nothing yet' : `${Math.round(p.score)}`} />{/each}{/if}
        <dl class="tiles"><div><dt>Streak</dt><dd>{many(d.streak, 'session')}</dd><span class="small">best {d.best_streak}</span></div><div><dt>Done</dt><dd>{d.sessions.done} of {d.sessions.planned}</dd></div><div><dt>On time</dt><dd>{d.sessions.on_time}</dd>{#if d.sessions.average_late}<span class="small">late ones by {Math.round(d.sessions.average_late)} min</span>{/if}</div><div><dt>Missed</dt><dd>{d.sessions.missed}</dd>{#if d.sessions.moved || d.sessions.excused}<span class="small">{[d.sessions.moved ? `${d.sessions.moved} made up` : '', d.sessions.excused ? `${d.sessions.excused} excused` : ''].filter(Boolean).join(', ')}</span>{/if}</div></dl>
        {#if d.costs.length}<h3>What cost points</h3><ul class="list">{#each d.costs as c}<Item title={c.what} sub={`${dateShort(c.date)}, ${dated(c.why)}`} value={`−${round(Math.abs(c.points))}`} />{/each}</ul>{/if}
        {@render draw('discipline')}{@render draw('punctuality')}</Section>
      {:else}<Section title="Discipline"><p>The score is switched off.</p><a class="btn" style="align-self:flex-start" href={to('you', 'coach', 'discipline')}>Switch it on</a></Section>{/if}
    </div><div class="stack loose">
      <Section title="Training">{#if h.sessions}
        <dl class="tiles"><div><dt>A week</dt><dd>{round(h.per_week)}</dd><span class="small">workouts</span></div><div><dt>Weeks in a row</dt><dd>{h.week_streak}</dd><span class="small">best {h.best_week_streak}</span></div><div><dt>Usual start</dt><dd>{clock(h.usual_start) || '–'}</dd>{#if h.start_spread != null}<span class="small">± {span(h.start_spread)}</span>{/if}</div><div><dt>Usual length</dt><dd>{span(h.usual_minutes)}</dd></div><div><dt>Longest gap</dt><dd>{many(h.longest_gap, 'day')}</dd></div>{#if h.density != null}<div><dt>Sets an hour</dt><dd>{round(h.density)}</dd></div>{/if}</dl>
        <h3>Days</h3>{#each h.weekdays as w (w.day)}<Meter label={w.name} value={w.sessions} max={Math.max(1, ...h.weekdays.map((x) => x.sessions))} text={`${w.sessions}${w.kept != null ? `, kept ${Math.round(w.kept)}%` : ''}`} />{/each}
        {@render draw('times')}{@render draw('adherence')}{@render draw('calendar')}
      {:else}<p class="small">Shows up after your first workout.</p>{/if}</Section>
      <Section title="Steps">{#snippet action()}<button type="button" class="link small" onclick={() => sheets.open({ kind: 'activity', day: today, numbers: true })}>Add</button>{/snippet}
        <Meter label="Today" value={day?.steps ?? 0} max={coach.stepGoal} text={`${(day?.steps ?? 0).toLocaleString()} of ${coach.stepGoal.toLocaleString()}`} />{#if coach.facts.days.length}{@render draw('steps')}{@render draw('active')}{:else}<a class="btn" style="align-self:flex-start" href="#/you/phone">Count steps with your phone</a>{/if}</Section>
    </div></div>
    {#snippet draw(name: ChartName)}{@const c = chart(coach, name, {})}{#if c}<Chart family={FAMILY_OF[name]} chart={c} />{/if}{/snippet}
  {/snippet}</Coached>
</Page>
