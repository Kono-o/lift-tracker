<script lang="ts">
  import { addDays, daysBetween } from '$lib/dates';
  import { clip, nice, weekday, WEEKDAYS, weekOrder } from '$lib/app/fmt';
  import type { Slots } from '$lib/app/routines';
  import Field from '$lib/ui/Field.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  /** Which workout on which day: by weekday, or a cycle of any length that ignores the calendar. */
  let { value, templates, today, weekStart, disabled = false, onchange }: { value: Slots; templates: { id: string; name: string }[]; today: string; weekStart: 0 | 1; disabled?: boolean; onchange: (next: Slots) => void } = $props();
  const set = (i: number, id: string) => onchange({ ...value, slots: value.slots.map((slot, n) => n === i ? id || null : slot) });
  const now = $derived(value.weekly ? new Date(`${today}T12:00`).getDay() : ((daysBetween(value.anchor, today) % value.slots.length) + value.slots.length) % value.slots.length);
  function mode(weekly: boolean) {
    if (weekly === value.weekly) return;
    // Keep what is there. A cycle takes the week in order from today, a week takes the next seven days.
    const from = value.weekly ? new Date(`${today}T12:00`).getDay() : now;
    onchange(weekly ? { weekly, anchor: today, slots: Array.from({ length: 7 }, (_, d) => value.slots[(from + (d - new Date(`${today}T12:00`).getDay() + 7) % 7) % value.slots.length] ?? null) } : { weekly, anchor: today, slots: Array.from({ length: 7 }, (_, i) => value.slots[(from + i) % 7] ?? null) });
  }
  const start = (i: number) => onchange({ ...value, anchor: addDays(today, -i) });
</script>
<div class="stack">
  <Pick label="Repeats" hide {disabled} options={[['week', 'By weekday'], ['cycle', 'Cycle']]} value={value.weekly ? 'week' : 'cycle'} onpick={(v) => mode(v === 'week')} />
  <ul class="list">{#each value.weekly ? weekOrder(weekStart) : value.slots.map((_, i) => i) as i (i)}
    <li class="item" class:current={i === now}><span class="day" class:b={i === now}>{value.weekly ? clip(WEEKDAYS[i]) : `Day ${i + 1}`}{#if i === now}<br /><span class="small">today</span>{:else if !value.weekly}<br /><span class="small">{weekday(addDays(today, (i - now + value.slots.length) % value.slots.length))}</span>{/if}</span>
      <select class="grow" class:rest={!value.slots[i]} aria-label={value.weekly ? WEEKDAYS[i] : `Day ${i + 1}`} {disabled} value={value.slots[i] ?? ''} onchange={(e) => set(i, e.currentTarget.value)}><option value="">Rest</option>{#each templates as t (t.id)}<option value={t.id}>{nice(t.name)}</option>{/each}</select></li>{/each}</ul>
  {#if !value.weekly}<div class="grid2"><button type="button" class="btn" disabled={disabled || value.slots.length <= 1} onclick={() => onchange({ ...value, slots: value.slots.slice(0, -1) })}>Remove last day</button><button type="button" class="btn" disabled={disabled || value.slots.length >= 28} onclick={() => onchange({ ...value, slots: [...value.slots, null] })}>Add a day</button></div>
    <Field label="Today is"><select {disabled} value={String(now)} onchange={(e) => start(Number(e.currentTarget.value))}>{#each value.slots as slot, i}<option value={String(i)}>Day {i + 1}: {nice(templates.find((t) => t.id === slot)?.name) || 'Rest'}</option>{/each}</select></Field>{/if}
</div>
<style>
  .day { width:64px; line-height:1.3; }
  .current .day, .current .small { color:var(--h5); }
  .item { padding:5px 12px; }
  select { background:transparent; box-shadow:none; text-align:right; font-weight:530; }
  .rest { color:var(--soft); font-weight:420; }
</style>
