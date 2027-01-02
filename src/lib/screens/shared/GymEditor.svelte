<script lang="ts">
  import { EQUIPMENT, FIXTURES } from '$lib/catalog/vocab';
  import Options from '$lib/ui/Options.svelte';
  import Section from '$lib/ui/Section.svelte';
  /** What someone can train with. An empty list means anything goes, `['bodyweight']` means nothing at all. */
  let { gym, onchange }: { gym: string[]; onchange: (gym: string[]) => void } = $props();
  const RARE = ['log', 'axle', 'stone', 'keg', 'yoke', 'tire', 'pool', 'bag', 'hangboard', 'sandbag', 'harness'];
  const ALL = Object.keys({ ...EQUIPMENT, ...FIXTURES }).filter((name) => name !== 'bodyweight' && name !== 'wall');
  const PRESETS: [string, string, string[]][] = [
    ['Everything', 'Nothing is left out', []], ['Full gym', 'What most gyms have', ALL.filter((name) => !RARE.includes(name))],
    ['Dumbbells at home', 'With a bench', ['dumbbell', 'bench', 'incline']], ['Bands at home', 'Bands only', ['band']], ['No equipment', 'Bodyweight only', ['bodyweight']]
  ];
  const GROUPS: [string, string[]][] = [
    ['Weights', ['barbell', 'dumbbell', 'kettlebell', 'plate', 'ezbar', 'trapbar', 'ssb', 'landmine']],
    ['Machines', ['cable', 'machine', 'smith', 'sled']],
    ['Benches and racks', Object.keys(FIXTURES).filter((name) => name !== 'wall')],
    ['Small things', ['band', 'straps', 'medball', 'ball', 'wheel', 'slider', 'roller', 'stick', 'rope', 'gripper']],
    ['Cardio', ['treadmill', 'bike', 'rower', 'skierg', 'stairs', 'elliptical']], ['Unusual', RARE]
  ];
  const TITLES: Record<string, string> = { ...EQUIPMENT, ...FIXTURES };
  const same = (kit: string[]) => kit.length === gym.length && kit.every((name) => gym.includes(name));
  const toggle = (name: string) => { const own = gym.filter((item) => item !== 'bodyweight'), next = own.includes(name) ? own.filter((item) => item !== name) : [...own, name]; onchange(next.length ? next : ['bodyweight']); };
</script>
<div class="stack">
  <Options label="Equipment" heat="iris" options={PRESETS.map(([title, about]) => [title, title, about] as const)} value={PRESETS.find(([, , kit]) => same(kit))?.[0]} onpick={(title) => onchange(PRESETS.find(([name]) => name === title)![2])} />
  <details><summary class="link">Custom equipment{gym.length && !same(['bodyweight']) ? ` (${gym.length} chosen)` : ''}</summary>
    <div class="stack" style="padding-top:12px">{#each GROUPS as [title, names]}<Section {title}><div class="chips">{#each names as name}<button type="button" class="btn" aria-pressed={gym.includes(name)} onclick={() => toggle(name)}>{TITLES[name]}</button>{/each}</div></Section>{/each}</div>
  </details>
</div>
