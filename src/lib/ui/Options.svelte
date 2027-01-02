<script lang="ts" generics="T extends string | number | null">
  import type { Family } from './heat';
  /** A choice that needs a line of explanation each. The one you take lights up. */
  let { label, options, value, heat, onpick }: { label: string; options: readonly (readonly [T, string, string?])[]; value: T | undefined; heat?: Family; onpick: (value: T) => void } = $props();
</script>
<ul class="choices" role="radiogroup" aria-label={label} data-heat={heat}>
  {#each options as [key, name, about], i (key)}
    <li class="comes" style:--i={i * .6}><button type="button" class="choice" role="radio" aria-checked={value === key} onclick={() => onpick(key)}><span class="grow"><span class="b">{name}</span>{#if about}<span class="small">{about}</span>{/if}</span><i class="pip" aria-hidden="true"></i></button></li>
  {/each}
</ul>
