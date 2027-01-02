<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { clock, nice } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { MUSCLES } from '$lib/catalog/vocab';
  import { chart, CHARTS, type ChartName } from '$lib/coach/charts';
  import { MARKS } from '$lib/coach/marks';
  import { addDays } from '$lib/dates';
  import { identityOf } from '$lib/training/library';
  import { massUnit } from '$lib/units';
  import { FAMILY_OF } from '$lib/ui/heat';
  import Chart from '$lib/ui/Chart.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import ChartCard from './ChartCard.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import Coached from '../shared/Coached.svelte';
  /** All charts there are, by subject, each as a small picture of itself. */
  let { name }: { name: string } = $props();
  const app = useApp();
  const NAMES: Record<ChartName, string> = { strength: 'Strength of a lift', volume: 'Sets, volume and time', muscles: 'Sets per muscle', load: 'Training load', effort: 'Effort', reps: 'Rep ranges', steps: 'Steps', active: 'Active minutes', sleep: 'Sleep', heart: 'Heart', weight: 'Body weight', calendar: 'Year calendar', discipline: 'Discipline', punctuality: 'Punctuality', bedtimes: 'Bedtimes', sleep_debt: 'Sleep debt', readiness: 'Readiness', monotony: 'Monotony', intensity: 'Intensity', adherence: 'Plan kept', times: 'Training times', records: 'Records', dose: 'Sets against gains', phone: 'Screen time', rest: 'Rest between sets', feeling: 'How you feel', sessions: 'Session ratings', mark: 'Daily notes', body: 'Measurements', plan: 'Training block' };
  const GROUPS: [string, ChartName[]][] = [['Strength', ['strength', 'records', 'dose', 'intensity']], ['Training', ['volume', 'muscles', 'reps', 'effort', 'rest', 'load', 'monotony', 'sessions', 'plan']], ['Habits', ['calendar', 'times', 'adherence', 'discipline', 'punctuality']], ['Recovery', ['readiness', 'sleep', 'bedtimes', 'sleep_debt', 'heart', 'feeling', 'mark']], ['Body and movement', ['weight', 'body', 'steps', 'active', 'phone']]];
  const open = $derived(name in CHARTS ? name as ChartName : null);
  let weeks = $state(0), lift = $state(''), muscle = $state(4), mark = $state('');
  const from = $derived(weeks ? addDays(app.REAL_TODAY_STR, 1 - weeks * 7) : undefined);
</script>
<Page title={open ? NAMES[open] : 'All charts'} sub={open ? CHARTS[open] : ''} parent={open ? 'progress/charts' : 'progress'}>
  {#if !open}{@const coach = coaching.ready ? coaching.coach : null}<div class="stack loose">{#each GROUPS as [title, list] (title)}<Section {title} bare><div class="gallery">{#each list as key (key)}<ChartCard {coach} name={key} title={NAMES[key]} about={CHARTS[key]} />{/each}</div></Section>{/each}</div>
  {:else}<Coached heat="silver">{#snippet children(coach)}
    {@const c = chart(coach, open, { from, lift: lift || undefined, muscle, mark: mark || undefined })}
    {#if !['calendar', 'times', 'plan'].includes(open)}<Pick label="Time" hide options={[[0, 'Usual'], [4, '4 wk'], [26, '6 mo'], [52, 'Year'], [520, 'All']]} value={weeks} onpick={(v) => weeks = v} />{/if}
    {#if open === 'strength'}<select aria-label="Lift" bind:value={lift}><option value="">Most trained</option>{#each coach.histories.filter((s) => !s[0]?.timed) as s}{@const last = s[s.length - 1]}<option value={identityOf(last)}>{nice(last.name)}</option>{/each}</select>
    {:else if open === 'dose'}<select aria-label="Muscle" bind:value={muscle}>{#each Object.entries(MUSCLES) as [id, m]}<option value={Number(id)}>{m.name}</option>{/each}</select>
    {:else if open === 'mark'}<select aria-label="Note" bind:value={mark}><option value="">Most noted</option>{#each Object.entries(MARKS) as [key, m]}<option value={key}>{m.label}</option>{/each}</select>{/if}
    {#if c}{#key open}<Chart family={FAMILY_OF[open]} chart={c} height={280} units={open === 'weight' ? massUnit(app.preferences.body_units) === 'lb' ? 'lb' : 'kg' : app.units} title={false} say={open === 'bedtimes' ? clock : undefined} />{/key}{:else}<Empty heat="silver" title="Not enough data yet" text="This chart starts once there is something to draw." />{/if}
  {/snippet}</Coached>{/if}
</Page>
<style>.gallery { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; } @media (min-width: 900px) { .gallery { grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; } }</style>
