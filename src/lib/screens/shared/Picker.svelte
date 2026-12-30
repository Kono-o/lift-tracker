<script lang="ts">
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { nice } from '$lib/app/fmt';
  import { likeness, search, split, swaps, trackKey, type Variation } from '$lib/catalog/engine';
  import { identityOf, muscleName, variationOf } from '$lib/training/library';
  import { formatLoad } from '$lib/units';
  import Item from '$lib/ui/Item.svelte';
  /** Quick choice of one exercise: own ones first, then the catalog. `like` narrows the list to the same muscles until a search starts. */
  let { exclude, like = null, busy = false, onpick, extra }: { exclude: string[]; like?: Exercise | null; busy?: boolean; onpick: (choice: Exercise | Variation) => void; /** Offered at the end of a search, such as creating it. */ extra?: import('svelte').Snippet<[string]> } = $props();
  type Row = { id: string; name: string; note: string; choice: Exercise | Variation };
  const app = useApp(), library = $derived(app.exerciseLibrary);
  let query = $state('');
  const known = $derived(library.map((item) => ({ item, v: variationOf(item) })));
  const mineRow = (item: Exercise, note = ''): Row => ({ id: item.id, name: nice(item.name), note: [item.setup_label, note || (item.current_weight ? formatLoad(item.current_weight, app.units) : 'Yours')].filter(Boolean).join(' · '), choice: item });
  const rows = $derived.by((): Row[] => {
    const text = query.trim(), out = new Set(exclude), mine = known.filter(({ item }) => !out.has(item.id)), taken = new Set(library.map((item) => identityOf(item)));
    const kit = app.preferences.gym.length ? new Set(app.preferences.gym) : null, fresh = (v: Variation) => !taken.has(trackKey(v.key));
    if (text) {
      const found = search({ query: text }, new Set(known.flatMap(({ v }) => v ? [v.id] : []))), ids = new Set(found.slice(0, 30).map((v) => v.id)), words = text.toLowerCase().split(/\s+/);
      const own = mine.filter(({ item, v }) => words.every((word) => item.name.toLowerCase().includes(word)) || (v && ids.has(v.id)));
      return [...own.slice(0, 12).map(({ item }) => mineRow(item)), ...found.filter(fresh).map((v) => ({ id: v.key, name: v.name, note: split(v.muscles).primary.slice(0, 2).map(muscleName).join(', '), choice: v }))].slice(0, 30);
    }
    const more = (v: Variation): Row => ({ id: v.key, name: v.name, note: split(v.muscles).primary.slice(0, 2).map(muscleName).join(', '), choice: v });
    if (!like) return [...mine.slice(0, 24).map(({ item }) => mineRow(item)), ...search({ query: '', kit }).filter(fresh).slice(0, 20).map(more)];
    const from = variationOf(like);
    if (!from) return mine.slice(0, 24).map(({ item }) => mineRow(item));
    const near = swaps(from, 14, kit), why = new Map(near.map((swap) => [swap.to.id, swap.why]));
    const own = mine.flatMap(({ item, v }) => v && v.timed === from.timed && v.record.k === from.record.k && likeness(from, v) >= 0.72 ? [{ item, v }] : []).sort((a, b) => likeness(from, b.v) - likeness(from, a.v)).slice(0, 8);
    return [...own.map(({ item, v }) => mineRow(item, why.get(v.id))), ...near.filter((swap) => fresh(swap.to)).map(({ to, why }) => ({ id: to.key, name: to.name, note: why, choice: to }))];
  });
</script>
<div class="stack tight">
  <input type="search" enterkeyhint="search" placeholder="Search exercises" aria-label="Search exercises" autocomplete="off" bind:value={query} />
  <ul class="list">{#each rows as row (row.id)}<Item title={row.name} sub={row.note} disabled={busy} onclick={() => onpick(row.choice)} />{:else}<li class="item">{query ? 'Nothing matches.' : 'Search to find an exercise.'}</li>{/each}</ul>
  {#if query.trim()}{@render extra?.(query.trim())}{/if}
</div>
