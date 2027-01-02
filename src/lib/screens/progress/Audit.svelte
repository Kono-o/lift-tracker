<script lang="ts">
  import { aboutHref } from '$lib/app/about';
  import { many } from '$lib/app/fmt';
  import { AREAS } from '$lib/coach/gaps';
  import Item from '$lib/ui/Item.svelte';
  import Meter from '$lib/ui/Meter.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Coached from '../shared/Coached.svelte';
  /** What the coach knows, what it is missing, and what would help most. */
  const LEVEL = { fix: 'Fix', improve: 'Improve', note: 'Note' };
</script>
<Page title="What is missing" parent="progress">
  <Coached heat="iris">{#snippet children(coach)}{@const a = coach.audit}
    <div data-heat="iris" class="cols"><div class="stack loose">{#each Object.entries(AREAS) as [area, name]}{@const list = a.gaps.filter((g) => g.area === area)}{#if list.length}<Section title={name}><ul class="list">{#each list as g (g.id)}<Item title={g.title} sub={`${g.why} ${g.fix}`} href={aboutHref(g.about)}>{#snippet lead()}<span class="tag" class:solid={g.level === 'fix'}>{LEVEL[g.level]}</span>{/snippet}</Item>{/each}</ul></Section>{/if}{:else}{/each}{#if !a.gaps.length}<p>Nothing stands out. Keep going.</p>{/if}</div>
    <Section title="What the coach can use"><Meter label="In all" value={a.coverage} max={100} text={`${Math.round(a.coverage)}%`} />{#each a.sources as s (s.key)}<div><Meter label={s.label} value={s.share} max={1} text={`${Math.round(s.share * 100)}%`} />{#if s.share < 1}<p class="small">{s.unlocks}</p>{/if}</div>{/each}</Section></div>
    <p class="small">{many(a.gaps.reduce((sum, g) => sum + g.based_on, 0), 'entry', 'entries')} looked at.</p>
  {/snippet}</Coached>
</Page>
