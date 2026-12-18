<script lang="ts">
	import { onMount } from 'svelte';
	import { db, formatDbError, type Exercise } from '$lib/db';
	import { diagnostics } from '$lib/reliability';
	import { toDateStr } from '$lib/dates';
	import { exampleProgram, movement, changeOrder, convertSchedule, preview, programError,
		readProgram, serializeProgram, weekdays, type Program, type Movement } from '$lib/workout/program';

	let { owner, active, library, close, saved }: {
		owner: string | null; active: string | null; library: Exercise[];
		close: () => void; saved: () => Promise<void>;
	} = $props();
	let dialog: HTMLDialogElement;
	const today = toDateStr(new Date());
	let plan = $state<Program>(exampleProgram(today));
	let index = $state(0);
	let workout = $derived(plan.templates[index]);
	let undo = $state<string[]>([]), redo = $state<string[]>([]);
	let tab = $state('Build'), busy = $state(false), note = $state(''), storageError = $state('');
	let metrics = $state(diagnostics.snapshot());
	let source = $state('');
	let requestId = crypto.randomUUID();
	let published = $state(false);
	let problem = $derived(programError(plan));
	let schedule = $derived(preview(plan,plan.anchor,Math.max(14,plan.days.length)));
	const key = () => 'lift:program-draft:1:' + (owner ?? 'guest');

	onMount(() => {
		dialog.showModal();
		try {
			const raw = localStorage.getItem(key());
			if (raw) {
				const draft = JSON.parse(raw);
				const restored: Program = draft.plan;
				if (typeof draft.requestId !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(draft.requestId)
					|| !Array.isArray(restored.days) || !restored.days.length || restored.days.length > 28
					|| !Array.isArray(restored.templates) || !restored.templates.length
					|| restored.templates.some(t=>typeof t.name !== 'string' || !Array.isArray(t.exercises)
						|| t.exercises.some(e=>typeof e.name !== 'string' || !['time','reps'].includes(e.type)))) throw new Error();
				// Incomplete names and targets are valid while editing.
				programError(restored);
				preview(draft.plan,today);
				plan = draft.plan;
				if (Number.isInteger(draft.index) && plan.templates[draft.index]) index = draft.index;
				requestId = draft.requestId;
				published = !!draft.published;
			}
		} catch { storageError = 'Could not restore the local draft. Editing starts with an example.'; }
	});
	function stash() {
		try {
			localStorage.setItem(key(),JSON.stringify({plan,index,requestId,published}));
			storageError = '';
		} catch { storageError = 'Local storage unavailable. Download a copy before closing.'; }
	}
	function edit(fn: () => void) {
		if (busy) return;
		const before = JSON.stringify({plan,index});
		try { fn(); } catch (e) { ({plan,index} = JSON.parse(before)); note = String(e); return; }
		if (before === JSON.stringify({plan,index})) return;
		undo = [...undo.slice(-39),before];
		redo = [];
		changed();
	}
	function changed() {
		note = '';
		published = false;
		requestId = crypto.randomUUID();
		index = Math.min(index,plan.templates.length-1);
		stash();
	}
	function restore(back: boolean) {
		const from = back ? undo : redo;
		const to = back ? redo : undo;
		if (!from.length || busy) return;
		to.push(JSON.stringify({plan,index}));
		({plan,index} = JSON.parse(from.pop()!));
		changed();
	}
	function addWorkout(copy: boolean) {
		edit(()=>{
			const template = copy ? $state.snapshot(workout) : {name:'Workout',exercises:[]};
			plan.templates.push({...template,name:copy?template.name.slice(0,13)+' copy':'Workout '+(plan.templates.length+1),key:crypto.randomUUID()});
			index=plan.templates.length-1;
		});
	}
	function insertMovement() {
		const ex=library.find(e=>e.id===source);
		const entry=movement(ex?.name ?? 'New exercise',ex?.exercise_type);
		if (ex) Object.assign(entry,{sets:ex.target_sets,reps:ex.target_reps ?? 8,loadKg:ex.current_weight ?? 0,
			durationSec:(ex.target_minutes??0)*60+(ex.target_seconds??0),restSec:(ex.rest_minutes??0)*60+(ex.rest_seconds??0),
			progressKg:ex.exercise_type==='reps'?ex.increment:0,progressSec:ex.exercise_type==='time'?ex.increment:0});
		edit(()=>workout.exercises.push(entry));
	}
	async function fork() {
		if (!active || busy) return;
		busy=true;
		try {
			const next = readProgram((await db.exportRoutineToJson(active)).json);
			if (!next.templates.length) throw new Error('This routine has no workouts to copy.');
			next.anchor ||= today;
			busy=false;
			edit(()=>{plan=next;index=0;});
		} catch (e) { note=formatDbError(e); } finally { busy=false; }
	}
	async function save() {
		if (problem || busy || published || !owner) return;
		busy=true;
		try {
			await db.importRoutineFromText(serializeProgram(plan),requestId);
			published=true;
			stash();
			note='Saved to Routines. Your active program is unchanged.';
			await saved();
		} catch (e) { note=formatDbError(e); } finally { busy=false; }
	}
	function download() {
		if (problem) return;
		const link=document.createElement('a');
		link.href=URL.createObjectURL(new Blob([serializeProgram(plan)],{type:'application/json'}));
		link.download='program.lift.json';
		link.click();
		setTimeout(()=>URL.revokeObjectURL(link.href),30000);
	}
	const fields = (ex:Movement): [keyof Pick<Movement,'sets'|'reps'|'loadKg'|'progressKg'|'restSec'|'durationSec'|'progressSec'>,string,number,number,number][] =>
		ex.type==='time' ? [['sets','Sets',1,12,1],['durationSec','Hold (s)',1,5999,1],['progressSec','Increase (s)',0,1000,1],['restSec','Rest (s)',0,5999,1]]
		: [['sets','Sets',1,12,1],['reps','Reps',1,999,1],['loadKg','Load (kg)',0,500,.1],['progressKg','Increase (kg)',0,500,.1],['restSec','Rest (s)',0,5999,1]];
