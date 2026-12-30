<script lang="ts">
  let { label, help = '', on, onchange, disabled = false }: { label: string; help?: string; on: boolean; onchange: (on: boolean) => void; disabled?: boolean } = $props();
</script>
<button type="button" class="item" role="switch" aria-checked={on} aria-label={label} {disabled} onclick={() => onchange(!on)}>
  <span class="grow"><span class="b">{label}</span>{#if help}<span class="small">{help}</span>{/if}</span>
  <span class="track" class:on aria-hidden="true"><i></i></span>
</button>
<style>
  .track { position: relative; width: 44px; height: 26px; border-radius: 99px; background: var(--well); box-shadow: var(--sink); flex: none; overflow: hidden; }
  .track::before { content: ''; position: absolute; inset: 0; background: var(--h4); opacity: 0; transition: opacity .25s; }
  .track i { position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #8a8a90; transition: transform .34s var(--spring), width .2s, background .2s; }
  .on::before { opacity: 1; }
  .on i { transform: translateX(18px); background: #fff; }
  button:active .track i { width: 24px; } button:active .on i { transform: translateX(14px); }
</style>
