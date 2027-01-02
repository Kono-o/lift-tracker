<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { foot } from '$lib/app/stage.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { choices } from './add';
  /** Everything that can be written down, and the way to find it again. */
  const app = useApp(), list = $derived([...choices(app), { name: 'Find', about: 'Lifts, pages, settings', glyph: 'find' as const, go: () => { foot.finding = true; } }]);
</script>
<Sheet title="Add" onclose={() => foot.adding = false}>
  <div class="grid2" role="group" aria-label="Add">{#each list as item (item.name)}<button type="button" onclick={() => { foot.adding = false; item.go(); }}><Glyph name={item.glyph} size={26} /><span class="b">{item.name}</span><span class="small">{item.about}</span></button>{/each}</div>
</Sheet>
<style>button { display: flex; flex-direction: column; align-items: flex-start; min-height: 116px; padding: 16px; border-radius: 22px; background: #19191c; line-height: 1.25; transition: transform .25s var(--spring), background-color .2s; } button:active { transform: scale(.96); background: #26262a; } button:hover { background: #202024; } .b { margin-top: auto; font-size: 1.07rem; }</style>
