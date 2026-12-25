import type {Exercise, Template} from '../db';
import {pendingSets} from './nextSet';
import type {ActiveRestBackup, OngoingTimerBackup, TimedSetResult} from './sessionBackup';

export type NoticeChanges = {
	token:string; owner:string; template:string; start:number; revision:number;
	logged?:{id:string;index:number;reps:number;seconds:number;target:number;kg?:number}[];
	timer?:OngoingTimerBackup; rest?:ActiveRestBackup; finish?:number; discard?:boolean;
};

type Load=(ex:Exercise,index:number)=>number|null;
const planned:Load=(ex)=>ex.current_weight;

// Send a compact queue in the same superset order as the in-app logger.
export function remainingSets(template:Template,reps:Record<string,number>,times:Record<string,unknown>,rest:boolean,
	timer:OngoingTimerBackup|null,load:Load=planned,label?:(kg:number)=>string) {
	const links=template.superset_with_next ?? [];
	const pending=[...pendingSets(template.exercises,links,reps,times)];
	if (timer) {
		const index=pending.findIndex(s=>s.exercise.id===timer.exerciseId && s.index===timer.setIndex);
		if (index>0) pending.unshift(...pending.splice(index,1));
	}
	const queue=[];
	for (const {exercise:ex,index} of pending) {
		const hold=ex.exercise_type==='time';
		const kg=load(ex,index);
		queue.push({id:ex.id,name:ex.name,index,sets:ex.target_sets,kg,...(label && kg!=null ? {load:label(kg)} : {}),
			reps:hold?0:ex.target_reps,target:hold?(ex.target_minutes||0)*60+(ex.target_seconds||0):0,
			linked:links.includes(ex.id),rest:rest?(ex.rest_minutes||0)*60+(ex.rest_seconds||0):0});
	}
	return queue;
}

export function mergeNoticeSets(template:Template,reps:Record<string,number>,times:Record<string,TimedSetResult>,
	changes:NoticeChanges,load:Load=planned) {
	const trackedReps={...reps},completedTimers={...times};
	for (const row of changes.logged ?? []) {
		const ex=template.exercises.find(e=>e.id===row.id);
		if (!ex || row.index<0 || row.index>=ex.target_sets || !Number.isInteger(row.index)) return null;
		const key=row.id+'-'+row.index;
		if (ex.exercise_type==='time') {
			if (!Number.isInteger(row.seconds)||row.seconds<1) return null;
			const result=String(Math.floor(row.seconds/60)).padStart(2,'0')+':'+String(row.seconds%60).padStart(2,'0');
			if (completedTimers[key] && completedTimers[key].result!==result) return null;
			completedTimers[key]={result,target:row.target,met:row.seconds>=row.target};
		} else {
			if (row.kg!==load(ex,row.index) || !Number.isInteger(row.reps) || row.reps<1 ||
				(trackedReps[key] && trackedReps[key]!==row.reps)) return null;
			trackedReps[key]=row.reps;
		}
	}
	return {trackedReps,completedTimers};
}
