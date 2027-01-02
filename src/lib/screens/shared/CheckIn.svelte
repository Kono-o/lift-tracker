<script lang="ts">
  import { untrack } from 'svelte';
  import { dateLong, toMinutes, toTime } from '$lib/app/fmt';
  import { useApp } from '$lib/app/app.svelte';
  import { JOINTS, MUSCLES } from '$lib/catalog/vocab';
  import { MARKS, type MarkKey } from '$lib/coach/marks';
  import { coaching } from '$lib/coach/store.svelte';
  import { TAGS } from '$lib/coach/tuning';
  import Field from '$lib/ui/Field.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import BodyMap from '$lib/ui/BodyMap.svelte';
  import type { Family } from '$lib/ui/heat';
  import Slide from '$lib/ui/Slide.svelte';
  import { WORDS } from '$lib/ui/swell';
  import Scale from '$lib/ui/Scale.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** How someone slept and feels on a day, one question at a time. Everything is optional, it can be saved at any point, and only what changed is sent. */
  let { day, onclose }: { day: string; onclose: () => void } = $props();
  const app = useApp(), task = new Task();
  const held = untrack(() => coaching.coach?.checkIn(day) ?? null);
  let a = $state({ sleep_hours: held?.sleep_hours ?? null, sleep_quality: held?.sleep_quality ?? null, energy: held?.energy ?? null, stress: held?.stress ?? null, soreness: held?.soreness ?? null, sore: { ...held?.sore }, pain: { ...held?.pain }, note: held?.note ?? '', tags: [...held?.tags ?? []], bed: held?.bed ?? null, wake: held?.wake ?? null, marks: { ...held?.marks } as Partial<Record<MarkKey, number>> });
  /** Before noon belongs to this day, after it to the evening before. */
  const bedOf = (text: string) => { const m = toMinutes(text); return m == null ? null : m > 720 ? m - 1440 : m; };
  const again = <T,>(now: T | null, next: T) => now === next ? null : next;
  const planned = $derived(coaching.coach?.dayOn(day) ?? null);
  /** Muscles worked lately come first, because those can be sore. */
  const likely = $derived((coaching.coach?.freshness ?? []).filter((f) => f.sets_7d > 0).sort((x, y) => x.fresh - y.fresh).map((f) => f.muscle).slice(0, 6));
  let every = $state(false);
  const body = $derived(every ? Object.keys(MUSCLES).map(Number) : [...new Set([...likely, ...Object.keys(a.sore).map(Number)])]);
  const cycle = (map: Record<string, number>, key: string) => { const next = { ...map }, n = (map[key] ?? 0) + 1; if (n > 5) delete next[key]; else next[key] = n; return next; };
  /** The server adds to the day it holds, so what was taken back has to be said. */
  const merge = (now: Record<string, number>, before: Record<string, number> = {}) => ({ ...Object.fromEntries(Object.keys(before).filter((key) => !(key in now)).map((key) => [key, null])), ...now });
  const STEPS: { name: string; ask: string; heat: Family }[] = [{ name: 'Energy', ask: 'How much energy do you have?', heat: 'ember' }, { name: 'Sleep', ask: 'How did you sleep?', heat: 'jade' }, { name: 'Stress', ask: 'How stressed are you?', heat: 'iris' }, { name: 'Sore', ask: 'Where are you sore?', heat: 'orchid' }, { name: 'More', ask: 'Anything else?', heat: 'silver' }];
  let step = $state(0), from = $state(1);
  const go = (to: number) => { from = to - step; step = to; };
  const told = $derived([a.energy != null, a.sleep_quality != null || a.sleep_hours != null, a.stress != null, a.soreness != null || Object.keys(a.sore).length > 0, Object.keys(a.pain).length > 0 || a.tags.length > 0 || !!a.note.trim() || Object.keys(a.marks).length > 0]);
  /** A first answer leads to the next question by itself, after it was seen to land. */
  const onward = (before: number | null) => { const here = step; if (before == null) setTimeout(() => { if (step === here && !task.busy) go(here + 1); }, 620); };
  /** The drawing knows fewer muscles than the list. */
  const aching = $derived.by(() => { const map = new Map<number, number>(); for (const [id, n] of Object.entries(a.sore)) { const place = MUSCLES[Number(id)]?.diagram; if (place && n) map.set(place, Math.max(map.get(place) ?? 0, n / 5)); } return map; });
  const save = async () => { if (await task.run(() => coaching.checkIn({ day, sleep_hours: a.sleep_hours, sleep_quality: a.sleep_quality, energy: a.energy, stress: a.stress, soreness: a.soreness, sore: { ...a.sore }, pain: { ...a.pain }, note: a.note.trim() || null, tags: [...a.tags], bed: a.bed, wake: a.wake, marks: merge(a.marks as Record<string, number>, held?.marks as Record<string, number>) }), 'Check-in saved')) onclose(); };
