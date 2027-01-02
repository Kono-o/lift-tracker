<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { many, nice } from '$lib/app/fmt';
  import { nav } from '$lib/app/nav.svelte';
  import { sheets } from '$lib/app/sheets.svelte';
  import { search } from '$lib/catalog/engine';
  import { coaching } from '$lib/coach/store.svelte';
  import { haptic } from '$lib/haptics';
  import Glyph, { type GlyphName } from '$lib/ui/Glyph.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { PAGES } from './pages';
  /** Type a few letters to get anywhere: pages, workouts, lifts and things to write down. */
  let { onclose }: { onclose: () => void } = $props();
  const app = useApp(), today = $derived(app.REAL_TODAY_STR);
  let query = $state(''), at = $state(0);
  type Row = { name: string; about: string; go: () => void; icon?: GlyphName };
  const lift = (ref: { id?: string; name: string; catalog_key?: string | null; setup_label?: string | null }) => { app.openLift = { id: ref.id ?? '', name: ref.name, catalog_key: ref.catalog_key ?? null, setup_label: ref.setup_label ?? null } as never; };
  const everything = $derived<Row[]>([
    ...(app.workoutState === 'active' ? [{ name: 'Back to the workout', about: 'Running now', icon: 'play' as const, go: () => { app.selectDate(app.REAL_TODAY); nav.go('today'); } }] : app.trainableTemplates.map((t) => ({ name: `Start ${nice(t.name)}`, about: many(t.exercises.length, 'exercise'), icon: 'play' as const, go: () => { app.selectDate(app.REAL_TODAY); nav.go('today'); const problem = app.workoutState === 'idle' ? null : app.anotherSession(t.id); if (problem) app.workoutActionError = problem; else app.startWorkout(t); } }))),
    { name: 'Weigh in', icon: 'scale', about: 'Write down', go: () => sheets.open({ kind: 'weigh' }) },
    ...(coaching.ready ? [{ name: 'Check in', icon: 'heart' as const, about: 'Sleep, energy, soreness', go: () => sheets.open({ kind: 'check_in', day: today }) }, { name: 'Add steps, sleep or pulse', icon: 'steps' as const, about: 'Write down', go: () => sheets.open({ kind: 'activity', day: today, numbers: true }) }, { name: 'Add an activity', icon: 'run' as const, about: 'A run, a ride, a match', go: () => sheets.open({ kind: 'activity', day: today }) }] : []),
    { name: 'Add a past workout', icon: 'plus', about: 'Write down', go: () => sheets.open({ kind: 'add_log', date: today, plan: null }) },
    ...app.trackedStats.map((stat) => ({ name: nice(stat.name), about: 'Metric', icon: 'chart' as const, go: () => sheets.open({ kind: 'metric', stat }) })),
    ...PAGES.map(([path, name, about]) => ({ name, about, icon: path.startsWith('plan') ? 'plan' as const : path.startsWith('progress') ? 'progress' as const : 'gear' as const, go: () => nav.go(path) }))
  ]);
  const plain = (text: string) => text.toLowerCase();
  const rows = $derived.by(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    if (!words.length) return everything.slice(0, 14);
    const hit = (row: Row) => words.every((w) => plain(`${row.name} ${row.about}`).includes(w)), first = (row: Row) => plain(row.name).startsWith(words[0]) ? 0 : 1;
    const mine = app.exerciseLibrary.filter((ex, i, all) => all.findIndex((o) => o.name === ex.name) === i).map((ex) => ({ name: nice(ex.name), about: 'Your exercise', icon: 'bar' as const, go: () => lift(ex) })).filter(hit);
    const known = query.trim().length > 1 ? search({ query }).slice(0, 8).filter((v) => !mine.some((m) => m.name === v.name)).map((v) => ({ name: v.name, about: 'Exercise', icon: 'bar' as const, go: () => lift({ name: v.name, catalog_key: v.key }) })) : [];
    return [...everything.filter(hit).sort((a, b) => first(a) - first(b)), ...mine, ...known].slice(0, 24);
  });
  $effect(() => { void query; at = 0; });
  function run(row: Row | undefined) { if (!row) return; onclose(); setTimeout(row.go); }
  function key(e: KeyboardEvent) {
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (by) { e.preventDefault(); at = (at + by + rows.length) % Math.max(1, rows.length); haptic('select'); document.getElementById(`find-${at}`)?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); run(rows[at]); }
  }
</script>
<Sheet title="Find" tall {onclose}>
  <div class="ask"><Glyph name="find" size={21} />
    <!-- svelte-ignore a11y_autofocus -->
    <input type="search" aria-label="Find anything" placeholder="A page, a workout, an exercise" autofocus autocomplete="off" bind:value={query} onkeydown={key} role="combobox" aria-expanded="true" aria-controls="found" aria-activedescendant={`find-${at}`} />
    {#if query}<button type="button" aria-label="Clear" onclick={() => query = ''}><Glyph name="close" size={18} /></button>{/if}</div>
  <ul id="found" role="listbox" aria-label="Results">{#each rows as row, i (i)}<li><button type="button" role="option" id={`find-${i}`} aria-selected={i === at} tabindex="-1" onpointerenter={(e) => { if (e.pointerType === 'mouse') at = i; }} onclick={() => run(row)}><Glyph name={row.icon ?? 'chevronRight'} size={19} /><span class="grow"><span class="clip">{row.name}</span><span class="small clip">{row.about}</span></span></button></li>{:else}<li class="none"><p class="b">Nothing by that name</p><p class="small">Try a shorter word, or the muscle it trains.</p></li>{/each}</ul>
  <p class="small keys desk-only">Arrow keys to move, Enter to open. Press / anywhere to search.</p>
</Sheet>
<style>
  .ask { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; flex: none; background: inherit; } .ask > :global(svg) { position: absolute; left: 18px; color: var(--soft); pointer-events: none; } .ask input { min-height: 56px !important; padding-left: 52px !important; font-size: 1.12rem !important; border-radius: 99px !important; background: #26262a !important; box-shadow: none !important; } .ask button { position: absolute; right: 4px; width: 48px; height: 48px; display: grid; place-items: center; color: var(--soft); }
  li button { width: 100%; min-height: 56px; display: flex; align-items: center; gap: 15px; padding: 7px 16px; border-radius: 18px; } li button > :global(svg) { color: var(--soft); }
  .grow { display: flex; flex-direction: column; } .grow > span:first-child { font-weight: 520; }
  @media (min-width: 900px) { .grow { flex-direction: row; justify-content: space-between; align-items: baseline; gap: 20px; } li button { min-height: 46px; } .grow .small { flex: none; max-width: 50%; } }
  [aria-selected='true'] { background: rgb(255 255 255 / .09); } .none { padding: 26px 16px; }
  @media (hover: none) { [aria-selected='true'] { background: none; } li button:active { background: rgb(255 255 255 / .1); } }
  .keys { margin-top: auto; padding-top: 10px; }
</style>
