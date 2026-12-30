import { addDays, daysBetween, parseDateStr } from '../dates';

export type Movement = {
	name: string; type: 'reps' | 'time'; sets: number; reps: number; repsMax?: number | null; loadKg: number;
	restSec: number; durationSec: number; progressKg: number; progressSec: number;
	supersetWithNext: boolean; notes?: string; catalogId?: number; muscleIds?: number[]; catalogKey?: string; setup?: string;
};
export type Workout = { key: string; name: string; exercises: Movement[]; icon?: number; color?: unknown };
export type Program = {
	name: string; mode: 'weekly' | 'cycle'; anchor: string;
	days: (string | null)[]; templates: Workout[];
};
export const weekdays = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

export function movement(name: string, type: Movement['type'] = 'reps'): Movement {
	return { name, type, sets: 3, reps: 8, loadKg: 0, restSec: 90, durationSec: 30,
		progressKg: 0, progressSec: 0, supersetWithNext: false };
}

export function exampleProgram(anchor: string): Program {
	const templates = [
		{ key:'a', name:'Upper', exercises:[movement('Bench press'),movement('Row'),movement('Plank','time')] },
		{ key:'b', name:'Lower', exercises:[movement('Squat'),movement('Deadlift'),movement('Calf raise')] }
	];
	return { name:'Upper / Lower', mode:'weekly', anchor, days:[null,'a','b',null,'a','b',null], templates };
}

export function readProgram(json: string): Program {
	const file = JSON.parse(json);
	const mode = file.schedule.mode;
	return {
		name: file.meta.name, mode, anchor:file.schedule.anchorDate,
		days:mode === 'cycle' ? file.schedule.slots : weekdays.map(d=>file.weekKeys[d.toLowerCase()] ?? null),
		templates:file.templates.map((workout: Workout) => ({
			...workout, exercises:workout.exercises.map((entry: Movement & {override?: Partial<Movement>}) => {
				// A fork owns its exercise copies. Bake in the visible per-day targets.
				const {override, ...base} = entry;
				const ex = {...movement(base.name),...base,...override};
				if (ex.type === 'time' && override?.progressKg != null) ex.progressSec = override.progressKg;
				ex.loadKg ??= 0;
				return ex;
			})
		}))
	};
}

export function programError(plan: Program): string | null {
	if (!plan.name.trim() || plan.name.length > 18) return 'Give the program a name up to 18 characters.';
	if (!parseDateStr(plan.anchor)) return 'Choose a valid start date.';
	if (!['weekly','cycle'].includes(plan.mode) || plan.days.length < 1 || plan.days.length > 28 ||
		(plan.mode === 'weekly' && plan.days.length !== 7)) return 'Check the schedule length.';
	const keys = new Set(plan.templates.map(t=>t.key));
	if (keys.size !== plan.templates.length || plan.days.some(k => k !== null && !keys.has(k))) return 'Check the workout assignments.';
	if (!plan.days.some(Boolean)) return 'Assign a workout to at least one day.';
	if (plan.templates.length > 100 || plan.templates.reduce((n,t)=>n+t.exercises.length,0) > 1000) return 'Split this program into smaller plans.';
	for (const tpl of plan.templates) {
		if (!tpl.key || !tpl.name.trim() || tpl.name.length > 18) return 'Name each workout using up to 18 characters.';
		if (!tpl.exercises.length) return 'Add an exercise to ' + tpl.name + ' or remove it.';
		for (const [i,e] of tpl.exercises.entries()) {
			const range = (n:number,min:number,max:number) => Number.isInteger(n) && n>=min && n<=max;
			const kg = (n:number) => Number.isFinite(n) && n>=0 && n<=500 && Math.abs(Math.round(n*10)-n*10)<1e-6;
			if (!e.name.trim() || e.name.length>40) return 'Check exercise ' + (i+1) + ' in ' + tpl.name + '.';
			if (!range(e.sets,1,12) || !range(e.restSec,0,5999)) return e.name + ' needs 1–12 sets and 0–5999 seconds of rest.';
			if (e.type === 'reps' ? !range(e.reps,1,999) || !kg(e.loadKg) || !kg(e.progressKg)
				: e.type !== 'time' || !kg(e.loadKg) || !range(e.durationSec,1,5999) || !range(e.progressSec,0,1000)) return 'Check targets for ' + e.name + '.';
			if (e.supersetWithNext && i===tpl.exercises.length-1) return 'A superset needs a following exercise.';
		}
	}
	return null;
}

export function serializeProgram(plan: Program) {
	const problem = programError(plan);
	if (problem) throw new Error(problem);
	return JSON.stringify({format:'lift-tracker-routine',schemaVersion:3,meta:{name:plan.name},
		schedule:{mode:plan.mode,anchorDate:plan.anchor,cycleLength:plan.days.length,slots:plan.mode==='cycle'?plan.days:null},
		weekKeys:plan.mode==='weekly'?Object.fromEntries(plan.days.map((v,i)=>[weekdays[i].toLowerCase(),v])):{},
		templates:plan.templates});
}

export function dayAt(plan: Program, date: string) {
	if (!parseDateStr(date) || !parseDateStr(plan.anchor)) return null;
	const n = plan.days.length;
	const slot = plan.mode === 'weekly' ? parseDateStr(date)!.getDay() : ((daysBetween(plan.anchor,date)%n)+n)%n;
	return plan.days[slot] ?? null;
}

// Converting schedules preserves the next week relative to the chosen anchor.
export function convertSchedule(plan: Program, mode: Program['mode']) {
	if (mode === plan.mode) return;
	const anchor = parseDateStr(plan.anchor);
	if (!anchor) throw new Error('Choose a start date first.');
	const days = Array<string|null>(7).fill(null);
	for (let n=0;n<7;n++) days[mode==='weekly'?(anchor.getDay()+n)%7:n]=dayAt(plan,addDays(plan.anchor,n));
	plan.days = days;
	plan.mode = mode;
}

// A chain belongs to a specific neighbouring pair. Never silently link new neighbours.
export function changeOrder(items: Movement[], from: number, to: number | null) {
	if (!items[from] || (to !== null && !items[to])) return;
	const pairs = new Map(items.map((ex,i)=>[ex,items[i+1]]));
	const [moved] = items.splice(from,1);
	if (to !== null) items.splice(to,0,moved);
	items.forEach((ex,i)=>{ if (!items[i+1] || pairs.get(ex)!==items[i+1]) ex.supersetWithNext=false; });
}

export function preview(plan: Program, start: string, length = 14) {
	const templates = new Map(plan.templates.map(t=>[t.key,t]));
	return Array.from({length},(_,i)=>{
		const date = addDays(start,i);
		const tpl = templates.get(dayAt(plan,date) ?? '');
		let sets = 0, seconds = 0, volume = 0;
		for (const ex of tpl?.exercises ?? []) {
			sets += ex.sets;
			seconds += ex.sets*(ex.type==='time'?ex.durationSec:ex.reps*3);
			if (!ex.supersetWithNext) seconds += Math.max(0,ex.sets-1)*ex.restSec;
			if (ex.type==='reps') volume += ex.loadKg*ex.reps*ex.sets;
		}
		return {date,name:tpl?.name ?? 'Rest',sets,minutes:Math.ceil(seconds/60),volume:Math.round(volume)};
	});
}
