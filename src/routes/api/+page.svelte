<script lang="ts">
  import { PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY } from '$lib/publicConfig';
  const example = `import { createClient } from '@supabase/supabase-js';

const auth = createClient(${JSON.stringify(PUBLIC_SUPABASE_URL)},
  ${JSON.stringify(PUBLIC_SUPABASE_ANON_KEY)},
  { auth: { persistSession: false, autoRefreshToken: false } }
).auth;
const { data, error } = await auth.signInWithPassword({
  email: 'lt_' + process.env.LIFT_USERNAME.trim().toLowerCase() + '@example.com',
  password: process.env.LIFT_PASSWORD
});
if (error) throw error;

const endpoint = '${location.origin}/api/v1/workouts';
let offset = 0;
do {
  const res = await fetch(endpoint + '?limit=50&offset=' + offset, {
    headers: { Authorization: 'Bearer ' + data.session.access_token }
  });
  if (!res.ok) throw Error('Export failed (' + res.status + ')');
  const page = await res.json();
  for (const row of page.data) console.log(JSON.stringify(row));
  offset = page.nextOffset;
} while (offset !== null);`;
  const resources = [
    ['workouts', 'Workouts, rest days, skips and drafts by workout_date. Completed sessions include exercise and set snapshots.'],
    ['routines','Owned routines, cycle lengths, anchor dates and slots.'],
    ['templates','Owned workout templates, exercise IDs, overrides and supersets.'],
    ['schedule','Active week by day_of_week, Sunday = 0.'],
    ['exercises','Your exercise library, current loads in kg and increments.'],
    ['bests','Personal bests by exercise.'],
    ['stats','Custom metric definitions and targets.'],
    ['logs','Metric values by log_date and stat_id.'],
    ['profile','Your private body profile, if configured.'],
    ['readings','Weigh-ins by measured_at, including scale data and profile snapshots.']
  ];
</script>
<svelte:head><title>Data API · Lift Tracker</title></svelte:head>
<main><article>
  <a href="/">← Lift Tracker</a>
  <h1>Training data API</h1>
  <p>Read your own data from a script or a personal dashboard. Use HTTPS. Each request needs a current Supabase access token in the Authorization header. The app’s internal address maps your username to the password provider.</p>
  <h2>Export workouts</h2>
  <p>In a local Node.js project, install <code>@supabase/supabase-js</code>. Save the example as <code>export.mjs</code>, supply LIFT_USERNAME and LIFT_PASSWORD privately through your environment, and run <code>node export.mjs</code>. It prints one JSON object per line.</p>
  <pre>{example}</pre>
  <p>The displayed project key is public. Keep passwords and session tokens private. The token grants your full app permissions, including writes through Supabase. Never give it to an untrusted integration.</p>
  <h2>GET /api/v1/&#123;resource&#125;</h2>
  <p>Choose a resource below. Pass <code>limit</code> (1–100, default 50) and <code>offset</code> (default 0). Responses contain <code>data</code> and <code>nextOffset</code>. Stop at null. Rows are ordered descending by date or ID. Data can change between pages.</p>
  <dl>{#each resources as [key,description]}<div><dt>{key}</dt><dd>{description}</dd></div>{/each}</dl>
  <h2>Reading results</h2>
  <p>Workout status 0 means completed, 1 skipped, 2 rest and 3 in progress. Calendar dates are local YYYY-MM-DD. Measurement timestamps include a time zone. Durations are in seconds.</p>
  <p>Errors return an error string. Check pagination for 400, renew your session for 401, check the resource for 404 and retry later for 503.</p>
</article></main>
<style>
  main{height:100dvh;overflow:auto;background:var(--app-canvas);color:var(--app-fg-secondary-strong);line-height:1.65;user-select:text}
  article{max-width:52rem;margin:auto;padding:clamp(20px,6vw,64px) 20px 100px}
  a,dt{color:var(--app-accent)}h1,h2{color:var(--app-fg-primary);letter-spacing:-.035em;margin:2rem 0 .75rem;font-weight:600}
  h1{font-size:clamp(2rem,6vw,3.5rem)}h2{font-size:1.4rem}p{margin:1rem 0;overflow-wrap:anywhere}
  pre{padding:18px;background:var(--app-surface-1);border:1px solid var(--app-outline);border-radius:var(--app-radius-card);overflow:auto;font:13px/1.7 var(--font-mono)}
  dl div{display:grid;grid-template-columns:minmax(6rem,25%) 1fr;border-top:1px solid var(--app-outline);padding:.9rem 0;gap:8px;font-size:14px}dt{font-family:var(--font-mono)}
</style>
