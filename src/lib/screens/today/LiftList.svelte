<script lang="ts">
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { nice, timer } from '$lib/app/fmt';
  import type { Brief } from '$lib/coach/session';
  import { formatLoad } from '$lib/units';
  import { kit } from '$lib/training/kit.svelte';
  import Amount from '$lib/ui/Amount.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { fitTip } from '$lib/training/places';
  import { asked, goalOf, kgOf } from './planned';
  /** The lifts of a workout, a line each: how much, how often, what it was last time and what the coach says about it. */
  let { exercises, brief = null }: { exercises: Exercise[]; brief?: Brief | null } = $props();
  const app = useApp(), lifts = $derived(asked(brief));
  const load = (ex: Exercise) => { const kg = kgOf(ex, lifts, kit.place); return kg ? formatLoad(kg, app.units) : ''; };
</script>
<ul class="list panel">{#each exercises as ex (ex.id)}{@const row = lifts.get(ex.id)}{@const title = row?.advice.title && fitTip(row.advice, ex, kit.place, app.units).title}
  <li><button type="button" class="item" onclick={() => app.openLift = { id: ex.id, name: ex.name, catalog_key: ex.catalog_key, setup_label: ex.setup_label }}><span class="grow"><span class="b">{nice(ex.name)}</span>{#if row?.last}<span class="small num">{row.last.sets.map((s) => s.seconds ? timer(s.seconds) : `${s.kg ? `${formatLoad(s.kg, app.units, false)}×` : ''}${s.reps}`).join(', ')} last time</span>{/if}
      {#if title}<span class={title === 'Load went up' ? 'sr' : 'small tip'}>{title}</span>{/if}</span>
    {#if title === 'Load went up'}<span class="up"><Glyph name="arrowUp" size={15} /></span>{/if}<span class="right num"><Amount text={load(ex) || goalOf(ex, lifts)} />{#if load(ex)}<span class="small">{goalOf(ex, lifts)}</span>{/if}{#if row?.rir != null}<span class="small">{row.rir} left in the tank</span>{/if}</span></button></li>{/each}</ul>
<style>
  .item { min-height: 62px; padding: 9px 0; line-height: 1.25; gap: 8px; } .b { font-size: 1.07rem; font-weight: 530; }
  /* It went up since last time. */
  .up { color: var(--now); align-self: flex-start; padding-top: 5px; }
  .right { display: flex; flex-direction: column; flex: none; min-width: 74px; }
  .tip { color: rgb(255 255 255 / .9); }
</style>
