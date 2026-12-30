<script lang="ts">
  import type { Week } from '$lib/training/analytics';
  import { dateShort, many, span } from '$lib/app/fmt';
  import { formatVolume, type LoadUnits } from '$lib/units';
  import { haptic } from '$lib/haptics';
  let { weeks, units }: { weeks:Week[]; units:LoadUnits } = $props();
  const id = $props.id();
  const modes = [['volume','Volume'],['sets','Sets'],['minutes','Time'],['sessions','Workouts']] as const;
  let mode = $state<typeof modes[number][0]>('volume');
  let at = $state(11);
  const values = $derived(weeks.map(w => w[mode]));
  const high = $derived(Math.max(1,...values));
  const reading = $derived(mode==='volume'?formatVolume(values[at],units):mode==='minutes'?span(values[at]):many(values[at],mode==='sets'?'set':'workout'));
  const y = (i:number) => 111-92*values[i]/high;
  const line = $derived('M10 '+y(0)+values.slice(1).map((_,i)=>{
    const x=10+i*30;
    return 'C'+(x+14)+' '+y(i)+' '+(x+16)+' '+y(i+1)+' '+(x+30)+' '+y(i+1);
  }).join(''));
</script>
<div class="terrain">
  <div class="read"><b>{reading}</b><span>{at===11?'This week':'Week of '+dateShort(weeks[at].start)}</span></div>
  <div class="plot">
    <svg viewBox="0 0 350 150" preserveAspectRatio="none" aria-hidden="true" fill="none">
      <defs><linearGradient {id} x2="0" y2="1">
        <stop stop-color="#88c5fb" stop-opacity=".38"/><stop offset="1" stop-color="#34669d" stop-opacity="0"/>
      </linearGradient></defs>
      <path d={line+'V143H10Z'} fill={'url(#'+id+')'} />
      <path d={line} stroke="#aed8ff" stroke-width="2" />
      <path d={'M'+(10+30*at)+' '+y(at)+'V143'} stroke="#aed8ff" opacity=".34"/>
      <circle cx={10+30*at} cy={y(at)} r="8" fill="#9ae2ff44"/>
      <circle cx={10+30*at} cy={y(at)} r="3.4" fill="white"/>
    </svg>
    <input type="range" aria-label="Training week" aria-valuetext={dateShort(weeks[at].start)+', '+reading} min="0" max="11" step="1" bind:value={at} oninput={()=>haptic('select')} />
  </div>
  <div class="dates"><span>{dateShort(weeks[0].start)}</span><span>{dateShort(weeks[11].start)}</span></div>
  <div class="modes" role="group" aria-label="Training measure">
    {#each modes as [key,label]}<button aria-pressed={key===mode} onclick={()=>mode=key}>{label}</button>{/each}
  </div>
</div>
<style>

  .read,.dates,.modes { display:flex; justify-content:space-between; align-items:baseline; gap:5px; }
  .read b { font:600 clamp(2.5rem,10vw,3.8rem)/1 var(--display); letter-spacing:-.018em; }
  .read span,.dates { font-size:.87rem; color:var(--soft); }
  .plot { position:relative; height:clamp(142px,20svh,210px); }
  svg,input { position:absolute; inset:0; width:100%; height:100%; }
  input { opacity:0; cursor:ew-resize; margin:0; touch-action:pan-y; }
  .plot:focus-within { outline:1px solid var(--h5); }
  .modes { border-bottom:var(--line); margin-top:8px; }
  button { flex:1; min-height:44px; font-size:.91rem; text-align:center; color:var(--soft); border-bottom:2px solid transparent; }
  button[aria-pressed=true] { color:var(--h5); border-color:currentColor; }
</style>
