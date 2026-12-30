import { Capacitor, registerPlugin } from '@capacitor/core';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$lib/publicConfig';
import { supabase } from '$lib/db';
import { tag, transact, type Upload } from './storage';

interface WorkerPlugin {
	enqueue(job: Upload): Promise<void>;
	remove(options: { id: string }): Promise<void>;
}
const worker = registerPlugin<WorkerPlugin>('WorkoutDelivery');
const native = () => Capacitor.isPluginAvailable('WorkoutDelivery');
const name = (owner: string) => 'lift:delivery:' + owner;
const endpoint = PUBLIC_SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/rpc/deliver_offline';
const registration = (owner: string) => JSON.parse(localStorage.getItem(name(owner)) ?? 'null') as { token: string; at: number } | null;

export async function provision(owner: string, current: () => boolean) {
	try {
		if (!native() && !('SyncManager' in window)) return;
		const old = registration(owner);
		if (old && old.at <= Date.now() && Date.now() - old.at < 7 * 86400000) return;
		const token = old?.token ?? Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2,'0')).join('');
		const { data } = await supabase.rpc('delivery_key', { p_token: token });
		if (data === true && current()) localStorage.setItem(name(owner), JSON.stringify({ token, at: Date.now() }));
	} catch { /* Foreground replay remains available. */ }
}

export async function enqueue(owner: string, key: string, kind: 'finish' | 'reading', data: unknown) {
	try {
		const auth = registration(owner);
		if (!auth) return;
		const job = { id: owner + '/' + key, created: Date.now(), url: endpoint, key: PUBLIC_SUPABASE_ANON_KEY,
			body: JSON.stringify({ p_owner: owner, p_token: auth.token, p_kind: kind, p_data: data }) };
		if (native()) return await worker.enqueue(job);
		const sw = await navigator.serviceWorker.getRegistration() as (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }) | undefined;
		if (!sw?.sync || registration(owner)?.token !== auth.token) return;
		await transact('uploads', 'readwrite', s => s.put(job, job.id));
		await sw.sync.register(tag);
	} catch { /* The original is still in the page's durable outbox. */ }
}

export async function removeUpload(owner: string, key?: string) {
	const id = owner + '/' + (key ?? '');
	try {
		if (!key) localStorage.removeItem(name(owner));
		if (native()) return await worker.remove({ id });
		await transact('uploads', 'readwrite', s => s.delete(key ? id : IDBKeyRange.bound(id, id + '\uffff')));
	} catch { /* Optional background delivery may not be installed. */ }
}

export async function revoke(owner: string) {
	try {
		const auth = registration(owner);
		if (auth && navigator.onLine) {
			await supabase.rpc('delivery_key', { p_token: auth.token, p_remove: true }).abortSignal(AbortSignal.timeout(3000));
			localStorage.removeItem(name(owner));
		}
	} catch { /* Unreachable registrations also expire on the server. */ }
}
