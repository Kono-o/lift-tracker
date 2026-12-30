<script lang="ts">
	import type { PageProps } from './$types';
	import Avatar from '$lib/ui/Avatar.svelte';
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
<main class="stack loose">
	<p class="caps">Lift Tracker</p>
	<div class="row who"><Avatar id={profile.username} size={64} /><div class="grow"><h1>@{profile.username}</h1><p>Training record</p></div></div>
	<dl class="tiles">
		{#each [['Workouts', profile.sessions], ['Sets', profile.sets], ['Minutes', profile.minutes]] as [name, value] (name)}
			<div><dt>{name}</dt><dd class="num">{value.toLocaleString('en-US')}</dd></div>
		{/each}
	</dl>
	<a class="btn solid big" href="/">Track your own training</a>
</main>
<style>
	main { max-width: 560px; margin: auto; padding: 48px 16px; min-height: 100dvh; justify-content: center; }
	.who { gap: 16px; }
	.tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
</style>
