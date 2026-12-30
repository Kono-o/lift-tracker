<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { coaching } from '$lib/coach/store.svelte';
  import AskCard from '../shared/AskCard.svelte';
  /** The one question that would help most. "Not now" is remembered for the day. */
  let { most = 1 }: { most?: number } = $props();
  const app = useApp(), key = $derived(`lift:later:${app.REAL_TODAY_STR}`);
  let later = $state<string[]>([]);
  $effect(() => { try { later = JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { later = []; } });
  const list = $derived((coaching.ready ? coaching.coach?.asks ?? [] : []).filter((ask) => !later.includes(ask.id)).slice(0, most));
  function put(id: string) { later = [...later, id]; try { localStorage.setItem(key, JSON.stringify(later)); } catch { /* Asked again after a reload. */ } }
</script>
{#each list as ask (`${ask.id}/${ask.day}`)}<AskCard {ask} onlater={() => put(ask.id)} />{/each}
