<script lang="ts">
  import type { Template } from '$lib/db';
  import { clock, many, nice } from '$lib/app/fmt';
  import { useStage } from '$lib/app/stage.svelte';
  import type { Brief } from '$lib/coach/session';
  import { estimateSeconds } from '$lib/workout/detail';
  import Stand from '$lib/ui/Stand.svelte';
  import Glow from '$lib/ui/Glow.svelte';
  import LiftList from './LiftList.svelte';
  import WorkoutFace from './WorkoutFace.svelte';
  /** What a workout asks for, before it starts. With the coach's advice where there is any. */
  let { template, brief = null, tall = false, children }: { template: Pick<Template, 'name' | 'exercises'>; brief?: Brief | null; tall?: boolean; children?: import('svelte').Snippet } = $props();
  const minutes = $derived(brief?.minutes ?? Math.round(template.exercises.reduce((sum, ex) => sum + estimateSeconds(ex), 0) / 60));
  const stage = useStage(() => ({ heat: 'iris', tall }));
</script>
{#snippet body()}<WorkoutFace name={nice(template.name)} exercises={template.exercises} {minutes} notes={[[many(template.exercises.length, 'exercise'), brief?.start != null ? `at ${clock(brief.start)}` : ''].filter(Boolean).join(' ')]} />{/snippet}
<section class="stack" aria-label={nice(template.name)}>
  {#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{:else}<div class="field"><Glow family="iris" />{@render body()}</div>{/if}
  {@render children?.()}
  {#if template.exercises.length}<div class:clear={tall}><LiftList exercises={template.exercises} {brief} /></div>{/if}
</section>
<style>.field { display: flex; min-height: 300px; } @media (max-width: 899.98px) { .clear { padding-top: 34px; } }</style>
