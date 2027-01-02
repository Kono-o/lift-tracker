<script lang="ts">
  import type { Template } from '$lib/db';
  import { clock, many, nice } from '$lib/app/fmt';
  import type { Brief } from '$lib/coach/session';
  import { estimateSeconds } from '$lib/workout/detail';
  import LiftList from './LiftList.svelte';
  import WorkoutFace from './WorkoutFace.svelte';
  /** What a workout asks for, before it starts. With the coach's advice where there is any. */
  let { template, brief = null, children }: { template: Pick<Template, 'name' | 'exercises'>; brief?: Brief | null; children?: import('svelte').Snippet } = $props();
  const minutes = $derived(brief?.minutes ?? Math.round(template.exercises.reduce((sum, ex) => sum + estimateSeconds(ex), 0) / 60));
</script>
<section class="stack" aria-label={nice(template.name)}>
  <WorkoutFace family="iris" name={nice(template.name)} exercises={template.exercises} {minutes} note={[many(template.exercises.length, 'exercise'), brief?.start != null ? `at ${clock(brief.start)}` : ''].filter(Boolean).join(' ')} />
  {@render children?.()}
  {#if template.exercises.length}<LiftList exercises={template.exercises} {brief} />{/if}
</section>
