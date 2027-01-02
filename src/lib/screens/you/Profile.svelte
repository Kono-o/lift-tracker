<script lang="ts">
  import { nav } from '$lib/app/nav.svelte';
  import { useStage } from '$lib/app/stage.svelte';
  import Avatar from '$lib/ui/Avatar.svelte';
  import { familyOf } from '$lib/ui/identicon';
  import Glow from '$lib/ui/Glow.svelte';
  import Glyph from '$lib/ui/Glyph.svelte';
  import Stand from '$lib/ui/Stand.svelte';
  /** Who is training, in the colour of their picture: face, name, a few figures, and the way to change them. */
  let { id, seed, name, since = '', stats }: { id: string; seed: string | null; name: string; since?: string; stats: { value: string | number; label: string }[] } = $props();
  const family = $derived(familyOf(id, seed)), stage = useStage(() => ({ heat: family, warm: .92 }));
</script>
{#snippet body()}<div class="who">
  <div class="top"><Avatar {id} {seed} size={84} /><div class="grow"><h2 class="opens">{name}</h2>{#if since}<p>{since}</p>{/if}</div></div>
  <dl>{#each stats as s, i (s.label)}<div class="comes" style:--i={i}><dd class="num">{s.value}</dd><dt>{s.label}</dt></div>{/each}</dl>
  <button type="button" class="pill" onclick={() => nav.go('you/account')}><i><Glyph name="chevronRight" size={20} /></i><span>Edit profile</span></button>
</div>{/snippet}
{#if stage.mine}<Stand host={stage.host}>{@render body()}</Stand>{:else}<section class="field"><Glow {family} />{@render body()}</section>{/if}
<style>
  .who { margin-top: auto; display: flex; flex-direction: column; gap: 22px; padding: 42px 14px 14px; } .top { display: flex; align-items: center; gap: 16px; padding: 0 14px; } .top :global(svg) { border-radius: 50%; }
  h2 { font-size: clamp(1.8rem, 9vw, 2.61rem); font-stretch: 125%; font-weight: 430; letter-spacing: -.032em; line-height: 1; overflow-wrap: anywhere; } p { margin-top: 5px; font-weight: 500; }
  dl { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; padding: 0 14px; } dl div + div { padding-left: 16px; border-left: 1px solid rgb(255 255 255 / .28); } dd { font-size: 1.98rem; font-stretch: 125%; font-weight: 360; letter-spacing: -.012em; line-height: 1; } dt { margin-top: 3px; font-size: .93rem; font-weight: 500; }
  .pill { position: relative; display: flex; align-items: center; justify-content: center; height: 58px; border-radius: 99px; background: #fff; color: #000; font-size: 1.08rem; font-weight: 600; transition: transform .25s var(--spring); } .pill:active { transform: scale(.98); } i { position: absolute; left: 7px; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; background: #000; color: #fff; }
  @media (min-width: 900px) { .who { display: grid; grid-template-columns: 1fr auto; align-items: end; gap: 20px 40px; padding: 30px 34px; } .top { padding: 0; } h2 { font-size: 3.24rem; font-stretch: 125%; } dl { padding: 0; gap: 16px; text-align: left; } dl div { min-width: 110px; } .pill { width: 260px; } }
</style>
