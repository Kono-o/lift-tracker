<script lang="ts">
  let { label, help = '', on, onchange, disabled = false }: { label: string; help?: string; on: boolean; onchange: (on: boolean) => void; disabled?: boolean } = $props();
</script>
<button type="button" class="item" role="switch" aria-checked={on} aria-label={label} {disabled} onclick={() => onchange(!on)}>
  <span class="grow"><span class="name">{label}</span>{#if help}<span class="small">{help}</span>{/if}</span>
  <span class="track" class:on aria-hidden="true"><i></i></span>
</button>
<style>
  .name { font-weight: 520; }
  .track { position: relative; width: 50px; height: 30px; border-radius: 99px; background: #2c2c30; flex: none; transition: background-color .25s; }
  .track i { position: absolute; top: 4px; left: 4px; width: 22px; height: 22px; border-radius: 99px; background: #a5a5ab; transition: transform .36s var(--spring), width .2s, background-color .2s; }
  .on { background: #fff; } .on i { transform: translateX(20px); background: #000; }
  button:active .track i { width: 27px; } button:active .on i { transform: translateX(15px); }
</style>
