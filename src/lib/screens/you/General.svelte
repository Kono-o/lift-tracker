<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { to } from '$lib/app/nav.svelte';
  import { isNativeApp } from '$lib/native';
  import { kit } from '$lib/training/kit.svelte';
  import { BARS } from '$lib/training/plates';
  import { fromDisplayLoad, toDisplayLoad } from '$lib/units';
  import Item from '$lib/ui/Item.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Switch from '$lib/ui/Switch.svelte';
  import GymEditor from '../shared/GymEditor.svelte';
  /** How the app behaves. Kept with the account, so every device agrees. */
  const app = useApp(), p = $derived(app.preferences);
  const bar = $derived.by(() => { const now = toDisplayLoad(p.bar_kg, p.load_units), all: readonly number[] = BARS[p.load_units]; return all.reduce((a, b) => Math.abs(b - now) < Math.abs(a - now) ? b : a, all[0]); });
</script>
<Section title="Units and calendar"><div class="list">
  <Pick inline label="Weights in the gym" options={[['kg', 'Kilograms'], ['lb', 'Pounds']]} value={p.load_units} onpick={(v) => app.setPreference('load_units', v)} />
  <Pick inline label="Body weight and height" options={[['metric', 'Metric'], ['imperial', 'Imperial']]} value={p.body_units} onpick={(v) => app.setPreference('body_units', v)} />
  <Pick inline label="Week starts on" options={[[1, 'Monday'], [0, 'Sunday']]} value={p.week_starts_on} onpick={(v) => app.setPreference('week_starts_on', v as 0 | 1)} /></div></Section>
<Section title="During a workout"><div class="list">
  <Switch label="Automatic rest timer" help="Starts after each logged set" on={p.auto_rest_timer} onchange={(v) => app.setPreference('auto_rest_timer', v)} />
  <Switch label="Keep the screen on" on={p.keep_awake !== false} onchange={(v) => app.setPreference('keep_awake', v)} />
  <Switch label="Flash when rest ends" help="The screen lights up three times" on={!!p.rest_flash} onchange={(v) => app.setPreference('rest_flash', v)} />
  <Switch label="Sounds" help="When a set is logged or a timer ends" on={p.sounds} onchange={(v) => app.setPreference('sounds', v)} />
  {#if isNativeApp()}<Switch label="Vibration" help="A small knock now and then" on={p.haptics} onchange={(v) => app.setPreference('haptics', v)} />{/if}
  {#if !kit.place}<Pick inline label={`Bar (${p.load_units})`} options={BARS[p.load_units].map((n) => [n, String(n)] as [number, string])} value={bar} onpick={(v) => app.setPreference('bar_kg', fromDisplayLoad(v, p.load_units))} />{/if}</div></Section>
<Section title="Equipment" about="Exercise suggestions and substitutes use only this.">
  <ul class="list"><Item icon="pin" title={kit.place?.name ?? 'Gyms'} sub={kit.place ? 'Plates, dumbbells, machines' : 'Get weights your gym really has'} href={kit.place ? to('you', 'gyms', kit.place.id) : to('you', 'gyms')} /></ul>
  {#if !kit.place}<GymEditor gym={p.gym} onchange={(gym) => app.setPreference('gym', gym)} />{/if}</Section>
