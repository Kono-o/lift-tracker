<script lang="ts">
  import { flip } from 'svelte/animate';
  import { fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { toasts } from '$lib/undo.svelte';
  import { question } from './ask.svelte';
  import { calm } from './heat';
  import Glyph from './Glyph.svelte';
  import Sheet from './Sheet.svelte';
  /** The one place for questions and short messages. */
  const q = $derived(question()), harsh = $derived(!!q && /^(delete|erase|remove|cancel workout|throw|sign out everywhere)/i.test(q.yes));
  /** Pushed aside with a thumb. */
  let pushed = $state<{ id: number; from: number; by: number } | null>(null);
  function drop(e: PointerEvent) { if (!pushed) return; const { id, by } = pushed; pushed = null; toasts.release(); if (e.type === 'pointerup' && Math.abs(by) > 72) toasts.dismiss(id); }
  const still = calm();
  /** A modal dialog covers everything else on the page, so messages move into the one on top. */
  const float = (node: HTMLElement) => { const put = () => { try { node.hidePopover(); node.showPopover(); } catch { /* No popovers here: the message is under the sheet until it closes. */ } }; $effect(() => { if (toasts.items.length) put(); else try { node.hidePopover(); } catch { /* Was not open. */ } }); };
</script>

{#if q}
  <Sheet title={q.title} onclose={() => q.answer('no')} small>
    {#if q.body}<p class="say">{q.body}</p>{/if}
    <div class="stack tight">
      <button type="button" class="btn big wide" class:solid={!harsh} class:harsh onclick={() => q.answer('yes')}>{q.yes}</button>
      {#if q.other}<button type="button" class="btn big wide" onclick={() => q.answer('other')}>{q.other}</button>{/if}
      <button type="button" class="btn big wide" onclick={() => q.answer('no')}>{q.no ?? 'Cancel'}</button>
    </div>
  </Sheet>
{/if}
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="toasts" class:held={toasts.held} popover="manual" aria-live="polite" {@attach float} onpointerenter={(e) => { if (e.pointerType === 'mouse') toasts.hold(); }} onpointerleave={(e) => { if (e.pointerType === 'mouse') toasts.release(); }}>
  {#each toasts.items as toast (toast.id)}{@const by = pushed?.id === toast.id ? pushed.by : 0}
    <div class="toast" role="status" class:moving={!!by} style:translate={by ? `${by}px` : undefined} style:opacity={by ? Math.max(.15, 1 - Math.abs(by) / 180) : undefined} animate:flip={{ duration: still ? 0 : 240 }} transition:fly={{ y: 24, duration: still ? 0 : 320, easing: cubicOut }}
      onpointerdown={(e) => { if (e.pointerType === 'mouse' || (e.target as Element).closest('button')) return; e.currentTarget.setPointerCapture(e.pointerId); pushed = { id: toast.id, from: e.clientX, by: 0 }; toasts.hold(); }} onpointermove={(e) => { if (pushed?.id === toast.id) pushed.by = e.clientX - pushed.from; }} onpointerup={drop} onpointercancel={drop}>
      <i class:clock={!!toast.action} style:--lasts={`${toast.lasts}ms`}><Glyph name={toast.icon} size={16} weight={1.9} /></i><span class="grow">{toast.label}</span>
      {#if toast.action}{@const action = toast.action}<button type="button" onclick={() => { toasts.dismiss(toast.id); action.run(); }}>{action.label}</button>{/if}
    </div>{/each}
</div>

<style>
  .say { color: var(--soft); margin-bottom: 8px; }
  .harsh { background: #43100c; color: #ffc9c2; } @media (hover: hover) { .harsh:hover:not(:disabled) { background: #571610; } }
  .toasts { position: fixed; inset: auto 0 calc(var(--dock, var(--tabs)) + 12px); z-index: 60; margin: 0 auto; width: max-content; max-width: calc(100vw - 24px); border: 0; background: none; color: inherit; overflow: visible; pointer-events: none; } .toasts:popover-open { display: grid; justify-items: center; gap: 8px; }
  .toast { display: flex; align-items: center; gap: 12px; min-height: 50px; padding: 7px 20px 7px 8px; border-radius: 99px; background: #26262a; box-shadow: 0 14px 44px rgb(0 0 0 / .7); font-weight: 500; line-height: 1.3; pointer-events: auto; touch-action: pan-y; transition: translate .3s var(--out), opacity .3s; } .toast:has(button) { padding-right: 7px; }
  .moving { transition: none; user-select: none; }
  i { position: relative; flex: none; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: rgb(255 255 255 / .1); }
  /* Round it, how long there still is to change your mind. */
  .clock::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(#fff var(--left), transparent 0); mask: radial-gradient(closest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px)); animation: out var(--lasts) linear both; } .held .clock::after { animation-play-state: paused; }
  @property --left { syntax: '<angle>'; inherits: false; initial-value: 360deg; } @keyframes out { from { --left: 360deg; } to { --left: 0deg; } }
  button:not(.btn) { min-height: 36px; padding: 0 16px; border-radius: 99px; background: #fff; color: #000; font-weight: 560; transition: scale .2s var(--out); } button:not(.btn):active { scale: .94; }
  @media (min-width: 900px) { .toasts { bottom: calc(var(--dock, 0px) + 28px); } }
</style>
