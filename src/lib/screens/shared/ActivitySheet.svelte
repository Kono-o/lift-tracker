<script lang="ts">
  import { untrack } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { clock, near, span, toMinutes } from '$lib/app/fmt';
  import { parseDateStr } from '$lib/dates';
  import { ACTIVITIES, activityName } from '$lib/coach/agenda';
  import { coaching } from '$lib/coach/store.svelte';
  import { distanceUnit, formatDistance, fromDisplayDistance } from '$lib/units';
  import Field from '$lib/ui/Field.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** Steps, sleep, pulse, or a run done without the phone. What is typed wins over what a device counted. */
  let { day, numbers = false, onclose }: { day: string; numbers?: boolean; onclose: () => void } = $props();
  const app = useApp(), task = new Task(), facts = $derived(coaching.coach?.facts);
  const held = untrack(() => coaching.coach?.facts.days.find((d) => d.day === day) ?? null);
  let mode = $state<'session' | 'numbers'>(untrack(() => numbers ? 'numbers' : 'session'));
  let kind = $state('run'), start = $state(''), minutes = $state<number | null>(30), far = $state<number | null>(null);
  let steps = $state(held?.steps ?? null), slept = $state(held?.sleep_minutes != null ? Math.round(held.sleep_minutes / 6) / 10 : null), pulse = $state(held?.resting_hr ?? null), hrv = $state(held?.hrv_ms ?? null), active = $state(held?.active_minutes ?? null);
  const done = $derived((facts?.sessions ?? []).filter((s) => facts!.dayOf(s.started_at) === day));
  async function save() {
    const ok = await task.run(async () => {
      if (mode === 'numbers') {
        const row = { day, ...(steps != null && steps !== held?.steps ? { steps } : {}), ...(slept != null ? { sleep_minutes: Math.round(slept * 60) } : {}), ...(pulse != null ? { resting_hr: pulse } : {}), ...(hrv != null ? { hrv_ms: hrv } : {}), ...(active != null ? { active_minutes: active } : {}) };
        if (Object.keys(row).length < 2) throw new Error('Fill in at least one number.');
        return coaching.logActivity([row]);
      }
      const at = toMinutes(start), from = parseDateStr(day);
      if (!minutes || at == null || !from) throw new Error('Say when it started and how long it took.');
      from.setHours(Math.floor(at / 60), at % 60, 0, 0);
      if (from.getTime() > Date.now()) throw new Error('That time is still to come. Plan it instead.');
      await coaching.logActivity([], [{ id: `manual-${crypto.randomUUID()}`, kind, started_at: from.toISOString(), ended_at: new Date(from.getTime() + minutes * 60_000).toISOString(), distance_m: far ? Math.round(fromDisplayDistance(far, app.units, true)) : null, source: 'Typed in' }]);
    }, 'Saved');
    if (ok) onclose();
  }
</script>
<Sheet title={mode === 'numbers' ? 'Steps and sleep' : 'Add activity'} subtitle={near(day, app.REAL_TODAY_STR)} {onclose} busy={task.busy}>
  <Notice text={task.error} />
  <Pick label="What" hide options={[['session', 'A session'], ['numbers', 'Steps and sleep']]} value={mode} onpick={(v) => mode = v} />
  {#if mode === 'session'}
    <Field label="Activity"><select bind:value={kind}>{#each Object.entries(ACTIVITIES).filter(([k]) => k !== 'strength') as [key, name]}<option value={key}>{name}</option>{/each}</select></Field>
    <div class="grid2"><Field label="Started at"><input type="time" bind:value={start} /></Field><Num label="Minutes" value={minutes} empty whole min={1} max={1440} step={5} onchange={(n) => minutes = n} /></div>
    <Num label="Distance" unit={distanceUnit(app.units, true)} value={far} empty max={600} step={1} placeholder="Optional" onchange={(n) => far = n} />
    {#if done.length}<Section title="Already counted"><ul class="list">{#each done as s (s.id)}<li class="item"><span class="grow"><span class="b">{activityName(s.kind)}</span><span class="small">{s.source}</span></span><span class="num small">{clock(facts!.minuteOf(s.started_at))} · {span((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60_000)}{s.distance_m ? ` · ${formatDistance(s.distance_m, app.units)}` : ''}</span></li>{/each}</ul></Section>{/if}
  {:else}
    <Num label="Steps" value={steps} empty whole max={200000} step={500} onchange={(n) => steps = n} />
    <Num label="Sleep" unit="h" value={slept} empty max={24} step={.5} onchange={(n) => slept = n} />
    <Num label="Brisk minutes" value={active} empty whole max={1440} step={5} onchange={(n) => active = n} />
    <div class="grid2"><Num label="Resting pulse" value={pulse} empty whole min={25} max={150} onchange={(n) => pulse = n} /><Num label="HRV" unit="ms" value={hrv} empty min={1} max={400} onchange={(n) => hrv = n} /></div>
  {/if}
  {#snippet footer()}<button type="button" class="btn" disabled={task.busy} onclick={onclose}>Cancel</button><button type="button" class="btn solid" disabled={task.busy} onclick={save}>{task.busy ? 'Saving…' : 'Save'}</button>{/snippet}
</Sheet>
