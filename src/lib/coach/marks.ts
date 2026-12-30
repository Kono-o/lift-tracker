/**
 * Small daily numbers someone can note in a check-in. Each one is compared with good and bad training days by
 * itself, gets a chart and is open to the API, so a new idea needs one line here and nothing else. No client imports.
 */
import { addDays, daysBetween } from '$lib/dates';
import type { CheckIn } from './recovery';

export type Mark = {
	label: string; unit: string; type: 'scale' | 'number' | 'yes'; min: number; max: number; step: number;
	/** 0: matters for training on the same day. 1: what counts is the day before. */
	lag: 0 | 1; ask: string; help: string;
	/** What more and less of it is called when it goes with strong days. */
	more: string; less: string;
};
const scale = (label: string, ask: string, more: string, less: string, help = ''): Mark => ({ label, unit: '1 to 5', type: 'scale', min: 1, max: 5, step: 1, lag: 0, ask, help, more, less });
const count = (label: string, unit: string, max: number, step: number, lag: 0 | 1, ask: string, more: string, less: string, help = ''): Mark => ({ label, unit, type: 'number', min: 0, max, step, lag, ask, help, more, less });
const yes = (label: string, lag: 0 | 1, ask: string, more: string, less: string, help = ''): Mark => ({ label, unit: '', type: 'yes', min: 0, max: 1, step: 1, lag, ask, help, more, less });
export const MARKS = {
	motivation: scale('Motivation', 'How much do you feel like training?', 'more motivation', 'less motivation', 'A drop that lasts is one of the first signs of too much training.'),
	mood: scale('Mood', 'How is your mood?', 'a better mood', 'a worse mood'),
	caffeine_mg: count('Caffeine', 'mg', 1500, 10, 0, 'How much caffeine today?', 'more caffeine', 'less caffeine', 'A cup of coffee has about 95 mg.'),
	drinks: count('Alcohol', 'drinks', 40, 1, 1, 'How many drinks today?', 'more drinks the day before', 'fewer drinks the day before'),
	protein_ok: yes('Enough protein', 1, 'Did you get enough protein today?', 'enough protein the day before', 'less protein the day before', 'About 1.6 g for each kilo you weigh covers most people who lift.'),
	fasted_hours: count('Hours since a meal', 'h', 24, 0.5, 0, 'How long before training did you last eat?', 'a longer gap since eating', 'a meal closer to training'),
	water_l: count('Water', 'l', 15, 0.25, 0, 'How much have you drunk today?', 'more water', 'less water'),
	creatine: yes('Creatine', 0, 'Did you take creatine today?', 'creatine that day', 'no creatine that day', 'It works through weeks of daily use, not on the day.'),
	nap_minutes: count('Nap', 'min', 300, 5, 0, 'Did you nap, and how long?', 'a nap', 'no nap'),
	standing_hours: count('Hours on your feet', 'h', 18, 0.5, 1, 'How long were you on your feet today?', 'more standing the day before', 'less standing the day before'),
	mobility_minutes: count('Stretching and mobility', 'min', 300, 5, 1, 'Any stretching or mobility work today?', 'mobility work the day before', 'no mobility work the day before')
} as const satisfies Record<string, Mark>;
export type MarkKey = keyof typeof MARKS;
export const isMark = (key: string): key is MarkKey => Object.hasOwn(MARKS, key);

/** Values from the server, minus what this version does not know or accept. */
export const readMarks = (raw: unknown): Partial<Record<MarkKey, number>> => Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(([key, value]) => isMark(key) && typeof value === 'number' && value >= MARKS[key].min && value <= MARKS[key].max));

/** Day of the cycle, counted from the last day marked as a period after three days without one. Null when none is marked or it was over six weeks ago. */
export function cycleDays(checkIns: CheckIn[]): (date: string) => number | null {
	const marked = checkIns.filter((c) => c.tags.includes('period')).map((c) => c.day).sort(), starts = marked.filter((d, i) => !i || daysBetween(marked[i - 1], d) > 3);
	return (date) => { const start = starts.filter((d) => d <= date).at(-1), day = start ? daysBetween(start, date) + 1 : null; return day != null && day <= 42 ? day : null; };
}
/** Usual length, from at least two whole cycles. */
export function cycleLength(checkIns: CheckIn[]): number | null {
	const at = cycleDays(checkIns), starts = [...new Set(checkIns.filter((c) => c.tags.includes('period') && at(c.day) === 1).map((c) => c.day))].sort(), gaps = starts.slice(1).map((d, i) => daysBetween(starts[i], d)).filter((n) => n >= 20 && n <= 45);
	return gaps.length >= 2 ? Math.round(gaps.reduce((sum, n) => sum + n, 0) / gaps.length) : null;
}
/** The value that could matter for training on a day: its own, or the day before's. */
export const markFor = (said: Map<string, CheckIn>, key: MarkKey, date: string): number | null => said.get(MARKS[key].lag ? addDays(date, -1) : date)?.marks?.[key] ?? null;
