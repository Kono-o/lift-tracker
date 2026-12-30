<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { siteOrigin } from '$lib/site';
  import { copy } from '$lib/app/copy';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Switch from '$lib/ui/Switch.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** A page about this person that anyone with the link can open. Off until switched on. */
  const app = useApp(), task = new Task(), user = $derived(app.currentUser?.id as string);
  let shared = $state<boolean | null>(null);
  const link = $derived(`${siteOrigin()}/u/${app.accountDisplayName}`);
  const read = () => task.run(async () => { const { data, error } = await supabase.from('profile_shares').select('user_id').eq('user_id', user).maybeSingle(); if (error) throw error; shared = !!data; });
  onMount(() => { void read(); });
  const set = (on: boolean) => task.run(async () => { const table = supabase.from('profile_shares'), { error } = on ? await table.insert({ user_id: user }) : await table.delete().eq('user_id', user); if (error) throw error; shared = on; }, on ? 'Your profile is public' : 'Your profile is private');
  async function share() { try { if (navigator.share) await navigator.share({ url: link }); else await copy(link, 'Link copied'); } catch (cause) { if ((cause as Error).name !== 'AbortError') task.error = 'Could not share. Copy the link instead.'; } }
</script>
<Page title="Public profile" parent="you">
  <Notice text={task.error} retry={shared == null ? () => void read() : undefined} />
  {#if shared == null}{#if !task.error}<p role="status">Loading…</p>{/if}
  {:else}<div class="cols half"><Section title="Your page">
    <Switch label="Anyone with the link can see it" on={shared} disabled={task.busy} onchange={(on) => void set(on)} />
    {#if shared}<div class="card"><p class="b" style="overflow-wrap:anywhere">{link}</p><div class="grid3"><a class="btn" href={link} target="_blank" rel="noreferrer">Open</a><button type="button" class="btn" onclick={() => copy(link, 'Link copied')}>Copy</button><button type="button" class="btn" onclick={share}>Share</button></div></div>
      <Section title="Picture for a website or a readme"><div class="card"><p class="small" style="overflow-wrap:anywhere">{link}/card.png</p><button type="button" class="btn" onclick={() => copy(`${link}/card.png`, 'Link copied')}>Copy picture link</button></div></Section>{/if}
  </Section><Section title="What it shows"><ul class="list"><Item title="Shown" sub="Username and lifetime workouts, sets and minutes" /><Item title="Never shown" sub="Weights, body data, notes and dates" /></ul><p class="small">Previews in chats may stay for a while after you switch it off.</p><h3>Routines</h3><p class="small">People who are signed in can find your routines under Find routines, with your username, and copy or follow them. This does not depend on the switch.</p></Section></div>{/if}
</Page>
