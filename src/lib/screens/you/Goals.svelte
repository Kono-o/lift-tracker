<script lang="ts">
  import { useApp } from '$lib/app/app.svelte';
  import { Later } from '$lib/app/later.svelte';
  import { JOINTS, MUSCLES, SPORTS } from '$lib/catalog/vocab';
  import { GOALS, LEVELS, type Athlete, type Goal, type Level } from '$lib/coach/athlete';
  import { coaching } from '$lib/coach/store.svelte';
  import BodyMap from '$lib/ui/BodyMap.svelte';
  import Item from '$lib/ui/Item.svelte';
  import Num from '$lib/ui/Num.svelte';
  import Options from '$lib/ui/Options.svelte';
  import Page from '$lib/ui/Page.svelte';
  import Pick from '$lib/ui/Pick.svelte';
  import Saved from '$lib/ui/Saved.svelte';
  import Section from '$lib/ui/Section.svelte';
  import Coached from '../shared/Coached.svelte';
  /** What someone trains for. The coach reads all of its rules from here. */
  const app = useApp(), later = new Later<Athlete>((change) => coaching.setGoals(change)), a = $derived<Athlete>({ ...coaching.athlete, ...later.pending });
  const focus = (id: number) => { if (a.focus.includes(id) || a.focus.length < 6) later.set({ focus: flip(a.focus, id) }); };
  const wanted = $derived.by(() => { const map = new Map<number, number>(); for (const id of a.focus) { const place = MUSCLES[id]?.diagram; if (place) map.set(place, .85); } return map; });
  const flip = <T,>(list: T[], item: T) => list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
</script>
<Page title="Goals" parent="you"><Coached>{#snippet children(coach)}
  <Saved of={later} />
  <div class="cols half"><div class="stack loose">
    <Section title="Training for"><Options label="Training for" heat="ember" options={Object.entries(GOALS) as [Goal, string][]} value={a.goal} onpick={(goal) => later.set({ goal, ...(goal === 'sport' ? {} : { sport: null }) })} />
      {#if a.goal === 'sport' || a.goal === 'endurance'}<select aria-label="Sport" value={a.sport ?? ''} onchange={(e) => later.set({ sport: e.currentTarget.value || null })}><option value="">Any sport</option>{#each Object.entries(SPORTS) as [key, name]}<option value={key}>{name}</option>{/each}</select>{/if}</Section>
    <Section title="Experience"><Pick label="Experience" hide wrap options={[['', `Judge it for me`], ...Object.entries(LEVELS)] as [Level | '', string][]} value={a.level ?? ''} onpick={(v) => later.set({ level: v || null })} />{#if !a.level}<p class="small">Going by your log: {LEVELS[coach.level].toLowerCase()}.</p>{/if}</Section>
    <Section title="Time"><Num label="Training days a week" value={a.days_per_week} empty min={1} max={7} whole placeholder="any" onchange={(n) => later.set({ days_per_week: n })} /><Num label="Minutes for one session" value={a.minutes} empty min={10} max={240} step={5} whole unit="min" placeholder="any" onchange={(n) => later.set({ minutes: n })} /><Num label="Workouts for a full week" value={app.preferences.weekly_goal} min={1} max={14} whole onchange={(n) => app.setPreference('weekly_goal', n ?? 3)} /><p class="small">Weeks that reach it keep your streak.</p></Section>
  </div><div class="stack loose">
    <Section title="More work for" about={`Tap up to six muscles. ${a.focus.length} chosen.`}><BodyMap label="Muscles that get more work" levels={wanted} onpick={focus} /><div class="chips">{#each Object.entries(MUSCLES) as [id, m]}<button type="button" class="btn" aria-pressed={a.focus.includes(Number(id))} disabled={a.focus.length >= 6 && !a.focus.includes(Number(id))} onclick={() => focus(Number(id))}>{m.name}</button>{/each}</div></Section>
    <Section title="Go easy on" about="Joints that hurt. Exercises that load them less come first."><div class="chips">{#each Object.entries(JOINTS) as [key, name]}<button type="button" class="btn" aria-pressed={a.protect.includes(key)} onclick={() => later.set({ protect: flip(a.protect, key) })}>{name}</button>{/each}</div></Section>
    <Section title="Every day"><Num label="Steps" value={a.step_goal} min={500} max={100000} step={500} whole onchange={(n) => later.set({ step_goal: n ?? 8000 })} /><Num label="Sleep" value={a.sleep_goal} min={4} max={12} step={.25} unit="h" onchange={(n) => later.set({ sleep_goal: n ?? 8 })} /></Section>
    <ul class="list"><Item title="Targets" sub="A weight to lift, a body weight, an event" href="#/progress/targets" /><Item title="Equipment" sub="What the coach may use" href="#/you/settings" /></ul>
  </div></div>
{/snippet}</Coached></Page>
