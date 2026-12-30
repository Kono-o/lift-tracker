import type { BodyReadingInput, BodyProfile } from '$lib/bodySanitize';

type Stat = { kind: 'stat'; stat: string; date: string; value: number | null };
type Reading = { kind: 'reading'; input: BodyReadingInput & { measured_at: string; profile_snapshot?: BodyProfile } };
export type Change = (Stat | Reading) & { id: string; refused?: string };

const prefix = (owner: string) => 'lift:change:' + owner + '/';
const key = (owner: string, item: Change) => prefix(owner) +
	(item.kind === 'reading' ? item.id : item.stat + '/' + item.date);

// Each metric/day gets its own slot. An old HTTP reply cannot clear a newer edit.
export function pendingChanges(owner: string): Change[] {
	const result: Change[] = [];
	try {
		for (const k of Object.keys(localStorage)) {
			if (!k.startsWith(prefix(owner))) continue;
			try {
				const row: Change = JSON.parse(localStorage.getItem(k)!);
				if (row?.id && (row.kind === 'reading' || row.kind === 'stat') && key(owner, row) === k) result.push(row);
			} catch { /* One damaged entry must not block other days. */ }
		}
	} catch { /* Storage blocked. */ }
	return result;
}

export function stage(owner: string, input: Stat | Reading): Change {
	const row = { ...input, id: crypto.randomUUID() };
	localStorage.setItem(key(owner, row), JSON.stringify(row));
	return row;
}

export function settle(owner: string, row: Change, replacement?: Change) {
	const k = key(owner, row);
	if (JSON.parse(localStorage.getItem(k) ?? 'null')?.id !== row.id) return false;
	if (replacement) localStorage.setItem(k, JSON.stringify(replacement));
	else localStorage.removeItem(k);
	return true;
}
