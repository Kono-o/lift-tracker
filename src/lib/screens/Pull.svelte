<script lang="ts">
  import { onMount } from 'svelte';
  import { haptic } from '$lib/haptics';
  /** Pulled down from the top of a page, a ring of dots fills up, and letting go reads everything again. */
  let { onrefresh, enabled = true }: { onrefresh: () => Promise<unknown>; enabled?: boolean } = $props();
  /** How far it has to come for letting go to mean something. */
  const FAR = 72, N = 12;
  let by = $state(0), held = $state(false), busy = $state(false);
  const share = $derived(busy ? 1 : Math.min(1, by / FAR));
  async function refresh() { busy = true; by = FAR * .9; await Promise.all([onrefresh(), new Promise((done) => setTimeout(done, 700))]).catch(() => undefined); busy = false; by = 0; }
  onMount(() => {
    if (!matchMedia('(pointer: coarse)').matches) return;
    let start: { x: number; y: number } | null = null, ready = false;
    const down = (e: TouchEvent) => {
      start = null;
      if (!enabled || busy || e.touches.length > 1 || scrollY > 0 || (e.target as Element).closest('dialog, [popover], input, textarea, .foot, [role=slider]')) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.x, dy = e.touches[0].clientY - start.y;
      if (!held) { if (Math.hypot(dx, dy) < 8) return; if (dy < Math.abs(dx) * 1.3 || scrollY > 0) { start = null; return; } held = true; }
      if (e.cancelable) e.preventDefault();
      // Harder the further it goes.
      by = Math.max(0, 122 * (1 - Math.exp(-dy / 170)));
      if (by >= FAR !== ready) { ready = !ready; if (ready) haptic('select'); }
    };
    const up = () => { if (held) { if (ready) void refresh(); else by = 0; } start = null; held = ready = false; };
    // Listening in a way that can stop a scroll makes every scroll wait for this page, so only do that at the very top.
    let armed = false;
    const arm = () => { const top = scrollY <= 0 || held; if (top === armed) return; armed = top; if (top) addEventListener('touchmove', move, { passive: false }); else removeEventListener('touchmove', move); };
    arm(); addEventListener('scroll', arm, { passive: true }); addEventListener('touchstart', down, { passive: true }); addEventListener('touchend', up); addEventListener('touchcancel', up);
    return () => { removeEventListener('scroll', arm); removeEventListener('touchstart', down); removeEventListener('touchmove', move); removeEventListener('touchend', up); removeEventListener('touchcancel', up); };
  });
</script>
{#if by > .5 || busy}<div class="pull" class:held class:busy role="status" aria-label={busy ? 'Refreshing' : undefined} style:transform={`translate(-50%, ${by - 30}px)`}>
  <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">{#each Array.from({ length: N }) as _, i}{@const a = i / N * Math.PI * 2 - Math.PI / 2}<circle cx={15 + Math.cos(a) * 11} cy={15 + Math.sin(a) * 11} r="1.9" opacity={i < share * N ? 1 : .2} style:animation-delay={`${i * 70}ms`} />{/each}</svg></div>{/if}
<style>
  .pull { position: fixed; z-index: 7; left: 50%; top: var(--safe-t); pointer-events: none; transition: transform .35s var(--out); } .held { transition: none; } circle { fill: #fff; }
  .busy circle { animation: run .84s linear infinite; } @keyframes run { 0% { opacity: 1; } 70%, 100% { opacity: .15; } }
</style>
