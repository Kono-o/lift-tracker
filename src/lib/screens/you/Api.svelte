<script lang="ts">
  import { onMount } from 'svelte';
  import { API_SCHEMA, db, type ApiKey } from '$lib/db';
  import { copy } from '$lib/app/copy';
  import { siteOrigin } from '$lib/site';
  import { confirm } from '$lib/ui/ask.svelte';
  import Empty from '$lib/ui/Empty.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** Keys for scripts, spreadsheets, calendars and assistants. */
  const task = new Task(), base = siteOrigin() + '/api/v2';
  let keys = $state.raw<ApiKey[] | null>(null), old = $state(false), made = $state.raw<(ApiKey & { key: string }) | null>(null), adding = $state(false), name = $state(''), write = $state(false), days = $state(0);
  const load = () => task.run(async () => { if ((await db.getSchemaVersion()) < API_SCHEMA) { old = true; return; } keys = await db.listApiKeys(); });
  onMount(() => { void load(); });
  const start = () => { name = ''; write = false; days = 0; task.error = ''; adding = true; };
  const create = async () => { if (await task.run(async () => { const row = await db.createApiKey(name.trim() || (write ? 'Script' : 'Read only'), write, days || null), { key: _, ...rest } = row; made = row; keys = [rest, ...(keys ?? [])]; })) adding = false; };
  const drop = async (key: ApiKey) => { if (await confirm({ title: `Delete ${key.name}?`, body: 'Whatever uses it stops working right away.', yes: 'Delete', no: 'Keep it' })) await task.run(async () => { await db.deleteApiKey(key.id); keys = keys?.filter((k) => k.id !== key.id) ?? null; }, 'Deleted'); };
  const when = (value: string) => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const links = $derived(!made ? [] : [['Key', made.key, 'Send it as “Authorization: Bearer”.'], ...(made.can_write ? [] : [['Spreadsheet', `${base}/workouts.csv?key=${made.key}`, 'Opens in Google Sheets with IMPORTDATA.'], ['Calendar', `${base}/calendar.ics?key=${made.key}`, 'Subscribe to it in any calendar.']])]);
</script>
<Page title="API keys" parent="you">
  {#snippet actions()}{#if keys?.length}<button type="button" class="btn solid" onclick={start}>New key</button>{/if}{/snippet}
  <Notice text={adding ? '' : task.error} retry={keys ? undefined : () => void load()} />
  <div class="cols half"><div class="stack">{#if old}<Empty title="The server needs an update" text="Keys work once its database is up to date." />
  {:else if keys?.length}<Section title="Keys"><ul class="list">{#each keys as key (key.id)}<li class="item"><span class="grow"><span class="b">{key.name}</span><span class="small">{[key.can_write ? 'Read and write' : 'Read only', `ends in ${key.hint}`, key.last_used_at ? `used ${when(key.last_used_at)}` : 'never used', key.expires_at ? new Date(key.expires_at) < new Date() ? 'expired' : `until ${when(key.expires_at)}` : ''].filter(Boolean).join(' · ')}</span></span><button type="button" class="link small" aria-label={`Delete ${key.name}`} disabled={task.busy} onclick={() => drop(key)}>Delete</button></li>{/each}</ul></Section>
  {:else if keys}<Empty title="No keys yet" text="A key lets another program read your training, or add to it."><button type="button" class="btn solid" onclick={start}>New key</button></Empty>{:else if !task.error}<p role="status">Loading…</p>{/if}</div>
  <Section title="What you can do with it"><ul class="list"><Item title="Spreadsheet" sub="Every set you ever did, always up to date" /><Item title="Calendar" sub="Planned and finished workouts next to your appointments" /><Item title="Assistants" sub="Ask one about your training, over MCP" /><Item title="Your own scripts" sub="Read and write everything the app can" /></ul><a class="btn wide" href={siteOrigin() + '/api'} target="_blank" rel="noreferrer">Read the documentation</a></Section></div>
</Page>
{#if adding}<Sheet title="New key" onclose={() => adding = false} busy={task.busy}>
  <Notice text={task.error} /><Field label="Name" help="To tell it apart later"><input maxlength="40" placeholder={write ? 'Script' : 'Read only'} bind:value={name} /></Field>
  <Pick label="May" options={[[false, 'Only read'], [true, 'Read and write']] as unknown as [string, string][]} value={write as unknown as string} onpick={(v) => write = v as unknown as boolean} />
  <Pick label="Works for" options={[[0, 'Ever'], [30, '30 days'], [90, '90 days'], [365, 'A year']]} value={days} onpick={(v) => days = v} />
  {#snippet footer()}<button type="button" class="btn" onclick={() => adding = false}>Cancel</button><button type="button" class="btn solid" disabled={task.busy} onclick={create}>{task.busy ? 'Creating…' : 'Create key'}</button>{/snippet}</Sheet>{/if}
{#if made}<Sheet title={made.name} subtitle="Copy it now. It is shown only this once." onclose={() => made = null}>
  {#each links as [label, text, help]}<div class="stack tight"><span class="b">{label}</span><div class="row"><input readonly class="grow" aria-label={label} value={text} onfocus={(e) => e.currentTarget.select()} /><button type="button" class="btn" aria-label={`Copy ${label.toLowerCase()}`} onclick={() => copy(text)}>Copy</button></div><p class="small">{help}</p></div>{/each}
  <p class="small">Anyone who has it can {made.can_write ? 'read and change' : 'read'} your training.</p>
  {#snippet footer()}<button type="button" class="btn solid" onclick={() => made = null}>I have copied it</button>{/snippet}</Sheet>{/if}
