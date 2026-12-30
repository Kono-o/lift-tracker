<script lang="ts">
  import type { TrackedStat } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { near, nice, round } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  /** Note one number for one day. Kept on this device first, so it works offline. */
  let { stat, day, onclose }: { stat: TrackedStat; day?: string; onclose: () => void } = $props();
  const app = useApp();
  // svelte-ignore state_referenced_locally
  let date = $state(day ?? app.REAL_TODAY_STR), typed = $state<number | null>(null), touched = $state(false);
  const all = $derived(Object.entries(app.statLogs[stat.id] ?? {}).sort((a, b) => b[0].localeCompare(a[0]))), held = $derived(app.statLogs[stat.id]?.[date] ?? null), unit = $derived(stat.unit.toLowerCase());
  const last = $derived(all.find(([d]) => d < date)?.[1] ?? null), value = $derived(touched ? typed : held);
  const step = $derived((last ?? stat.target_value ?? 10) >= 1000 ? 100 : (last ?? 10) >= 20 ? 1 : .5);
  function save() { if (value == null || value <= 0) { if (held != null) app.deleteStatLogEntry(stat.id, date); } else app.persistStatLogEntry(stat.id, date, value); onclose(); }
</script>
<Sheet title={nice(stat.name)} subtitle={[stat.has_target && stat.target_value != null ? `Goal ${stat.target_prefers_lower ? 'at most' : 'at least'} ${stat.target_value} ${unit}` : '', last != null ? `last ${round(last, 2)} ${unit}` : ''].filter(Boolean).join(' · ')} {onclose}>
  <Num label="Value" {unit} {value} empty max={999999} {step} placeholder={last != null ? String(round(last, 2)) : '0'} onchange={(n) => { typed = n; touched = true; }} />
  <Field label="Day"><input type="date" max={app.REAL_TODAY_STR} value={date} onchange={(e) => { if (e.currentTarget.value && e.currentTarget.value <= app.REAL_TODAY_STR) { date = e.currentTarget.value; touched = false; } else e.currentTarget.value = date; }} /></Field>
  {#if all.length}<Section title="Before" href={to('progress', 'metric', stat.id)}><ul class="list">{#each all.slice(0, 4) as [d, n]}<li class="item"><span class="grow">{near(d, app.REAL_TODAY_STR)}</span><span class="num b">{round(n, 2)} {unit}</span></li>{/each}</ul></Section>{/if}
  {#snippet footer()}{#if held != null}<button type="button" class="btn" onclick={() => { app.deleteStatLogEntry(stat.id, date); onclose(); }}>Delete</button>{:else}<button type="button" class="btn" onclick={onclose}>Cancel</button>{/if}<button type="button" class="btn solid" disabled={value == null || value <= 0} onclick={save}>Save</button>{/snippet}
</Sheet>
