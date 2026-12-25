<script lang="ts">
  import type { Template, WorkoutHistory } from '$lib/db';
  import { addDays, parseDateStr } from '$lib/dates';
  import { getTemplateColor } from '$lib/templateColor';
  import { ArrowUpRight } from '@lucide/svelte';

  let { plan, today, days, logs, select, navigate, cycle, weight, offline }: {
    plan: string; today: string; days: {date: Date; template?: Template}[];
    logs: Record<string, WorkoutHistory | null>; select: (date: Date) => void;
    navigate: (destination: string) => void; cycle: string; weight: string; offline: boolean;
  } = $props();

  const history = $derived(Array.from({length:21}, (_, i) => {
    const date = addDays(today, i-20);
    const log = logs[date];
    return { date, log: log?.workout_status === 0 ? log : null, sets: log?.workout_status === 0 ? Number(log.performance_snapshot?.total_sets) || 0 : 0 };
  }));
  const peak = $derived(Math.max(1,...history.map(d => d.sets)));
  const recent = $derived(history.filter(day => day.log).reverse().slice(0,4));
  const dateLabel = (date: Date) => date.toLocaleDateString('en-US',{month:'short',day:'numeric'});
</script>
<main>
  <header class="plan">
    <div><small>{cycle} {offline ? ' · OFFLINE' : ''}</small><h1>{plan}</h1>
      <div class="actions">
        {#if days[0]}
          <button class="primary" onclick={() => select(days[0].date)}>{days[0].template ? `Open ${days[0].template.name}` : 'Open today'} <ArrowUpRight size={17}/></button>
        {/if}
        <button class="link" onclick={() => navigate('Schedule')}>Edit schedule</button>
      </div>
    </div>
  </header>
  <section>
    <h2>Next seven days</h2>
    <div class="week">
      {#each days as day,i}
        <button onclick={() => select(day.date)} class:today={i===0}
          style:--tint={day.template ? getTemplateColor(day.template.color ?? 0) : 'var(--app-fg-muted)'}>
          <small>{i ? day.date.toLocaleDateString('en-US',{weekday:'short'}) : 'Today'}</small>
          <b>{day.date.getDate()}</b>
          <i class:rest={!day.template}></i>
          <span>{day.template?.name ?? 'Rest'}</span>
        </button>
      {/each}
    </div>
  </section>
  <div class="summary">
    <section>
      <small>LAST 21 DAYS</small>
      <h2>{history.reduce((total,d)=>total+d.sets,0)} sets logged</h2>
      <div class="plot">
        {#each history as day}
          <button title={day.date + ' · ' + day.sets + ' sets'} aria-label={day.date + ' · ' + day.sets + ' sets'} onclick={() => select(parseDateStr(day.date)!)}>
            <i style:height={Math.max(2,100*day.sets/peak)+'%'} class:empty={!day.sets}></i>
          </button>
        {/each}
      </div>
      <div class="axis"><small>{dateLabel(parseDateStr(history[0].date)!)}</small><small>Today</small></div>
    </section>
    <section>
      <small>BODY WEIGHT</small>
      <h2>{weight || 'No readings yet'}</h2>
      <p>{weight ? 'Latest measurement' : 'Add a weigh-in or pair a compatible scale.'}</p>
      <button class="link" onclick={() => navigate('Body')}>Body metrics <ArrowUpRight size={16}/></button>
    </section>
  </div>
  <section>
    <header><h2>Recent workouts</h2><button class="link" onclick={() => navigate('History')}>All history <ArrowUpRight size={16}/></button></header>
    {#each recent as day}
      <button class="entry" onclick={() => select(parseDateStr(day.date)!)}>
        <small>{dateLabel(parseDateStr(day.date)!)}</small>
        <strong>{day.log?.template_name_snapshot ?? 'Workout'}</strong>
        <span>{day.sets} sets</span><ArrowUpRight size={16}/>
      </button>
    {:else}
      <p>Completed sessions from the last three weeks will appear here.</p>
    {/each}
  </section>
</main>
<style>
  main{overflow:auto;display:flex;flex-direction:column;gap:18px;min-height:0;padding:8px 8px 20px 0}
  main > *{flex-shrink:0}header,.axis,.entry{display:flex;justify-content:space-between;align-items:center;gap:12px}
  .plan{padding:22px 24px;border:1px solid var(--app-outline);border-radius:var(--app-radius-dialog);background:radial-gradient(ellipse at 90% 100%,rgb(36 132 91 / .2),transparent 55%),var(--app-surface-1)}
  .plan small{color:var(--app-accent)}
  .actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px 20px;margin-top:18px}
  h1{font-size:clamp(28px,3vw,42px);line-height:1.1;letter-spacing:-.03em;font-weight:650;overflow-wrap:anywhere}
  h2{font-size:21px;font-weight:550;letter-spacing:-.02em}
  small{font:11px var(--font-mono);text-transform:uppercase;letter-spacing:.09em;color:var(--app-fg-secondary)}
  section{padding:20px 22px;background:var(--app-surface-1);border:1px solid var(--app-outline-subtle);border-radius:var(--app-radius-card);min-width:0}
  .week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:0;margin-top:16px}
  .week button{display:flex;flex-direction:column;gap:6px;text-align:left;padding:10px 12px;border-left:1px solid var(--app-outline)}
  .week button.today{background:var(--app-accent);border-radius:var(--app-radius-card);color:var(--app-canvas)} .week .today small{color:var(--app-canvas)}
  b{font:22px/1.3 var(--font-7segment)}
  .week i{width:8px;height:8px;background:var(--tint);border-radius:50%;margin:4px 0 0}
  .week i.rest{opacity:.3;background:repeating-linear-gradient(90deg,var(--tint) 0 3px,transparent 3px 7px)}
  .week span{font-size:13px;overflow:hidden;max-width:100%;white-space:nowrap;text-overflow:ellipsis}
  .summary{display:grid;grid-template-columns:1.65fr 1fr;gap:18px}
  .summary section{display:flex;flex-direction:column;gap:5px}
  p,.entry{font-size:14px;color:var(--app-fg-secondary);margin-top:8px}
  .plot{height:96px;display:flex;gap:4px;border-bottom:1px solid var(--app-outline)}
  .plot button{flex:1;display:flex;align-items:end}
  .plot i{display:block;width:100%;background:var(--app-accent);border-radius:3px 3px 0 0}
  .plot i.empty{background:var(--app-outline-strong)}
  .link,.primary{display:flex;align-items:center;gap:8px;font-size:14px;color:var(--app-accent);margin-top:auto;min-height:42px;white-space:nowrap}
  .primary{max-width:100%;overflow:hidden;padding:0 18px;border-radius:var(--app-radius-card);background:var(--app-fg-primary);color:var(--app-canvas);font-weight:650}
  .entry{width:100%;border-top:1px solid var(--app-outline);padding:14px 0 4px;text-align:left}
  .entry strong{flex:1;color:var(--app-fg-primary);font-weight:500}
  button:hover{filter:brightness(1.3)}.week button:not(.today):hover,.plot button:hover,.entry:hover{background:var(--app-surface-3)}
</style>
