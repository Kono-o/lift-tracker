<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { peaksOf } from '$lib/app/peaks';
  import { toDisplayLoad } from '$lib/units';
  import DotNum from '$lib/ui/DotNum.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import type { Family } from '$lib/ui/heat';
  /** A workout as a field of heat: one ridge for each lift, as high as the lift is heavy. */
  let { name, exercises, minutes, note = '', live = true, family = 'ember', children }: { name: string; exercises: Exercise[]; minutes: number; note?: string; /** Only the one in front is drawn. */ live?: boolean; family?: Family; children?: Snippet } = $props();
  const app = useApp();
  const sets = $derived(exercises.reduce((sum, ex) => sum + ex.target_sets, 0));
  const tons = $derived(exercises.reduce((sum, ex) => sum + (ex.exercise_type === 'time' ? 0 : ex.target_sets * ex.target_reps * toDisplayLoad(ex.current_weight ?? 0, app.units)), 0));
</script>
<div class="face field hero" class:quiet={!exercises.length}>
  {#if live}<Glow {family} {name} peaks={exercises.length ? peaksOf(exercises) : [.4, .75, .5]} warm={exercises.length ? 1 : .55} />{/if}
  {#if exercises.length}<dl>
    <div><dd><DotNum text={minutes} size={38} /></dd><dt>minutes</dt></div>
    <div><dd><DotNum text={sets} size={38} /></dd><dt>sets</dt></div>
    {#if tons >= 100}<div><dd><DotNum text={(tons / 1000).toFixed(1)} size={38} /></dd><dt>{app.units === 'lb' ? 'thousand lb' : 'tonnes'}</dt></div>{/if}
  </dl>{/if}
  <div class="say"><h2>{name}</h2>{#if note}<p>{note}</p>{/if}{@render children?.()}</div>
</div>
<style>
  .face { display: flex; flex-direction: column; min-height: clamp(350px, 47svh, 440px); padding: 24px; }
  .quiet { min-height: clamp(260px, 34svh, 340px); }
  dl { display: flex; flex-direction: column; align-items: flex-end; gap: 16px; } dl div { display: flex; flex-direction: column; align-items: flex-end; gap: 7px; } dt { font-size: .93rem; line-height: 1; color: rgb(255 255 255 / .82); }
  .say { margin-top: auto; padding-top: 20px; }
  h2 { font-size: clamp(2.5rem, 11.5vw, 3.2rem); line-height: 1; font-weight: 460; letter-spacing: -.045em; overflow-wrap: anywhere; text-wrap: balance; }
  p { margin-top: 10px; color: rgb(255 255 255 / .86); }
  @media (min-width: 900px) { .face { min-height: 460px; padding: 34px; border-radius: 40px; } .quiet { min-height: 380px; } h2 { font-size: 4rem; } }
</style>
