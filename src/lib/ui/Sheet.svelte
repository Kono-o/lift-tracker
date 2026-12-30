<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { haptic } from '$lib/haptics';
  import { calm } from './heat';
  /** Everything that opens over a page: full height from the bottom on phones, centred on desktop. Escape, Android back and a tap outside close it. */
  let { title, subtitle = '', onclose, onback, busy = false, wide = false, tall = false, footer, children }: {
    title: string; subtitle?: string; onclose: () => void; onback?: () => void; busy?: boolean; wide?: boolean; tall?: boolean; footer?: Snippet; children: Snippet;
  } = $props();
  let dialog: HTMLDialogElement, going = false;
  const phone = () => matchMedia('(max-width: 899px)').matches;
  /** Slides away first, then tells whoever opened it. */
  function exit(then: () => void) {
    if (going) return;
    if (calm()) return then();
    going = true;
    const from = getComputedStyle(dialog).transform;
    const out = dialog.animate(phone() ? [{ transform: from === 'none' ? 'none' : from }, { transform: 'translateY(100%)' }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], { duration: 170, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
    dialog.dataset.leaving = '';
    let told = false; const tell = () => { if (told) return; told = true; then(); going = false; if (dialog?.isConnected) { out.cancel(); delete dialog.dataset.leaving; } };
    out.onfinish = tell; setTimeout(tell, 260);
  }
  const close = () => exit(onclose);
  const leave = () => { if (busy) return; if (onback) onback(); else close(); };
  /** The top of the sheet can be pulled down, like the paper it is named after. */
  function pull(head: HTMLElement) {
    let id = -1, y = 0, at = 0, speed = 0, last = 0, by = 0;
    const down = (e: PointerEvent) => { if (busy || !phone() || (e.target as Element).closest('button')) return; id = e.pointerId; y = last = e.clientY; at = e.timeStamp; speed = by = 0; head.setPointerCapture(id); };
    const move = (e: PointerEvent) => { if (e.pointerId !== id) return; by = Math.max(0, e.clientY - y); const dt = e.timeStamp - at; if (dt > 0) speed = (e.clientY - last) / dt; last = e.clientY; at = e.timeStamp; dialog.style.transition = 'none'; dialog.style.transform = `translateY(${by}px)`; };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      if (e.type === 'pointerup' && (by > 130 || (speed > .6 && by > 24))) { haptic('impact'); close(); setTimeout(() => { if (dialog?.isConnected) dialog.style.transform = ''; }, 280); }
      else { dialog.style.transition = 'transform .35s var(--spring)'; dialog.style.transform = ''; }
    };
    head.addEventListener('pointerdown', down); head.addEventListener('pointermove', move); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
  }
  onMount(() => {
    const before = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => { dialog.close(); if (before?.isConnected) before.focus({ preventScroll: true }); };
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<dialog bind:this={dialog} data-sheet aria-label={title} class:wide class:tall oncancel={(e) => { if (e.target !== dialog) return; e.preventDefault(); leave(); }} onclick={(e) => { if (e.target === dialog && !busy) close(); }}>
  <div class="sheet">
    <header {@attach pull}>
      {#if onback}<button type="button" class="btn icon" aria-label="Back" disabled={busy} onclick={onback}><Glyph name="arrowLeft" size={20} /></button>{/if}
      <div class="grow"><h2>{title}</h2>{#if subtitle}<p class="small">{subtitle}</p>{/if}</div>
      <button type="button" class="btn icon box" aria-label="Close" disabled={busy} onclick={close}><Glyph name="close" size={17} /></button>
    </header>
    <div class="body stack">{@render children()}</div>
    {#if footer}<footer class="row even">{@render footer()}</footer>{/if}
  </div>
</dialog>

<style>
  dialog { position: fixed; inset: auto 0 0; margin: 0 auto; width: 100%; max-width: 100%; max-height: calc(100dvh - var(--safe-t) - 20px); border: 0; border-radius: 28px 28px 0 0; background: linear-gradient(180deg, #1a1a1d, #0c0c0e 180px); box-shadow: inset 0 1px 0 rgb(255 255 255 / .16), 0 -30px 80px 10px #000; color: var(--fg); overflow: hidden; }
  dialog[open] { display: flex; animation: rise .42s var(--out); }
  dialog.tall { height: calc(100dvh - var(--safe-t) - 20px); }
  dialog::backdrop { background: rgb(0 0 0 / .66); backdrop-filter: blur(3px); animation: dim .25s; }
  dialog:global([data-leaving])::backdrop { opacity: 0; transition: opacity .17s; }
  .sheet { flex: 1; min-width: 0; display: flex; flex-direction: column; max-height: 100%; }
  header { position: relative; display: flex; align-items: center; gap: 8px; padding: 18px 14px 10px 18px; touch-action: none; }
  header::before { content: ''; position: absolute; left: 50%; top: 7px; width: 38px; height: 4px; margin-left: -19px; border-radius: 9px; background: rgb(255 255 255 / .2); }
  header h2 { font-size: 1.3rem; }
  header:has(.btn:first-child + .grow) { padding-left: 8px; }
  header .btn { width: 34px; min-width: 34px; min-height: 34px; } header .btn::after { inset: -6px; }
  .body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 4px 14px calc(16px + var(--safe-b)); scrollbar-width: none; }
  .sheet:has(footer) .body { padding-bottom: 14px; }
  footer { padding: 10px 14px calc(12px + var(--safe-b)); box-shadow: inset 0 1px 0 rgb(255 255 255 / .06); }
  @keyframes rise { from { transform: translateY(60%); opacity: .4; } }
  @keyframes dim { from { opacity: 0; } }
  @keyframes open { from { opacity: 0; transform: scale(.965) translateY(8px); } }
  @media (min-width: 900px) {
    dialog { inset: 0; margin: auto; width: 500px; height: fit-content; max-height: min(88dvh, 860px); border-radius: 26px; box-shadow: inset 0 1px 0 rgb(255 255 255 / .16), inset 0 0 0 1px rgb(255 255 255 / .05), 0 40px 120px #000; }
    dialog[open] { animation: open .26s var(--out); }
    dialog.wide { width: 800px; }
    dialog.tall { height: min(88dvh, 860px); }
    header { touch-action: auto; } header::before { display: none; }
  }
</style>
