<script lang="ts">
  import Plates from '$lib/ui/Plates.svelte';
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { toDisplayLoad } from '$lib/units';
  let { name, exercises, minutes, note = '', live = true, dark = false }: {
    name: string; exercises: Exercise[]; minutes: number; note?: string; live?: boolean; dark?: boolean;
  } = $props();
  const app = useApp();
  const sets = $derived(exercises.reduce((sum, ex) => sum + ex.target_sets, 0));
  const tons = $derived(exercises.reduce((sum, ex) => sum + (ex.exercise_type === 'time' ? 0 : ex.target_sets * ex.target_reps * toDisplayLoad(ex.current_weight ?? 0, app.units)), 0));
</script>
<div class="face" class:live class:dark class:long={name.length > 10 || name.split(/\s+/).some(word => word.length > 6)}>
  <div class="hero">
    {#if exercises.length}<div class="sculpture">{#if live}<Plates {name} />{/if}</div>{/if}
    <div class="say">
      <h2>{name}</h2>
      {#if note}<p>{note}</p>{/if}
    </div>
  </div>
  {#if exercises.length}
    <dl>
      <div><dt>Exercises</dt><dd>{exercises.length}</dd></div>
      <div><dt>Sets</dt><dd>{sets}</dd></div>
      <div><dt>Duration</dt><dd>{minutes}<span>min</span></dd></div>
      {#if tons >= 100}<div><dt>Volume</dt><dd>{(tons / 1000).toFixed(1)}<span>{app.units === 'lb' ? 'k lb' : 't'}</span></dd></div>{/if}
    </dl>
  {/if}
</div>
<style>
  .hero { display:flex; align-items:center; position:relative; isolation:isolate; min-height:clamp(138px,18svh,186px); padding:16px 18px; background:#151517; border-radius:var(--r); overflow:hidden; }
  .sculpture { position:absolute; inset:0 0 0 48%; z-index:-1; }
  .say { width:52%; overflow-wrap:anywhere; }
  h2 { font:italic 600 clamp(3rem,13vw,5.4rem)/.98 var(--display); text-transform:uppercase; letter-spacing:-.025em; text-wrap:balance; }
  p { margin-top:10px; color:#e0e9f3; font-size:.92rem; line-height:1.4; }
  .long h2, .dark h2 { font-size:clamp(2rem,8vw,3rem); }
  .dark .hero { min-height:130px; }
  .dark .say { width:100%; }
  .long .sculpture { left:62%; }
  .long .say { width:65%; }
  dl { display:flex; justify-content:space-between; gap:6px; padding:15px 5px; border-bottom:var(--line); }
  dt { font-size:.86rem; color:var(--soft); }
  dd { margin-top:3px; font:600 1.85rem var(--display); letter-spacing:-.02em; font-variant-numeric:tabular-nums; line-height:1.2; }
  dd span { margin-left:3px; font: .82rem var(--mono); color:var(--soft); letter-spacing:0; }
  @media(max-width:360px) { dt { font-size:.76rem; } dd { font-size:1.25rem; } }
</style>
