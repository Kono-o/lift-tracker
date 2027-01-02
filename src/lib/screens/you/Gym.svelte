<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { nice } from '$lib/app/fmt';
  import { nav } from '$lib/app/nav.svelte';
  import { kit } from '$lib/training/kit.svelte';
  import { identityOf } from '$lib/training/library';
  import { BAR_KINDS, MAX_PAIRS, readSteps, showSteps, usualPlates, USUAL_BARS, type BarKind, type Place } from '$lib/training/places';
  import { PLATES } from '$lib/training/plates';
  import type { LoadUnits } from '$lib/units';
  import { confirm } from '$lib/ui/ask.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import GymEditor from '../shared/GymEditor.svelte';
  /** One gym. Changes are kept as they are made. */
  let { id }: { id: string } = $props();
  const app = useApp(), place = $derived(kit.places.find((p) => p.id === id) ?? null);
  let wrong = $state('');
  // Rare sizes show up once they are entered.
  const SIZES = { kg: [25, 20, 15, 10, 5, 2.5, 1.25, 1, 0.5], lb: [55, 45, 35, 25, 10, 5, 2.5, 1.25] } as const;
  const sizes = $derived(place ? [...new Set([...SIZES[place.unit], ...PLATES[place.unit], ...place.plates.map(([size]) => size)])].sort((a, b) => b - a) : []);
  const pairs = (size: number) => place?.plates.find(([s]) => s === size)?.[1] ?? 0;
  const bars = $derived((Object.keys(BAR_KINDS) as BarKind[]).filter((kind) => !place?.kit.length || place.kit.includes(kind)));
  const has = (name: string) => !place?.kit.length || place.kit.includes(name);
  const PRESET: Record<LoadUnits, [string, string][]> = { kg: [['2-50/2', '2 to 50'], ['2.5-50/2.5', '2.5 to 50'], ['1-10/1, 12-40/2', 'Small steps first']], lb: [['5-100/5', '5 to 100'], ['5-50/5', '5 to 50']] };
  const names = $derived(new Map(app.exerciseLibrary.map((ex) => [identityOf(ex), nice(ex.name)])));
  function put(change: Partial<Place>) {
    if (!place) return;
    kit.savePlace({ ...place, ...change });
    if (kit.place?.id !== id) return;
    if (change.kit) app.setPreference('gym', change.kit);
    app.refitSession();
  }
  const setPairs = (size: number, n: number) => put({ plates: [...place!.plates.filter(([s]) => s !== size), ...(n ? [[size, n] as [number, number]] : [])] });
  async function unit(next: LoadUnits) {
    if (!place || next === place.unit) return;
    if ((place.dumbbells.length || Object.keys(place.stacks).length) && !(await confirm({ title: 'Change the unit?', body: 'Plates, dumbbells and machines of this gym start over.', yes: 'Change it', no: 'Keep it' }))) return;
    put({ unit: next, bars: { ...USUAL_BARS[next] }, plates: usualPlates(next), dumbbells: [], stacks: {} });
  }
  function read(text: string, done: (list: number[]) => void) {
    const list = readSteps(text);
    wrong = list ? '' : 'Write the weights like 5, 10, 15 or 5-100/5.';
    if (list) done(list);
  }
  async function drop() {
    if (!place || !(await confirm({ title: `Delete ${place.name}?`, body: 'Your workouts stay as they are.', yes: 'Delete gym', no: 'Keep it' }))) return;
    kit.dropPlace(id); app.refitSession(); nav.replace('you/gyms');
  }
