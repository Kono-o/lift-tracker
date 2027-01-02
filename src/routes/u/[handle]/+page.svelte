<script lang="ts">
	import type { PageProps } from './$types';
	import Avatar from '$lib/ui/Avatar.svelte';
	import DotNum from '$lib/ui/DotNum.svelte';
	import Glow from '$lib/ui/Glow.svelte';
	import Logo from '$lib/ui/Logo.svelte';
	let { data }: PageProps = $props();
	let profile = $derived(data.profile);
</script>
<svelte:head>
	<title>@{profile.username} · Lift Tracker</title>
	<meta property="og:title" content={'@' + profile.username + ' · Lift Tracker'} />
	<meta property="og:type" content="profile" />
	<meta property="og:description" content={profile.sessions + ' workouts · ' + profile.sets + ' sets · ' + profile.minutes + ' minutes'} />
	<meta property="og:image" content={data.image} />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>
<main>
	<a class="brand" href="/"><Logo size={26} />Lift Tracker</a>
	<section class="field"><Glow family="ember" peaks={[.4, .6, .5, .9, .7]} name={profile.username} />
		<div class="row who"><Avatar id={profile.username} size={52} /><h1>@{profile.username}</h1></div>
		<div class="foot"><DotNum text={profile.sessions.toLocaleString('en-US')} size={92} label={`${profile.sessions} workouts`} /><p class="big" aria-hidden="true">{profile.sessions === 1 ? 'workout' : 'workouts'}</p></div>
	</section>
	<dl>{#each [['Sets', profile.sets], ['Minutes', profile.minutes]] as [name, value] (name)}<div><dt>{name}</dt><dd class="num">{value.toLocaleString('en-US')}</dd></div>{/each}</dl>
	<a class="btn solid big" href="/">Track your own training</a>
</main>
<style>
	main { max-width: 560px; margin: auto; padding: calc(var(--safe-t) + 28px) 18px 40px; min-height: 100dvh; display: flex; flex-direction: column; justify-content: center; gap: 26px; }
	.brand { display: flex; align-items: center; gap: 10px; text-decoration: none; font-weight: 540; } .field { min-height: 440px; display: flex; flex-direction: column; padding: 26px; border-radius: 40px; }
	h1 { font-size: 1.5rem; font-weight: 520; letter-spacing: -.03em; overflow-wrap: anywhere; } .who { gap: 14px; } .foot { margin-top: auto; display: grid; gap: 12px; }
	dl { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; } dt { color: var(--soft); } dd { font-size: 2rem; font-weight: 460; letter-spacing: -.04em; }
</style>
