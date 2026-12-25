import type { Template } from '../db';
import { nextSet } from './nextSet';

export function liveNotice(template: Template, start: number, reps: Record<string,number>,
	times: Record<string,unknown>, restUntil: number | null,
	timer: {id:string; index:number; running:boolean} | null,
	load: (ex: Template['exercises'][number], index: number) => string = (ex) => ex.current_weight ? ex.current_weight + ' kg' : '') {
	const { exercises, name } = template;
	let total = 0, done = 0;
	for (const ex of exercises) {
		total += ex.target_sets;
		for (let i=0; i<ex.target_sets; i++) {
			const key = ex.id + '-' + i;
			if (ex.exercise_type === 'time' ? !!times[key] : reps[key] > 0) done++;
		}
	}
	const base = {start,name,done,total};
	const active = timer && exercises.find(ex=>ex.id===timer.id);
	const next = active && timer ? {exercise:active,index:timer.index}
		: nextSet(exercises,template.superset_with_next ?? [],reps,times);
	if (!next) return {...base,move:'All sets logged',detail:'Tap to review and finish'};
	const { exercise:ex, index } = next;
	const seconds = (ex.target_minutes || 0)*60 + (ex.target_seconds || 0);
	const target = ex.exercise_type === 'time'
		? Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0') + ' hold'
		: [load(ex, index), ex.target_reps + ' reps'].filter(Boolean).join(' × ');
	const label = active ? (timer?.running ? 'Timing' : 'Paused') : 'Next';
	const rest = restUntil ? ' · Rest until ' + new Date(restUntil).toLocaleTimeString([],{
		hour:'2-digit',minute:'2-digit',second:'2-digit'
	}) : '';
	return {...base,move:label+' · '+ex.name, detail:'Set '+(index+1)+'/'+ex.target_sets+' · '+target+rest};
}

export type NoticeButton = {command:string; label:string};
export function noticeButtons(next: ReturnType<typeof nextSet>, logged:number, resting:boolean,
	timer:'running'|'paused'|null, confirming:boolean): NoticeButton[] {
	if (confirming) return [
		{command:'keep',label:'Keep going'},
		logged || timer ? {command:'finish',label:'Finish & save'} : {command:'discard',label:'End empty session'}
	];
	const buttons: NoticeButton[] = [];
	if (resting) buttons.push({command:'skip',label:'Skip rest'});
	else if (timer) buttons.push({command:'saveTime',label:'Log time'},
		{command:'toggle',label:timer==='running'?'Pause':'Resume'});
	else if (next?.exercise.exercise_type === 'time') buttons.push({command:'startTime',label:'Start timer'});
	else if (next && next.exercise.current_weight != null)
		buttons.push({command:'log',label:'Log '+next.exercise.target_reps+' reps'});
	buttons.push({command:'stop',label:'Stop workout'});
	return buttons;
}
