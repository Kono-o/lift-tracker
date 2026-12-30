import { expect, it, vi } from 'vitest';
import { DraftCancellations } from './draftCancellations';

it('retries only the owner’s cancelled drafts across a restart and keeps new requests in order',async()=>{
	const store=new Map<string,string>();
	vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k),setItem:(k:string,v:string)=>store.set(k,v),removeItem:(k:string)=>store.delete(k)});
	try {
		const date = '2026-12-18';
		const offline = new DraftCancellations('alex',async()=>{throw new Error('offline');},()=>true);
		await expect(offline.cancel(date,101)).rejects.toThrow('offline');
		const send = vi.fn(async (_date:string,_start:number)=>{});
		await new DraftCancellations('other',send,()=>true).flush();
		expect(send).not.toHaveBeenCalled();
		const resumed = new DraftCancellations('alex',send,()=>true);
		expect(resumed.has(date,101)).toBe(true);
		await Promise.all([resumed.flush(),resumed.cancel(date + '.2',202),resumed.flush()]);
		expect(send.mock.calls).toEqual([[date,101],[date + '.2',202]]);
		expect(store.size).toBe(0);
	} finally { vi.unstubAllGlobals(); }
});

it('continues past a damaged cancellation when restoring the queue',async()=>{
	const send = vi.fn(async (_day:string,_start:number)=>{});
	vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify([null,{},['2026-12-18.9',101]]),removeItem:()=>{}});
	try {
		await new DraftCancellations('alex',send,()=>true).flush();
		expect(send.mock.calls).toEqual([['2026-12-18.9',101]]);
	} finally { vi.unstubAllGlobals(); }
});
