<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { nav } from '$lib/app/nav.svelte';
  import { haptic } from '$lib/haptics';
  import DotIcon from '$lib/ui/DotIcon.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { choices as options, type Choice } from './add';
  /** The one button for everything that gets written down. Tap it for the fan, or hold, slide to a choice and let go: one movement, no aiming twice. */
  let { onfind }: { onfind: () => void } = $props();
  const app = useApp(), live = $derived(app.workoutState === 'active');
  const choices = $derived<Choice[]>([...options(app), { name: 'Find', about: '', glyph: 'find', go: onfind }]);
  let open = $state(false), over = $state(-1), orb = $state<HTMLButtonElement>(), held = false, id = -1, timer = 0;
  /** An even arch, as wide as the screen allows. */
  let screen = $state(400);
  const place = (i: number) => { const mid = (choices.length - 1) / 2, t = mid ? (i - mid) / mid : 0; return { x: t * mid * Math.min(70, (screen - 16) / choices.length), y: -84 - Math.cos(t * 1.35) * 78 }; };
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
  <button type="button" class="core" bind:this={orb} aria-label={live && nav.tab !== 'today' ? 'Back to the workout' : 'Add'} aria-expanded={open} aria-haspopup="menu" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={() => { clearTimeout(timer); id = -1; held = false; over = -1; open = false; }} oncontextmenu={(e) => e.preventDefault()} onclick={tap}><span><DotIcon name={live && nav.tab !== 'today' ? 'bar' : 'plus'} size={22} /></span></button>
</div>
<style>
  .veil { position: fixed; inset: 0; z-index: 1; background: linear-gradient(rgb(0 0 0 / .6), rgb(0 0 0 / .94) 70%); animation: in .22s; } @keyframes in { from { opacity: 0; } }
  .orb { position: relative; z-index: 2; display: grid; place-items: center; }
  .core { position: relative; width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: #fff; color: #000; touch-action: none; transition: transform .3s var(--spring); user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .core span { transition: transform .4s var(--spring); }
  .core:active { transform: scale(.92); }
  .live .core { background: #ff6a14; }
  .open .core span { transform: rotate(135deg); }
  .fan { position: absolute; left: 50%; top: 50%; }
  .fan button { position: absolute; width: min(70px, calc((100vw - 16px) / 6)); margin-top: -25px; left: 0; translate: -50% 0; display: flex; flex-direction: column; align-items: center; gap: 7px; transform: translate(var(--x), var(--y)); animation: fan .46s var(--spring) backwards; animation-delay: calc(var(--i) * 20ms); }
  @keyframes fan { from { transform: translate(0, 0) scale(.3); opacity: 0; } }
  .fan i { width: min(52px, 14vw); height: min(52px, 14vw); border-radius: 50%; display: grid; place-items: center; background: #2a2a2e; transition: transform .25s var(--spring), background .15s, color .15s; }
  .fan span { font-size: .84rem; font-weight: 520; line-height: 1.15; text-align: center; }
  .fan :is(.over, :active) i { transform: scale(1.12); background: #fff; color: #000; }
</style>
