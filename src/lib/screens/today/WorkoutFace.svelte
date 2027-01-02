<script lang="ts">
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { toDisplayLoad } from '$lib/units';
  import Face from '$lib/ui/Face.svelte';
  /** A workout in one look: its name, what it trains, how long it takes and how much there is to move. */
  let { name, exercises, minutes, notes = [], more = [] }: { name: string; exercises: Exercise[]; minutes: number; notes?: (string | null | undefined | false)[]; more?: { value: string | number; label: string; href?: string; say?: string }[] } = $props();
  const app = useApp();
  const sets = $derived(exercises.reduce((sum, ex) => sum + ex.target_sets, 0));
  const tons = $derived(exercises.reduce((sum, ex) => sum + (ex.exercise_type === 'time' ? 0 : ex.target_sets * ex.target_reps * toDisplayLoad(ex.current_weight ?? 0, app.units)), 0));
  const stats = $derived([{ value: minutes, label: 'minutes' }, { value: sets, label: 'sets' }, ...(tons >= 100 ? [{ value: (tons / 1000).toFixed(1), label: app.units === 'lb' ? 'thousand lb' : 'tonnes' }] : []), ...more]);
</script>
<Face {name} {notes} {stats} />
