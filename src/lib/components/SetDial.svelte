<script lang="ts">
	let { logged, total }: { logged: number; total: number } = $props();
	// A fixed print grid keeps rendering cost independent of the number of sets.
	const marks = Array.from({ length: 60 }, (_, i) => {
		const a = (i / 60) * 2 * Math.PI;
		return { x: 60 + 53 * Math.sin(a), y: 60 - 53 * Math.cos(a) };
	});
	const fraction = $derived(total > 0 ? Math.min(1, logged / total) : 0);
</script>
<div class="dial" role="progressbar" aria-label="Sets completed" aria-valuenow={logged} aria-valuemax={total}>
	<svg viewBox="0 0 120 120" aria-hidden="true">
		<circle cx="60" cy="60" r="43" fill="none" stroke="currentColor" opacity=".23" stroke-dasharray="1 3"/>
		{#each marks as mark, i}
			<circle cx={mark.x} cy={mark.y} r={i % 5 ? 1.6 : 2.3} class:filled={i < fraction * 60} />
		{/each}
	</svg>
	<div>
		{#key logged}<strong>{logged}</strong>{/key}
		<small>OF {total}</small>
	</div>
</div>
<style>
	.dial {position:absolute;right:5%;top:50%;transform:translateY(-50%);width:min(34%,134px);aspect-ratio:1;color:var(--blueprint);display:grid;place-items:center}
	svg {position:absolute;inset:0;width:100%;height:100%}
	circle:not(:first-child) {fill:#b1bad0;transition:fill .24s}
	circle.filled {fill:currentColor;animation:heat .6s ease-out}
	div {text-align:center}
	strong {display:block;font:clamp(22px,7vw,34px)/1.2 var(--matrix);animation:count-in .24s ease-out}
	small {font:10px var(--font-mono);letter-spacing:.04em}
	@keyframes heat {0%{fill:#ef6e4d}45%{fill:#78a5ec}}
	@keyframes count-in {from{opacity:.25;transform:translateY(4px)}}
	@media (max-height:520px){.dial{display:none}}
</style>
