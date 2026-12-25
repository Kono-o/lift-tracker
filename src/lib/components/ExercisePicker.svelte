<script lang="ts">
  import type { Exercise } from '$lib/db';
  import { Search } from '@lucide/svelte';
  import { alternatives, findMovement, LIBRARY, type Movement } from '$lib/training/library';
  import { formatLoad, type LoadUnits } from '$lib/units';
  /** Own exercises first, then built-in movements. `like` narrows the list to the same muscles until a search starts. */
  let { library, exclude, like = null, units, busy = false, onpick }: {
    library: Exercise[]; exclude: string[]; like?: string | null; units: LoadUnits; busy?: boolean; onpick: (choice: Exercise | Movement) => void;
  } = $props();
  let query = $state('');
  const choices = $derived.by((): (Exercise | Movement)[] => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (name: string) => words.every((word) => name.toLowerCase().includes(word));
    const near = like ? alternatives(like, 12) : [];
    const nearIds = new Set(near.map((item) => item.id));
    const mine = library.filter((item) => !exclude.includes(item.id));
    const own = mine.filter((item) => words.length ? hit(item.name) : !like || nearIds.has(findMovement(item.name)?.id ?? 0));
    const taken = new Set(library.map((item) => item.name.trim().toLowerCase()));
    const more = (words.length ? LIBRARY.filter((item) => hit(item.name)) : near).filter((item) => !taken.has(item.name.toLowerCase()) && item.name !== like);
    return [...own, ...more].slice(0, 24);
  });
</script>

<label class="search"><Search size={17} /><input type="search" placeholder="Search exercises" aria-label="Search exercises" bind:value={query} /></label>
<ul>
  {#each choices as choice (choice.id)}
    <li><button type="button" disabled={busy} onclick={() => onpick(choice)}><strong>{choice.name}</strong>
      <span>{'exercise_type' in choice ? (choice.current_weight ? formatLoad(choice.current_weight, units) : 'Yours') : 'New'}</span></button></li>
  {:else}<li class="empty">{query ? 'Nothing matches.' : 'Search to find an exercise.'}</li>{/each}
</ul>

<style>
  .search{display:flex;align-items:center;gap:10px;padding-left:12px;border:1px solid var(--app-outline);border-radius:var(--app-radius-compact);background:var(--app-canvas);color:var(--app-fg-secondary)}
  input{flex:1;min-width:0;min-height:44px;background:none;color:var(--app-fg-primary);font-size:16px;outline:none}.search:focus-within{border-color:var(--app-accent)}
  ul{margin-top:8px}button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:48px;padding:0 6px;border-top:1px solid var(--app-outline);text-align:left;font-size:15px}
  li:first-child button{border-top:0}button:hover:enabled{background:var(--app-surface-3)}button:disabled{opacity:.5}
  strong{font-weight:500}span,.empty{color:var(--app-fg-secondary);font-size:13px}.empty{padding:14px 6px}
</style>
