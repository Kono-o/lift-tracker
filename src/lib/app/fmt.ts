/** Words and numbers the way every screen writes them. */
import { addDays, daysBetween, parseDateStr, toDateStr } from '$lib/dates';
import { dateText, numberText } from '$lib/intl';
import { muscleName } from '$lib/training/library';

const day = (date: string, how: Intl.DateTimeFormatOptions) => { const at = parseDateStr(date); return at ? dateText(at, how) : ''; };
export const dateLong = (date: string) => day(date, { weekday: 'long', month: 'long', day: 'numeric' });
export const dateShort = (date: string) => day(date, { month: 'short', day: 'numeric', ...(date.slice(0, 4) !== toDateStr(new Date()).slice(0, 4) ? { year: 'numeric' } : {}) });
export const weekday = (date: string, how: 'short' | 'long' | 'narrow' = 'short') => day(date, { weekday: how });
export const monthName = (date: string) => day(date, { month: 'long', year: 'numeric' });
/** "Today", "Tomorrow", "Friday", then the date. */
export function near(date: string, today = toDateStr(new Date())): string {
	const n = daysBetween(today, date);
	return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 1 && n < 7 ? weekday(date, 'long') : `${weekday(date)} ${dateShort(date)}`;
}
/** The same inside a sentence: "today", but still "Friday". */
export const nearBy = (date: string, today?: string) => near(date, today).replace(/^(Today|Tomorrow|Yesterday)$/, (word) => word.toLowerCase());
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const clip = (day: string) => day.slice(0, 3);
export const weekOrder = (start: 0 | 1) => Array.from({ length: 7 }, (_, i) => (i + start) % 7);
/** Minutes after midnight as a time of day. */
export const clock = (minutes: number | null | undefined) => {
	if (minutes == null) return '';
	const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
	return dateText(new Date(2000, 0, 1, Math.floor(m / 60), m % 60), { hour: 'numeric', minute: '2-digit' });
};
export const toMinutes = (time: string): number | null => /^\d{2}:\d{2}/.test(time) ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : null;
export const toTime = (minutes: number | null | undefined) => minutes == null ? '' : `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
/** 75 → "1 h 15 min". */
export const span = (minutes: number | null | undefined) => {
	if (minutes == null) return '–';
	const m = Math.max(0, Math.round(minutes)), h = Math.floor(m / 60);
	return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
};
/** 95 → "1:35", 3700 → "1:01:40". */
export const timer = (seconds: number) => {
	const s = Math.max(0, Math.round(seconds)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
	return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
};
export const many = (n: number, one: string, more = one + 's') => `${numberText(n)} ${n === 1 ? one : more}`;
export const percent = (share: number, sign = false) => `${sign && share > 0 ? '+' : ''}${Math.round(share * 1000) / 10}%`;
export const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;
export const muscles = (ids: number[]) => ids.map(muscleName).join(', ');
export const daysFrom = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDays(from, i));
/** Saved names are upper case in older routines. Read them like a sentence. */
export const nice = (name: string | null | undefined) => !name ? '' : name === name.toUpperCase() && /[A-Z]{4}/.test(name) ? name.charAt(0) + name.slice(1).toLowerCase() : name;
/** Days inside a finished sentence, written like everywhere else. */
export const dated = (text: string) => text.replace(/\b\d{4}-\d\d-\d\d\b/g, (day) => dateShort(day) || day);
export const words = (cause: unknown, fallback = 'That did not work. Try again.') => cause instanceof Error ? cause.message : (cause as { message?: string } | null)?.message ?? fallback;
/** "77.5 kg" as its number and its unit, to set them in different sizes. Words stay whole. */
export function halves(text: string): [string, string] { const hit = /^([+−-]?\d[\d.,:\s]*?)\s*([a-z%]+)?$/i.exec(text); return hit ? [hit[1], hit[2] ?? ''] : [text, '']; }
/** A lift without what it is done with, for places where there is hardly room: an incline press. One word alone says too little, then it keeps its whole name. */
export const shortLift = (name: string) => { const whole = nice(name), short = whole.replace(/\b(barbell|dumbbell|cable|smith machine|machine|kettlebell|resistance band|band|ez[- ]bar|lever|plate[- ]loaded)\s+(?=\S)/gi, '').trim(); return /\s/.test(short) ? short.charAt(0).toUpperCase() + short.slice(1) : whole; };
