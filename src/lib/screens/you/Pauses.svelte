<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { dateShort, many } from '$lib/app/fmt';
  import type { Pause } from '$lib/coach/athlete';
  import { coaching } from '$lib/coach/store.svelte';
  import { addDays, daysBetween } from '$lib/dates';
  import Empty from '$lib/ui/Empty.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Notice from '$lib/ui/Notice.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Sheet from '$lib/ui/Sheet.svelte';
  import { Task } from '$lib/ui/task.svelte';
  import Coached from '../shared/Coached.svelte';
  /** Holidays, illness and injuries. Nothing inside a break counts as missed. */
  const app = useApp(), task = new Task(), today = $derived(app.REAL_TODAY_STR);
  let open = $state<{ at: number; from: string; to: string; why: string } | null>(null);
  const list = $derived(coaching.athlete.pauses), wrong = $derived(open && (!open.from || !open.to ? 'Choose both days.' : open.to < open.from ? 'The last day is before the first.' : ''));
  const REASONS = ['Holiday', 'Ill', 'Injury', 'Work'];
  const save = async (next: Pause[], done: string) => { if (await task.run(() => coaching.setGoals({ pauses: next }), done)) open = null; };
  const start = (row?: Pause, at = -1) => { task.error = ''; open = row ? { at, from: row.from, to: row.to, why: row.why ?? '' } : { at: -1, from: today, to: addDays(today, 6), why: '' }; };
  const put = () => { if (!open || wrong) return; const row = { from: open.from, to: open.to, why: open.why.trim() || null }, next = [...list]; if (open.at < 0) next.push(row); else next[open.at] = row; return save(next.sort((a, b) => a.from.localeCompare(b.from)), 'Break saved'); };
  const label = (row: Pause) => `${dateShort(row.from)} to ${dateShort(row.to)}`;
</script>
<Page title="Breaks" parent="you">
  {#snippet actions()}{#if list.length}<button type="button" class="btn solid" onclick={() => start()}>New break</button>{/if}{/snippet}
  <Coached>{#snippet children()}{@const next = list.map((row, i) => ({ row, i })).filter(({ row }) => row.to >= today)}{@const past = list.map((row, i) => ({ row, i })).filter(({ row }) => row.to < today).reverse()}
    <p class="small">Nothing inside a break is missed or late, and your streak survives it. After it you are eased back in.</p>
    {#if !list.length}<Empty title="No breaks" text="Going away, or need to heal?"><button type="button" class="btn solid" onclick={() => start()}>Plan a break</button></Empty>{/if}
    {#each [['Now and coming', next], ['Before', past]] as const as [title, rows]}{#if rows.length}<Section {title}><ul class="list">{#each rows as { row, i }}<Item title={row.why ?? 'Break'} sub={label(row)} value={many(daysBetween(row.from, row.to) + 1, 'day')} onclick={() => start(row, i)} />{/each}</ul></Section>{/if}{/each}
  {/snippet}</Coached>
</Page>
{#if open}<Sheet title={open.at < 0 ? 'New break' : 'Edit break'} onclose={() => open = null} busy={task.busy}>
  <Notice text={task.error || wrong} />
  <div class="grid2"><Field label="First day"><input type="date" bind:value={open.from} /></Field><Field label="Last day"><input type="date" min={open.from} bind:value={open.to} /></Field></div>
  <Field label="Why" help="Optional"><input maxlength="60" bind:value={open.why} /></Field><div class="chips">{#each REASONS as why}<button type="button" class="btn" aria-pressed={open.why === why} onclick={() => { if (open) open.why = open.why === why ? '' : why; }}>{why}</button>{/each}</div>
  {#snippet footer()}{#if open && open.at >= 0}<button type="button" class="btn" disabled={task.busy} onclick={() => save(list.filter((_, i) => i !== open?.at), 'Deleted')}>Delete</button>{:else}<button type="button" class="btn" onclick={() => open = null}>Cancel</button>{/if}<button type="button" class="btn solid" disabled={task.busy || !!wrong} onclick={put}>Save</button>{/snippet}</Sheet>{/if}
