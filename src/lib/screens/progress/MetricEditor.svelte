<script lang="ts">
  import { untrack } from 'svelte';
  import { db, type TrackedStat } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { nice } from '$lib/app/fmt';
  import { nav } from '$lib/app/nav.svelte';
  import { MAX_STAT_NAME_LEN, MAX_STAT_UNIT_LEN, MAX_STAT_VALUE, validateDraftStat } from '$lib/statSanitize';
  import { confirm } from '$lib/ui/ask.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** Make or change a metric. */
  let { stat, onclose }: { stat: Partial<TrackedStat>; onclose: () => void } = $props();
  const app = useApp(), task = new Task(), id = untrack(() => stat.id);
  let name = $state(untrack(() => nice(stat.name ?? ''))), unit = $state(untrack(() => (stat.unit ?? '').toLowerCase())), goal = $state<'none' | 'low' | 'high'>(untrack(() => stat.has_target ? stat.target_prefers_lower === false ? 'high' : 'low' : 'none')), target = $state<number | null>(untrack(() => stat.target_value ?? null)), tried = $state(false);
  const draft = $derived({ name: name.trim(), unit: unit.trim(), start_value: stat.start_value ?? 0, has_target: goal !== 'none', target_value: goal === 'none' ? null : target, target_prefers_lower: goal !== 'high', icon: stat.icon, color: stat.color });
  const wrong = $derived(app.trackedStats.some((s) => s.id !== id && s.name.toLowerCase() === draft.name.toLowerCase()) ? 'You already have a metric with this name.' : validateDraftStat(draft));
  async function save() {
    tried = true; if (wrong) return;
    const list = app.trackedStats.map((s) => s.id === id ? { ...s, ...draft } : s);
    if (await task.run(async () => app.setTrackedStats(await db.saveTrackedStats(id ? list : [...list, { ...draft, display_order: list.length }])), id ? 'Saved' : 'Metric added')) onclose();
  }
  async function erase() { if (await confirm({ title: `Delete ${nice(stat.name)}?`, body: 'Every value you logged for it is deleted too.', yes: 'Delete', no: 'Keep it' }) && await task.run(async () => app.setTrackedStats(await db.saveTrackedStats(app.trackedStats.filter((s) => s.id !== id))), 'Deleted')) { onclose(); nav.replace('progress/metrics'); } }
</script>
<Sheet title={id ? 'Edit metric' : 'New metric'} {onclose} busy={task.busy}>
  <Notice text={task.error || (tried ? wrong : '')} />
  <Field label="Name"><input maxlength={MAX_STAT_NAME_LEN} autocomplete="off" placeholder="Waist" bind:value={name} /></Field>
  <Field label="Unit" help="Optional"><input maxlength={MAX_STAT_UNIT_LEN} autocomplete="off" autocapitalize="none" placeholder="cm" bind:value={unit} /></Field>
  <Pick label="Goal" options={[['none', 'None'], ['low', 'At most'], ['high', 'At least']]} value={goal} onpick={(v) => goal = v} />
  {#if goal !== 'none'}<Num label="Goal value" value={target} empty max={MAX_STAT_VALUE} {unit} onchange={(n) => target = n} />{/if}
  {#if id}<button type="button" class="link" disabled={task.busy} onclick={erase}>Delete this metric</button>{/if}
  {#snippet footer()}<button type="button" class="btn" onclick={onclose}>Cancel</button><button type="button" class="btn solid" disabled={task.busy || !name.trim()} onclick={save}>{task.busy ? 'Saving…' : 'Save'}</button>{/snippet}
</Sheet>