</script>

<dialog bind:this={dialog} aria-label="Program lab" oncancel={e=>{e.preventDefault();if(!busy)close();}}>
	<header><strong>Program lab</strong>
		<button disabled={busy||!undo.length} onclick={()=>restore(true)}>Undo</button>
		<button disabled={busy||!redo.length} onclick={()=>restore(false)}>Redo</button>
		<button disabled={busy} onclick={close}>Close</button>
	</header>
	<nav>{#each ['Build','Schedule','Preview','Health'] as label}
		<button aria-pressed={tab===label} onclick={()=>{tab=label;metrics=diagnostics.snapshot();}}>{label}</button>
	{/each}</nav>
	<main>
	<fieldset disabled={busy}>
	{#if tab==='Build'}
		<label>Program name<input maxlength="18" value={plan.name} onchange={e=>edit(()=>plan.name=e.currentTarget.value)} /></label>
		<div class="line">
			<button onclick={()=>edit(()=>{plan=exampleProgram(today);index=0;})}>Use example</button>
			{#if active}<button onclick={fork}>Copy active program</button>{/if}
			<button onclick={()=>edit(()=>{plan={name:'My program',anchor:today,mode:'weekly',days:Array(7).fill(null),templates:[{name:'Workout A',key:'a',exercises:[]}]};index=0;})}>Start blank</button>
		</div>
		<div class="line">
			{#each plan.templates as tpl,j}<button aria-pressed={index===j} onclick={()=>index=j}>{tpl.name || 'Untitled'}</button>{/each}
			<button onclick={()=>addWorkout(false)}>+ Workout</button>
		</div>
		<label>Workout name<input maxlength="18" value={workout.name} onchange={e=>edit(()=>workout.name=e.currentTarget.value)} /></label>
		<div class="line">
			<button onclick={()=>addWorkout(true)}>Duplicate workout</button>
			<button disabled={plan.templates.length===1} onclick={()=>edit(()=>{
				const key=workout.key;
				plan.days=plan.days.map(v=>v===key?null:v);
				plan.templates.splice(index,1);index=0;
			})}>Remove workout</button>
		</div>
		{#each workout.exercises as ex,j (ex)}
			<section>
				<div class="line"><input aria-label={'Exercise '+(j+1)} maxlength="24" value={ex.name} onchange={e=>edit(()=>ex.name=e.currentTarget.value)} />
					<select aria-label="Exercise type" value={ex.type} onchange={e=>edit(()=>ex.type=e.currentTarget.value as Movement['type'])}>
						<option value="reps">Reps</option><option value="time">Time</option>
					</select>
				</div>
				<div class="numbers">{#each fields(ex) as [key,label,min,max,step]}
					<label>{label}<input type="number" {min} {max} {step} value={ex[key]} onchange={e=>edit(()=>ex[key]=e.currentTarget.valueAsNumber)} /></label>
				{/each}</div>
				<div class="line">
					<button aria-label={'Move up '+ex.name} disabled={!j} onclick={()=>edit(()=>changeOrder(workout.exercises,j,j-1))}>↑</button>
					<button aria-label={'Move down '+ex.name} disabled={j===workout.exercises.length-1} onclick={()=>edit(()=>changeOrder(workout.exercises,j,j+1))}>↓</button>
					<button disabled={j===workout.exercises.length-1} aria-pressed={ex.supersetWithNext} onclick={()=>edit(()=>ex.supersetWithNext=!ex.supersetWithNext)}>Pair with next</button>
					<button onclick={()=>edit(()=>changeOrder(workout.exercises,j,null))}>Remove</button>
				</div>
			</section>
		{/each}
		<div class="line">
			<select bind:value={source} aria-label="Exercise library"><option value="">Custom movement</option>
				{#each library as ex}<option value={ex.id}>{ex.name}</option>{/each}
			</select><button onclick={insertMovement}>+ Exercise</button>
		</div>
	{:else if tab==='Schedule'}
		<div class="line">
			<button aria-pressed={plan.mode==='weekly'} onclick={()=>edit(()=>convertSchedule(plan,'weekly'))}>Weekly</button>
			<button aria-pressed={plan.mode==='cycle'} onclick={()=>edit(()=>convertSchedule(plan,'cycle'))}>Custom cycle</button>
		</div>
		<label>{plan.mode==='weekly'?'Preview from':'Day 1'}<input type="date" value={plan.anchor} onchange={e=>edit(()=>plan.anchor=e.currentTarget.value)} /></label>
		{#if plan.mode==='cycle'}
			<p>{plan.days.length} days. Switching to weekly keeps the first seven dates. Undo restores the full cycle.</p>
			<div class="line"><button disabled={plan.days.length>=28} onclick={()=>edit(()=>plan.days.push(null))}>+ Day</button>
				<button disabled={plan.days.length>14} onclick={()=>edit(()=>plan.days=[...plan.days,...plan.days])}>Repeat cycle</button>
				<button onclick={()=>edit(()=>plan.days.push(plan.days.shift()!))}>Rotate left</button></div>
		{/if}
		{#each plan.days as value,j}
			<div class="line"><span>{plan.mode==='weekly'?weekdays[j]:'Day '+(j+1)}</span>
				<select aria-label={'Assignment '+(j+1)} value={value??''} onchange={e=>edit(()=>plan.days[j]=e.currentTarget.value||null)}>
					<option value="">Rest</option>{#each plan.templates as tpl}<option value={tpl.key}>{tpl.name}</option>{/each}
				</select>
				{#if plan.mode==='cycle'}<button disabled={plan.days.length===1} onclick={()=>edit(()=>plan.days.splice(j,1))}>Remove</button>{/if}
			</div>
		{/each}
	{:else if tab==='Preview'}
		<strong>{schedule.length} days · {schedule.filter(d=>d.sets).length} sessions · {schedule.reduce((n,d)=>n+d.sets,0)} sets</strong>
		<p>Estimated time uses three seconds per rep plus programmed holds and rests. Volume uses entered load × reps.</p>
		{#each schedule as day}<div class="line"><span>{day.date.slice(5)}</span><b>{day.name}</b>
			<small>{day.sets?day.sets+' sets · '+day.minutes+' min · '+day.volume+' kg':''}</small></div>{/each}
	{:else}
		<strong>Network health</strong><p>Last 100 requests per operation in this app session. P95 measures successful responses to first headers.</p>
		<button onclick={()=>metrics=diagnostics.snapshot()}>Refresh metrics</button>
		{#each metrics as metric}<section><strong>{metric.op} · {metric.ok}/{metric.requests} successful</strong>
			<p>P95 {metric.p95===null?'—':metric.p95+' ms'} · goal ≤ {metric.budget} ms</p>
			<small>{metric.failures} failed · {metric.timeouts} timed out · {metric.cancelled} cancelled</small></section>{/each}
	{/if}
	</fieldset>
	</main>
	<footer>
		<p role="status">{storageError || note || problem || (owner?'Draft on this device. Saved copies are visible to signed-in community members.':'Guest draft on this device. Download to import later.')}</p>
		<div class="line"><button disabled={!!problem || busy} onclick={download}>Download JSON</button>
			{#if owner}<button class="primary" disabled={!!problem||published||busy} onclick={save}>{busy?'Working…':published?'Saved':'Save as new routine'}</button>{/if}</div>
	</footer>
</dialog>
<style>
	dialog {position:fixed;inset:0;margin:auto;width:min(100%,620px);height:min(100dvh,900px);max-width:100%;max-height:100dvh;background:var(--app-canvas);color:var(--app-fg-primary);padding:max(10px,env(safe-area-inset-top)) 12px max(10px,env(safe-area-inset-bottom));font-size:14px;border:1px solid var(--app-outline);border-radius:10px}
	dialog[open]{display:flex;flex-direction:column;gap:8px}
	dialog::backdrop{background:#0009}
	main{overflow:auto;flex:1;overscroll-behavior:contain}
	header,nav,.line,.numbers{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
	header strong,.line b{margin-right:auto}
	fieldset,footer,section,label{display:flex;flex-direction:column;gap:8px;min-width:0}
	label{font-size:12px;gap:3px}
	section{border-top:1px solid var(--app-outline);padding:10px 0}
	input,select,button {min-width:0;min-height:44px;padding:6px 10px;background:var(--app-surface-2);color:inherit;border-radius:8px;border:1px solid var(--app-outline);font:inherit}
	input,select{font-size:16px;flex:1;width:100%}
	.line input,.line select{flex:1 1 110px;width:auto}
	.numbers label{flex:1 1 82px}
	button{font-size:13px;cursor:pointer}
	nav button,footer button{flex:1;padding-inline:4px}
	button:disabled{opacity:.45}
	button[aria-pressed=true],.primary{background:var(--app-fg-primary);color:var(--app-canvas)}
	p,small{font-size:12px;line-height:1.45;color:var(--app-fg-secondary-strong)}
</style>
