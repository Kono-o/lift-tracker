import { describe, expect, it } from 'vitest';
import {
	CROSS_MIDNIGHT_IDLE_MS,
	judgeBackup,
	parseBackup,
	type ActiveSessionBackup,
} from './sessionBackup';

const base: ActiveSessionBackup = {
	date: '2026-12-05',
	userId: 'u1',
	templateId: 't1',
	trackedReps: { 'e1-0': 8 },
	completedTimers: {},
	workoutStartedAt: new Date(2026, 11, 5, 23, 15).getTime(),
	savedAt: new Date(2026, 11, 5, 23, 58).getTime(),
};

describe('parseBackup', () => {
	it('rejects garbage', () => {
		expect(parseBackup(null)).toBeNull();
		expect(parseBackup('{')).toBeNull();
		expect(parseBackup('[]')).toBeNull();
		expect(parseBackup(JSON.stringify({ ...base, date: 'yesterday' }))).toBeNull();
		expect(parseBackup(JSON.stringify({ ...base, workoutStartedAt: 'x' }))).toBeNull();
	});

	it('drops malformed set entries but keeps valid ones', () => {
		const parsed = parseBackup(
			JSON.stringify({
				...base,
				trackedReps: { a: 5, b: 'x', c: -1 },
				completedTimers: { t: { result: '1:00', met: true }, bad: 3 },
			}),
		);
		expect(parsed?.trackedReps).toEqual({ a: 5 });
		expect(Object.keys(parsed?.completedTimers ?? {})).toEqual(['t']);
	});
});

describe('judgeBackup', () => {
	const ctx = (today: string, now: number, userId: string | null = 'u1') => ({ today, now, userId });

	it('accepts a same-day session', () => {
		expect(judgeBackup(base, ctx('2026-12-05', base.savedAt!))).toBe('ok');
	});

	it('keeps a session that crossed midnight and is still in use', () => {
		const now = new Date(2026, 11, 6, 0, 20).getTime();
		expect(judgeBackup(base, ctx('2026-12-06', now))).toBe('ok');
	});

	it('drops a session abandoned overnight', () => {
		const now = base.savedAt! + CROSS_MIDNIGHT_IDLE_MS + 1;
		expect(judgeBackup(base, ctx('2026-12-06', now))).toBe('stale');
	});

	it('drops anything older than yesterday', () => {
		expect(judgeBackup(base, ctx('2026-12-07', base.savedAt!))).toBe('stale');
	});

	it('never hands one account another account’s sets', () => {
		expect(judgeBackup(base, ctx('2026-12-05', base.savedAt!, 'u2'))).toBe('foreign');
	});
});

it('round trips unsynced corrections, drops invalid loads and rejects impossible dates', () => {
	const draft = { ...base, unsynced: true, weights: { a:0, b:22.5, c:-3, d:501, e:'42' } };
	expect(parseBackup(JSON.stringify(draft))).toMatchObject({ unsynced:true, weights:{a:0,b:22.5} });
	expect(parseBackup(JSON.stringify({ ...draft, date:'2026-02-29' }))).toBeNull();
});

import { resolveBackup, preferLocalDraft, loadBackupRaw, saveBackup, clearBackup } from './sessionBackup';
import { vi } from 'vitest';

it('preserves deliberate set removal and ignores older snapshots with more sets',()=>{
	expect(preferLocalDraft({...base,trackedReps:{},revision:3,unsynced:true},{revision:2},{a:5},{})).toBe(true);
	expect(preferLocalDraft({...base,revision:1,unsynced:true},{revision:2},{},{})).toBe(false);
});
it('uses a tab copy when persistent storage fails without reporting durable success',()=>{
	const store=new Map<string,string>();
	vi.stubGlobal('localStorage',{getItem:()=>'{',setItem:()=>{throw new Error('full');},removeItem:()=>{throw new Error('blocked');}});
	vi.stubGlobal('sessionStorage',{getItem:(k:string)=>store.get(k),setItem:(k:string,v:string)=>store.set(k,v),removeItem:(k:string)=>store.delete(k)});
	try {
		expect(saveBackup(base)).toBe(false);
		expect(loadBackupRaw()?.trackedReps).toEqual(base.trackedReps);
		clearBackup();
		expect(loadBackupRaw()).toBeNull();
	} finally {vi.unstubAllGlobals();}
});

it('selects a valid owner copy before comparing revisions and save times', () => {
	const ctx = { today:base.date, userId:base.userId, now:base.savedAt };
	const local = { ...base, revision:4 };
	const remove = vi.fn();
	vi.stubGlobal('localStorage', { getItem:()=>JSON.stringify(local), removeItem:remove });
	try {
		for (const patch of [{ userId:'other' }, { date:'2026-12-01' }, { revision:3 }]) {
			vi.stubGlobal('sessionStorage', { getItem:()=>JSON.stringify({ ...base, savedAt:base.savedAt!+1, ...patch }), removeItem:vi.fn() });
			expect(resolveBackup(ctx)?.revision).toBe(4);
		}
		expect(resolveBackup({...ctx,userId:null})).toBeNull();
		expect(remove).not.toHaveBeenCalled();
	} finally { vi.unstubAllGlobals(); }
});

it('drops broken or already completed timers without losing logged work', () => {
	const timer = { exerciseId:'t', setIndex:0, countdownSeconds:10, countdownRunning:true, timerStartTimestamp:base.workoutStartedAt };
	const parsed = parseBackup(JSON.stringify({ ...base, ongoingTimer:timer, activeRest:{}, pendingRest:{},
		completedTimers:{'t-0':{result:'00:30',met:true}} }));
	expect(parsed?.ongoingTimer).toBeUndefined();
	expect(parsed?.activeRest).toBeUndefined();
	expect(parsed?.pendingRest).toBeUndefined();
	expect(parsed?.trackedReps).toEqual(base.trackedReps);
	expect(parseBackup(JSON.stringify({...base,ongoingTimer:timer}))?.ongoingTimer).toEqual(timer);
});
