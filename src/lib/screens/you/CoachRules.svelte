<script lang="ts">
  import { Later } from '$lib/app/later.svelte';
  import { many } from '$lib/app/fmt';
  import { to } from '$lib/app/nav.svelte';
  import { EVIDENCE } from '$lib/coach/science';
  import { coaching } from '$lib/coach/store.svelte';
  import { DEFAULTS, GROUPS, KNOBS, packTuning, PRESETS, type Group, type Knob, type KnobKey, type Tuning } from '$lib/coach/tuning';
  import { confirm } from '$lib/ui/ask.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Options from '$lib/ui/Options.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Saved from '$lib/ui/Saved.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Switch from '$lib/ui/Switch.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import Coached from '../shared/Coached.svelte';
  /** Every rule of the coach that is a matter of taste, by subject, and what the rest is based on. */
  let { id }: { id: string } = $props();
  const task = new Task(), later = new Later<Tuning>((change) => coaching.setTuning(change)), t = $derived<Tuning>({ ...coaching.athlete.tuning, ...later.pending });
  const group = $derived(id in GROUPS ? id as Group : null), knobs = Object.entries(KNOBS) as [KnobKey, Knob][], mine = $derived(knobs.filter(([, k]) => k.group === group));
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const changed = (g: Group) => knobs.filter(([key, k]) => k.group === g && !same(t[key], DEFAULTS[key])).length;
  const preset = $derived(Object.entries(PRESETS).find(([, p]) => same(sorted(packTuning(p.set)), sorted(packTuning(t))))?.[0]);
  function sorted(o: object) { return Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b))); }
  const set = (key: KnobKey, value: unknown) => later.set({ [key]: value } as Partial<Tuning>);
  async function use(key: string) { if (preset || await confirm({ title: `Use ${PRESETS[key].name}?`, body: 'Your own changes to the coach are replaced.', yes: 'Use it', no: 'Keep mine' })) await task.run(() => coaching.useTuning(PRESETS[key].set), `${PRESETS[key].name} is on`); }
  const reset = async () => { const own = mine.map(([key]) => [key, DEFAULTS[key]]); later.set(Object.fromEntries(own)); };
  const ABOUT: Record<Group, string> = { sessions: 'When you train, and how late is late', discipline: 'What the score counts, and what excuses', readiness: 'When to push and when to ease', recovery: 'How fast you get over training', sleep: 'How nights are found and judged', strength: 'How your max is estimated', plan: 'Easy weeks, plateaus, comebacks', activity: 'Step goal and long sitting', messages: 'How much the coach talks' };
  const STRENGTH = { strong: 'Strong evidence', moderate: 'Moderate evidence', limited: 'Limited evidence' };
</script>
{#if id === 'science'}<Page title="What this is based on" parent="you/coach"><p class="small">The research behind the coach, what it found, and what it is used for here.</p>
  <ul class="list">{#each EVIDENCE as e (e.id)}<li><details><summary class="item"><span class="grow"><span class="b">{e.topic}</span><span class="small">{STRENGTH[e.strength]}</span></span></summary><div class="stack tight" style="padding-bottom:14px"><p>{e.finding}</p><p class="small"><b>Used for:</b> {e.used}</p><a class="small" href={e.url} target="_blank" rel="noreferrer">{e.source}</a></div></details></li>{/each}</ul></Page>
{:else if group}<Page title={GROUPS[group]} parent="you/coach"><Coached>{#snippet children()}
  <Saved of={later} />
  <div class="stack loose narrow">{#each mine as [key, k] (key)}<div class="stack tight">
    {#if k.type === 'number'}<Num label={k.label} value={t[key] as number} min={k.min} max={k.max} step={k.step} unit={k.unit} onchange={(v) => set(key, v ?? k.usual)} />
    {:else if k.type === 'switch'}<Switch label={k.label} on={t[key] as boolean} onchange={(v) => set(key, v)} />
    {:else if k.type === 'time'}<Field label={k.label}><div class="row"><input type="time" class="grow" value={(t[key] as string | null) ?? ''} onchange={(e) => { if (e.currentTarget.value || k.usual == null) set(key, e.currentTarget.value || null); else e.currentTarget.value = String(t[key]); }} />{#if k.usual == null && t[key]}<button type="button" class="btn" onclick={() => set(key, null)}>Clear</button>{/if}</div></Field>
    {:else if k.type === 'choice'}<span class="small b">{k.label}</span><Options label={k.label} options={Object.entries(k.options)} value={t[key] as string} onpick={(v) => set(key, v)} />
    {:else}{@const list = t[key] as string[]}<span class="small b">{k.label}</span><div class="chips" role="group" aria-label={k.label}>{#each Object.entries(k.options) as [value, name]}<button type="button" class="btn" aria-pressed={list.includes(value)} onclick={() => set(key, list.includes(value) ? list.filter((x) => x !== value) : [...list, value])}>{name}</button>{/each}</div>{/if}
    {#if k.help}<p class="small">{k.help}</p>{/if}</div>{/each}
  {#if changed(group)}<button type="button" class="btn wide" onclick={reset}>Back to the usual</button>{/if}</div>
{/snippet}</Coached></Page>
{:else}<Page title="Coach" parent="you"><Coached>{#snippet children()}
  <Notice text={task.error} />
  <div class="cols half"><Section title="Style" about="A starting point. Change anything after."><ul class="list">{#each Object.entries(PRESETS) as [key, p]}<li><button type="button" class="item" aria-pressed={preset === key} disabled={task.busy || preset === key} onclick={() => use(key)}><span class="grow"><span class="b">{p.name}</span><span class="small">{p.about}</span></span>{#if preset === key}<span class="tag solid">On</span>{/if}</button></li>{/each}</ul>{#if !preset}<p class="small">You are using your own mix.</p>{/if}</Section>
  <Section title="Rules"><ul class="list">{#each Object.entries(GROUPS) as [key, name]}{@const n = changed(key as Group)}<Item title={name} sub={ABOUT[key as Group]} value={n ? many(n, 'change') : ''} href={to('you', 'coach', key)} />{/each}<Item title="What this is based on" sub={`${EVIDENCE.length} findings from research`} href={to('you', 'coach', 'science')} /></ul></Section></div>
{/snippet}</Coached></Page>{/if}
<style>.narrow { max-width: 560px; } .item:disabled { opacity: 1; }</style>