</script>
{#if !place}<Page title="Gym" parent="you/gyms"><Empty title="This gym is gone" text="It may have been deleted on another device."><a class="btn" href="#/you/gyms">All gyms</a></Empty></Page>
{:else}<Page title={place.name} sub={kit.place?.id === id ? 'You are here' : ''} parent="you/gyms">
  {#snippet actions()}{#if kit.place?.id !== id}<button type="button" class="btn solid" onclick={() => app.goToPlace(id)}>I'm here</button>{/if}{/snippet}
  <Notice text={wrong} />
  <div class="cols half"><div class="stack loose">
    <div class="stack"><Field label="Name"><input maxlength="30" autocomplete="off" value={place.name} onchange={(e) => { if (e.currentTarget.value.trim()) put({ name: e.currentTarget.value }); else e.currentTarget.value = place!.name; }} /></Field>
      <Pick label="Printed on the weights" options={[['kg', 'Kilograms'], ['lb', 'Pounds']]} value={place.unit} onpick={unit} /></div>
    {#if bars.length}<Section title="Plates" about="Pairs of each size. Leave all at 0 if any weight can be made.">
      <ul class="plates">{#each sizes as size (size)}<li class:none={!pairs(size)}><span class="num b">{size}</span><button type="button" aria-label={`Fewer pairs of ${size} ${place.unit}`} disabled={!pairs(size)} onclick={() => setPairs(size, pairs(size) - 1)}>−</button><span class="num" role="status" aria-label={`${pairs(size)} pairs of ${size} ${place.unit}`}>{pairs(size)}</span><button type="button" aria-label={`More pairs of ${size} ${place.unit}`} disabled={pairs(size) >= MAX_PAIRS} onclick={() => setPairs(size, pairs(size) + 1)}>+</button></li>{/each}</ul></Section>
    <Section title="Bars"><div class="grid2">{#each bars as kind (kind)}<Num label={BAR_KINDS[kind]} unit={place.unit} min={0} max={place.unit === 'lb' ? 150 : 70} step={place.unit === 'lb' ? 5 : 2.5} value={place.bars[kind]} onchange={(n) => put({ bars: { ...place!.bars, [kind]: n ?? 0 } })} />{/each}</div></Section>{/if}
    {#if has('dumbbell')}<Section title="Dumbbells"><Field label={`Weight of one (${place.unit})`}><input autocomplete="off" placeholder="5, 7.5, 10 or 2-40/2" value={showSteps(place.dumbbells)} onchange={(e) => read(e.currentTarget.value, (dumbbells) => put({ dumbbells }))} /></Field>
      <div class="chips">{#each PRESET[place.unit] as [text, label]}<button type="button" class="btn" aria-pressed={showSteps(place.dumbbells) === text} onclick={() => read(text, (dumbbells) => put({ dumbbells }))}>{label}</button>{/each}</div></Section>{/if}
    <Section title="Machines" about="Open a machine or cable exercise and set its stack under Loading.">{#if Object.keys(place.stacks).length}{#each Object.entries(place.stacks) as [key, list] (key)}<Field label={`${names.get(key) ?? 'Exercise'} (${place.unit})`}><input autocomplete="off" value={showSteps(list)} onchange={(e) => read(e.currentTarget.value, (next) => { const { [key]: _, ...others } = place!.stacks; put({ stacks: next.length > 1 ? { ...others, [key]: next } : others }); })} /></Field>{/each}{/if}</Section>
  </div>
  <div class="stack loose"><Section title="Equipment" about="Suggestions and substitutes use only this."><GymEditor gym={place.kit} onchange={(list) => put({ kit: list })} /></Section>
    <button type="button" class="btn danger" style="align-self:flex-start" onclick={drop}>Delete this gym</button></div></div>
</Page>{/if}
<style>
  .plates { display: grid; } .plates li { display: flex; align-items: center; min-height: 52px; border-top: var(--line); } .plates li:first-child { border: 0; }
  .plates li > :first-child { flex: 1; font-size: 1.15rem; } .plates [role=status] { width: 40px; text-align: center; font-size: 1.15rem; font-weight: 540; }
  .plates button { width: 44px; height: 44px; border-radius: 50%; background: var(--control); text-align: center; font-size: 1.3rem; transition: transform .2s var(--out); } .plates button:active { transform: scale(.9); } .plates button:disabled { opacity: .3; } .none > span { color: var(--faint); }
</style>
