<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { near, nice, round, span } from '$lib/app/fmt';
  import { sheets } from '$lib/app/sheets.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import { addDays, toDateStr } from '$lib/dates';
  import Readout from '$lib/ui/Readout.svelte';
  import { formatBodyMass } from '$lib/units';
  import Section from '$lib/ui/Section.svelte';
  import { heat } from '$lib/ui/heat';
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
  <ul class="bento">
    <li class="wide"><button type="button" onclick={() => sheets.open({ kind: 'weigh', editing: same && day !== today ? now : null, manual: day !== today })} disabled={day !== today && !same}><span class="label">Weight</span>
      <span class="value">{#if parts}<Readout text={parts[1]} size={24} label={`${parts[1]} ${parts[2]}`} /><span class="small">{parts[2]}</span>{:else}Weigh in{/if}</span><span class="small">{now ? near(toDateStr(new Date(now.measured_at)), today) : 'By scale or by hand'}</span>
      {#if line}<svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d={line} /></svg>{/if}</button></li>
    {#if facts}
      <li><button type="button" onclick={() => sheets.open({ kind: 'check_in', day })}><span class="label">Check-in</span><span class="value">{checked?.energy != null ? `${checked.energy} of 5` : checked ? 'Done' : 'How are you?'}</span><span class="pips" aria-hidden="true">{#each [1, 2, 3, 4, 5] as n}<i style:background={checked?.energy != null && n <= checked.energy ? heat(.3 + n * .13) : null}></i>{/each}</span></button></li>
      <li><button type="button" onclick={() => sheets.open({ kind: 'activity', day, numbers: true })}><span class="label">Steps</span><span class="value">{row?.steps?.toLocaleString() ?? '–'}</span><span class="small">of {goal.toLocaleString()}</span>
        <svg class="arc" viewBox="0 0 44 44" aria-hidden="true">{#each Array.from({ length: 21 }) as _, i}{@const a = (-210 + i * 12) * Math.PI / 180}<line x1={22 + Math.cos(a) * 15} y1={22 + Math.sin(a) * 15} x2={22 + Math.cos(a) * 20} y2={22 + Math.sin(a) * 20} opacity={steps && i / 20 <= walked ? 1 : .22} />{/each}</svg></button></li>
      <li class="wide"><button type="button" onclick={() => sheets.open({ kind: night?.kind === 'measured' ? 'activity' : 'check_in', day })}><span class="label">Sleep</span><span class="value">{night ? span(night.minutes) : 'Add'}</span><span class="small">{night?.kind === 'guess' ? 'a guess' : 'last night'}</span>
        <span class="nights" aria-hidden="true">{#each nights as m, i}<i style:height={`${Math.max(6, Math.min(100, m / 6))}%`} style:opacity={m ? i === 6 ? 1 : .5 : .15}></i>{/each}</span></button></li>{/if}
    {#each app.trackedStats as stat (stat.id)}{@const value = app.statLogs[stat.id]?.[day]}{@const share = stat.has_target && stat.target_value ? Math.min(1, (value ?? 0) / stat.target_value) : 0}
      <li><button type="button" onclick={() => sheets.open({ kind: 'metric', stat, day })}><span class="label">{nice(stat.name)}</span><span class="value">{value != null ? round(value, 2).toLocaleString() : '–'}</span><span class="small">{stat.has_target && stat.target_value != null ? `goal ${stat.target_value} ${stat.unit.toLowerCase()}` : stat.unit.toLowerCase() || 'Add'}</span>{#if share}<i class="share" style:width={`${share * 100}%`}></i>{/if}</button></li>{/each}
  </ul>
</Section>
<style>
  .bento { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 7px; } li { grid-column: span 2; min-width: 0; border-radius: var(--r); } .wide { grid-column: span 3; }
  li:nth-child(n + 5) { grid-column: auto / span 5; } li:nth-child(n + 5) button { min-height: 54px; }
  button { position: relative; isolation: isolate; overflow: hidden; width: 100%; height: 100%; min-height: 88px; padding: 11px 13px; border-radius: inherit; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; background: var(--plate); transition: transform .25s var(--out); }
  button:active:not(:disabled) { transform: scale(.965); } button:disabled { opacity: 1; }
  .label { font-size: .88rem; color: rgb(225 239 255 / .78); } .value { font-size: 1.3rem; font-weight: 560; letter-spacing: -.03em; line-height: 1.2; min-height: 26px; display: flex; align-items: center; gap: 6px; }
  .wide svg { position: absolute; z-index: -1; right: 0; bottom: 8px; width: 58%; height: 46px; } .wide path { fill: none; stroke: var(--h5); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
  .pips { display: flex; gap: 4px; margin-top: auto; } .pips i { width: 13px; height: 5px; border-radius: 9px; background: rgb(255 255 255 / .18); }
  .arc { position: absolute; right: 8px; top: 8px; width: 44px; height: 44px; } .arc line { stroke: #7fe6c9; stroke-width: 1.7; stroke-linecap: round; }
  .nights { position: absolute; right: 14px; bottom: 12px; top: 14px; width: 38%; display: flex; align-items: flex-end; gap: 4px; } .nights i { flex: 1; border-radius: 5px; background: linear-gradient(180deg, #a9d4ff, #8793ff); }
  .share { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--hot); }
  li:nth-child(n + 5) button { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 10px; }
</style>
