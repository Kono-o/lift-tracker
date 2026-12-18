<script lang="ts" module>
  import { Capacitor, registerPlugin } from '@capacitor/core';
  type Week = { status: 'ready'; today: string; totals: Record<string, number>; builtIn: boolean };
  const steps = registerPlugin<{
    week(options: { ask: boolean }): Promise<Week | {status:'denied'|'unsupported'}>;
    settings(): Promise<void>;
  }>('PhoneSteps');
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { addDays, parseDateStr } from '$lib/dates';
  let { owner }: {owner:string} = $props();
  const available = Capacitor.isPluginAvailable('PhoneSteps');
  let stepStatus = $state<'off'|'ready'|'denied'|'unsupported'|'error'>('off');
  let data = $state<Week | null>(null);
  let busy = $state(false);
  let settingsError = $state(false);
  let disposed = false;
  let enabled = false;
  const key = () => 'lift:steps:' + owner;
  function remember(value:boolean) {
    enabled = value;
    try {
      if (value) localStorage.setItem(key(),'yes');
      else localStorage.removeItem(key());
    } catch { /* Permission remains controlled by Android. */ }
  }
  async function read(ask=false) {
    if (busy || disposed || document.hidden) return;
    busy = true;
    settingsError = false;
    try {
      const result = await steps.week({ask});
      if (disposed) return;
      data = result.status === 'ready' ? result : null;
      stepStatus = result.status;
      if (stepStatus === 'ready') remember(true);
      else if (stepStatus === 'denied') enabled = true;
    } catch {
      data = null;
      stepStatus = 'error';
    } finally { busy = false; }
  }
  onMount(()=>{
    if (!available) return;
    try { enabled = localStorage.getItem(key()) === 'yes'; } catch { /* Start disconnected. */ }
    const refresh = () => { if (enabled && !document.hidden) void read(); };
    refresh();
    document.addEventListener('visibilitychange',refresh);
    const timer = setInterval(() => {
      if (stepStatus === 'ready') refresh();
    }, 60000);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  });
  let days = $derived.by(()=>{
    const week = data;
    if (!week) return [];
    return Array.from({length:7},(_,i)=>{
      const date = addDays(week.today,i-6);
      const count = week.totals[date];
      return {date, label:parseDateStr(date)!.toLocaleDateString(undefined,{weekday:'short'}),
        count:Number.isSafeInteger(count) && count>=0 ? count : null};
    });
  });
  let peak = $derived(Math.max(1,...days.map(day=>day.count??0)));
</script>

{#if available}
  <section aria-label="Daily steps" class="rounded-lg border border-app-outline-subtle bg-app-surface-0 p-3">
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-sm font-semibold">Steps today</h2>
      <span class="text-xs text-app-fg-secondary-strong">Health Connect</span>
    </div>
    {#if data}
      <strong class="text-2xl tabular-nums">{days[6].count?.toLocaleString() ?? '—'}</strong>
      <div class="flex gap-1 my-2">
        {#each days as day}
          <div class="flex flex-1 min-w-0 flex-col items-center gap-1 text-[11px] tabular-nums" title={day.date}>
            <div class="flex h-12 items-end w-3 rounded-sm bg-app-surface-2">
              {#if day.count !== null && day.count > 0}
                <div class="w-full rounded-sm bg-app-fg-primary" style:height={Math.max(2,day.count/peak*100)+'%'}></div>
              {/if}
            </div>
            <span>{day.label}</span><span>{day.count ?? '—'}</span>
          </div>
        {/each}
      </div>
      {#if days[6].count === null}
        <p>{data.builtIn ? 'No reading yet. Steps can take a few minutes to appear.' : 'Connect a step source in Health Connect or update your Android system components.'}</p>
      {/if}
      <p>Device totals · Last 7 days · A dash means no reading.</p>
    {:else if stepStatus==='unsupported'}
      <p>Phone steps need Android 14 or later with Health Connect.</p>
    {:else if stepStatus==='denied'}
      <p>Step access is off. Allow Lift Tracker to read steps in Health Connect.</p>
    {:else if stepStatus==='error'}
      <p>Couldn’t load steps. Check Health Connect and try again.</p>
    {:else}
      <p>See seven days of steps, including walks while Lift Tracker is closed. Updated Android phones can count automatically. Other devices need a connected step source.</p>
      <p>Read only · Stays on this phone · Shared across this Android profile.</p>
    {/if}
    {#if stepStatus!=='unsupported'}
      <div class="flex gap-3 flex-wrap">
        <button disabled={busy} onclick={()=>read(!data)}>{busy?'Checking…':data?'Refresh':stepStatus==='off'?'Connect steps':'Try again'}</button>
        {#if stepStatus!=='off'}
          <button disabled={busy} onclick={()=>steps.settings().catch(()=>settingsError=true)}>Permissions</button>
          <button disabled={busy} onclick={()=>{remember(false);data=null;stepStatus='off';settingsError=false;}}>Hide steps</button>
        {/if}
      </div>
      {#if settingsError}<p>Open Android Settings → Health Connect → App permissions.</p>{/if}
    {/if}
  </section>
{/if}

<style>
  p { font-size:12px; line-height:1.45; margin-top:6px; color:var(--app-fg-secondary-strong) }
  button { min-height:44px; font-size:13px; font-weight:500; text-decoration:underline; text-underline-offset:3px }
  button:disabled { opacity:.55 }
</style>
