<script lang="ts">
  import { burns, type Plot } from './plot';
  /** A plot that burns. It fills whatever it stands in and says nothing by itself: names and numbers are written around it. */
  let { plot }: { plot: Plot } = $props();
  let canvas = $state<HTMLCanvasElement>(), fire: ReturnType<typeof burns> | undefined;
  $effect(() => { if (!canvas) return; const made = fire = burns(canvas, { shape: 'ridge', rows: [[]], inks: ['ember'] }); return () => { made.stop(); fire = undefined; }; });
  $effect(() => { const { map, ...rest } = plot, next: Plot = { ...$state.snapshot(rest) as Plot, map }; if (canvas) fire?.set(next); });
</script>
<canvas bind:this={canvas} aria-hidden="true"></canvas>
<style>canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }</style>
