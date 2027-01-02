<script lang="ts">
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { nice } from '$lib/app/fmt';
  import { kit } from '$lib/training/kit.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import Picker from './Picker.svelte';
  /** What to do when the equipment of this lift is taken. Kept for the lift, in every workout that has it. */
  let { lift }: { lift: Exercise } = $props();
  const app = useApp(), now = $derived(kit.backupFor(lift, app.exerciseLibrary));
  let open = $state(false);
</script>
<ul class="list"><Item title="If it's taken" sub={now ? nice(now.name) : 'Choose a backup'} onclick={() => open = true} /></ul>
{#if open}<Sheet title={`Backup for ${nice(lift.name)}`} subtitle="One tap away when the equipment is taken." onclose={() => open = false} tall>
  {#if now}<button type="button" class="btn wide" onclick={() => { void app.setBackup(lift, null); open = false; }}>Remove {nice(now.name)}</button>{/if}
  <Picker exclude={[lift.id, ...(now ? [now.id] : [])]} like={lift} onpick={(choice) => { void app.setBackup(lift, choice); open = false; }} />
</Sheet>{/if}
