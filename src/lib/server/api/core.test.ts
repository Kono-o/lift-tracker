// @vitest-environment node
import { expect, it } from 'vitest';
import { dayStart, toCsv } from './core';

it('finds the start of local dates across gaps, repeated midnight and skipped dates', () => {
	expect(dayStart('Asia/Kolkata', '2026-12-30')).toBe('2026-12-29T18:30:00.000Z');
	expect(dayStart('America/Sao_Paulo', '2018-11-04')).toBe('2018-11-04T03:00:00.000Z');
	expect(dayStart('America/Havana', '2024-11-03')).toBe('2024-11-03T04:00:00.000Z');
	expect(dayStart('Pacific/Apia', '2011-12-30')).toBe(dayStart('Pacific/Apia', '2011-12-31'));
});

it('keeps dangerous-looking notes as text and negative numeric values as numbers', () => {
	expect(toCsv([{note:'  =1+1', change:-3}])).toBe("note,change\r\n'  =1+1,-3\r\n");
});
