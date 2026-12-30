<script lang="ts">
  import type { Exercise } from '$lib/db';
  import { useApp } from '$lib/app/app.svelte';
  import { many, nice } from '$lib/app/fmt';
  import { estimateSeconds, trimToFit } from '$lib/workout/detail';
  import Field from '$lib/ui/Field.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import Picker from '../shared/Picker.svelte';
  /** Changes for this session only: less time, one more exercise, a note. */
  let { onclose }: { onclose: () => void } = $props();
  const app = useApp(), planned = $derived(app.untrimmedSession), trim = $derived(app.shownTrim);
  const minutes = (list: Exercise[]) => Math.round(list.reduce((sum, ex) => sum + (ex.target_sets ? estimateSeconds(ex) : 0), 0) / 60);
  const list = $derived(planned?.exercises ?? []), full = $derived(minutes(list)), now = $derived(list.map((ex) => ({ ex, sets: trim[ex.id] ?? ex.target_sets })));
  const current = $derived(minutes(now.map(({ ex, sets }) => ({ ...ex, target_sets: sets })))), options = $derived([20, 30, 45, 60].filter((n) => n < full)), cut = $derived(Object.keys(trim).length > 0);
  let adding = $state(false);
  const restore = (id: string) => { const next = { ...trim }; delete next[id]; app.trimSession(next); };
</script>
<Sheet title="Adjust this session" subtitle="Your routine stays as it is." {onclose} busy={app.sheetBusy}>
  <Notice text={app.sheetError} />
  {#if options.length || cut}<Section title="Short on time?" about="Cuts accessory sets first and keeps your main lift. Loads do not go up from a shortened exercise."><div class="chips">{#each options as n}<button type="button" class="btn" onclick={() => app.trimSession(trimToFit(list, n, app.startedLifts))}>{n} min</button>{/each}<button type="button" class="btn" disabled={!cut} onclick={() => app.trimSession({})}>Full, {full} min</button></div></Section>{/if}
  <Section title={`About ${current} minutes`}><ul class="list">{#each now as { ex, sets } (ex.id)}<li class="item"><span class="grow"><span class="b">{nice(ex.name)}</span><span class="small">{sets ? many(sets, 'set') : 'Left out'}{sets && sets !== ex.target_sets ? ` of ${ex.target_sets}` : ''}</span></span>{#if sets !== ex.target_sets}<button type="button" class="link" aria-label={`Restore ${ex.name}`} onclick={() => restore(ex.id)}>Restore</button>{/if}</li>{:else}<li class="item">No exercises yet.</li>{/each}</ul></Section>
  {#if adding}<Section title="Add an exercise"><Picker exclude={list.map((ex) => ex.id)} busy={app.sheetBusy} onpick={async (choice) => { await app.addLift(choice); if (!app.sheetError) adding = false; }} /></Section>
  {:else}<button type="button" class="btn wide" disabled={app.sheetBusy} onclick={() => adding = true}>{app.sheetBusy ? 'Adding…' : 'Add an exercise'}</button>{/if}
  {#if app.detailed}<Field label="Workout note"><textarea rows="3" maxlength="2000" placeholder="Sleep, energy, anything worth remembering" value={app.sessionDetail.note} onchange={(e) => app.setSessionNote(e.currentTarget.value)}></textarea></Field>{/if}
</Sheet>
