<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { many, nice } from '$lib/app/fmt';
  import { nav } from '$lib/app/nav.svelte';
  import { sheets } from '$lib/app/sheets.svelte';
  import { search } from '$lib/catalog/engine';
  import { coaching } from '$lib/coach/store.svelte';
  import { haptic } from '$lib/haptics';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { PAGES } from './pages';
  /** Type a few letters to get anywhere: pages, workouts, lifts and things to write down. */
  let { onclose }: { onclose: () => void } = $props();
  const app = useApp(), today = $derived(app.REAL_TODAY_STR);
  let query = $state(''), at = $state(0);
  type Row = { name: string; about: string; go: () => void };
  const lift = (ref: { id?: string; name: string; catalog_key?: string | null; setup_label?: string | null }) => { app.openLift = { id: ref.id ?? '', name: ref.name, catalog_key: ref.catalog_key ?? null, setup_label: ref.setup_label ?? null } as never; };
  const everything = $derived<Row[]>([
    ...(app.workoutState === 'active' ? [{ name: 'Back to the workout', about: 'Running now', go: () => { app.selectDate(app.REAL_TODAY); nav.go('today'); } }] : app.trainableTemplates.map((t) => ({ name: `Start ${nice(t.name)}`, about: many(t.exercises.length, 'exercise'), go: () => { app.selectDate(app.REAL_TODAY); nav.go('today'); const problem = app.workoutState === 'idle' ? null : app.anotherSession(t.id); if (problem) app.workoutActionError = problem; else app.startWorkout(t); } }))),
    { name: 'Weigh in', about: 'Write down', go: () => sheets.open({ kind: 'weigh' }) },
    ...(coaching.ready ? [{ name: 'Check in', about: 'Sleep, energy, soreness', go: () => sheets.open({ kind: 'check_in', day: today }) }, { name: 'Add steps, sleep or pulse', about: 'Write down', go: () => sheets.open({ kind: 'activity', day: today, numbers: true }) }, { name: 'Add an activity', about: 'A run, a ride, a match', go: () => sheets.open({ kind: 'activity', day: today }) }] : []),
    { name: 'Add a past workout', about: 'Write down', go: () => sheets.open({ kind: 'add_log', date: today, plan: null }) },
    ...app.trackedStats.map((stat) => ({ name: nice(stat.name), about: 'Metric', go: () => sheets.open({ kind: 'metric', stat }) })),
    ...PAGES.map(([path, name, about]) => ({ name, about, go: () => nav.go(path) }))
  ]);
  const plain = (text: string) => text.toLowerCase();
  const rows = $derived.by(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    if (!words.length) return everything.slice(0, 14);
    const hit = (row: Row) => words.every((w) => plain(`${row.name} ${row.about}`).includes(w)), first = (row: Row) => plain(row.name).startsWith(words[0]) ? 0 : 1;
    const mine = app.exerciseLibrary.filter((ex, i, all) => all.findIndex((o) => o.name === ex.name) === i).map((ex) => ({ name: nice(ex.name), about: 'Your exercise', go: () => lift(ex) })).filter(hit);
    const known = query.trim().length > 1 ? search({ query }).slice(0, 8).filter((v) => !mine.some((m) => m.name === v.name)).map((v) => ({ name: v.name, about: 'Exercise', go: () => lift({ name: v.name, catalog_key: v.key }) })) : [];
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
  <!-- svelte-ignore a11y_autofocus -->
  <input type="search" class="ask" aria-label="Find anything" placeholder="A page, a workout, an exercise" autofocus autocomplete="off" bind:value={query} onkeydown={key} role="combobox" aria-expanded="true" aria-controls="found" aria-activedescendant={`find-${at}`} />
  <ul id="found" role="listbox" aria-label="Results">{#each rows as row, i (i)}<li><button type="button" role="option" id={`find-${i}`} aria-selected={i === at} tabindex="-1" onpointerenter={(e) => { if (e.pointerType === 'mouse') at = i; }} onclick={() => run(row)}><span class="b clip">{row.name}</span><span class="small clip">{row.about}</span></button></li>{:else}<li class="small" style="padding:14px">Nothing by that name.</li>{/each}</ul>
</Sheet>
<style>
  .ask { font-size: 1.15rem !important; min-height: 50px !important; border-radius: 16px !important; position: sticky; top: 0; z-index: 1; }
  li button { width: 100%; min-height: 44px; display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 6px 14px; border-radius: 13px; }
  li button span:last-child { flex: none; max-width: 45%; }
  [aria-selected='true'] { background: linear-gradient(90deg, rgb(69 165 255 / .28), rgb(255 255 255 / .05)); }
</style>
