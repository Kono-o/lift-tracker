<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { X } from '@lucide/svelte';
  /** Native modal: focus trap, Escape and inert background come from the browser. */
  let { title, subtitle = '', onclose, children, footer, busy = false }: {
    title: string; subtitle?: string; onclose: () => void; children: Snippet; footer?: Snippet; busy?: boolean;
  } = $props();
  let dialog: HTMLDialogElement;
  onMount(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); opener?.focus?.({ preventScroll: true }); };
  });
</script>

<dialog bind:this={dialog} data-sheet aria-label={title}
  oncancel={(e) => { e.preventDefault(); if (!busy) onclose(); }}
  onclick={(e) => { if (e.target === dialog && !busy) onclose(); }}>
  <div class="sheet">
    <header>
      <div><h2>{title}</h2>{#if subtitle}<p>{subtitle}</p>{/if}</div>
      <button type="button" class="close" aria-label="Close" disabled={busy} onclick={onclose}><X size={20} /></button>
    </header>
    <div class="body">{@render children()}</div>
    {#if footer}<footer>{@render footer()}</footer>{/if}
  </div>
</dialog>

<style>
  dialog{position:fixed;inset:auto 0 0;margin:0 auto;padding:0;width:100%;max-width:620px;max-height:none;background:none;color:var(--app-fg-primary);border:0;overflow:visible;animation:rise .2s ease-out}
  dialog::backdrop{background:rgb(0 0 0 / .66)}
  .sheet{display:flex;flex-direction:column;max-height:min(92dvh,860px);background:var(--app-surface-1);border:1px solid var(--app-outline-strong);border-bottom:0;border-radius:var(--app-radius-sheet) var(--app-radius-sheet) 0 0}
  header{display:flex;align-items:start;gap:12px;padding:16px 10px 10px 18px}
  header div{flex:1;min-width:0}
  h2{font-size:19px;font-weight:600;letter-spacing:-.02em;line-height:1.25;overflow-wrap:anywhere}
  header p{margin-top:2px;color:var(--app-fg-secondary);font-size:13px}
  .close{display:grid;place-items:center;width:44px;height:44px;margin-top:-8px;border-radius:var(--app-radius-control);color:var(--app-fg-secondary)}
  .close:hover{background:var(--app-surface-3);color:var(--app-fg-primary)}
  .body{overflow-y:auto;overscroll-behavior:contain;padding:4px 18px 20px;min-height:0;scrollbar-width:thin}
  footer{display:flex;gap:10px;padding:12px 18px max(12px,var(--safe-bottom));border-top:1px solid var(--app-outline)}
  .sheet:not(:has(footer)) .body{padding-bottom:max(20px,var(--safe-bottom))}
  @keyframes rise{from{transform:translateY(24px);opacity:0}}
  @media (min-width:700px){dialog{inset:0;margin:auto;height:fit-content}.sheet{border-bottom:1px solid var(--app-outline-strong);border-radius:var(--app-radius-dialog)}}
  @media (prefers-reduced-motion:reduce){dialog{animation:none}}
</style>
