<script lang="ts">
  import { untrack } from 'svelte';
  import { dateLong, dateShort, toMinutes, toTime } from '$lib/app/fmt';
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
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** How someone slept and feels on a day. Everything is optional, and only what changed is sent. */
  let { day, onclose }: { day: string; onclose: () => void } = $props();
  const app = useApp(), task = new Task();
  const held = untrack(() => coaching.coach?.checkIn(day) ?? null);
  let a = $state({ sleep_hours: held?.sleep_hours ?? null, sleep_quality: held?.sleep_quality ?? null, energy: held?.energy ?? null, stress: held?.stress ?? null, soreness: held?.soreness ?? null, sore: { ...held?.sore }, pain: { ...held?.pain }, note: held?.note ?? '', tags: [...held?.tags ?? []], bed: held?.bed ?? null, wake: held?.wake ?? null, marks: { ...held?.marks } as Partial<Record<MarkKey, number>> });
  /** Before noon belongs to this day, after it to the evening before. */
  const bedOf = (text: string) => { const m = toMinutes(text); return m == null ? null : m > 720 ? m - 1440 : m; };
  const scale = (low: string, high: string) => [[1, `1 ${low}`], [2, '2'], [3, '3'], [4, '4'], [5, `5 ${high}`]] as const;
  const again = <T,>(now: T | null, next: T) => now === next ? null : next;
  const planned = $derived(coaching.coach?.dayOn(day) ?? null);
  /** Muscles worked lately come first, because those can be sore. */
  const likely = $derived((coaching.coach?.freshness ?? []).filter((f) => f.sets_7d > 0).sort((x, y) => x.fresh - y.fresh).map((f) => f.muscle).slice(0, 6));
  let every = $state(false);
  const body = $derived(every ? Object.keys(MUSCLES).map(Number) : [...new Set([...likely, ...Object.keys(a.sore).map(Number)])]);
  const cycle = (map: Record<string, number>, key: string) => { const next = { ...map }, n = (map[key] ?? 0) + 1; if (n > 5) delete next[key]; else next[key] = n; return next; };
  /** The server adds to the day it holds, so what was taken back has to be said. */
  const merge = (now: Record<string, number>, before: Record<string, number> = {}) => ({ ...Object.fromEntries(Object.keys(before).filter((key) => !(key in now)).map((key) => [key, null])), ...now });
  const save = async () => { if (await task.run(() => coaching.checkIn({ day, sleep_hours: a.sleep_hours, sleep_quality: a.sleep_quality, energy: a.energy, stress: a.stress, soreness: a.soreness, sore: { ...a.sore }, pain: { ...a.pain }, note: a.note.trim() || null, tags: [...a.tags], bed: a.bed, wake: a.wake, marks: merge(a.marks as Record<string, number>, held?.marks as Record<string, number>) }), 'Check-in saved')) onclose(); };
</script>
<Sheet title={day === app.REAL_TODAY_STR ? 'How are you today?' : `Check-in, ${dateShort(day)}`} subtitle={planned ? `${dateLong(day)} · ${planned.name} planned` : dateLong(day)} {onclose} busy={task.busy}>
  <Notice text={task.error} />
  <Pick label="Energy" options={scale('empty', 'full')} value={a.energy ?? undefined} onpick={(n) => a.energy = again(a.energy, n)} />
  <Pick label="Sleep" options={scale('bad', 'great')} value={a.sleep_quality ?? undefined} onpick={(n) => a.sleep_quality = again(a.sleep_quality, n)} />
  <Num label="Hours slept" value={a.sleep_hours} empty max={24} step={.5} onchange={(n) => a.sleep_hours = n} />
  <details open={a.bed != null || a.wake != null}><summary class="link">Bedtime and waking</summary><div class="grid2" style="padding-top:8px"><Field label="Fell asleep"><input type="time" value={a.bed == null ? '' : toTime((a.bed + 1440) % 1440)} onchange={(e) => a.bed = bedOf(e.currentTarget.value)} /></Field><Field label="Woke up"><input type="time" value={toTime(a.wake)} onchange={(e) => a.wake = toMinutes(e.currentTarget.value)} /></Field></div></details>
  <Pick label="Stress" options={scale('calm', 'a lot')} value={a.stress ?? undefined} onpick={(n) => a.stress = again(a.stress, n)} />
  <Pick label="Soreness overall" options={scale('none', 'a lot')} value={a.soreness ?? undefined} onpick={(n) => a.soreness = again(a.soreness, n)} />
  <Section title="Sore muscles" about="Tap to raise from 1 to 5. One more tap clears it."><div class="chips">{#each body as id}<button type="button" class="btn" aria-pressed={!!a.sore[id]} onclick={() => a.sore = cycle(a.sore, String(id))}>{MUSCLES[id].name}{a.sore[id] ? ` ${a.sore[id]}` : ''}</button>{/each}{#if !every}<button type="button" class="link" onclick={() => every = true}>All muscles</button>{/if}</div></Section>
  <Section title="Pain in a joint" about="Not muscle soreness. Lifts that load it are eased."><div class="chips">{#each Object.entries(JOINTS) as [code, name]}<button type="button" class="btn" aria-pressed={!!a.pain[code]} onclick={() => a.pain = cycle(a.pain, code)}>{name}{a.pain[code] ? ` ${a.pain[code]}` : ''}</button>{/each}</div></Section>
  <Section title="Anything unusual?"><div class="chips">{#each Object.entries(TAGS) as [key, name]}<button type="button" class="btn" aria-pressed={a.tags.includes(key)} onclick={() => a.tags = a.tags.includes(key) ? a.tags.filter((t) => t !== key) : [...a.tags, key]}>{name}</button>{/each}</div></Section>
  {#if app.schemaVersion >= 20270101}<details open={Object.keys(a.marks).length > 0}><summary class="link">Small daily numbers</summary><div class="stack" style="padding-top:8px"><p class="small">Note one or two of them for a few weeks and the app can tell whether they matter for you.</p>
    {#each Object.entries(MARKS) as [name, mark]}{@const key = name as MarkKey}{@const set = (n: number | null) => { const next = { ...a.marks }; if (n == null) delete next[key]; else next[key] = n; a.marks = next; }}
      {#if mark.type === 'number'}<Num label={mark.label} unit={mark.unit} empty value={a.marks[key] ?? null} min={mark.min} max={mark.max} step={mark.step} onchange={set} />
      {:else}<Pick label={mark.label} options={mark.type === 'yes' ? [[1, 'Yes'], [0, 'No']] : [1, 2, 3, 4, 5].map((n) => [n, String(n)] as const)} value={a.marks[key]} onpick={(n) => set(a.marks[key] === n ? null : n)} />{/if}{/each}</div></details>{/if}
  <Field label="Note"><textarea rows="2" maxlength="500" bind:value={a.note}></textarea></Field>
  {#snippet footer()}<button type="button" class="btn" disabled={task.busy} onclick={onclose}>Cancel</button><button type="button" class="btn solid" disabled={task.busy} onclick={save}>{task.busy ? 'Saving…' : 'Save'}</button>{/snippet}
</Sheet>
