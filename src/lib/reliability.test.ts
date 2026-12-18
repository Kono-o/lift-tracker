import { it, expect, vi, afterEach } from 'vitest';
import { Diagnostics, boundedFetch } from './reliability';

afterEach(()=>vi.useRealTimers());
it('caps history and measures the nearest-rank percentile on successful responses',()=>{
	const metrics=new Diagnostics();
	for(let i=1;i<=120;i++) metrics.record('read',{elapsed:i,outcome:'ok'});
	expect(metrics.snapshot()[0]).toMatchObject({requests:100,ok:100,p95:115});
	metrics.clear();
	expect(metrics.snapshot()[0].p95).toBeNull();
});
it('aborts hung requests and distinguishes user cancellation from timeouts',async()=>{
	vi.useFakeTimers();
	const metrics=new Diagnostics();
	const request=boundedFetch(async (_input,init)=>new Promise((_resolve,reject)=>{
		init?.signal?.addEventListener('abort',()=>reject(init.signal?.reason));
	}),100,metrics);
	const slow=expect(request('/rpc/save_workout_progress',{method:'POST'})).rejects.toMatchObject({name:'TimeoutError'});
	await vi.advanceTimersByTimeAsync(100);
	await slow;
	const controller=new AbortController();
	const cancelled=expect(request('/rpc/save_workout_progress',{signal:controller.signal})).rejects.toMatchObject({name:'AbortError'});
	controller.abort();
	await cancelled;
	expect(metrics.snapshot().find(r=>r.op==='autosave')).toMatchObject({requests:2,timeouts:1,cancelled:1,ok:0});
	expect(vi.getTimerCount()).toBe(0);
});
it('does not retry writes or retain query strings, headers or payloads',async()=>{
	const metrics=new Diagnostics();
	const mock=vi.fn(async()=>new Response('',{status:503}));
	await boundedFetch(mock,1000,metrics)('/rpc/complete_workout_session?private=secret',{method:'POST',body:'secret'});
	expect(mock).toHaveBeenCalledTimes(1);
	expect(metrics.snapshot().find(r=>r.op==='finish')?.failures).toBe(1);
	expect(JSON.stringify(metrics.snapshot())).not.toContain('secret');
});
