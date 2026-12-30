import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pendingChanges, settle, stage } from './changes';
import { loadBootCache, saveBootCache } from '../bootCache';

beforeEach(() => {
	const rows: Record<string, string> = {};
	vi.stubGlobal('localStorage', Object.assign(rows, {
		getItem: (k: string) => rows[k], setItem: (k: string, v: string) => { rows[k] = v; },
		removeItem: (k: string) => { delete rows[k]; }
	}));
});
afterEach(() => vi.unstubAllGlobals());

it('keeps the last edit across stale confirmations, deletes and retries', () => {
	const stat = { kind: 'stat', stat: 'a', date: '2026-12-29', value: 80 } as const;
	const first = stage('alex', stat);
	const second = stage('alex', { ...stat, value: null });
	expect(settle('alex', first)).toBe(false);
	expect(pendingChanges('alex')).toEqual([second]);
	expect(pendingChanges('alex2')).toEqual([]);
	settle('alex', second, { ...second, refused: 'unknown stat' });
	expect(pendingChanges('alex')[0].refused).toBe('unknown stat');
	settle('alex', second);
	expect(pendingChanges('alex')).toEqual([]);
});

it('uses different receipts even for two measurements of equal weight', () => {
	const input = { weight_kg: 61, measured_at: new Date().toISOString() };
	const a = stage('alex', { kind: 'reading', input });
	const b = stage('alex', { kind: 'reading', input });
	expect(a.id).not.toBe(b.id);
	settle('alex', a);
	expect(pendingChanges('alex')).toEqual([b]);
});

it('survives a failed cache replacement without exposing another account', () => {
	saveBootCache('a', '2026-12-29', { templates: [1] });
	localStorage.setItem = () => { throw new Error('quota'); };
	saveBootCache('a', '2026-12-30', { templates: [] });
	expect(loadBootCache('a')?.data).toEqual({ templates: [1] });
	expect(loadBootCache('b')).toBeNull();
});
