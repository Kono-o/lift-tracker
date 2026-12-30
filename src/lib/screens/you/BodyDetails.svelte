<script lang="ts">
  import { untrack } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { nav } from '$lib/app/nav.svelte';
  import { ACTIVITY_LEVELS, type Activity, type Sex } from '$lib/bodyComp';
  import { fromDisplayHeight, toDisplayHeight } from '$lib/units';
  import Field from '$lib/ui/Field.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Options from '$lib/ui/Options.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** What body fat, energy use and strength standards are worked out from. */
  const app = useApp(), task = new Task(), units = $derived(app.preferences.body_units), before = untrack(() => app.bodyProfile);
  let sex = $state<Sex | null>(before.sex), born = $state(before.date_of_birth ?? ''), height = $state<number | null>(before.height_cm), activity = $state<Activity | null>(before.activity);
  const changed = $derived(sex !== app.bodyProfile.sex || (born || null) !== app.bodyProfile.date_of_birth || height !== app.bodyProfile.height_cm || activity !== app.bodyProfile.activity);
  const save = () => task.run(() => app.persistBodyProfile({ sex, date_of_birth: born || null, height_cm: height, activity }), 'Saved');
  const high = $derived(height == null ? null : toDisplayHeight(height, units));
</script>
<Page title="Body details" parent="you">
  <p class="small">All optional, and only you can see it. It turns a weigh-in into body fat, muscle and energy use, and compares your lifts fairly.</p>
  <div class="cols half"><Section title="You">
    <Pick label="Sex" options={[['male', 'Male'], ['female', 'Female'], ['other', 'Other']]} value={sex} onpick={(v) => sex = sex === v ? null : v} />
    <Field label="Birth date"><input type="date" min="1900-01-01" max={app.REAL_TODAY_STR} bind:value={born} /></Field>
    <Num label="Height" value={high == null ? null : Math.round(high * 10) / 10} empty unit={units === 'imperial' ? 'in' : 'cm'} min={units === 'imperial' ? 20 : 50} max={units === 'imperial' ? 106 : 270} step={units === 'imperial' ? .5 : 1} onchange={(n) => height = n == null ? null : Math.round(fromDisplayHeight(n, units) * 10) / 10} />
  </Section><Section title="Everyday activity" about="Outside of training."><Options label="Everyday activity" options={ACTIVITY_LEVELS.map((l) => [l.key, l.label, l.hint] as [Activity, string, string])} value={activity ?? undefined} onpick={(v) => activity = v} /></Section></div>
  <Notice text={task.error} />
  <div class="grid2"><button type="button" class="btn" onclick={() => nav.back('you')}>{changed ? 'Discard' : 'Back'}</button><button type="button" class="btn solid" disabled={!changed || task.busy} onclick={save}>{task.busy ? 'Saving…' : 'Save'}</button></div>
</Page>
