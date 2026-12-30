import { expect, it, vi } from 'vitest';
import { readingPages } from './bodyPages';

const stamp = '2026-12-30T00:00:00.123456+00:00';
const page = Array.from({length:1000}, (_, i) => ({
	measured_at: stamp, id: '00000000-0000-0000-0000-' + String(1000-i).padStart(12, '0')
}));

it('continues after a full page of ties, preserving microseconds and the requested limit', async () => {
	const fetchPage = vi.fn().mockResolvedValueOnce(page).mockResolvedValueOnce([{measured_at:stamp,id:'last'}]);
	expect(await readingPages(fetchPage, 1001)).toHaveLength(1001);
	expect(fetchPage).toHaveBeenLastCalledWith(1, `measured_at.lt.${stamp},and(measured_at.eq.${stamp},id.lt.${page.at(-1)!.id})`);
});

it('stops on repeated pages or an empty requested range', async () => {
	const fetchPage = vi.fn().mockResolvedValue(page);
	expect(await readingPages(fetchPage, 0)).toEqual([]);
	expect(fetchPage).not.toHaveBeenCalled();
	await expect(readingPages(fetchPage)).rejects.toThrow(/advance/);
});
