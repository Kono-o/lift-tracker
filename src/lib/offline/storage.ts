// Also imported by the service worker. Resolve writes only on transaction commit.
let opening: Promise<IDBDatabase> | undefined;
function database() {
	return opening ??= new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open('lift-offline-v1', 1);
		request.onupgradeneeded = () => {
			request.result.createObjectStore('snapshots');
			request.result.createObjectStore('uploads');
		};
		request.onsuccess = () => {
			const db = request.result;
			db.onclose = () => { opening = undefined; };
			db.onversionchange = () => { db.close(); opening = undefined; };
			resolve(db);
		};
		request.onerror = () => reject(request.error);
	}).catch((error) => { opening = undefined; throw error; });
}

export async function transact<T>(name: 'snapshots' | 'uploads', mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
	const db = await database();
	return new Promise<T>((resolve, reject) => {
		const tx = db.transaction(name, mode);
		tx.onabort = () => reject(tx.error);
		const result = run(tx.objectStore(name));
		tx.oncomplete = () => resolve(result.result);
	});
}

export const snapshot = {
	load: <T>(key: string): Promise<T | undefined> => transact('snapshots', 'readonly', s => s.get(key)).catch(() => undefined),
	save: (key: string, value: unknown) => transact('snapshots', 'readwrite', s => s.put(value, key)).catch(() => undefined),
	remove: (key: string) => transact('snapshots', 'readwrite', s => s.delete(key)).catch(() => undefined)
};
export type Upload = { id: string; url: string; key: string; body: string; created: number };
export const tag = 'lift-deliver-v1';
export async function deliver(send: typeof fetch = fetch) {
	// Keep only ordering metadata in memory. Resolve each body just before sending
	// so a sign-out or cancellation during a slow request also cancels later jobs.
	const jobs: Pick<Upload, 'id' | 'created'>[] = [];
	await transact('uploads', 'readonly', store => {
		const cursor = store.openCursor();
		cursor.onsuccess = () => {
			const entry = cursor.result;
			if (!entry) return;
			jobs.push({ id: entry.value.id, created: entry.value.created });
			entry.continue();
		};
		return cursor;
	});
	let retry = false;
	for (const { id } of jobs.sort((a, b) => a.created - b.created)) {
		const job: Upload | undefined = await transact('uploads', 'readonly', store => store.get(id));
		if (!job) continue;
		const response = await send(job.url, {
			method: 'POST', headers: { apikey: job.key, 'content-type': 'application/json' },
			body: job.body, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(20000)
		});
		// Stop immediately on throttling. An individual server error or malformed
		// acknowledgement must not starve unrelated uploads behind it.
		if (response.status === 429 || response.status === 503) throw new Error('Delivery deferred');
		const confirmed = response.ok && await response.json().catch(() => null) === true;
		if (!confirmed && ![400,401,403,404,409,422].includes(response.status)) {
			retry = true;
			continue;
		}
		// Permanent errors return to the foreground queue for conflict handling.
		await transact('uploads', 'readwrite', store => {
			const read = store.get(job.id);
			read.onsuccess = () => {
				if (read.result?.body === job.body) store.delete(job.id);
			};
			return read;
		});
	}
	if (retry) throw new Error('Delivery not confirmed');
}
