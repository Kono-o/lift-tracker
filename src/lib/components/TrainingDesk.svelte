<script lang="ts">
  import { addDays, parseDateStr } from '$lib/dates';
  import type { WorkoutHistory } from '$lib/db';
  import { LayoutDashboard, CalendarDays, ChartNoAxesCombined, History, Settings2, Library, Scale } from '@lucide/svelte';
  let { active, today, logs, account, busy, plan, navigate, select }: {
    active: string; today: string; logs: Record<string, WorkoutHistory | null>; account: string; busy: boolean;
    plan: string; navigate: (to: string) => void; select: (date: Date) => void
  } = $props();
  const actions = [
    ['Overview', LayoutDashboard], ['Schedule', CalendarDays], ['Routines', Library], ['Program lab', Settings2], ['Metrics', ChartNoAxesCombined],
    ['Body', Scale], ['History', History]
  ] as const;
  const days = $derived(Array.from({length:21}, (_, i) => {
    const key = addDays(today, i - 20);
    const log = logs[key];
    return { key, log: log?.workout_status === 0 ? log : null };
  }));
  const sessions = $derived(days.flatMap(day => day.log ? [day.log] : []));
  const minutes = $derived(Math.round(sessions.reduce((sum, log) => sum + (log.duration_seconds ?? 0), 0) / 60));
</script>
<aside>
  <header class="desk-brand">[Lift Tracker]</header>
  <button class="account" onclick={() => navigate('Settings')}><span>@{account}</span><Settings2 size={18}/></button>
  <section>
    <small>LAST 21 DAYS</small>
    <div class="totals"><div><b>{sessions.length}</b> workouts</div><div><b>{minutes}</b> minutes</div></div>
    <div class="activity">
      {#each days as day}
        <button disabled={busy} class:logged={day.log} class:today={today === day.key}
          title={day.key + ' · ' + (day.log?.template_name_snapshot ?? 'No completed workout')}
          aria-label={day.key + (day.log ? ', workout logged' : '')}
          onclick={() => select(parseDateStr(day.key)!)}></button>
      {/each}
    </div>
  </section>
  <small>WORKSPACE</small>
  <nav>
    {#each actions as [label,Icon]}
      <button aria-current={active === label ? "page" : undefined} disabled={busy} onclick={() => navigate(label)}><Icon size={17}/>{label}</button>
    {/each}
  </nav>
  <footer><small>ACTIVE ROUTINE</small><p>{plan}</p><a href="/api" target="_blank" rel="noreferrer">Developer API ↗</a></footer>
</aside>
<style>
  aside{display:flex;flex-direction:column;gap:16px;min-height:0;overflow:auto;padding:12px 24px 12px 4px;border-right:1px solid var(--app-outline);font-size:14px}
  header,button{display:flex;align-items:center;gap:10px}header{font-weight:750;letter-spacing:.14em;font-size:18px;padding:8px 0}

  header.desk-brand{font-size:30px;letter-spacing:-.075em;font-weight:590}
  button{width:100%;min-height:42px;padding:0 12px;border-radius:var(--box-radius);transition:background .18s;color:var(--app-fg-secondary-strong)}
  .account{justify-content:space-between;border:1px solid var(--app-outline)}.account span{overflow:hidden;text-overflow:ellipsis}
  section{padding:16px;border-radius:var(--box-radius);border:1px solid var(--app-outline);background:var(--app-surface-1)}
  small,a{color:var(--app-fg-muted);font:11px var(--font-mono);letter-spacing:.08em}
  .totals{display:flex;justify-content:space-between;color:var(--app-fg-secondary);font-size:12px;margin:10px 0 16px}
  b{display:block;color:var(--app-fg-primary);font:30px var(--matrix);font-variant-numeric:tabular-nums}
  .activity{display:grid;grid-template-columns:repeat(7,1fr);gap:0}
  .activity button {justify-content:center;min-height:25px;padding:0}
  .activity button::before {content:"";width:13px;height:13px;border-radius:50%;background:var(--app-outline-strong)}
  .activity .logged::before {background:var(--app-accent)}
  .activity .today::before {outline:1px solid var(--app-fg-primary);outline-offset:2px}
  button:enabled:hover {background:var(--app-surface-3);color:var(--app-fg-primary)}
  nav [aria-current] {background:var(--app-surface-1);color:var(--app-accent);font-weight:600}
  button:disabled{cursor:default}nav button:disabled{opacity:.5}
  footer{margin-top:auto}p{margin:6px 0 18px;overflow-wrap:anywhere}a:hover{color:var(--app-accent)}
  @media (max-height:800px) {
    aside{gap:10px;padding-block:2px}section{padding:10px 14px}.activity{display:none}
    .totals{margin:4px 0}nav button{min-height:38px}
  }
</style>
