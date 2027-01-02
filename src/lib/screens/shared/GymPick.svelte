<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { kit } from '$lib/training/kit.svelte';
  import { nav } from '$lib/app/nav.svelte';
  import Options from '$lib/ui/Options.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  /** Which gym this is. Loads of lifts that have not started change with it. */
  let { onclose }: { onclose: () => void } = $props();
  const app = useApp();
</script>
<Sheet title="Where are you?" subtitle="Weights are rounded to what that gym has." {onclose}>
  <Options label="Gym" options={[...kit.places.map((p) => [p.id, p.name] as [string, string]), ['', 'Somewhere else', 'Any weight goes']] as [string, string, string?][]} value={kit.place?.id ?? ''} onpick={(id) => { app.goToPlace(id || null); onclose(); }} />
  <button type="button" class="btn wide" onclick={() => { onclose(); nav.go('you/gyms'); }}>{kit.places.length ? 'Edit gyms' : 'Add a gym'}</button>
</Sheet>