</script>
{#snippet chosen(name: string, n: number | undefined, pick: () => void)}<button type="button" class="btn sore" aria-pressed={!!n} onclick={pick}>{name}{#if n}<i aria-hidden="true">{#each { length: 5 } as _, k}<em class:on={k < n}></em>{/each}</i><span class="sr">{n} of 5</span>{/if}</button>{/snippet}
<Sheet tall heat={STEPS[step].heat} title={STEPS[step].ask} subtitle={`${day === app.REAL_TODAY_STR ? 'Today' : dateLong(day)}${planned ? `, ${planned.name} planned` : ''}`} {onclose} onback={step ? () => go(step - 1) : undefined} busy={task.busy}>
  <div class="parts" role="group" aria-label="Parts of the check-in">{#each STEPS as part, i (part.name)}<button type="button" aria-current={i === step ? 'step' : undefined} class:told={told[i]} data-heat={part.heat} onclick={() => go(i)}><i></i>{part.name}</button>{/each}</div>
  <Notice text={task.error} />
  {#key step}<div class="page" class:back={from < 0}>
  {#if step === 0}<Scale tall hide label="Energy" words={WORDS.energy} low="Empty" high="Full" value={a.energy} onpick={(n) => { const before = a.energy; a.energy = again(a.energy, n); onward(before); }} />
  {:else if step === 1}<Scale tall hide label="Sleep" heat="jade" words={WORDS.sleep_quality} low="Bad" high="Great" value={a.sleep_quality} onpick={(n) => a.sleep_quality = again(a.sleep_quality, n)} />
    <Slide label="Hours slept" heat="jade" min={0} max={12} step={.5} value={a.sleep_hours} text={(n) => `${n} h`} onchange={(n) => a.sleep_hours = n} />
    <details open={a.bed != null || a.wake != null}><summary class="link">Bedtime and waking</summary><div class="grid2" style="padding-top:8px"><Field label="Fell asleep"><input type="time" value={a.bed == null ? '' : toTime((a.bed + 1440) % 1440)} onchange={(e) => a.bed = bedOf(e.currentTarget.value)} /></Field><Field label="Woke up"><input type="time" value={toTime(a.wake)} onchange={(e) => a.wake = toMinutes(e.currentTarget.value)} /></Field></div></details>
  {:else if step === 2}<Scale tall hide label="Stress" heat="iris" words={WORDS.stress} low="Calm" high="A lot" value={a.stress} onpick={(n) => { const before = a.stress; a.stress = again(a.stress, n); onward(before); }} />
  {:else if step === 3}<p class="small">Tap a muscle to raise it from 1 to 5. One more tap clears it.</p>
    <BodyMap family="orchid" label="Sore muscles" levels={aching} onpick={(id) => a.sore = cycle(a.sore, String(id))} />
    <div class="chips" role="group" aria-label="Sore muscles">{#each body as id}{@render chosen(MUSCLES[id].name, a.sore[id], () => a.sore = cycle(a.sore, String(id)))}{/each}{#if !every}<button type="button" class="link" onclick={() => every = true}>All muscles</button>{/if}</div>
    <Scale label="Overall" heat="orchid" words={WORDS.soreness} low="None" high="Very sore" value={a.soreness} onpick={(n) => a.soreness = again(a.soreness, n)} />
  {:else}<Section title="Pain in a joint" about="Not muscle soreness. Lifts that load it are eased."><div class="chips">{#each Object.entries(JOINTS) as [code, name]}{@render chosen(name, a.pain[code], () => a.pain = cycle(a.pain, code))}{/each}</div></Section>
    <Section title="Anything unusual?"><div class="chips">{#each Object.entries(TAGS) as [key, name]}<button type="button" class="btn" aria-pressed={a.tags.includes(key)} onclick={() => a.tags = a.tags.includes(key) ? a.tags.filter((t) => t !== key) : [...a.tags, key]}>{name}</button>{/each}</div></Section>
    {#if app.schemaVersion >= 20270101}<details open={Object.keys(a.marks).length > 0}><summary class="link">Small daily numbers</summary><div class="stack" style="padding-top:8px"><p class="small">Note one or two of them for a few weeks and the app can tell whether they matter for you.</p>
      {#each Object.entries(MARKS) as [name, mark]}{@const key = name as MarkKey}{@const set = (n: number | null) => { const next = { ...a.marks }; if (n == null) delete next[key]; else next[key] = n; a.marks = next; }}
        {#if mark.type === 'number'}<Num label={mark.label} unit={mark.unit} empty value={a.marks[key] ?? null} min={mark.min} max={mark.max} step={mark.step} onchange={set} />
        {:else}<Pick label={mark.label} options={mark.type === 'yes' ? [[1, 'Yes'], [0, 'No']] : [1, 2, 3, 4, 5].map((n) => [n, String(n)] as const)} value={a.marks[key]} onpick={(n) => set(a.marks[key] === n ? null : n)} />{/if}{/each}</div></details>{/if}
    <Field label="Note"><textarea rows="2" maxlength="500" bind:value={a.note}></textarea></Field>{/if}
  </div>{/key}
  {#snippet footer()}{#if step < STEPS.length - 1}<button type="button" class="btn" disabled={task.busy} onclick={save}>{task.busy ? 'Saving…' : 'Save'}</button><button type="button" class="btn solid" disabled={task.busy} onclick={() => go(step + 1)}>{told[step] ? 'Next' : 'Skip'}</button>{:else}<button type="button" class="btn solid" disabled={task.busy} onclick={save}>{task.busy ? 'Saving…' : 'Save'}</button>{/if}{/snippet}
</Sheet>
<style>
  .parts { display: flex; gap: 5px; margin-bottom: 4px; } .parts button { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 7px; padding: 6px 0; font-size: .86rem; color: var(--faint); transition: color .25s; } .parts button::after { content: ''; position: absolute; inset: -6px 0; }
  .parts i { height: 5px; border-radius: 9px; background: radial-gradient(circle, rgb(255 255 255 / .4) 0 1px, transparent 1.5px) 0 50% / 5px 5px; } .told i { background: linear-gradient(90deg, var(--h3), var(--h5)); } .parts [aria-current] { color: #fff; } .parts [aria-current]:not(.told) i { background: #fff; }
  .page { flex: 1 0 auto !important; display: flex; flex-direction: column; gap: 16px; animation: on .4s var(--out); } @keyframes on { from { opacity: 0; transform: translateX(26px); } } .back { animation-name: off; } @keyframes off { from { opacity: 0; transform: translateX(-26px); } }
  .sore i { display: inline-flex; gap: 2px; } .sore em { width: 5px; height: 5px; border-radius: 50%; background: rgb(0 0 0 / .2); } .sore .on { background: #cf2070; }
</style>
