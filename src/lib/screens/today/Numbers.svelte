<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { near, nice, round } from '$lib/app/fmt';
  import { sheets } from '$lib/app/sheets.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import { addDays, toDateStr } from '$lib/dates';
  import Item from '$lib/ui/Item.svelte';
  import Ruler from '$lib/ui/Ruler.svelte';
  import Well from '$lib/ui/Well.svelte';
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
  /** The last weigh-ins as a line across the bottom of the tile. */
  const line = $derived.by(() => { const list = weighed.slice(0, 24).reverse().map((r) => r.weight_kg); if (list.length < 3) return ''; const low = Math.min(...list), high = Math.max(...list); return list.map((kg, i) => `${i ? 'L' : 'M'}${(i / (list.length - 1) * 100).toFixed(1)} ${(26 - (kg - low) / (high - low || 1) * 22).toFixed(1)}`).join(''); });
  const steps = $derived(row?.steps ?? 0), goal = $derived(facts ? coaching.coach!.stepGoal : 10000), walked = $derived(Math.min(1, steps / (goal || 1)));
  const nights = $derived(Array.from({ length: 7 }, (_, i) => coaching.ready ? coaching.coach?.nights.find((n) => n.day === addDays(day, i - 6))?.minutes ?? 0 : 0));
</script>
<Section title="Numbers">
  <div class="wells">
    <Well title="Weight" heat="orchid" value={parts?.[1]} unit={parts?.[2]} say="Weigh in" note={now ? near(toDateStr(new Date(now.measured_at)), today) : 'By scale or by hand'} lit={now ? .8 : .3} disabled={day !== today && !same} onclick={() => sheets.open({ kind: 'weigh', editing: same && day !== today ? now : null, manual: day !== today })}>{#if line}<svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d={line} /></svg>{/if}</Well>
    {#if facts}
      <Well title="Sleep" heat="jade" value={night ? `${Math.floor(night.minutes / 60)}:${String(Math.round(night.minutes % 60)).padStart(2, '0')}` : ''} say="Add" note={night?.kind === 'guess' ? 'a guess' : 'last night'} lit={night ? Math.min(1, night.minutes / 480) : .2} onclick={() => sheets.open({ kind: night?.kind === 'measured' ? 'activity' : 'check_in', day })}>{#if nights.some(Boolean)}<span class="nights" aria-hidden="true">{#each nights as m, i}<i style:height={`${Math.max(8, Math.min(100, m / 6))}%`} style:opacity={m ? i === 6 ? 1 : .5 : .2}></i>{/each}</span>{/if}</Well>
      <Well title="Steps" heat="ember" value={row?.steps?.toLocaleString('en-US') ?? ''} say="Add" note={`of ${goal.toLocaleString()}`} lit={walked} onclick={() => sheets.open({ kind: 'activity', day, numbers: true })}><Ruler share={steps ? walked : null} ticks={26} /></Well>
      <Well title="Check-in" heat="iris" value={checked?.energy ?? ''} unit={checked?.energy != null ? 'of 5' : ''} say={checked ? 'Done' : 'How are you?'} note={checked?.energy != null ? 'energy' : 'Sleep, energy, soreness'} lit={checked?.energy != null ? checked.energy / 5 : .25} onclick={() => sheets.open({ kind: 'check_in', day })}>{#if checked?.energy != null}<Ruler share={(checked.energy - 1) / 4} ticks={21} />{/if}</Well>{/if}
  </div>
  {#if app.trackedStats.length}<ul class="list">{#each app.trackedStats as stat (stat.id)}{@const value = app.statLogs[stat.id]?.[day]}<Item title={nice(stat.name)} sub={stat.has_target && stat.target_value != null ? `Goal ${stat.target_value} ${stat.unit.toLowerCase()}` : ''} value={value != null ? `${round(value, 2).toLocaleString()} ${stat.unit.toLowerCase()}` : 'Add'} onclick={() => sheets.open({ kind: 'metric', stat, day })} />{/each}</ul>{/if}
</Section>
<style>
  .wells { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-inline: -8px; }
  svg { width: 100%; height: 34px; overflow: visible; } path { fill: none; stroke: #fff; stroke-width: 1.8; vector-effect: non-scaling-stroke; stroke-linejoin: round; stroke-linecap: round; }
  .nights { display: flex; align-items: flex-end; gap: 7px; height: 36px; } .nights i { flex: 1; max-width: 9px; border-radius: 9px; background: #fff; }
  @media (min-width: 900px) { .wells { margin-inline: 0; } }
</style>
