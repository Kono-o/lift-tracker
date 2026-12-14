<script lang="ts">
	import type { PageProps } from './$types';
	import GeneratedAvatar from '$lib/components/GeneratedAvatar.svelte';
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
	<article>
		<header>LIFT TRACKER <span>TRAINING RECORD</span></header>
		<GeneratedAvatar userId={profile.username} size={64} />
		<h1>@{profile.username}</h1>
		<dl>
			{#each [['Workouts',profile.sessions],['Sets',profile.sets],['Minutes',profile.minutes]] as item}
				<div><dt>{item[0]}</dt><dd>{item[1].toLocaleString('en-US')}</dd></div>
			{/each}
		</dl>
		<a href="/">Open Lift Tracker ↗</a>
	</article>
</main>
<style>
	main{height:100dvh;overflow:auto;display:flex;padding:1rem;background:var(--app-canvas);color:var(--app-fg-primary)}
	article{margin:auto;width:min(100%,44rem);padding:clamp(1rem,5vw,3rem);border:1px solid var(--app-outline);border-radius:24px;background:radial-gradient(#ffffff12 1px,transparent 1px) 0 0/9px 9px,var(--app-surface-1)}
	header,dl{display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:3rem}
	header,dt{font:12px var(--font-mono);letter-spacing:.09em;color:var(--app-fg-secondary)}
	span,a{color:#82e8b9} h1{font-size:clamp(1.65rem,5vw,3rem);margin:1rem 0 2rem;overflow-wrap:anywhere}
	dl{padding-top:2rem;border-top:1px solid var(--app-outline)}dd{font-size:clamp(1.4rem,5vw,2.6rem);font-variant-numeric:tabular-nums}
</style>
