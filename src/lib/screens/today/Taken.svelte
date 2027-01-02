<script lang="ts">
  import type { Exercise } from '$lib/db';
  import type { Variation } from '$lib/training/library';
  import { useApp } from '$lib/app/app.svelte';
  import { nice } from '$lib/app/fmt';
  import Notice from '$lib/ui/Notice.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import Switch from '$lib/ui/Switch.svelte';
  import Picker from '../shared/Picker.svelte';
  /** The equipment is taken and no backup is set yet. Choose one, and next time it takes a single tap. */
  let { exercise, onclose }: { exercise: Exercise; onclose: () => void } = $props();
  const app = useApp();
  let remember = $state(true);
  async function pick(choice: Exercise | Variation) {
    await app.useBackup(exercise, choice);
    if (app.sheetError) return;
    if (remember) void app.setBackup(exercise, choice);
    onclose();
  }
</script>
<Sheet title={`Instead of ${nice(exercise.name)}`} subtitle="Same sets and reps, with its own weight." {onclose} busy={app.sheetBusy} tall>
  <Notice text={app.sheetError} />
  <Switch label="Remember as its backup" on={remember} onchange={(on) => remember = on} />
  <Picker exclude={[...(app.activeWorkoutTemplate?.exercises ?? []), ...(app.sessionBase?.exercises ?? [])].map((ex) => ex.id)} like={exercise} busy={app.sheetBusy} onpick={pick} />
</Sheet>
