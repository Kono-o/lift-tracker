<script lang="ts" generics="T extends string | number | null">
  import { haptic } from '$lib/haptics';
  /** A choice that needs a line of explanation each. */
  let { label, options, value, onpick }: { label: string; options: readonly (readonly [T, string, string?])[]; value: T | undefined; onpick: (value: T) => void } = $props();
</script>
<ul class="list" role="radiogroup" aria-label={label}>
  {#each options as [key, name, about] (key)}
    <li><button type="button" class="item" class:on={value === key} role="radio" aria-checked={value === key} onclick={() => { haptic('select'); onpick(key); }}><span class="grow"><span class="b">{name}</span>{#if about}<span class="small">{about}</span>{/if}</span><i aria-hidden="true"></i></button></li>
  {/each}
</ul>
<style>
  i { flex: none; width: 24px; height: 24px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / .3); transition: box-shadow .28s var(--out); }
  .on i { box-shadow: inset 0 0 0 7.5px #fff; }
</style>
