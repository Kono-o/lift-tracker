<script lang="ts">
  import { onMount } from 'svelte';
  import Logo from '$lib/ui/Logo.svelte';
  import { siteOrigin } from '$lib/site';

  type Json = Record<string, any>;
  type Endpoint = { id: string; method: string; path: string; group: string; summary: string; about?: string; params: Json[]; body?: Json; returns?: Json; csv: boolean };
  const base = siteOrigin() + '/api/v2';
  const COMMON = ['units', 'tz', 'format', 'limit', 'order', 'after'];
  let spec = $state.raw<Json | null>(null);
  let failed = $state(false);
  let key = $state('');
  let language = $state<'curl' | 'JavaScript' | 'Python'>('curl');
  let copied = $state('');
  let failedCopy = $state('');
  let output = $state<Record<string, { status: number; text: string }>>({});
  let running = $state('');
  let inputs = $state<Record<string, string>>({});
  const shown = $derived(/^lt_[0-9a-f]{64}$/.test(key.trim()) ? key.trim() : 'YOUR_KEY');

  const endpoints = $derived<Endpoint[]>(!spec ? [] : Object.entries(spec.paths as Json).flatMap(([path, methods]) => Object.entries(methods as Json).map(([method, op]) => ({
    id: op.operationId, method: method.toUpperCase(), path, group: op.tags[0], summary: op.summary, about: op.description, params: op.parameters, body: op.requestBody?.content['application/json'],
    returns: Object.values(op.responses as Json)[0].content['application/json']?.schema, csv: op.parameters.some((param: Json) => param.name === 'format')
  }))));
  const groups = $derived([...new Set(endpoints.map((item) => item.group))].map((name) => ({ name, items: endpoints.filter((item) => item.group === name) })));

  async function load() {
    failed = false;
    try {
      const res = await fetch(base + '/openapi.json');
      if (!res.ok) throw new Error();
      spec = await res.json();
    } catch { failed = true; }
  }
  onMount(load);

  /** The path with sensible values filled in, so an example runs as it stands. */
  const SAMPLE: Record<string, string> = { date: 'latest', exercise: 'Bench press', routine: 'active', metric: 'Sleep', id: 'ID', muscle: 'Chest', year: 'this' };
  const fill = (item: Endpoint) => item.path.replace(/\{(\w+)\}/g, (_, name) => encodeURIComponent(inputs[`${item.id}.${name}`]?.trim() || (name === 'date' && item.method !== 'GET' ? 'today' : SAMPLE[name] ?? name)));
  const query = (item: Endpoint) => {
    const search = new URLSearchParams(item.params.filter((param) => param.in === 'query').flatMap((param) => inputs[`${item.id}.${param.name}`]?.trim() ? [[param.name, inputs[`${item.id}.${param.name}`].trim()]] : []));
    return search.size ? '?' + search : '';
  };
  function code(item: Pick<Endpoint, 'method' | 'body'>, url: string, token = shown): string {
    const body = item.body ? JSON.stringify(item.body.example, null, 2) : '';
    if (language === 'curl') return `curl ${item.method === 'GET' ? '' : `-X ${item.method} `}"${url}" \\\n  -H "Authorization: Bearer ${token}"${body ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '${body}'` : ''}`;
    if (language === 'JavaScript') return `const res = await fetch('${url}', {\n${item.method === 'GET' ? '' : `  method: '${item.method}',\n`}  headers: { Authorization: 'Bearer ${token}'${body ? `, 'Content-Type': 'application/json'` : ''} }${body ? `,\n  body: JSON.stringify(${body.replaceAll('\n', '\n  ')})` : ''}\n});\nconst { data } = await res.json();`;
    return `import requests\n\ndata = requests.${item.method.toLowerCase()}(\n    "${url}",\n    headers={"Authorization": "Bearer ${token}"}${body ? `,\n    json=${body.replaceAll('\n', '\n    ').replaceAll('true', 'True').replaceAll('false', 'False')}` : ''},\n).json()["data"]`;
  }
  async function run(item: Endpoint) {
    if (running) return;
    running = item.id;
    try {
      const res = await fetch(base + fill(item) + query(item), { headers: { Authorization: 'Bearer ' + key.trim() } });
      const text = await res.text();
      output[item.id] = { status: res.status, text: (res.headers.get('content-type') ?? '').includes('json') ? JSON.stringify(JSON.parse(text), null, 2) : text };
    } catch { output[item.id] = { status: 0, text: 'The request did not get through. Check your connection.' }; } finally { running = ''; }
  }
  async function copy(id: string, text: string) {
    try { await navigator.clipboard.writeText(text); copied = id; } catch { copied = ''; failedCopy = id; }
  }
  /** A schema as the JSON someone will actually see. */
  function outline(schema: Json | undefined, depth = 0): string {
    if (!schema || !spec) return 'object';
    const pad = '  '.repeat(depth + 1);
    if (schema.$ref) return outline(spec.components.schemas[schema.$ref.split('/').pop()!], depth);
    if (schema.oneOf) return outline(schema.oneOf[0], depth) + (schema.oneOf.some((item: Json) => item.type === 'null') ? ' or null' : '');
    if (schema.type === 'array') return `[${outline(schema.items, depth)}]`;
    if (schema.properties) return `{\n${Object.entries(schema.properties as Json).map(([name, value]) => `${pad}${name}: ${outline(value, depth + 1)}${value.description && !value.properties ? `   // ${value.description}` : ''}`).join('\n')}\n${'  '.repeat(depth)}}`;
    return [schema.type].flat().map((type) => type === 'null' ? 'null' : schema.format ?? type).join(' or ');
  }

  const recipes = $derived([
    { title: 'Google Sheets', text: 'Paste into a cell. It refreshes on its own. Use a read-only key.', code: `=IMPORTDATA("${base}/workouts.csv?key=${shown}")` },
    { title: 'Calendar', text: 'Subscribe to this address in Google Calendar, Apple Calendar or Outlook. Use a read-only key.', code: `${base}/calendar.ics?key=${shown}` },
    { title: 'Claude, Cursor and other AI assistants', text: 'Ask what to train, log by talking or have a new routine built. Most clients take this configuration; Claude Code takes the command below it. If yours only asks for an address, add ?key= and a read-only key to it.', code: JSON.stringify({ mcpServers: { 'lift-tracker': { type: 'http', url: base + '/mcp', headers: { Authorization: 'Bearer ' + shown } } } }, null, 2) + `\n\nclaude mcp add --transport http lift-tracker ${base}/mcp \\\n  --header "Authorization: Bearer ${shown}"` },
    { title: 'Phone shortcut', text: 'In Apple Shortcuts use Get Contents of URL, in Tasker use HTTP Request. Send this as JSON to log one set by voice or from a button.', code: `POST ${base}/sets\nAuthorization: Bearer ${shown}\n\n{"exercise": "Bench press", "sets": "8@60"}` },
    { title: 'Discord, Slack, n8n, Zapier, Make', text: 'Get a message or start a flow the moment you finish a workout. Paste the webhook address the service gives you.', code: `curl -X POST "${base}/webhooks" \\\n  -H "Authorization: Bearer ${shown}" -H "Content-Type: application/json" \\\n  -d '{"url": "https://discord.com/api/webhooks/…", "events": ["workout.completed"]}'` },
    { title: 'Home Assistant', text: 'Add to configuration.yaml for a streak sensor with the rest as attributes.', code: `rest:\n  - resource: ${base}/summary\n    headers:\n      Authorization: Bearer ${shown}\n    scan_interval: 900\n    sensor:\n      - name: Training streak\n        value_template: "{{ value_json.data.streak_weeks }}"\n        json_attributes_path: "$.data"\n        json_attributes: [today, week, last_workout, next_workout]` },
    { title: 'Python and pandas', text: 'One row per set, ready to group and plot.', code: `import pandas as pd\n\nsets = pd.read_csv(\n    "${base}/workouts.csv",\n    storage_options={"Authorization": "Bearer ${shown}"},\n    parse_dates=["date"],\n)\nsets.groupby(["exercise", "date"]).estimated_1rm.max().unstack(0).plot()` },
    { title: 'Nightly backup', text: 'A cron line that keeps one file per day.', code: `0 3 * * * curl -sf -H "Authorization: Bearer ${shown}" "${base}/export" -o ~/lifts-$(date +\\%F).json` },
    { title: 'Check a webhook is genuine', text: 'Use the secret you got when creating the webhook. Needs no package in Node.', code: `import { createHmac, timingSafeEqual } from 'node:crypto';\n\n// body is the raw request text, before JSON.parse.\nexport function genuine(headers, body, secret) {\n  const id = headers['webhook-id'], time = headers['webhook-timestamp'];\n  if (Math.abs(Date.now() / 1000 - time) > 300) return false;\n  const want = createHmac('sha256', Buffer.from(secret.replace('whsec_', ''), 'base64'))\n    .update(\`\${id}.\${time}.\${body}\`).digest();\n  const got = Buffer.from(headers['webhook-signature'].split(',')[1], 'base64');\n  return got.length === want.length && timingSafeEqual(got, want);\n}` },
    { title: 'Change your plan from anywhere', text: 'Only the workouts you list change. A plain exercise name keeps it as it is, an object changes the fields it has.', code: `PATCH ${base}/routines/active\n\n{"workouts": [\n  {"name": "Upper", "days": ["monday", "friday"],\n   "exercises": ["Bench press", {"name": "Barbell row", "sets": 4}]}\n]}` },
    { title: 'Import from a scale or a watch', text: 'Up to 500 weigh-ins or metric values per request. Sending the same list again changes nothing.', code: `POST ${base}/body\n\n[{"weight_kg": 80.4, "measured_at": "2026-01-05T07:00:00Z"}]\n\nPOST ${base}/metrics/Steps/entries\n\n[{"date": "2026-01-05", "value": 9200}]` },
    { title: 'Move your history in', text: 'Up to 50 workouts per request. Sending the same list again is safe.', code: `POST ${base}/workouts\n\n[\n  {"date": "2026-01-05", "name": "Push", "duration_minutes": 50,\n   "exercises": [{"exercise": "Bench press", "sets": "3x8@60"}]}\n]` }
  ]);
</script>

<svelte:head><title>API · Lift Tracker</title><meta name="description" content="Read and log your training from anywhere." /></svelte:head>
{#snippet block(id: string, text: string)}
  <div class="block"><pre>{text}</pre><button class="btn" type="button" onclick={() => copy(id, text)}>{copied === id ? 'Copied' : failedCopy === id ? 'Select it to copy' : 'Copy'}</button></div>
{/snippet}
<main>
  <div class="top"><a class="brand" href="/"><Logo size={26} />Lift Tracker</a><a class="btn box" href="/#/you/api">Get a key</a></div>
  <header><h1>Your training, anywhere</h1>
  <p>One key gives a script, spreadsheet, calendar or assistant your workouts, and lets it log new ones. Exercises go by name, weights in kg or lb, dates as <code>today</code> or <code>-30d</code>.</p></header>
  <div class="page"><nav aria-label="On this page"><a href="#start">Start</a><a href="#recipes">Ready to paste</a><a href="#behaviour">How it behaves</a><a href="#endpoints">Endpoints</a></nav>
  <article class="stack" id="start">
  <ol class="steps">
    <li><span>In the app, open <a href="/#/you/api">You, then API keys</a>, and create a key.</span></li>
    <li><span>Paste it here to fill in every example below. It stays in this tab.
      <input type="password" bind:value={key} placeholder="lt_…" aria-label="API key" autocomplete="off" spellcheck="false" /></span></li>
    <li>Make a request.</li>
  </ol>
  <div class="join" role="group" aria-label="Example language">{#each ['curl', 'JavaScript', 'Python'] as const as item}<button class="btn" type="button" aria-pressed={language === item} onclick={() => language = item}>{item}</button>{/each}</div>
  {@render block('first', code({ method: 'GET' }, base + '/today'))}
  {@render block('log', code({ method: 'POST', body: { example: { exercises: [{ exercise: 'Bench press', sets: '3x8@60' }, { exercise: 'Plank', sets: '3x45s' }] } } }, base + '/workouts'))}


  <h2 id="recipes">Ready to paste</h2>
  <div class="list">{#each recipes as recipe (recipe.title)}
    <details><summary>{recipe.title}</summary><p>{recipe.text}</p>{@render block(recipe.title, recipe.code)}</details>
  {/each}</div>

  <h2 id="behaviour">How it behaves</h2>
  <dl>
    <div><dt>Answers</dt><dd>Always <code>{'{"data": …, "units": "kg"}'}</code>. Lists add <code>next</code>, the full address of the next page, or null. <code>limit=all</code> returns everything.</dd></div>
    <div><dt>Weights</dt><dd>Kilograms unless you add <code>?units=lb</code>, which covers what you send and what you get. <code>"135 lb"</code> also works as a value, and <code>weight_lb</code> as a field.</dd></div>
    <div><dt>Sets</dt><dd><code>"3x8@60"</code>, <code>"10@40 warmup, 8@60 rir 2"</code>, <code>"3x45s"</code>, or a list such as <code>{'[{"reps": 8, "weight": 60}]'}</code>.</dd></div>
    <div><dt>Dates</dt><dd><code>2026-12-01</code>, <code>today</code>, <code>yesterday</code>, <code>-30d</code>, <code>-12w</code>, <code>-6m</code>, <code>-1y</code>. Today follows the time zone your key was made in, or <code>?tz=</code>.</dd></div>
    <div><dt>Formats</dt><dd>Add <code>.csv</code> or <code>.ndjson</code> to a list’s address. Both return every row without paging.</dd></div>
    <div><dt>Repeats</dt><dd>Logging the same workout twice stores it once. For single sets, send an <code>Idempotency-Key</code> header if your tool retries.</dd></div>
    <div><dt>Changes</dt><dd><code>PATCH</code> changes the fields you send and leaves the rest. It needs a key with write access.</dd></div>
    <div><dt>One a day</dt><dd>A day holds one workout. <code>?on_conflict=append</code> adds to it and <code>replace</code> overwrites it.</dd></div>
    <div><dt>Errors</dt><dd><code>{'{"error": {"code", "message", "hint", "param"}}'}</code>. The code is stable, the hint says what to do.</dd></div>
    <div><dt>Limits</dt><dd>About 300 reads a minute per key. A write counts as two to four. After 429, wait for <code>Retry-After</code>.</dd></div>
    <div><dt>Syncing</dt><dd>Poll <code>/events?after=</code> for changes, use a webhook, or send <code>If-None-Match</code> to get an empty 304 when nothing changed.</dd></div>
    <div><dt>Webhooks</dt><dd>Signed with the <a href="https://www.standardwebhooks.com" target="_blank" rel="noreferrer">Standard Webhooks</a> scheme, so its libraries verify them. A failed delivery is retried five times.</dd></div>
    <div><dt>Tools</dt><dd><a href={base + '/openapi.json'} target="_blank" rel="noreferrer">OpenAPI 3.1 file</a> for Postman, code generators and custom GPTs. Browser requests are allowed from any site.</dd></div>
  </dl>

  <h2 id="endpoints">Endpoints</h2>
  <p>Addresses start with <code>{base}</code>. With a key above, the GET ones run right here.</p>
  {#if failed}<p class="error" role="alert">The endpoint list could not be loaded. <button class="btn" type="button" onclick={load}>Try again</button></p>
  {:else if !spec}<p role="status">Loading endpoints…</p>{/if}
  {#each groups as group (group.name)}
    <h3>{group.name}</h3>
    <div class="list">{#each group.items as item (item.id)}
      <details class="endpoint">
        <summary><b class={item.method}>{item.method}</b><code>{item.path}</code><span>{item.summary}</span></summary>
        {#if item.about}<p>{item.about}</p>{/if}
        {#if item.params.some((param) => !COMMON.includes(param.name))}
          <div class="params">{#each item.params.filter((param) => !COMMON.includes(param.name)) as param (param.name)}
            <label><span><code>{param.name}</code> {param.description}{param.schema.default !== undefined ? `. Default: ${param.schema.default}` : ''}</span>
              {#if param.schema.enum}<select bind:value={() => inputs[`${item.id}.${param.name}`] ?? '', (value) => inputs[`${item.id}.${param.name}`] = value}><option value="">–</option>{#each param.schema.enum as option}<option>{option}</option>{/each}</select>
              {:else}<input placeholder={param.example ?? SAMPLE[param.name] ?? ''} bind:value={() => inputs[`${item.id}.${param.name}`] ?? '', (value) => inputs[`${item.id}.${param.name}`] = value} />{/if}</label>
          {/each}</div>
        {/if}
        {@render block(item.id, code(item, base + fill(item) + query(item)))}
        {#if item.method === 'GET'}<button type="button" class="btn solid run" disabled={shown === 'YOUR_KEY' || !!running} onclick={() => run(item)}>{running === item.id ? 'Running…' : shown === 'YOUR_KEY' ? 'Add a key above to run this' : 'Run'}</button>{/if}
        {#if output[item.id]}<p role="status">{output[item.id].status ? `Status ${output[item.id].status}` : 'No answer'}</p><pre class="output">{output[item.id].text.slice(0, 20000)}</pre>{/if}
        {#if item.returns?.properties?.data}<details class="returns"><summary>What comes back</summary><pre>{outline(item.returns.properties.data)}</pre></details>{/if}
      </details>
    {/each}</div>
  {/each}
  <p class="small">The first version at <code>/api/v1</code> still answers signed-in sessions and will not change.</p>
</article></div></main>

<style>
  main { max-width: 1240px; margin: auto; padding: calc(var(--safe-t) + 22px) 18px 90px; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 16px; } .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; font-weight: 540; }
  header { padding: 34px 0 20px; max-width: 46rem; } h1 { font-size: clamp(2.34rem, 8.1vw, 3.96rem); font-stretch: 125%; font-weight: 430; letter-spacing: -.032em; line-height: 1; } header p { margin-top: 12px; font-size: 1.1rem; color: var(--soft); }
  article { min-width: 0; max-width: 820px; }
  h2 { font-size: 1.49rem; font-stretch: 125%; font-weight: 430; letter-spacing: -.028em; margin-top: 40px; scroll-margin-top: 24px; } h3 { margin-top: 30px; }
  nav { display: flex; gap: 22px; overflow-x: auto; scrollbar-width: none; padding-bottom: 20px; } nav a { flex: none; color: var(--soft); text-decoration: none; min-height: 40px; display: flex; align-items: center; transition: color .2s; } nav a:hover { color: #fff; }
  .steps li > span { flex: 1; }
  .steps input { margin-top: 10px; }
  .block { position: relative; }
  pre { padding: 18px 20px; border-radius: 22px; background: var(--well); white-space: pre-wrap; overflow-wrap: anywhere; font-size: .88rem; line-height: 1.6; }
  .block pre { padding-bottom: 66px; }
  .block .btn { position: absolute; right: 12px; bottom: 12px; }
  .output { max-height: 416px; overflow: auto; margin-top: 8px; }
  code { overflow-wrap: anywhere; font-size: .92em; }
  summary { display: flex; align-items: center; gap: 4px 14px; min-height: 62px; padding: 12px 0; font-weight: 520; cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  summary::before { content: '+'; flex: none; width: 16px; color: var(--soft); font-size: 1.3rem; font-weight: 400; line-height: 1; }
  details[open] > summary::before { content: '−'; }
  details[open] { padding-bottom: 22px; }
  details > p { margin-bottom: 12px; color: var(--soft); }
  .endpoint > summary { flex-wrap: wrap; }
  .endpoint > summary > span { flex: 1 1 240px; font-weight: 400; color: var(--soft); }
  .endpoint > summary > b { width: 62px; font-size: .84rem; font-weight: 600; } .GET { color: #3fcaa8; } .POST { color: #4497ff; } .PATCH, .PUT { color: #ffb02e; } .DELETE { color: #ff7468; }
  .params { display: grid; gap: 16px; margin: 16px 0; }
  .params input, .params select { margin-top: 6px; }
  .run { margin-top: 12px; }
  dl > div { display: grid; grid-template-columns: 130px minmax(0, 1fr); gap: 4px 20px; padding: 16px 0; border-top: var(--line); }
  dl dt { font-weight: 540; } dl dd { color: var(--soft); } dl code { color: #fff; }
  @media (max-width: 560px) { dl > div { grid-template-columns: minmax(0, 1fr); } .endpoint > summary > span { flex-basis: 100%; } }
  @media (min-width: 1000px) { main { padding-inline: 40px; } header { padding: 56px 0 36px; } .page { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 60px; } nav { position: sticky; top: 30px; flex-direction: column; align-self: start; gap: 2px; } }
</style>
