<script lang="ts">
  import type { Family } from '$lib/ui/heat';
  import Glyph from '$lib/ui/Glyph.svelte';
  import { nav } from '$lib/app/nav.svelte';
  import { logOf, rate } from '$lib/app/logs';
  import { sheets } from '$lib/app/sheets.svelte';
  import type { Ask } from '$lib/coach/guide';
  import type { MarkKey } from '$lib/coach/marks';
  import { coaching } from '$lib/coach/store.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import { WORDS } from '$lib/ui/swell';
  import Slide from '$lib/ui/Slide.svelte';
  import Scale from '$lib/ui/Scale.svelte';
  import Num from '$lib/ui/Num.svelte';
  import { Task } from '$lib/ui/task.svelte';
  /** One question from the coach, answered in place with a tap. */
  let { ask, onlater }: { ask: Ask; onlater: () => void } = $props();
  const task = new Task();
  let typed = $state<number | null>(null);
  const LOW: Record<string, [string, string]> = { energy: ['Empty', 'Full'], stress: ['Calm', 'A lot'], sleep_quality: ['Bad', 'Great'], enjoyment: ['No', 'Loved it'], effort: ['Easy', 'All I had'], soreness: ['Not at all', 'Very'] };
  const TONE: Record<string, Family> = { stress: 'iris', sleep_quality: 'jade', enjoyment: 'jade', soreness: 'orchid' };
  const tone = $derived<Family>(TONE[ask.field] ?? (ask.kind === 'sore' ? 'orchid' : 'ember')), words = $derived(WORDS[ask.field] ?? (ask.kind === 'sore' ? WORDS.soreness : undefined));
  const ends = $derived(LOW[ask.field] ?? (ask.kind === 'sore' ? ['Not at all', 'Very'] : ['Low', 'High']));
  const answer = (value: number) => task.run(async () => {
    const { field, day } = ask;
    if (ask.kind === 'check_in') await coaching.checkIn({ day, [field]: value });
    else if (ask.kind === 'mark') await coaching.mark(day, field as MarkKey, value);
    else if (ask.kind === 'sore') await coaching.checkIn({ day, sore: { ...coaching.coach?.checkIn(day)?.sore, [field]: value } });
    else if (ask.kind === 'rate') { const log = logOf(day); if (log) await rate(log, { [field]: value }); }
  });
  const go = () => ask.kind === 'weigh' ? sheets.open({ kind: 'weigh' }) : nav.go(ask.kind === 'measure' ? 'progress/metrics' : 'you/body');
</script>
<div class="ask comes" role="group" aria-label={ask.question} data-heat={tone}>
  <div class="row top"><div class="grow"><h2>{ask.question}</h2><p class="small">{ask.why}</p></div><button type="button" class="btn icon" aria-label="Not now" onclick={onlater}><Glyph name="close" size={18} /></button></div>
  <Notice text={task.error} />
  {#if ask.kind === 'weigh' || ask.kind === 'measure' || ask.kind === 'profile'}<button type="button" class="btn" onclick={go}>{ask.kind === 'weigh' ? 'Weigh in' : ask.kind === 'measure' ? 'Open measurements' : 'Open body profile'}</button>
  {:else if ask.type === 'yes'}<div class="join"><button type="button" class="btn" disabled={task.busy} onclick={() => answer(1)}>Yes</button><button type="button" class="btn" disabled={task.busy} onclick={() => answer(0)}>No</button></div>
  {:else if ask.type === 'scale'}
    <Scale hide label={ask.question} low={ends[0]} high={ends[1]} min={ask.min ?? 1} max={ask.max ?? 5} value={null} disabled={task.busy} {words} heat={tone} onpick={answer} />
  {:else if ask.field === 'sleep_hours'}<Slide hide label={ask.question} heat="jade" min={3} max={12} step={.5} value={typed} text={(n) => `${n} h`} onchange={(n) => typed = n} /><button type="button" class="btn solid" disabled={task.busy || typed == null} onclick={() => { if (typed != null) void answer(typed); }}>{typed == null ? 'Save' : `Save ${typed} hours`}</button>
  {:else}<div class="row" style="align-items:flex-end"><div class="grow"><Num label={ask.question} hide unit={ask.unit ?? ''} value={typed} empty min={ask.min ?? 0} max={ask.max ?? 9999} step={ask.field === 'sleep_hours' ? .5 : 1} placeholder={ask.unit ?? ''} onchange={(n) => typed = n} /></div><button type="button" class="btn solid" disabled={task.busy || typed == null} onclick={() => { if (typed != null) void answer(typed); }}>Save</button></div>{/if}
</div>
<style>
  .ask { display: flex; flex-direction: column; gap: 10px; padding: 16px var(--side) 8px; } h2 { font-size: 1.5rem; font-stretch: 125%; font-weight: 430; line-height: 1.08; text-wrap: balance; } h2 + p { margin-top: 6px; max-width: 34rem; } .top .btn { flex: none; margin: -8px -10px 0 0; color: var(--soft); }
</style>
