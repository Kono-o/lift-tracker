<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { nice } from '$lib/app/fmt';
  import { nav } from '$lib/app/nav.svelte';
  import { ageFromDob, ageYearsDecimal } from '$lib/age';
  import { canDerive } from '$lib/bodyComp';
  import { BODY_METRICS, deriveBodyReading, formatMeasuredAt, formatMetric, metricTier, metricValueOf, TIER_HINT, TIER_LABEL, toLocalInputValue } from '$lib/bodyHistory';
  import { CAPTURE_VERSION_STAGED, type BodyReading, type BodyReadingInput } from '$lib/bodySanitize';
  import { hapticMedium, hapticSuccess, hapticWarning } from '$lib/haptics';
  import { createScaleClient } from '$lib/scale';
  import type { ScaleClientState } from '$lib/scale/client';
  import { deviceBadge, deviceTail, deviceTitle, type ScaleDevice } from '$lib/scale/discovery';
  import type { ScaleReading, ScaleStage, SettleMetric } from '$lib/scale/session';
  import { playSetLogged } from '$lib/sounds';
  import { fromDisplayMass, massRange, massUnit, toDisplayMass } from '$lib/units';
  import Field from '$lib/ui/Field.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { explain } from '$lib/ui/task.svelte';
  /** One weigh-in: from a Bluetooth scale, or typed in. Only a number that held still can be saved, and each result says how it was made. */
  let { editing = null, manual = false, onclose }: { editing?: BodyReading | null; manual?: boolean; onclose: () => void } = $props();
  const app = useApp(), units = $derived(app.preferences.body_units), profile = $derived(app.bodyProfile);
  type Progress = { have: number; need: number; value: number | null };
  const unsettled = (): Record<SettleMetric, Progress> => ({ heart_rate: { have: 0, need: 0, value: null }, impedance: { have: 0, need: 0, value: null } });
  let client = $state.raw<ReturnType<typeof createScaleClient> | null>(null);
  let stage = $state<ScaleClientState>('idle'), part = $state<ScaleStage>('weigh'), devices = $state.raw<ScaleDevice[]>([]), scanning = $state(false);
  let live = $state({ kg: 0, bpm: null as number | null, ohms: null as number | null }), locked = $state<number | null>(null), reading = $state.raw<ScaleReading | null>(null), at = $state('');
  let label = $state<string | null>(null), battery = $state<number | null>(null), error = $state(''), saving = $state(false), settle = $state(unsettled());
  // svelte-ignore state_referenced_locally
  let typing = $state(manual || !!editing);
  let weight = $state(''), pulse = $state(''), when = $state(toLocalInputValue(new Date().toISOString()));
  untrack(() => { if (editing) { weight = toDisplayMass(editing.weight_kg, units).toFixed(1); pulse = editing.heart_rate != null ? String(editing.heart_rate) : ''; when = toLocalInputValue(editing.measured_at); } });
  onMount(() => {
    const scale = createScaleClient();
    client = scale; devices = scale.devices; scanning = scale.scanning;
    if (!scale.supported()) typing = true;
    const off = [
      scale.on('state', (next) => { stage = next; if (next === 'error') void hapticWarning(); }), scale.on('device', (name) => { label = name; }), scale.on('battery', (level) => { battery = level; }), scale.on('stage', (next) => { part = next; }),
      scale.on('devices', (next) => { devices = next; }), scale.on('scanning', (next) => { scanning = next; }), scale.on('settle', (e) => { settle[e.metric] = { have: e.have, need: e.need, value: e.value }; }),
      scale.on('live', (frame) => { live = { kg: frame.weightKg, bpm: frame.heartRate, ohms: frame.impedanceOhms }; }),
      scale.on('locked', (held) => { locked = held.weightKg; void hapticMedium(); playSetLogged(); }),
      scale.on('complete', (done) => { reading = done; at = new Date().toISOString(); void hapticSuccess(); playSetLogged(); }),
      scale.on('error', (cause) => { error = cause.message || 'Could not read the scale.'; })
    ];
    // Without a tap a browser may refuse to look. That is not an error.
    if (!typing && scale.supported() && scale.canDiscover()) void scale.scan();
    return () => { for (const stop of off) stop(); scale.dispose(); };
  });
  function reset() { part = 'weigh'; live = { kg: 0, bpm: null, ohms: null }; locked = null; reading = null; label = null; battery = null; error = ''; settle = unsettled(); }
  /** Must run inside the tap: a browser only opens its picker then. The client keeps its own error. */
  const begin = async (device?: ScaleDevice) => { reset(); try { await (device ? client?.connectTo(device) : client?.start()); } catch { /* Shown through `error`. */ } };
  const again = () => { client?.stop(); reset(); void client?.scan(); };
  const kg = $derived(reading?.weightKg ?? locked ?? live.kg);
  const capturing = $derived(!reading && ['choosing', 'connected', 'weighing'].includes(stage));
  const captured = $derived.by((): BodyReading | null => reading ? { id: 'pending', user_id: 'pending', measured_at: at, weight_kg: Math.round(reading.weightKg * 1000) / 1000, heart_rate: reading.heartRate, impedance_ohms: reading.impedanceOhms, impedance_source: reading.impedanceSource, captured_version: CAPTURE_VERSION_STAGED, source: 'scale', device_label: label, profile_snapshot: { ...profile } } : null);
  const results = $derived.by(() => { if (!captured) return []; const row = deriveBodyReading(captured, profile); return BODY_METRICS.slice(1).flatMap((metric) => { const value = metricValueOf(row, metric.key), tier = metricTier(row, metric.key); return value == null && tier !== 'measured' ? [] : [{ metric, tier, text: value == null ? 'not sent' : formatMetric(metric.key, value, units) }]; }); });
  const ready = $derived(canDerive({ sex: profile.sex, heightCm: profile.height_cm, ageYears: ageYearsDecimal(ageFromDob(profile.date_of_birth)) }));
  const says = $derived(stage === 'choosing' ? 'Pick your scale in the window that opened.' : stage === 'connected' ? 'Connected. Step onto the scale.' : part === 'composition' ? 'Stand still. Measuring resistance.' : part === 'heart' ? 'Stand still. Finding your pulse.' : 'Stand still while the weight settles.');
  const signal = (progress: Progress, now: number | null, unit: string) => locked == null ? 'after the weight' : progress.need > 0 && progress.have >= progress.need ? `${Math.round(progress.value ?? now ?? 0)} ${unit}` : (progress.value ?? now) != null ? `${Math.round(progress.value ?? now!)} ${unit}, ${progress.have} of ${progress.need} steady` : 'listening';
  const typedKg = $derived.by(() => {
    const raw = weight.trim().replace(',', '.');
    if (!/^\d+(?:\.\d{1,3})?$/.test(raw)) return null;
    // Changing only the time or pulse keeps the full original measurement.
    if (editing && raw === toDisplayMass(editing.weight_kg, units).toFixed(1)) return editing.weight_kg;
    const n = Number(raw); if (n <= 0 || n > massRange(units).max) return null;
    const value = Math.round(fromDisplayMass(n, units) * 1000) / 1000; return value > 0 && value <= 500 ? value : null;
  });
  const typedPulse = $derived(!pulse.trim() ? null : /^\d{2,3}$/.test(pulse.trim()) && Number(pulse) >= 20 && Number(pulse) <= 260 ? Number(pulse) : undefined);
  const typedAt = $derived.by(() => { if (editing && when === toLocalInputValue(editing.measured_at)) return editing.measured_at; const date = new Date(when); return !when || !Number.isFinite(date.getTime()) || date.getTime() > Date.now() + 60_000 || toLocalInputValue(date.toISOString()) !== when.slice(0, 16) ? null : date.toISOString(); });
  const can = $derived(!saving && (typing ? typedKg != null && typedPulse !== undefined && typedAt != null : !!captured));
  async function save() {
    if (!can) return;
    const input: BodyReadingInput = typing
      ? { id: editing?.id ?? null, weight_kg: typedKg!, heart_rate: typedPulse ?? null, impedance_ohms: editing?.impedance_ohms ?? null, impedance_source: editing?.impedance_source ?? null, captured_version: editing?.captured_version ?? null, source: editing?.source ?? 'manual', device_label: editing?.device_label ?? null, measured_at: typedAt! }
      : { weight_kg: captured!.weight_kg, heart_rate: captured!.heart_rate, impedance_ohms: captured!.impedance_ohms, impedance_source: captured!.impedance_source, captured_version: CAPTURE_VERSION_STAGED, capture: reading!.finishedBy ? { frames: reading!.frames, raw: reading!.impedanceRaw, ended: reading!.finishedBy } : null, source: 'scale', device_label: label, measured_at: at };
    saving = true; error = '';
    try { await app.persistBodyReading(input); client?.stop(); void hapticSuccess(); onclose(); } catch (cause) { error = explain(cause); void hapticWarning(); } finally { saving = false; }
  }
  const BADGE = { USED: 'Last used', PAIRED: 'Paired', SAVED: 'Saved', NEARBY: 'Nearby' };
