<script lang="ts">
  import { EQUIPMENT, FIXTURES } from '$lib/catalog/vocab';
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
  <ul class="list">{#each PRESETS as [title, about, kit]}<li><button type="button" class="item" role="radio" aria-checked={same(kit)} onclick={() => onchange(kit)}><span class="grow"><span class="b">{title}</span><span class="small">{about}</span></span><i class:on={same(kit)} aria-hidden="true"></i></button></li>{/each}</ul>
  <details><summary class="link">Custom equipment{gym.length && !same(['bodyweight']) ? ` (${gym.length} chosen)` : ''}</summary>
    <div class="stack" style="padding-top:12px">{#each GROUPS as [title, names]}<Section {title}><div class="chips">{#each names as name}<button type="button" class="btn" aria-pressed={gym.includes(name)} onclick={() => toggle(name)}>{TITLES[name]}</button>{/each}</div></Section>{/each}</div>
  </details>
</div>
<style>
  i { flex: none; width: 24px; height: 24px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / .3); transition: box-shadow .28s var(--out); } .on { box-shadow: inset 0 0 0 7.5px #fff; }
</style>
