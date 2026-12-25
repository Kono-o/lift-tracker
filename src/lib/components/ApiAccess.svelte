<script lang="ts">
  import { onMount } from 'svelte';
  import { API_SCHEMA, db, formatDbError, type ApiKey } from '$lib/db';
  import { siteOrigin } from '$lib/site';
  /** Keys for scripts, spreadsheets, calendars and assistants. */
  let { offline }: { offline: boolean } = $props();
  let ready = $state(false);
  let keys = $state<ApiKey[]>([]);
  let made = $state<(ApiKey & { key: string }) | null>(null);
  let adding = $state(false);
  let name = $state('');
  let canWrite = $state(false);
  let days = $state(0);
  let busy = $state(false);
  let error = $state('');
  let copied = $state('');
  let removing = $state('');
  const base = siteOrigin() + '/api/v2';
  const links = $derived(!made ? [] : [
    ['Key', made.key],
    ...(made.can_write ? [] : [['Spreadsheet link', `${base}/workouts.csv?key=${made.key}`], ['Calendar link', `${base}/calendar.ics?key=${made.key}`]]),
  ]);

  onMount(async () => {
    try {
      ready = (await db.getSchemaVersion()) >= API_SCHEMA;
      if (ready) keys = await db.listApiKeys();
    } catch (cause) { error = formatDbError(cause); }
  });
  async function attempt(work: () => Promise<void>) {
    if (busy) return;
    busy = true;
    error = '';
    try { await work(); } catch (cause) { error = formatDbError(cause); } finally { busy = false; }
  }
  const create = () => attempt(async () => {
    made = await db.createApiKey(name.trim() || (canWrite ? 'Script' : 'Read only'), canWrite, days || null);
    const { key: _, ...row } = made;
    keys = [row, ...keys];
    adding = false;
    name = '';
    canWrite = false;
    days = 0;
  });
  const remove = (id: string) => attempt(async () => {
    await db.deleteApiKey(id);
    keys = keys.filter((key) => key.id !== id);
    if (made?.id === id) made = null;
    removing = '';
  });
  async function copy(label: string, text: string) {
    try { await navigator.clipboard.writeText(text); copied = label; } catch { error = 'Copying is blocked here. Select the text instead.'; }
  }
  const when = (value: string) => new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
</script>

{#if ready}
  <section aria-label="API access">
    <h3>API access</h3>
    <p>Connect a spreadsheet, a calendar, a script or an AI assistant. <a href={siteOrigin() + '/api'} target="_blank" rel="noreferrer">See what you can build</a></p>
    {#if made}
      <div class="made" role="status">
        <p><strong>{made.name} is ready.</strong> Copy it now. It is not shown again.</p>
        {#each links as [label, value] (label)}
          <div class="secret"><span>{label}</span><code>{value}</code><button type="button" onclick={() => copy(label, value)}>{copied === label ? 'Copied' : 'Copy'}</button></div>
        {/each}
        {#if !made.can_write}<p>Anyone with one of these links can read your training. Delete the key to turn them off.</p>{/if}
        <button type="button" onclick={() => { made = null; copied = ''; }}>I saved it</button>
      </div>
    {/if}
    {#each keys as key (key.id)}
      <div class="key">
        <div><strong>{key.name}</strong>
          <small>…{key.hint} · {key.can_write ? 'Read and write' : 'Read only'} · {key.last_used_at ? `Used ${when(key.last_used_at)}` : 'Never used'}{key.expires_at ? ` · ${Date.parse(key.expires_at) < Date.now() ? 'Expired' : 'Until'} ${when(key.expires_at)}` : ''}</small></div>
        {#if removing === key.id}
          <button type="button" disabled={busy} onclick={() => removing = ''}>Keep</button><button type="button" class="danger" disabled={busy || offline} onclick={() => remove(key.id)}>Delete</button>
        {:else}<button type="button" aria-label={`Delete ${key.name}`} onclick={() => removing = key.id}>Delete</button>{/if}
      </div>
    {/each}
    {#if adding}
      <form onsubmit={(e) => { e.preventDefault(); void create(); }}>
        <label>Name<input bind:value={name} maxlength="60" placeholder="What is it for?" autocomplete="off" /></label>
        <fieldset><legend>Access</legend>
          <label class="choice"><input type="radio" name="api-access" checked={!canWrite} onchange={() => canWrite = false} /><span><b>Read only</b> For spreadsheets, calendars and dashboards. Works in links.</span></label>
          <label class="choice"><input type="radio" name="api-access" checked={canWrite} onchange={() => canWrite = true} /><span><b>Read and write</b> Can also log, edit and delete training. Never works in a link.</span></label>
        </fieldset>
        <label>Expires<select bind:value={days}><option value={0}>Never</option><option value={30}>In 30 days</option><option value={365}>In a year</option></select></label>
        <div class="row"><button type="button" onclick={() => adding = false}>Cancel</button><button class="primary" disabled={busy || offline}>{busy ? 'Creating…' : 'Create key'}</button></div>
      </form>
    {:else}<button type="button" disabled={offline || keys.length >= 20} onclick={() => { adding = true; made = null; }}>Create a key</button>{/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}

<style>
  section,form,fieldset,.made{display:flex;flex-direction:column;gap:10px}section{padding:14px 0;font-size:14px;user-select:text}h3{font-size:15px;font-weight:600}
  p,.choice span{line-height:1.45;color:var(--app-fg-secondary)}p strong,b{color:var(--app-fg-primary);font-weight:600}a{color:var(--app-fg-primary);text-decoration:underline;text-underline-offset:3px}
  button,input:not([type=radio]),select{min-height:46px;padding:0 14px;border:1px solid var(--app-outline-strong);border-radius:var(--app-radius-control);font-size:14px;font-weight:550;background:none;color:inherit}button{user-select:none}
  input:not([type=radio]),select{width:100%;font-size:16px;font-weight:400;background:var(--app-surface-2)}button:hover:enabled{background:var(--app-surface-3)}button:disabled{opacity:.45}
  .primary{background:var(--app-fg-primary);color:var(--app-canvas);border-color:transparent}.primary:hover:enabled{background:var(--app-fg-secondary-strong)}.danger,.error{color:var(--app-danger)}
  .made,form{padding:14px;border-radius:var(--app-radius-card);background:var(--app-surface-2)}.row{display:flex;gap:8px}.row button{flex:1}
  .secret{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;align-items:center}.secret span{grid-column:1/-1;font-size:13px;color:var(--app-fg-secondary)}code{font:12px/1.5 var(--font-mono);overflow-wrap:anywhere}.secret button{min-width:76px}
  .key{display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--app-outline)}.key div{flex:1;min-width:0}.key strong{display:block;font-weight:550;overflow-wrap:anywhere}small{font-size:12.5px;color:var(--app-fg-secondary)}
  form label:not(.choice){display:grid;gap:6px}.choice{display:flex;gap:10px;align-items:start;min-height:44px}.choice input{margin-top:3px;width:18px;height:18px;flex:none;accent-color:var(--app-fg-primary)}legend{margin-bottom:6px}
</style>
