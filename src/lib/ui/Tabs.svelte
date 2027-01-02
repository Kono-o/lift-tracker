<script lang="ts" generics="T extends string">
  /** Names in a row. The line under the one you are on slides to the next. */
  let { names, value, onpick, label = 'Sections' }: { names: readonly T[]; value: T; onpick: (name: T) => void; label?: string } = $props();
  let bar = $state<HTMLElement>(), mark = $state({ x: 0, w: 0 }), wide = $state(0);
  $effect(() => { void names; void wide; const el = bar?.querySelectorAll<HTMLElement>('button')[names.indexOf(value)]; if (!el || !bar) return; mark = { x: el.offsetLeft, w: el.offsetWidth }; bar.scrollTo({ left: el.offsetLeft - 40, behavior: 'smooth' }); });
</script>
<div class="tabs" role="tablist" aria-label={label} bind:this={bar} bind:clientWidth={wide}>{#each names as name}<button type="button" role="tab" aria-selected={value === name} onclick={() => onpick(name)}>{name}</button>{/each}<i style:transform={`translateX(${mark.x}px)`} style:width={`${mark.w}px`}></i></div>
<style>
  .tabs { position: relative; display: flex; gap: 24px; overflow-x: auto; scrollbar-width: none; box-shadow: inset 0 -1px 0 var(--hair); flex: none; } .tabs::-webkit-scrollbar { display: none; }
  button { flex: none; min-height: 44px; font-size: 1.04rem; font-weight: 520; color: var(--faint); transition: color .25s; } button[aria-selected='true'] { color: #fff; }
  i { position: absolute; left: 0; bottom: 0; height: 2px; background: #fff; transition: transform .4s var(--out), width .4s var(--out); }
</style>
