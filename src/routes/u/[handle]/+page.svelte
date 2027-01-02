<script lang="ts">
	import type { PageProps } from './$types';
	import Avatar from '$lib/ui/Avatar.svelte';
	import Face from '$lib/ui/Face.svelte';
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
	<section class="field"><Glow live family="ember" />
		<div class="row who"><Avatar id={profile.username} size={52} /><h1>@{profile.username}</h1></div>
		<Face figure h="h2" name={`${profile.sessions.toLocaleString('en-US')} ${profile.sessions === 1 ? 'workout' : 'workouts'}`} stats={[{ value: profile.sets.toLocaleString('en-US'), label: 'Sets' }, { value: profile.minutes.toLocaleString('en-US'), label: 'Minutes' }]} />
	</section>
	<a class="btn solid big" href="/">Track your own training</a>
</main>
<style>
	main { max-width: 560px; margin: auto; padding: calc(var(--safe-t) + 28px) 18px 40px; min-height: 100dvh; display: flex; flex-direction: column; justify-content: center; gap: 26px; }
	.brand { display: flex; align-items: center; gap: 10px; text-decoration: none; font-weight: 540; } .field { min-height: 440px; display: flex; flex-direction: column; border-radius: 38px; }
	h1 { font-size: 1.4rem; font-stretch: 125%; font-weight: 430; letter-spacing: -.028em; overflow-wrap: anywhere; } .who { gap: 14px; padding: 24px 26px 0; }
</style>
