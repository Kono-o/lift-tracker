<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { BARS } from '$lib/training/plates';
  import { fromDisplayLoad, toDisplayLoad } from '$lib/units';
  import { isNativeApp } from '$lib/native';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Switch from '$lib/ui/Switch.svelte';
  import GymEditor from '../shared/GymEditor.svelte';
  /** How the app behaves. Kept with the account, so every device agrees. */
  const app = useApp(), p = $derived(app.preferences);
  const bar = $derived.by(() => { const now = toDisplayLoad(p.bar_kg, p.load_units), all: readonly number[] = BARS[p.load_units]; return all.reduce((a, b) => Math.abs(b - now) < Math.abs(a - now) ? b : a, all[0]); });
</script>
<Page title="Settings" parent="you">
  <div class="cols half"><div class="stack loose">
    <Section title="Units & calendar">
      <Pick label="Weights in the gym" options={[['kg', 'Kilograms'], ['lb', 'Pounds']]} value={p.load_units} onpick={(v) => app.setPreference('load_units', v)} />
      <Pick label="Body weight and height" options={[['metric', 'Metric'], ['imperial', 'Imperial']]} value={p.body_units} onpick={(v) => app.setPreference('body_units', v)} />
      <Pick label="Week starts on" options={[[1, 'Monday'], [0, 'Sunday']]} value={p.week_starts_on} onpick={(v) => app.setPreference('week_starts_on', v as 0 | 1)} /></Section>
    <Section title="During a workout">
      <Switch label="Automatic rest timer" help="After each logged set." on={p.auto_rest_timer} onchange={(v) => app.setPreference('auto_rest_timer', v)} />
      <Switch label="Sounds" help="When a set is logged or a timer ends." on={p.sounds} onchange={(v) => app.setPreference('sounds', v)} />
      {#if isNativeApp()}<Switch label="Vibration" on={p.haptics} onchange={(v) => app.setPreference('haptics', v)} />{/if}
      <Pick label={`Bar (${p.load_units})`} options={BARS[p.load_units].map((n) => [n, String(n)] as [number, string])} value={bar} onpick={(v) => app.setPreference('bar_kg', fromDisplayLoad(v, p.load_units))} /></Section>
  </div>
  <Section title="Equipment" about="Used for exercise suggestions and substitutions."><GymEditor gym={p.gym} onchange={(gym) => app.setPreference('gym', gym)} /></Section></div>
</Page>
