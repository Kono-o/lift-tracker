<script lang="ts">
  import { beginnerFriendly, swaps, type Variation } from '$lib/catalog/engine';
  import { COUNTS, FIXTURES, JOINTS, REGIONS, SPORTS, TRAIT_NAMES, TRAITS } from '$lib/catalog/vocab';
  import { howTo, ladders, muscleName, variation } from '$lib/training/library';
  import BodyMap from '$lib/ui/BodyMap.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Section from '$lib/ui/Section.svelte';
  /** Everything the catalog knows about one variation. `onopen` makes related exercises tappable. */
  let { v, kit = null, onopen }: { v: Variation; kit?: ReadonlySet<string> | null; onopen?: (v: Variation) => void } = $props();
  let heads = $state(false);
  const strongest = (rows: [string, number][]) => rows.filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  const muscles = $derived(strongest([...v.muscles].map(([id, n]) => [muscleName(id), n])));
  const regions = $derived(strongest(Object.entries(v.regions).map(([code, n]) => [REGIONS[code][0], n])));
  const joints = $derived(strongest(Object.entries(v.stress).map(([code, n]) => [JOINTS[code], n])));
  const traits = $derived(TRAITS.filter((name) => name !== 'common' && v.traits[name] > 0));
  const near = $derived(onopen ? swaps(v, 6, kit) : []);
  const ofKey = (key: string) => { const [id, ...parts] = key.split('|'); return variation(id, Object.fromEntries(parts.map((part) => part.split('=')))); };
  /** One step down and up in each progression this exercise belongs to. */
  const steps = $derived.by(() => {
    const out: { label: string; to: Variation }[] = [];
    for (const ladder of ladders) {
      const exact = ladder.indexOf(v.key), at = exact >= 0 ? exact : ladder.indexOf(v.id);
      if (at < 0) continue;
      for (const [i, label] of [[at - 1, 'Easier'], [at + 1, 'Harder']] as const) {
        const next = ladder[i] ? ofKey(ladder[i]) : null;
        if (next && !out.some((row) => row.to.key === next.key)) out.push({ label, to: next });
      }
    }
    return out.sort((a, b) => a.label.localeCompare(b.label));
  });
  const ROLES = ['competition', 'staple', 'support'];
  const sports = $derived(Object.entries(v.record.s ?? {}).sort((a, b) => ROLES.indexOf(a[1]) - ROLES.indexOf(b[1])));
  const also = $derived((v.record.q ?? []).filter((name) => name.toLowerCase() !== v.name.toLowerCase()).slice(0, 10));
  const needs = $derived(v.needs.map((need) => FIXTURES[need]).filter(Boolean).map((name) => /^[A-Z]{2}/.test(name) ? name : name.toLowerCase()));
</script>
<div class="stack loose">
  <div class="stack tight">
    {#if v.record.c}<p class="b">{v.record.c}</p>{/if}
    {#await howTo(v.id) then how}
      {#if how}<ol class="steps">{#each how[0].split(/(?<=\.)\s+/) as step}<li>{step}</li>{/each}</ol>{#if how[1]}<p><b>Common mistake.</b> {how[1]}</p>{/if}{/if}
    {:catch}<p>The steps could not be loaded.</p>{/await}
    <p class="small">{[beginnerFriendly(v) ? 'Good for beginners.' : '', needs.length ? `You also need: ${needs.join(', ')}.` : '', v.log.includes('w') ? COUNTS[v.counts] : ''].filter(Boolean).join(' ')}</p>
  </div>
  {#if muscles.length}<Section title="What it trains" about="10 means one set is a full hard set for that muscle."><BodyMap levels={new Map([...v.muscles].map(([m, n]) => [m, n < 2 ? 0 : n / 10]))} label={`Trains ${muscles.slice(0, 3).map(([name]) => name.toLowerCase()).join(', ')}`} />{#each heads ? regions : muscles as [name, n] (name)}<Meter label={name} value={n} max={10} />{/each}<button type="button" class="link small" onclick={() => heads = !heads}>{heads ? 'Show whole muscles' : 'Show muscle heads'}</button></Section>{/if}
  {#if traits.length}<Section title="How it feels">{#each traits as name}<Meter label={TRAIT_NAMES[name]} value={v.traits[name]} max={10} />{/each}</Section>{/if}
  {#if joints.length}<Section title="Load on joints">{#each joints as [name, n] (name)}<Meter label={name} value={n} max={10} />{/each}</Section>{/if}
  {#if onopen && steps.length}<Section title="Easier and harder"><ul class="list">{#each steps as { label, to } (to.key)}<Item title={to.name} sub={label} onclick={() => onopen(to)} />{/each}</ul></Section>{/if}
  {#if onopen && near.length}<Section title="Instead of this"><ul class="list">{#each near as { to, why } (to.key)}<Item title={to.name} sub={why} onclick={() => onopen(to)} />{/each}</ul></Section>{/if}
  {#if sports.length}<Section title="Used in"><p>{sports.map(([code, role]) => SPORTS[code] + (role === 'competition' ? ' (main lift)' : '')).join(', ')}</p></Section>{/if}
  {#if also.length}<Section title="Also called"><p>{also.join(', ')}</p></Section>{/if}
</div>
