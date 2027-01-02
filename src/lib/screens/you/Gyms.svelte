<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { many } from '$lib/app/fmt';
  import { nav, to } from '$lib/app/nav.svelte';
  import { kit } from '$lib/training/kit.svelte';
  import { MAX_PLACES, newPlace, usualPlates, type Place } from '$lib/training/places';
  import Empty from '$lib/ui/Empty.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Options from '$lib/ui/Options.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  /** Every gym someone trains in, and which one they are in now. */
  const app = useApp();
  const about = (p: Place) => [p.plates.length ? many(p.plates.length, 'plate size') : '', p.dumbbells.length ? `dumbbells to ${p.dumbbells.at(-1)} ${p.unit}` : '', Object.keys(p.stacks).length ? many(Object.keys(p.stacks).length, 'machine') : ''].filter(Boolean).join(', ') || 'Nothing entered yet';
  function add() {
    const first = !kit.places.length, place = { ...newPlace(crypto.randomUUID(), first ? 'My gym' : `Gym ${kit.places.length + 1}`, app.units, first ? app.preferences.gym : []), plates: usualPlates(app.units) };
    kit.savePlace(place); app.goToPlace(place.id); nav.go(`you/gyms/${place.id}`);
  }
</script>
<Page title="Gyms" parent="you">
  {#snippet actions()}{#if kit.places.length && kit.places.length < MAX_PLACES}<button type="button" class="btn" onclick={add}>Add</button>{/if}{/snippet}
  {#if kit.places.length}
    <p class="small">Weights and suggestions follow what the gym you are in really has.</p>
    <Section title="You are at"><Options label="Gym you are in" options={[...kit.places.map((p) => [p.id, p.name] as [string, string]), ['', 'Somewhere else', 'Any weight goes']] as [string, string, string?][]} value={kit.place?.id ?? ''} onpick={(id) => app.goToPlace(id || null)} /></Section>
    <Section title="What they have"><ul class="list">{#each kit.places as p (p.id)}<Item title={p.name} sub={about(p)} href={to('you', 'gyms', p.id)} />{/each}</ul></Section>
  {:else}<Empty title="No gym yet" text="Enter your plates, dumbbells and machines once. You are never told to lift a weight that is not there."><button type="button" class="btn solid" onclick={add}>Add your gym</button></Empty>{/if}
</Page>