</script>
{#snippet face(warm: number)}<div class="field face"><Glow family="orchid" {warm} /><p class="num">{kg > 0 ? toDisplayMass(kg, units).toFixed(1) : '0.0'}<span>{massUnit(units)}</span></p></div>{/snippet}
{#snippet actions()}
  {#if typing}<button type="button" class="btn" onclick={onclose}>Cancel</button><button type="button" class="btn solid" disabled={!can} onclick={save}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Save'}</button>
  {:else if reading}<button type="button" class="btn" disabled={saving} onclick={again}>Measure again</button><button type="button" class="btn solid" disabled={!can} onclick={save}>{saving ? 'Saving…' : 'Save'}</button>
  {:else}<button type="button" class="btn" onclick={() => { client?.stop(); reset(); }}>Cancel</button>{/if}
{/snippet}
<Sheet title={editing ? 'Edit weigh-in' : 'Weigh in'} subtitle={!typing && label ? `${label}${battery != null ? `, battery ${battery}%` : ''}` : ''} {onclose} busy={saving} footer={typing || reading || capturing ? actions : undefined}>
  <Notice text={error} />
  {#if typing}
    {#if editing}<p class="small">The {editing.source === 'scale' ? editing.device_label ?? 'scale' : 'typed'} reading from {formatMeasuredAt(editing.measured_at)}.</p>{:else if client && !client.supported()}<p class="small">{client.unsupportedReason() ?? 'Scales are not available here.'}</p>{/if}
    <!-- svelte-ignore a11y_autofocus -->
    <Field label={`Weight (${massUnit(units)})`}><input class="weight num" inputmode="decimal" autocomplete="off" autofocus placeholder="0.0" bind:value={weight} onkeydown={(e) => { if (e.key === 'Enter') void save(); }} /></Field>
    <Field label="Heart rate (bpm)" help="Optional"><input inputmode="numeric" autocomplete="off" bind:value={pulse} /></Field>
    <Field label="When"><input type="datetime-local" bind:value={when} /></Field>
    {#if weight && typedKg == null}<p class="small b">Enter a weight up to {massRange(units).max} {massUnit(units)}.</p>{:else if typedPulse === undefined}<p class="small b">Enter a pulse from 20 to 260, or leave it empty.</p>{:else if typedAt == null}<p class="small b">Choose a time up to now.</p>{/if}
    {#if !editing && client?.supported()}<button type="button" class="link" onclick={() => { typing = false; reset(); if (client?.canDiscover()) void client.scan(); }}>Use a Bluetooth scale</button>{/if}
  {:else if reading}
    {@render face(1)}
    <dl class="tiles">{#each results as row (row.metric.key)}<div title={`${row.metric.hint} ${TIER_HINT[row.tier]}`}><dt>{nice(row.metric.label)}</dt><dd>{row.text}</dd>{#if row.text !== 'not sent'}<span class="small">{TIER_LABEL[row.tier]}</span>{/if}</div>{/each}</dl>
    {#if !ready}<button type="button" class="btn wide" onclick={() => { onclose(); nav.go('you/body'); }}>Add sex, birth date and height for body fat and more</button>{/if}
    <button type="button" class="link" onclick={() => { weight = toDisplayMass(kg, units).toFixed(1); typing = true; }}>Numbers look wrong? Type them in</button>
  {:else if capturing}
    {@render face(locked != null ? .85 : live.kg > 0 ? .5 : .18)}
    <p role="status">{says}</p>
    <ul class="list"><li class="item"><span class="grow b">Weight</span>{locked != null ? 'Locked' : live.kg > 0 ? 'settling' : 'waiting'}</li><li class="item"><span class="grow b">Heart rate</span>{signal(settle.heart_rate, live.bpm, 'bpm')}</li><li class="item"><span class="grow b">Resistance</span>{signal(settle.impedance, live.ohms, 'Ω')}</li></ul>
  {:else}
    <p>Switch the scale on and step on it once to wake it.</p>
    <Section title="Scales">{#snippet action()}<button type="button" class="link small" disabled={scanning} onclick={() => client?.scan()}>{scanning ? 'Looking…' : 'Look again'}</button>{/snippet}
      <ul class="list">{#each devices as device (device.id)}<Item title={deviceTitle(device)} sub={[BADGE[deviceBadge(device)], deviceTail(device)].filter(Boolean).join(', ')} disabled={!client?.canPickById()} onclick={() => begin(device)} />{:else}<li class="item">{scanning ? 'Looking for scales…' : 'No scale found yet.'}</li>{/each}</ul></Section>
    <button type="button" class="btn wide" onclick={() => begin()}>{client?.transportKind === 'sim' ? 'Use the simulated scale' : 'Choose from the Bluetooth list'}</button>
    <button type="button" class="btn wide" onclick={() => { typing = true; error = ''; }}>Type it in</button>
  {/if}
</Sheet>
<style>
  .face { flex: none; height: 210px; display: flex; align-items: flex-end; gap: 10px; padding: 24px; } .face p { display: flex; align-items: baseline; gap: 8px; font-size: 4.86rem; font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; line-height: .9; } .face span { font-size: 1.3rem; font-weight: 500; letter-spacing: -.02em; }
  .weight { font-size: 3.06rem !important; font-stretch: 125%; font-weight: 360 !important; letter-spacing: -.012em; min-height: 78px !important; border-radius: 24px !important; text-align: center; }
</style>
