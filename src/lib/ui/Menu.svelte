<script lang="ts">
  import type { Snippet } from 'svelte';
  /** A small menu that hangs from a button. Closes by itself on a choice, a press outside or Escape. */
  let { label, trigger, children, side = 'right' }: { label: string; trigger: Snippet; children: Snippet; side?: 'left' | 'right' } = $props();
  const id = $props.id();
  let menu = $state<HTMLElement>(), button = $state<HTMLElement>();
  const place = (e: Event) => { if ((e as ToggleEvent).newState !== 'open' || !menu || !button) return; const at = button.getBoundingClientRect(); menu.style.top = `${at.bottom + 10}px`; if (side === 'right') { menu.style.right = `${document.documentElement.clientWidth - at.right}px`; menu.style.left = 'auto'; } else menu.style.left = `${at.left}px`; };
</script>
<button type="button" bind:this={button} popovertarget={id} aria-label={label} class="trigger">{@render trigger()}</button>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div {id} popover bind:this={menu} class="menu" onbeforetoggle={place} onclick={(e) => { if ((e.target as Element).closest('a, button')) menu?.hidePopover(); }}>{@render children()}</div>
<style>
  .trigger { display: grid; place-items: center; border-radius: 99px; transition: transform .25s var(--spring); } .trigger:active { transform: scale(.94); }
  .menu { position: fixed; margin: 0; inset: auto; width: 300px; border: 0; border-radius: 26px; padding: 10px 22px; background: #1a1a1d; color: var(--fg); box-shadow: 0 30px 90px #000; } .menu:popover-open { animation: drop .26s var(--out); }
  @keyframes drop { from { opacity: 0; transform: translateY(-8px) scale(.98); } }
  .menu :global(.item) { min-height: 50px; }
</style>
