<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { nav } from '$lib/app/nav.svelte';
  import { sheets } from '$lib/app/sheets.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import { haptic } from '$lib/haptics';
  import Glyph, { type GlyphName } from '$lib/ui/Glyph.svelte';
  /** The one button for everything that gets written down. Tap it for the fan, or hold, slide to a choice and let go: one movement, no aiming twice. */
  let { onfind }: { onfind: () => void } = $props();
  const app = useApp(), today = $derived(app.REAL_TODAY_STR), live = $derived(app.workoutState === 'active');
  type Choice = { name: string; glyph: GlyphName; go: () => void };
  const choices = $derived<Choice[]>([
    { name: 'Weigh in', glyph: 'scale', go: () => sheets.open({ kind: 'weigh' }) },
    ...(coaching.ready ? [{ name: 'Check in', glyph: 'pulse', go: () => sheets.open({ kind: 'check_in', day: today }) }, { name: 'Steps', glyph: 'steps', go: () => sheets.open({ kind: 'activity', day: today, numbers: true }) }, { name: 'Activity', glyph: 'run', go: () => sheets.open({ kind: 'activity', day: today }) }] satisfies Choice[] : []),
    { name: 'Past workout', glyph: 'back', go: () => sheets.open({ kind: 'add_log', date: today, plan: null }) }, { name: 'Find', glyph: 'find', go: onfind }
  ]);
  let open = $state(false), over = $state(-1), orb = $state<HTMLButtonElement>(), held = false, id = -1, timer = 0;
  /** An even arch, as wide as the screen allows. */
  let screen = $state(400);
  const place = (i: number) => { const mid = (choices.length - 1) / 2, t = mid ? (i - mid) / mid : 0; return { x: t * mid * Math.min(70, (screen - 16) / choices.length), y: -72 - Math.cos(t * 1.35) * 78 }; };
  const show = () => { open = true; haptic('impact'); };
  const pick = (choice: Choice) => { open = false; over = -1; choice.go(); };
  function down(e: PointerEvent) { if (e.button) return; id = e.pointerId; held = false; orb?.setPointerCapture(id); if (!open) timer = window.setTimeout(() => { held = true; show(); }, 190); }
  function move(e: PointerEvent) {
    if (e.pointerId !== id || !orb) return;
    const box = orb.getBoundingClientRect(), x = e.clientX - box.left - box.width / 2, y = e.clientY - box.top - box.height / 2;
    if (!open) { if (Math.hypot(x, y) > 34 && y < -10) { clearTimeout(timer); held = true; show(); } return; }
    const best = choices.map((_, i) => { const p = place(i); return { i, d: Math.hypot(p.x - x, p.y - y) }; }).sort((a, b) => a.d - b.d)[0], n = Math.hypot(x, y) > 48 && best.d < 84 ? best.i : -1;
    if (held && n !== over) { over = n; if (n >= 0) haptic('select'); }
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== id) return;
    clearTimeout(timer); id = -1;
    if (held) { const n = over; over = -1; if (n >= 0) { haptic('medium'); pick(choices[n]); } }
  }
  function tap() { if (held) { held = false; return; } if (live && !(nav.tab === 'today' && app.isViewingToday) && !open) { app.selectDate(app.REAL_TODAY); nav.go('today'); return; } open = !open; }
</script>
<svelte:window bind:innerWidth={screen} onkeydown={(e) => { if (open && e.key === 'Escape') { open = false; orb?.focus(); } }} />
{#if open}<button type="button" class="veil" aria-label="Close menu" tabindex="-1" onclick={() => open = false}></button>{/if}
<div class="orb" class:open class:live>
  {#if open}<div class="fan" role="menu" aria-label="Add">
    {#each choices as choice, i (choice.name)}{@const at = place(i)}<button type="button" role="menuitem" class:over={over === i} style={`--x:${at.x}px;--y:${at.y}px;--i:${i}`} onclick={() => pick(choice)}><i><Glyph name={choice.glyph} size={23} /></i><span>{choice.name}</span></button>{/each}
  </div>{/if}
  <button type="button" class="core" bind:this={orb} aria-label={live && nav.tab !== 'today' ? 'Back to the workout' : 'Add'} aria-expanded={open} aria-haspopup="menu" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={() => { clearTimeout(timer); id = -1; held = false; over = -1; open = false; }} oncontextmenu={(e) => e.preventDefault()} onclick={tap}><i></i><span><Glyph name={live && nav.tab !== 'today' ? 'bar' : 'plus'} size={23} /></span></button>
</div>
<style>
  .veil { position: fixed; inset: 0; z-index: 1; background: radial-gradient(120% 60% at 50% 100%, rgb(0 0 0 / .92) 30%, rgb(0 0 0 / .6)); animation: in .2s; } @keyframes in { from { opacity: 0; } }
  .orb { position: relative; z-index: 2; display: grid; place-items: center; }
  .core { position: relative; width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; background: var(--hot); color: #090909;  touch-action: none; transition: transform .3s var(--spring); user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .core i { position: absolute; inset: 0; border-radius: 50%; background: var(--h4); opacity: 0; transition: opacity .3s; }
  .core span { position: relative; transition: transform .35s var(--spring); }
  .core:active { transform: scale(.92); }
  .live .core i { animation: breathe 1.8s ease-in-out infinite alternate; } @keyframes breathe { from { opacity: .5; } to { opacity: 1; } }
  .open .core i { opacity: 1; } .open .core span { transform: rotate(135deg); }
  .fan { position: absolute; left: 50%; top: 50%; }
  .fan button { position: absolute; width: min(70px, calc((100vw - 16px) / 6)); margin-top: -25px; left: 0; translate: -50% 0; display: flex; flex-direction: column; align-items: center; gap: 5px; transform: translate(var(--x), var(--y)); animation: fan .42s var(--spring) backwards; animation-delay: calc(var(--i) * 18ms); }
  @keyframes fan { from { transform: translate(0, 0) scale(.3); opacity: 0; } }
  .fan i { width: min(46px, 13vw); height: min(46px, 13vw); border-radius: 50%; display: grid; place-items: center; background: var(--control); transition: transform .25s var(--spring), background .15s, color .15s; }
  .fan span { font-size: .8rem; font-weight: 520; line-height: 1.12; text-align: center; color: var(--fg); }
  .fan :is(.over, :active) i { transform: scale(1.1); background: var(--hot); color: #051321; } .fan .over span { color: var(--fg); }
</style>
