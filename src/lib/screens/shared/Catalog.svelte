<script lang="ts">
  import type { Snippet } from 'svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { change, optionsOf, search, split, trackKey, type Filters, type Variation } from '$lib/catalog/engine';
  import { AREAS, EQUIPMENT, JOINTS, KINDS, MUSCLES, NAME_ORDER, OPTIONS, SPORTS } from '$lib/catalog/vocab';
  import { muscleName, variationOf } from '$lib/training/library';
  import { MAX_FAVORITES } from '$lib/preferences';
  import Field from '$lib/ui/Field.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import ExerciseInfo from './ExerciseInfo.svelte';
  import GymEditor from './GymEditor.svelte';
  /** Search every built-in exercise, open one, pick its version. What happens with it is up to `foot`. */
  let { planned = new Set<string>(), start = null, foot, none, onopened, labels = false, label = $bindable('') }: {
    /** Lifts already in the workout. */ planned?: ReadonlySet<string>; /** Version to open on. */ start?: Variation | null;
    /** Buttons for the open exercise. */ foot?: Snippet<[Variation]>; /** Shown under a search. */ none?: Snippet<[string]>;
    onopened?: (v: Variation | null) => void; /** Offer an own name for a setup. */ labels?: boolean; label?: string;
  } = $props();
  const app = useApp(), gym = $derived(app.preferences.gym), favorites = $derived(app.preferences.favorites);
  const mine = $derived(new Set(app.exerciseLibrary.flatMap((ex) => variationOf(ex)?.id ?? [])));
  let query = $state(''), area = $state(''), panel = $state(false), editGym = $state(false), shown = $state(40), more = $state(false);
  let muscle = $state(''), equipment = $state(''), sport = $state(''), kind = $state(''), easyOn = $state(''), beginner = $state(false), stretch = $state(false), saved = $state(false), anywhere = $state(false);
  // svelte-ignore state_referenced_locally
  let trail = $state.raw<Variation[]>(start ? [start] : []);
  const kit = $derived(!anywhere && gym.length ? new Set(gym) : null);
  const extra = $derived([muscle, equipment, sport, kind, easyOn, beginner, stretch, saved].filter(Boolean).length);
  const filters = $derived<Filters>({ query, area: area && area !== 'Cardio' ? area : null, kind: area === 'Cardio' ? 'cardio' : kind || null, muscle: muscle ? Number(muscle) : null, equipment: equipment || null, sport: sport || null, easyOn: easyOn || null, beginner, stretch, kit });
  const stars = $derived(new Set(favorites));
  const results = $derived.by(() => {
    const found = search(filters, mine);
    if (!saved) return found;
    const ids = new Map(favorites.map((key) => [key.split('|')[0], key]));
    return found.filter((v) => ids.has(v.id)).map((v) => variationOf({ name: '', catalog_key: ids.get(v.id) }) ?? v);
  });
  $effect(() => { void filters; void saved; shown = 40; });
  const open = $derived(trail.at(-1) ?? null);
  const options = $derived.by(() => {
    if (!open) return { first: [], rest: [] };
    const rows = Object.entries(optionsOf(open.record)).filter(([, values]) => values.length > 1).sort((a, b) => Number(b[0] === 'equipment') - Number(a[0] === 'equipment') || NAME_ORDER.indexOf(a[0]) - NAME_ORDER.indexOf(b[0]));
    // Pauses and partials fit almost every lift, so they wait behind "More versions".
    const first = rows.filter(([name]) => name in open.record.o && open.record.o[name].length > 1).slice(0, 3);
    return { first, rest: rows.filter((row) => !first.includes(row)) };
  });
  const changed = $derived(options.rest.some(([name, values]) => open?.choice[name] !== values[0]) || !!label);
  let top = $state<HTMLElement>();
  const land = () => requestAnimationFrame(() => top?.scrollIntoView({ block: 'nearest' }));
  function show(v: Variation) { trail = [...trail, v]; more = false; label = ''; onopened?.(v); land(); }
  const pick = (name: string, value: string) => { if (open) { trail = [...trail.slice(0, -1), change(open, name, value)]; onopened?.(trail.at(-1)!); } };
  export function back() { trail = trail.slice(0, -1); label = ''; onopened?.(trail.at(-1) ?? null); }
  const star = (key: string) => app.setPreference('favorites', stars.has(key) ? favorites.filter((item) => item !== key) : [key, ...favorites].slice(0, MAX_FAVORITES));
  function clear() { muscle = equipment = sport = kind = easyOn = ''; beginner = stretch = saved = anywhere = false; }
  const low = (name: string) => /^[A-Z]{2}/.test(name) ? name : name.toLowerCase();
  const about = (v: Variation) => { const kits = (v.record.o.equipment ?? []).map((name) => low(EQUIPMENT[name])); return `${split(v.muscles).primary.slice(0, 2).map(muscleName).join(', ') || KINDS[v.record.k]}, ${kits.slice(0, 2).join(', ')}${kits.length > 2 ? ` +${kits.length - 2}` : ''}`; };
  /** Say which other name matched, so a result never looks unrelated. */
  const alias = (v: Variation) => { const typed = query.trim().toLowerCase(), hit = typed.length < 3 || v.name.toLowerCase().includes(typed) ? '' : (v.record.q ?? []).find((name) => name.toLowerCase().includes(typed)); return hit ? `Also “${hit}”, ` : ''; };
