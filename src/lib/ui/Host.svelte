<script lang="ts">
  import { question } from './ask.svelte';
  import Sheet from './Sheet.svelte';
  import { currentToast, dismissUndoToast } from '$lib/undo.svelte';
  /** The one place for questions and short messages. */
  const q = $derived(question());
  const toast = $derived(currentToast());
  $effect(() => {
    if (!toast) return;
    const shown = toast, timer = setTimeout(() => { if (currentToast() === shown) dismissUndoToast(); }, toast.durationMs ?? 6000);
    return () => clearTimeout(timer);
  });
</script>

{#if q}
  <Sheet title={q.title} onclose={() => q.answer('no')}>
    {#if q.body}<p>{q.body}</p>{/if}
    <div class="stack tight">
      <button type="button" class="btn solid big wide" onclick={() => q.answer('yes')}>{q.yes}</button>
      {#if q.other}<button type="button" class="btn big wide" onclick={() => q.answer('other')}>{q.other}</button>{/if}
      <button type="button" class="btn big wide" onclick={() => q.answer('no')}>{q.no ?? 'Cancel'}</button>
    </div>
  </Sheet>
{/if}
{#if toast}
  <div class="toast row" role="status"><span class="grow">{toast.label}</span>
    {#if toast.onUndo}<button type="button" class="link" onclick={() => { const undo = toast.onUndo; dismissUndoToast(); undo?.(); }}>Undo</button>{/if}
    <button type="button" class="link" onclick={dismissUndoToast}>Close</button></div>
{/if}

<style>
  .toast { position: fixed; z-index: 30; left: 12px; right: 12px; bottom: calc(var(--dock, var(--tabs)) + 10px); border-radius: 18px; background: linear-gradient(180deg, #2a2a2e, #19191c); box-shadow: inset 0 1px 0 rgb(255 255 255 / .18), 0 16px 40px #000; padding: 4px 16px; gap: 16px; min-height: 46px; animation: pop .4s var(--spring); }
  @keyframes pop { from { opacity: 0; transform: translateY(20px) scale(.94); } }
  @media (min-width: 900px) { .toast { left: auto; right: 24px; bottom: 24px; width: 380px; } }
</style>
