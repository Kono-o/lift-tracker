<script lang="ts">
  import { weekday, dateShort } from '$lib/app/fmt';
  import { haptic } from '$lib/haptics';
  import Glyph from '$lib/ui/Glyph.svelte';
  let { week, open }: { week: { date:string; name:string; rest:boolean }[]; open:(date:string)=>void } = $props();
  let index = $state(0);
  const selected = $derived(week[index]);
  function choose(i:number) { if (i!==index) haptic('select'); index=i; }
</script>
<div class="week" role="group" aria-label="Next seven days">
  <div class="dates">
    {#each week as day,i}
      <button class="day" aria-label={dateShort(day.date)+', '+day.name} aria-pressed={i===index} onclick={()=>choose(i)}>
        {weekday(day.date)}<strong>{Number(day.date.slice(-2))}</strong>
        <i class:rest={day.rest}></i>
      </button>
    {/each}
  </div>
  <button class="open" onclick={()=>open(selected.date)}>
    <span>{index===0?'Today':dateShort(selected.date)}</span>
    <b>{selected.name}</b>
    <span>Open day <Glyph name="chevronRight" size={12}/></span>
  </button>
</div>
<style>
  .dates { display:grid; grid-template-columns:repeat(7,1fr); gap:2px; }
  .day { display:grid; justify-items:center; padding:8px 0; border-radius:32px; gap:4px; color:var(--soft); font-size:.82rem; }
  strong { font-size:1.22rem; line-height:1.2; font-weight:500; }
  i { width:4px; height:4px; background:currentColor; border-radius:50%; }
  .rest { visibility:hidden; }
  .day[aria-pressed=true] { background:#cbe3f7; color:#061322; }
  .open { width:100%; padding:18px 4px; display:grid; grid-template-columns:1fr auto; align-items:center; gap:3px; border-bottom:var(--line); }
  .open span { color:var(--soft); font-size:.88rem; }
  .open span:last-child { display:flex; align-items:center; gap:5px; color:var(--h5); grid-area:1/2/3; }
  b { font-size:1.55rem; font-weight:510; letter-spacing:-.04em; overflow-wrap:anywhere; }
</style>