</script>
{#snippet choices(rows: [string, string[]][])}
  {#each rows as [name, values] (name)}
    <fieldset><legend>{OPTIONS[name].name}{OPTIONS[name].track === 'note' ? ' (same records)' : ''}</legend><div class="chips">{#each values as value}<button type="button" class="btn" aria-pressed={open?.choice[name] === value} onclick={() => pick(name, value)}>{OPTIONS[name].values[value]}</button>{/each}</div></fieldset>
  {/each}
{/snippet}
<div class="stack" bind:this={top}>
  {#if open}
    <div class="row between"><div class="grow"><h2 class="big">{open.name}</h2><p class="small">{split(open.muscles).primary.map(muscleName).join(', ')}</p></div>
      <button type="button" class="btn icon box" aria-pressed={stars.has(open.key)} aria-label={stars.has(open.key) ? 'Remove from saved' : 'Save for later'} onclick={() => star(open.key)}><Glyph name="star" size={18} filled={stars.has(open.key)} /></button></div>
    {@render choices(options.first)}
    {#if options.rest.length || labels}
      {#if more || changed}{@render choices(options.rest)}{#if labels}<Field label="Your own label" help="Optional. A labelled setup, such as another gym's machine, keeps separate weights and records."><input maxlength="40" autocomplete="off" placeholder="Hotel gym, left machine" bind:value={label} /></Field>{/if}
      {:else}<button type="button" class="link" onclick={() => more = true}>More versions</button>{/if}
    {/if}
    {@render foot?.(open)}
    {#key open.id}<ExerciseInfo v={open} {kit} onopen={show} />{/key}
  {:else}
    <div class="row"><input type="search" enterkeyhint="search" autocomplete="off" placeholder="Exercise, muscle or equipment" aria-label="Search exercises" bind:value={query} />
      <button type="button" class="btn icon box" aria-expanded={panel} aria-pressed={panel || extra > 0} aria-label={`Filters${extra ? `, ${extra} on` : ''}`} onclick={() => panel = !panel}><Glyph name="filters" size={18} /></button></div>
    <div class="scroll-x areas"><div class="row" style="width:max-content">{#each ['All', ...AREAS.filter((name) => name !== 'Neck'), 'Cardio'] as name}<button type="button" class="btn" aria-pressed={(area || 'All') === name} onclick={() => area = name === 'All' ? '' : name}>{name}</button>{/each}</div></div>
    {#if panel}
      <div class="card">
        <div class="grid2">
          <Field label="Muscle"><select bind:value={muscle}><option value="">Any</option>{#each AREAS as group}<optgroup label={group}>{#each Object.entries(MUSCLES).filter(([, row]) => row.area === group) as [id, row]}<option value={id}>{row.name}</option>{/each}</optgroup>{/each}</select></Field>
          <Field label="Equipment"><select bind:value={equipment}><option value="">Any</option>{#each Object.entries(EQUIPMENT) as [name, title]}<option value={name}>{title}</option>{/each}</select></Field>
          <Field label="Sport"><select bind:value={sport}><option value="">Any</option>{#each Object.entries(SPORTS) as [code, title]}<option value={code}>{title}</option>{/each}</select></Field>
          <Field label="Type"><select bind:value={kind}><option value="">Any</option>{#each Object.entries(KINDS) as [code, title]}<option value={code}>{title}</option>{/each}</select></Field>
          <Field label="Easy on the"><select bind:value={easyOn}><option value="">Any joint</option>{#each Object.entries(JOINTS) as [code, title]}<option value={code}>{title}</option>{/each}</select></Field>
        </div>
        <div class="chips"><button type="button" class="btn" aria-pressed={saved} onclick={() => saved = !saved}>Saved</button><button type="button" class="btn" aria-pressed={beginner} onclick={() => beginner = !beginner}>Good for beginners</button><button type="button" class="btn" aria-pressed={stretch} onclick={() => stretch = !stretch}>Deep stretch</button></div>
        <div class="row between wrap"><button type="button" class="link" onclick={() => editGym = true}>Edit my equipment</button>{#if extra}<button type="button" class="link" onclick={clear}>Clear filters</button>{/if}</div>
      </div>
    {/if}
    <div class="row between"><p class="small">{results.length} exercises{kit ? ' for your equipment' : ''}</p>{#if gym.length}<button type="button" class="link small" onclick={() => anywhere = !anywhere}>{anywhere ? 'Only my equipment' : 'Any equipment'}</button>{/if}</div>
    <ul class="list results">{#each results.slice(0, shown) as v (v.id)}<Item title={v.name} sub={alias(v) + about(v)} onclick={() => show(v)}>{#snippet end()}{#if planned.has(trackKey(v.key))}<span class="has"><Glyph name="check" size={17} /><span class="sr">Added</span></span>{:else if stars.has(v.key)}<span class="has"><Glyph name="star" size={17} /><span class="sr">Saved</span></span>{/if}{/snippet}</Item>
      {:else}<li class="item">{saved && !favorites.length ? 'Star an exercise to save it here.' : 'Nothing matches.'}</li>{/each}</ul>
    {#if results.length > shown}<button type="button" class="btn wide" onclick={() => shown += 60}>Show more</button>{/if}
    {#if query.trim()}{@render none?.(query.trim())}{/if}
  {/if}
</div>
{#if editGym}<Sheet title="My equipment" onclose={() => editGym = false}><GymEditor {gym} onchange={(next) => app.setPreference('gym', next)} /></Sheet>{/if}

<style>
  .areas { margin-inline: -20px; } .areas .row { padding-inline: 20px; gap: 6px; } .areas .btn { min-height: 38px; padding-inline: 15px; font-weight: 500; }
  @media (min-width: 900px) { .areas { margin-inline: 0; } .areas .row { padding-inline: 0; } }
  @media (min-width: 1100px) { .results { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 56px; } .results > :global(li) { border-top: var(--line); } }
</style>
