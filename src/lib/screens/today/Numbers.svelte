<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { near, nice, round } from '$lib/app/fmt';
  import { sheets } from '$lib/app/sheets.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import { addDays, toDateStr } from '$lib/dates';
  import Item from '$lib/ui/Item.svelte';
  import Tile from '$lib/ui/Tile.svelte';
  import { formatBodyMass } from '$lib/units';
  import Section from '$lib/ui/Section.svelte';
  /** Weight, steps, sleep and everything else someone keeps track of, for one day. Each tile draws its own story; a tap changes it. */
  let { day }: { day: string } = $props();
  const app = useApp(), today = $derived(app.REAL_TODAY_STR);
  const weighed = $derived(app.bodyReadings.filter((r) => toDateStr(new Date(r.measured_at)) <= day).sort((a, b) => b.measured_at.localeCompare(a.measured_at)));
  const now = $derived(weighed[0]), same = $derived(!!now && toDateStr(new Date(now.measured_at)) === day);
  const facts = $derived(coaching.ready ? coaching.coach?.facts : null), row = $derived(facts?.days.find((d) => d.day === day)), night = $derived(coaching.ready ? coaching.coach?.nights.find((n) => n.day === day) : null);
  const checked = $derived(facts?.checkIns.find((c) => c.day === day));
  const parts = $derived(now ? formatBodyMass(now.weight_kg, app.preferences.body_units).match(/^([\d.,]+)\s*(.*)$/) : null);
  /** The last weigh-ins from the lowest to the highest of them. */
  const line = $derived.by(() => { const list = weighed.slice(0, 24).reverse().map((r) => r.weight_kg), low = Math.min(...list), high = Math.max(...list); return list.length < 3 ? [] : list.map((kg) => .08 + (kg - low) / (high - low || 1) * .84); });
  const steps = $derived(row?.steps ?? 0), goal = $derived(facts ? coaching.coach!.stepGoal : 10000), walked = $derived(Math.min(1, steps / (goal || 1)));
  const nights = $derived(Array.from({ length: 7 }, (_, i) => coaching.ready ? coaching.coach?.nights.find((n) => n.day === addDays(day, i - 6))?.minutes ?? 0 : 0));
</script>
<Section title="Numbers" bare>
  <div class="tiles4">
    <Tile title="Weight" about="Body" heat="iris" value={parts?.[1]} unit={parts?.[2]} say="Weigh in" foot={now ? near(toDateStr(new Date(now.measured_at)), today) : 'By scale or by hand'} disabled={day !== today && !same} onclick={() => sheets.open({ kind: 'weigh', editing: same && day !== today ? now : null, manual: day !== today })} art={line.length ? { kind: 'line', values: line } : null} />
    {#if facts}
      <Tile title="Sleep" about={night?.kind === 'guess' ? 'A guess' : 'Last night'} heat="jade" value={night ? `${Math.floor(night.minutes / 60)}:${String(Math.round(night.minutes % 60)).padStart(2, '0')}` : ''} say="Add sleep" foot={nights.some(Boolean) ? 'Last 7 nights' : ''} onclick={() => sheets.open({ kind: night?.kind === 'measured' ? 'activity' : 'check_in', day })} art={nights.some(Boolean) ? { kind: 'bars', values: nights.map((m) => m ? m / 600 : null) } : null} />
      <Tile title="Steps" about="Today" heat="ember" value={row?.steps?.toLocaleString('en-US') ?? ''} say="Add steps" foot={`Goal ${goal.toLocaleString()}`} onclick={() => sheets.open({ kind: 'activity', day, numbers: true })} art={steps ? { kind: 'stairs', share: walked } : null} />
      <Tile title="Check-in" about="Energy" heat="orchid" value={checked?.energy ?? ''} unit={checked?.energy != null ? 'of 5' : ''} say={checked ? 'Done' : 'How are you?'} foot={checked?.energy != null ? 'Energy today' : 'Sleep, energy, soreness'} onclick={() => sheets.open({ kind: 'check_in', day })} art={checked?.energy != null ? { kind: 'swell', share: (checked.energy - .5) / 5 } : null} />{/if}
  </div>
  {#if app.trackedStats.length}<ul class="list">{#each app.trackedStats as stat (stat.id)}{@const value = app.statLogs[stat.id]?.[day]}<Item title={nice(stat.name)} sub={stat.has_target && stat.target_value != null ? `Goal ${stat.target_value} ${stat.unit.toLowerCase()}` : ''} value={value != null ? `${round(value, 2).toLocaleString()} ${stat.unit.toLowerCase()}` : 'Add'} onclick={() => sheets.open({ kind: 'metric', stat, day })} />{/each}</ul>{/if}
</Section>
<style>.tiles4 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; } ul { padding: 0 var(--side); }</style>
