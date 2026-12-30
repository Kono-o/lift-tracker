<script lang="ts" generics="T extends string | number | null">
  /** A choice that needs a line of explanation each. */
  let { label, options, value, onpick }: { label: string; options: readonly (readonly [T, string, string?])[]; value: T | undefined; onpick: (value: T) => void } = $props();
</script>
<ul class="opts" role="radiogroup" aria-label={label}>
  {#each options as [key, name, about] (key)}
    <li><button type="button" class:on={value === key} role="radio" aria-checked={value === key} onclick={() => onpick(key)}><span class="grow"><span class="b">{name}</span>{#if about}<span class="small">{about}</span>{/if}</span><i aria-hidden="true"></i></button></li>
  {/each}
</ul>
<style>
  .opts { display: grid; gap: 6px; }
  button { position: relative; overflow: hidden; display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; padding: 9px 14px 9px 16px; border-radius: 16px; background: var(--plate); transition: transform .2s var(--out), background-color .2s; }
  button::before { content: ''; position: absolute; inset: 0; background: #59b9ff1a; opacity: 0; transition: opacity .3s; }
  button:active { transform: scale(.98); }
  .on::before { opacity: 1; }
  button > * { position: relative; }
  .grow { display: flex; flex-direction: column; }
  i { width: 9px; height: 9px; border-radius: 50%; background: rgb(255 255 255 / .16); transition: background .2s, box-shadow .2s, transform .35s var(--spring); }
  .on i { background: var(--h4); transform: scale(1.25); }
</style>
