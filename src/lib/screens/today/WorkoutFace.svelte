<script lang="ts">
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { toDisplayLoad } from '$lib/units';
  import Poster from '$lib/ui/Poster.svelte';
  import Ring from '$lib/ui/Ring.svelte';
  import type { Lift } from '$lib/ui/ring';
  /** A workout in one look: its name, every set of it as a bar on a ring, how long it takes and how much there is to move. */
  let { name, exercises, lifts, minutes, notes = [], more = [], chosen = $bindable(-1), node = $bindable(), lit = true }: { name: string; exercises: Exercise[]; lifts: Lift[]; minutes: number; notes?: (string | null | undefined | false)[]; more?: { value: string | number; label: string; href?: string; say?: string }[]; chosen?: number; /** Where the light draws the ring. */ node?: HTMLElement; lit?: boolean } = $props();
  const app = useApp();
  const sets = $derived(exercises.reduce((sum, ex) => sum + ex.target_sets, 0));
  const tons = $derived(exercises.reduce((sum, ex) => sum + (ex.exercise_type === 'time' ? 0 : ex.target_sets * ex.target_reps * toDisplayLoad(ex.current_weight ?? 0, app.units)), 0));
  const stats = $derived([{ value: sets, label: 'sets' }, ...(tons >= 100 ? [{ value: (tons / 1000).toFixed(1), label: app.units === 'lb' ? 'thousand lb' : 'tonnes' }] : [{ value: exercises.length, label: 'exercises' }]), ...more]);
</script>
<Poster {name} {notes} {stats}>{#if lifts.length}<Ring {lifts} value={minutes} label="minutes" {lit} bind:chosen bind:node />{/if}</Poster>
