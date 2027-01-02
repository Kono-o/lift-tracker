<script lang="ts">
  import Glyph from '$lib/ui/Glyph.svelte';
  import { useApp } from '$lib/app/app.svelte';
  import { nice, timer } from '$lib/app/fmt';
  import { targetText, type Row } from '$lib/app/routines';
  import { applyDraftExerciseType, MAX_SETS } from '$lib/exerciseSanitize';
  import { takesWeight, variationOf } from '$lib/training/library';
  import { formatLoad, fromDisplayLoad, toDisplayLoad } from '$lib/units';
  import Field from '$lib/ui/Field.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Switch from '$lib/ui/Switch.svelte';
  import Backup from '../shared/Backup.svelte';
  /** One exercise of a workout: a line that opens into its targets. */
  let { row, place, count, open, shared, ontoggle, onchange, onmove, onremove, onswap, onversion }: {
    row: Row; place: number; count: number; open: boolean; /** Other workouts that use the same exercise. */ shared: string[];
    ontoggle: () => void; onchange: (next: Row) => void; onmove: (by: number) => void; onremove: () => void; onswap: () => void; onversion: () => void;
  } = $props();
  const app = useApp(), timed = $derived(row.exercise_type === 'time'), rest = $derived((row.rest_minutes || 0) * 60 + (row.rest_seconds || 0)), length = $derived((row.target_minutes || 0) * 60 + (row.target_seconds || 0));
  const v = $derived(variationOf(row)), loads = $derived(!timed || (app.withCatalog && takesWeight(v)));
  const put = (change: Partial<Row>) => onchange({ ...row, ...change });
  const line = $derived([targetText(row), row.current_weight ? formatLoad(row.current_weight, app.units) : '', rest ? `rest ${timer(rest)}` : '', row.setup_label ?? ''].filter(Boolean).join(', '));
  function type(next: 'reps' | 'time') { const copy = { ...row }; applyDraftExerciseType(copy, next); if (next === 'time') copy.target_reps_max = null; onchange(copy); }
</script>
<li class:open>
  <button type="button" class="head" aria-expanded={open} onclick={ontoggle}><span class="grow"><span class="b">{nice(row.name) || 'New exercise'}</span><span class="small num">{line}</span></span>{#if row.linked && place < count - 1}<span class="tag">Superset</span>{/if}{#if open}<Glyph name="chevronUp" size={18} />{:else}<Glyph name="chevronDown" size={18} />{/if}</button>
  {#if open}
    {#if !row.catalog_key}<Field label="Name"><input maxlength="40" value={row.name} onchange={(e) => put({ name: e.currentTarget.value })} /></Field><Pick label="Counted in" options={[['reps', 'Reps'], ['time', 'Time']]} value={row.exercise_type} onpick={type} />{/if}
    <div class="grid2">
      <Num label="Sets" whole min={1} max={MAX_SETS} value={row.target_sets} onchange={(n) => put({ target_sets: n ?? 1 })} />
      {#if timed}<Num label="Seconds" whole min={1} max={5999} step={5} value={length} onchange={(n) => put({ target_minutes: Math.floor((n ?? 30) / 60), target_seconds: (n ?? 30) % 60 })} />
      {:else}<Num label="Reps" whole min={1} max={999} value={row.target_reps} onchange={(n) => put({ target_reps: n ?? 1, ...(row.target_reps_max && row.target_reps_max <= (n ?? 1) ? { target_reps_max: null } : {}) })} />
        <Num label="Up to" whole empty min={1} max={999} placeholder="No range" value={row.target_reps_max} onchange={(n) => put({ target_reps_max: n && n > row.target_reps ? n : null })} />{/if}
      {#if loads}<Num label="Weight" unit={app.units} empty max={toDisplayLoad(500, app.units)} step={app.units === 'lb' ? 5 : 2.5} placeholder="Later" value={row.current_weight == null ? null : toDisplayLoad(row.current_weight, app.units)} onchange={(n) => put({ current_weight: n == null ? null : Math.min(500, fromDisplayLoad(n, app.units)) })} />{/if}
      {#if timed}<Num label="Add when done" unit="s" max={1000} step={5} value={row.increment} onchange={(n) => put({ increment: n ?? 0 })} />
      {:else}<Num label="Add when done" unit={app.units} max={toDisplayLoad(100, app.units)} step={app.units === 'lb' ? 2.5 : 1.25} value={toDisplayLoad(row.increment, app.units)} onchange={(n) => put({ increment: fromDisplayLoad(n ?? 0, app.units) })} />{/if}
      <Num label="Rest" unit="s" whole max={5999} step={15} value={rest} onchange={(n) => put({ rest_minutes: Math.floor((n ?? 0) / 60), rest_seconds: (n ?? 0) % 60 })} />
    </div>
    {#if row.target_reps_max}<p class="small">Reps climb from {row.target_reps} to {row.target_reps_max}. Then the weight goes up and reps start over.</p>{/if}
    <div class="list">{#if place < count - 1}<Switch label="Superset with the next one" help="Go straight to the next exercise and rest after it" on={row.linked} onchange={(linked) => put({ linked })} />{/if}
      {#if shared.length || row.own}<Switch label="Targets only for this workout" help={shared.length ? `Also used in ${shared.map(nice).join(', ')}. Off means they share one weight and one set of targets.` : ''} on={row.own} onchange={(own) => put({ own })} />{/if}</div>
    {#if row.name}<Backup lift={row} />{/if}
    {#if v}<button type="button" class="btn wide" onclick={onversion}>Version and how to</button>{/if}
    <div class="row wrap"><button type="button" class="btn icon box" aria-label="Move up" disabled={place === 0} onclick={() => onmove(-1)}><Glyph name="arrowUp" size={18} /></button><button type="button" class="btn icon box" aria-label="Move down" disabled={place === count - 1} onclick={() => onmove(1)}><Glyph name="arrowDown" size={18} /></button>
      <button type="button" class="btn grow" onclick={onswap}>Swap</button><button type="button" class="btn grow" onclick={onremove}>Remove</button></div>
  {/if}
</li>
<style>
  li { display: flex; flex-direction: column; gap: 18px; transition: padding .3s var(--out); } .open { padding: 6px 0 30px; }
  .head { display: flex; align-items: center; gap: 12px; min-height: 72px; transition: opacity .2s; } .head:active { opacity: .6; } .head .grow { display: flex; flex-direction: column; gap: 2px; } .head .b { font-size: 1.1rem; letter-spacing: -.015em; transition: font-size .3s var(--out); } .open .head .b { font-size: 1.5rem; font-weight: 520; line-height: 1.15; } .head > :global(svg) { color: var(--soft); }
</style>
