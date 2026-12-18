import { expect, it } from 'vitest';
import type { Template } from '../db';
import { liveNotice } from './liveNotice';

const defaults = {user_id:'u',rest_minutes:1,rest_seconds:30,increment:0,current_weight:null,
	target_minutes:0,target_seconds:0,target_reps:0};
const plan: Template = {id:'t',routine_id:'r',name:'Upper',superset_with_next:['a'],exercises:[
	{...defaults,id:'a',name:'Press',exercise_type:'reps',current_weight:40,target_reps:8,target_sets:2},
	{...defaults,id:'b',name:'Plank',exercise_type:'time',target_minutes:1,target_seconds:5,target_sets:1}
]};
it('uses the next superset partner, ignores stale keys and reflects corrections',()=>{
	expect(liveNotice(plan,123,{'old-0':4},{},null,null)).toMatchObject({
		start:123,total:3,done:0,detail:'Set 1/2 · 40 kg × 8 reps'});
	const after = liveNotice(plan,123,{'a-0':6},{},123000,null);
	expect(after).toMatchObject({done:1,move:'Next · Plank'});
	expect(after.detail).toContain('1:05 hold · Rest until');
	expect(liveNotice(plan,123,{'a-1':8},{'b-0':{}},null,null)).toMatchObject({done:2,move:'Next · Press'});
});
it('prioritizes a running timer and leaves completion for the user',()=>{
	expect(liveNotice(plan,123,{},{},null,{id:'b',index:0,running:true}).move).toBe('Timing · Plank');
	expect(liveNotice(plan,123,{'a-0':8,'a-1':8},{'b-0':{}},null,null))
		.toMatchObject({done:3,total:3,move:'All sets logged'});
});

import { noticeButtons } from './liveNotice';
it('only offers actions that make sense for the current set',()=>{
	const next={exercise:plan.exercises[0],index:0};
	const commands=(...args:Parameters<typeof noticeButtons>)=>noticeButtons(...args).map(b=>b.command);
	expect(commands(next,0,false,null,false)).toEqual(['log','stop']);
	expect(commands(next,1,true,null,false)).toEqual(['skip','stop']);
	expect(commands(next,1,false,'running',false)).toEqual(['saveTime','toggle','stop']);
	expect(commands(next,1,false,null,true)).toEqual(['keep','finish']);
	expect(commands(next,0,false,null,true)).toEqual(['keep','discard']);
	expect(commands({...next,exercise:{...next.exercise,current_weight:null}},0,false,null,false)).toEqual(['stop']);
});
