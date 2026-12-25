<script lang="ts">
	import { CalendarDays, Check, Pencil, X } from '@lucide/svelte';

	type Status = 'green' | 'yellow' | 'skipped' | 'neutral';
	let {
		label, name, color, status, outcome = null, details, badge = null, dim = false,
		timer = null, progress, editable = false, onRoutine, onEdit
	}: {
		label: string;
		name: string;
		/** Accent of the template, drawn under its name. */
		color: string;
		status: Status;
		outcome?: 'done' | 'skipped' | null;
		details: string;
		badge?: 'untouched' | 'perfect' | null;
		dim?: boolean;
		/** Null when no clock belongs in the layout; `shown` fades it in without moving the title. */
		timer?: { minutes: string; seconds: string; shown: boolean } | null;
		progress: { done: number; total: number; color: string; complete: boolean };
		editable?: boolean;
		onRoutine: () => void;
		onEdit: () => void;
	} = $props();

	const tone = $derived(status === 'neutral' ? 'text-app-fg-muted' : `w-fg-${status}`);
	const icon = $derived(status === 'neutral' ? 'border-app-outline-subtle text-app-fg-muted' : `w-hdr-icon-${status}`);
	const done = $derived(progress.complete ? progress.total : progress.done);
</script>

<section class="status-surface status-surface--prompt status-surface--{status}" class:dim aria-label="{label}: {name}">
	<div class="label {tone}">
		{label}
		{#if outcome === 'skipped'}<X size={14} strokeWidth={2.5} aria-label="Skipped" />
		{:else if outcome === 'done'}<Check size={14} strokeWidth={2.5} aria-label="Completed" />{/if}
	</div>
	<div class="bar">
		<div class="side">
			{#if editable}
				<button type="button" class={icon} onclick={onRoutine} title="Routine editor" aria-label="Routine editor"><CalendarDays size={19} /></button>
			{/if}
			{#if timer}<span class="clock {status}" class:shown={timer.shown} aria-hidden="true">{timer.minutes}</span>{/if}
		</div>
		<h1 class={status === 'neutral' ? '' : tone} title={name}>
			<span>[&nbsp;</span><span class="name">{name}</span><span>&nbsp;]</span>
			<i style:background={color} aria-hidden="true"></i>
		</h1>
		<div class="side end">
			{#if timer}<span class="clock {status}" class:shown={timer.shown} aria-hidden="true">{timer.seconds}</span>{/if}
			{#if editable}
				<button type="button" class={icon} onclick={onEdit} title="Edit Exercises" aria-label="Edit exercises"><Pencil size={18} /></button>
			{/if}
		</div>
	</div>
	<div class="slot">
		{#if badge === 'untouched'}<span class="untouched-badge">UNTOUCHED</span>
		{:else if badge === 'perfect'}<span class="perfect-day-badge">TARGETS MET</span>
		{:else}<span class="meta {status === 'skipped' ? 'w-fg-skipped-muted' : tone}">{details}</span>{/if}
	</div>
	<div class="progress" role="progressbar" aria-label="Sets completed" aria-valuenow={done} aria-valuemin={0} aria-valuemax={progress.total}>
		{#each Array(progress.total) as _, i (i)}
			<span style:background={i < done ? progress.color : undefined}></span>
		{/each}
	</div>
</section>

<style>
	section { display: flex; flex-direction: column; gap: 2px; padding: 6px 12px 8px; border-radius: var(--app-radius-card); touch-action: pan-y; }
	.dim { opacity: 0.8; }
	.label { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 14px; font-size: 12px; font-weight: 600; line-height: 1; letter-spacing: 0.12em; text-transform: uppercase; }
	.bar { display: grid; grid-template-columns: 1fr minmax(0, auto) 1fr; align-items: center; gap: 12px; min-height: 3.25rem; }
	.side { display: flex; align-items: center; gap: 8px; }
	.end { justify-content: flex-end; }
	h1 { position: relative; display: flex; min-width: 0; padding-bottom: 7px; font-size: 20px; font-weight: 600; line-height: 1.1; letter-spacing: -0.01em; color: var(--app-fg-primary); }
	.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	h1 i { position: absolute; inset: auto 0 0; height: 3px; border-radius: 1px; -webkit-mask: repeating-linear-gradient(90deg, #000 0 calc(16.66% - 1px), transparent 0 16.66%); mask: repeating-linear-gradient(90deg, #000 0 calc(16.66% - 1px), transparent 0 16.66%); }
	button { display: grid; place-items: center; width: 44px; height: 44px; border-width: 1px; border-style: solid; border-radius: var(--app-radius-control); transition: background 0.15s, color 0.15s; }
	button:hover { background: var(--app-surface-2); color: var(--app-fg-primary); }
	.clock { display: grid; place-items: center; box-sizing: border-box; width: 4.75rem; height: 3.1rem; border: 1px solid var(--app-outline); border-radius: var(--app-radius-compact); background: var(--app-canvas); color: var(--app-fg-primary); font: 2.1rem/1 var(--font-7segment); letter-spacing: 0.04em; opacity: 0; transition: opacity 0.45s ease; }
	.clock.shown { opacity: 1; }
	.clock.green { background: color-mix(in srgb, #000 55%, var(--w-green-bg)); border-color: var(--w-green-border); color: var(--w-green-fg); }
	.clock.yellow { background: color-mix(in srgb, #000 55%, var(--w-yellow-bg)); border-color: var(--w-yellow-border); color: var(--w-yellow-fg); }
	.clock.skipped { background: color-mix(in srgb, #000 50%, var(--w-skipped-bg)); border-color: var(--w-skipped-border); color: var(--w-skipped-fg); }
	.slot { display: grid; place-items: center; height: 18px; }
	.meta { font-size: 12px; line-height: 1; letter-spacing: 0.05em; text-transform: uppercase; }
	.progress { display: flex; gap: 1px; height: 4px; margin-top: 2px; }
	.progress span { flex: 1; border-radius: 1px; background: color-mix(in srgb, var(--app-fg-primary) 12%, transparent); transition: background 0.24s ease-out; }
	@media (max-width: 400px) {
		.bar { gap: 8px; }
		.clock { width: 3.7rem; height: 2.7rem; font-size: 1.6rem; }
		h1 { font-size: 17px; }
	}
	@media (max-height: 520px) {
		.label, .slot { display: none; }
		.bar { min-height: 0; }
	}
</style>
