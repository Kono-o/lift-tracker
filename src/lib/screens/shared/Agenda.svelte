<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { clock, dateShort, nice, span } from '$lib/app/fmt';
  import { sheets } from '$lib/app/sheets.svelte';
  import { lateText, type AgendaDay, type Item } from '$lib/coach/agenda';
  import { formatDistance } from '$lib/units';
  /** Every session of a day in order of time, with what came of it. */
  let { day, onstart }: { day: AgendaDay; onstart?: (templateId: string) => void } = $props();
  const app = useApp();
  const NAMES = { done: 'Done', active: 'Running now', skipped: 'Skipped', missed: 'Missed', excused: 'Excused', moved: 'Moved', late: 'Late', due: 'To do', ahead: '', extra: 'Not planned' };
  const say = (item: Item) => [item.planned?.start != null ? `${clock(item.planned.start)}${item.planned.timed === 'usual' ? ' as usual' : ''}` : item.done?.start != null ? clock(item.done.start) : '', item.state === 'moved' && item.moved_to ? `done ${dateShort(item.moved_to)}` : NAMES[item.state], item.state !== 'ahead' ? lateText(item) ?? '' : '', item.done?.minutes ?? item.planned?.minutes ? span(item.done?.minutes ?? item.planned?.minutes) : '', item.done?.distance_m ?? item.planned?.distance_m ? formatDistance((item.done?.distance_m ?? item.planned?.distance_m)!, app.units) : '', item.planned?.note ?? ''].filter(Boolean).filter((v, i, all) => all.indexOf(v) === i).join(' · ');
  const open = (item: Item) => { const log = item.done?.log; if (log && item.state !== 'active' && item.state !== 'skipped') app.showLog(log); else if (item.planned && item.date >= app.REAL_TODAY_STR && !item.done) sheets.open({ kind: 'plan', date: item.date, planned: item.planned }); };
  const can = (item: Item) => !!item.done?.log && item.state !== 'active' && item.state !== 'skipped' || !!item.planned && !item.done && item.date >= app.REAL_TODAY_STR;
</script>
<ul class="list">
  {#if day.paused}<li class="item small">On a break: {day.paused}</li>{/if}
  {#each day.items as item, i (item.planned?.key ?? item.done?.key ?? i)}
    <li class="row"><button type="button" class="item grow" disabled={!can(item)} onclick={() => open(item)}><span class="grow"><span class="b">{nice(item.planned?.name ?? item.done?.name)}</span><span class="small">{say(item) || 'Planned'}</span></span></button>
      {#if onstart && item.planned?.day && !item.done && (item.state === 'due' || item.state === 'late')}<button type="button" class="btn" onclick={() => onstart!(item.planned!.day!.id)}>Start</button>{/if}</li>
  {:else}{#if !day.paused}<li class="item small">Nothing planned</li>{/if}{/each}
</ul>
<style>.item:disabled { opacity: 1; }</style>
