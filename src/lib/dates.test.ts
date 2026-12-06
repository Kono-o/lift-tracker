import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, getISOWeekNumber, parseDateStr, toDateStr } from './dates';

describe('dates', () => {
	it('formats local calendar days', () => {
		expect(toDateStr(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
	});

	it('rejects impossible dates', () => {
		expect(parseDateStr('2026-02-30')).toBeNull();
		expect(parseDateStr('nope')).toBeNull();
		expect(parseDateStr('2024-02-29')).not.toBeNull();
	});

	it('adds days across month/year boundaries', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
	});

	it('counts whole days regardless of DST', () => {
		expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31);
		expect(daysBetween('2026-11-02', '2026-10-25')).toBe(-8);
	});

	it('computes ISO weeks', () => {
		expect(getISOWeekNumber(new Date(2026, 0, 1))).toBe(1);
		expect(getISOWeekNumber(new Date(2027, 0, 1))).toBe(53);
	});
});
