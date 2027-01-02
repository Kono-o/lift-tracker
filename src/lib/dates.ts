/**
 * Local-calendar date helpers. Every workout/stat row is keyed by the user's
 * *local* calendar day (YYYY-MM-DD), never a UTC day, so all conversions go
 * through these helpers.
 */
import { dateText } from './intl';

/** YYYY-MM-DD for the local calendar day of `d`. */
export function toDateStr(d: Date): string {
	const year = d.getFullYear();
	const month = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

/** Parse YYYY-MM-DD as local midnight. Returns null for malformed/impossible dates. */
export function parseDateStr(value: string | null | undefined): Date | null {
	if (!value) return null;
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!m) return null;
	const y = Number(m[1]);
	const mo = Number(m[2]) - 1;
	const d = Number(m[3]);
	const date = new Date(y, mo, d);
	if (date.getFullYear() !== y || date.getMonth() !== mo || date.getDate() !== d) return null;
	return date;
}

export function startOfLocalDay(source: Date = new Date()): Date {
	const d = new Date(source);
	d.setHours(0, 0, 0, 0);
	return d;
}

/** Add whole calendar days (DST-safe: works on local dates, not ms). */
export function addDays(dateStr: string, days: number): string {
	const d = parseDateStr(dateStr);
	if (!d) return dateStr;
	d.setDate(d.getDate() + days);
	return toDateStr(d);
}

/** Days since 1970 of a calendar date, kept because the same few hundred dates are compared many thousand times. */
const numbers = new Map<string, number | null>();
function dayNumber(value: string): number | null {
	let n = numbers.get(value);
	if (n === undefined) {
		const d = parseDateStr(value);
		if (numbers.size > 20_000) numbers.clear();
		numbers.set(value, n = d ? Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000) : null);
	}
	return n;
}
/** Whole calendar days from `a` to `b` (b - a). */
export function daysBetween(a: string, b: string): number {
	const from = dayNumber(a), to = dayNumber(b);
	return from == null || to == null ? 0 : to - from;
}

/** ISO-8601 week number (1–53) for the given local calendar date. */
export function getISOWeekNumber(d: Date): number {
	const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
	const dayNum = date.getUTCDay() || 7;
	date.setUTCDate(date.getUTCDate() + 4 - dayNum);
	const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
	return Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

export function shortDateLabel(dateStr: string): string {
	const d = parseDateStr(dateStr) ?? new Date(dateStr + 'T00:00:00');
	return dateText(d, { month: 'short', day: '2-digit' }, 'en-US');
}
