import { weightWindow } from './weigh';
/** Body measurements someone tracks, and what they say together with weight and strength. */
import { addDays, daysBetween } from '$lib/dates';
import { median } from './activity';
import type { Coach } from './coach';
import { trend, type Point } from './forecast';

export type SiteKey = 'waist' | 'fat' | 'chest' | 'arm' | 'thigh' | 'hip' | 'shoulders' | 'calf' | 'neck';
export const SITES: Record<SiteKey, { label: string; words: RegExp }> = {
	waist: { label: 'Waist', words: /\b(waist|belly|bauch|taille)\b/i }, fat: { label: 'Body fat', words: /\b(body ?fat|fat ?%|bf|bf%|kfa)(\b|$)/i }, chest: { label: 'Chest', words: /\bchest\b/i }, arm: { label: 'Arm', words: /\b(arms?|biceps?)\b/i }, thigh: { label: 'Thigh', words: /\b(thighs?|quads?|legs?)\b/i },
	hip: { label: 'Hips', words: /\b(hips?|glutes?)\b/i }, shoulders: { label: 'Shoulders', words: /\bshoulders?\b/i }, calf: { label: 'Calf', words: /\b(calf|calves)\b/i }, neck: { label: 'Neck', words: /\bneck\b/i }
};
export type Measure = { site: SiteKey; /** cm, or percent for body fat. Oldest first. */ points: Point[] };
export type TrackedRow = { name: string; unit: string; values: Record<string, number> };
/** The body site a tracked number measures, by its name and unit. */
export const siteOf = (name: string, unit: string): SiteKey | null => { const u = unit.trim().toLowerCase(), site = (Object.keys(SITES) as SiteKey[]).find((key) => SITES[key].words.test(name)); return site && (site === 'fat' ? /^(%|percent)?$/ : /^(cm|mm|in|inch|inches|")$/).test(u) ? site : null; };
/** Tracked numbers that are body measurements, by their name and unit. Anything else someone tracks is left alone. */
export function readMeasures(rows: TrackedRow[]): Measure[] {
	return rows.flatMap((row): Measure[] => {
		const unit = row.unit.trim().toLowerCase(), site = siteOf(row.name, unit); if (!site) return [];
		const by = site === 'fat' ? 1 : unit === 'cm' ? 1 : unit === 'mm' ? 0.1 : 2.54, points = Object.entries(row.values).map(([date, value]) => ({ date, value: Math.round(value * by * 10) / 10 })).filter((p) => p.value > (site === 'fat' ? 2 : 10) && p.value < (site === 'fat' ? 70 : 250)).sort((a, b) => a.date.localeCompare(b.date));
		return points.length ? [{ site, points }] : [];
	});
}

export type BodyChange = {
	/** Kilograms and percent of body weight a week. */ weight: number | null; rate: number | null; /** Centimetres or percentage points a month. */ waist: number | null; fat: number | null; /** Share a month, over the lifts done often. */ strength: number | null;
	verdict: 'recomposition' | 'lean_gain' | 'fast_gain' | 'fat_loss' | 'fast_loss' | 'steady' | null; title: string; advice: string; based_on: string[];
};
const slope = (points: Point[], today: string, days: number, least: number): number | null => { const own = points.filter((p) => p.date > addDays(today, -days) && p.date <= today); return own.length >= least && daysBetween(own.at(-1)!.date,today)<=28 && daysBetween(own[0].date, own.at(-1)!.date) >= 14 ? trend(own)?.slope ?? null : null; };
/**
 * What is being gained or lost. These are indirect signals, never measurements of muscle or fat change.
 * Null as a verdict until there is enough to say anything.
 */
export function bodyChange(coach: Coach): BodyChange {
	const { weights, today, measures } = coach.facts, now = coach.bodyAt(today);
	const window = weightWindow(weights, today);
	const kg = window.status === 'ready' ? trend(window.series)?.slope ?? null : null;
	const rate = kg != null && now ? kg / now * 100 : null;
	const of = (site: SiteKey) => { const week = slope((measures ?? []).find((m) => m.site === site)?.points ?? [], today, 84, 3); return week == null ? null : Math.round(week * 4.3 * 10) / 10; };
	const waist = of('waist'), fat = of('fat'), pace = coach.histories.flatMap((h) => { const s = coach.strengthOf(h); return s && s.sessions >= 5 && daysBetween(s.seen_on, today) <= 21 ? [s.per_week / s.total * 4.3] : []; }), strength = pace.length >= 2 ? Math.round(median(pace) * 1000) / 1000 : null;
	const slimmer = (waist != null && waist <= -0.5) || (fat != null && fat <= -0.4), wider = (waist != null && waist >= 0.8) || (fat != null && fat >= 0.6), up = strength != null && strength > 0.004, down = strength != null && strength < -0.01;
	const based_on = [rate != null ? 'weigh-ins' : '', waist != null ? 'waist' : '', fat != null ? 'body fat' : '', strength != null ? 'your lifts' : ''].filter(Boolean);
	const say = (verdict: BodyChange['verdict'], title: string, advice: string): BodyChange => ({ weight: kg == null ? null : Math.round(kg * 100) / 100, rate: rate == null ? null : Math.round(rate * 100) / 100, waist, fat, strength, verdict, title, advice, based_on });
	if (rate == null) return say(null, 'More recent weigh-ins needed', 'Use similar conditions on at least four days spanning two weeks. Leave missed days blank.');
	if (rate < -1) return say('fast_loss', 'Weight is falling quickly', 'Check the readings and measurement conditions. If the change is unintentional or persists, discuss it with a clinician.');
	if (rate < -0.2) return say('fat_loss', down ? 'Weight and strength are falling' : 'Weight is trending down', down ? 'Review recovery and recent training before increasing load.' : 'Compare waist and performance over the next few weeks to understand the change.');
	if (rate > 0.5 || (rate > 0.2 && wider)) return say('fast_gain', 'Weight is rising quickly', 'Check the units and repeat under similar conditions. Weight alone cannot identify what changed.');
	if (rate > 0.1) return say('lean_gain', 'Weight is trending up', up ? 'Strength is also rising. Compare waist measurements over time.' : 'Track waist and performance alongside weight.');
	if (slimmer && !down) return say('recomposition', 'Measurements are down at a steady weight', 'This pattern can be consistent with a change in body composition. Repeat measurements under similar conditions.');
	return say('steady', 'Weight is holding steady', 'Compare performance over several sessions before changing your plan.');
}
