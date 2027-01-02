<script lang="ts">
  import { weekday } from '$lib/app/fmt';
  /** A day at the head of a line: its number, large and light, over its weekday. The day someone is in has the yellow dot. */
  let { date, now = false, dim = false }: { date: string; now?: boolean; dim?: boolean } = $props();
</script>
<span class="mark" class:now class:dim><b>{Number(date.slice(8))}</b><small>{now ? 'Today' : weekday(date)}</small></span>
<style>
  /* Read after the name of the line, seen before it. */
  :global(.item) > .mark { order: -1; }
  .mark { position: relative; flex: none; width: 50px; display: flex; flex-direction: column; line-height: 1; } b { font-size: 1.72rem; font-stretch: 118%; font-weight: 340; letter-spacing: -.012em; } small { margin-top: 3px; font-size: .84rem; color: var(--soft); }
  .dim b { opacity: .42; } .dim small { color: var(--faint); } .now::before { content: ''; position: absolute; left: -12px; top: 9px; width: 5px; height: 5px; border-radius: 50%; background: var(--now); }
</style>
