/**
 * Nights, however they became known: typed in, measured by a device, or worked out from the phone lying
 * still. From them: what you need, what you owe, how regular you are, and when to go to bed.
 */
import { addDays, daysBetween, parseDateStr } from '$lib/dates';
import { mean, median, spread, type ActivityDay } from './activity';
import type { Athlete } from './athlete';
import type { CheckIn } from './recovery';
import { clockMinutes } from './tuning';

export type Night = {
	/** The day someone woke up on. */
	day: string; minutes: number;
	/** Minutes from that day's midnight; null when only the length is known. */
	from: number | null; to: number | null; awake: number; wakings: number;
	kind: 'typed' | 'measured' | 'guess'; /** 0 to 1 */ sure: number; quality: number | null; late_screen: number | null;
};
/** The best account of each night, oldest first. A guess is corrected by how far guesses were off when the truth was typed in. */
export function nightsOf(days: ActivityDay[], checkIns: CheckIn[], athlete: Athlete): Night[] {
	const { sleep_phone, sleep_learn } = athlete.tuning, said = new Map(checkIns.map((c) => [c.day, c]));
	const typedLength = (c: CheckIn | undefined) => c?.sleep_hours != null ? c.sleep_hours * 60 : c?.bed != null && c.wake != null && c.wake > c.bed ? c.wake - c.bed : null;
	// Elapsed time may differ from the wall clock when the UTC offset changes overnight.
	const elapsed = (d: ActivityDay) => d.sleep_minutes ?? (d.night ? d.night.to - d.night.from - (d.night.awake ?? 0) : null);
	const off = sleep_learn ? days.flatMap((d) => { const told = typedLength(said.get(d.day)); return told != null && d.night?.kind === 'guess' ? [told - elapsed(d)!] : []; }) : [];
	const fix = off.length >= 4 ? Math.max(-90, Math.min(90, median(off) * off.length / (off.length + 4))) : 0;
	const out = new Map<string, Night>();
	for (const d of days) {
		const n = d.night, late = d.phone?.late ?? null;
		if (n?.kind === 'guess' && !sleep_phone) continue;
		const base = elapsed(d);
		if (base == null || !Number.isFinite(base) || base <= 0 || base > 1440) continue;
		const minutes = n?.kind === 'guess' ? base + fix : base;
		if (minutes == null || minutes < 60) continue;
		out.set(d.day, { day: d.day, minutes: Math.round(minutes), from: n?.from ?? null, to: n?.to ?? null, awake: n?.awake ?? 0, wakings: n?.wakings ?? 0, kind: n?.kind ?? 'measured', sure: n?.kind === 'guess' ? n.sure ?? 0.6 : 1, quality: null, late_screen: late });
	}
	for (const c of checkIns) {
		const held = out.get(c.day), minutes = typedLength(c);
		if (minutes != null && minutes > 0) out.set(c.day, { day: c.day, awake: 0, wakings: 0, late_screen: null, ...held, minutes: Math.round(minutes), from: c.bed ?? held?.from ?? null, to: c.wake ?? held?.to ?? null, kind: 'typed', sure: 1, quality: c.sleep_quality });
		else if (held && c.sleep_quality) held.quality = c.sleep_quality;
	}
	return [...out.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** Chance, from -100 to 100, of being asleep or awake at the same time on two days in a row. Naps are not known, so this is about nights. */
export function regularity(nights: Night[]): number | null {
	const timed = nights.filter((n) => n.from != null && n.to != null), by = new Map(timed.map((n) => [n.day, n]));
	let same = 0, all = 0;
	for (const n of timed) {
		const next = by.get(addDays(n.day, 1));
		if (!next) continue;
		for (let m = -720; m < 720; m += 10) { all++; if ((m >= n.from! && m < n.to!) === (m >= next.from! && m < next.to!)) same++; }
	}
	return all >= 5 * 144 ? Math.round(200 * same / all - 100) : null;
}

export type SleepSummary = {
	need: number; last: Night | null; average: number | null; before: number | null; nights: number; guessed: number;
	/** Minutes short over the last two weeks, old nights counting less. Extra sleep pays some of it back. */
	debt: number;
	regular: number | null; bedtime: number | null; wake: number | null; bedtime_spread: number | null;
	/** How much later the middle of the night is on days off, in minutes. */
	weekend_shift: number | null; efficiency: number | null; late_screen: number | null;
	score: number | null; tonight: { bed: number; minutes: number; why: string } | null; streak: number;
};
export function summarizeSleep(nights: Night[], athlete: Athlete, today: string, wakeAt: number | null = null): SleepSummary {
	const { tuning } = athlete, need = Math.round(athlete.sleep_goal * 60), own = nights.filter((n) => n.day <= today);
	const span = (from: number, to = 0) => own.filter((n) => { const age = daysBetween(n.day, today); return age >= to && age < from; });
	const week = span(7), month = span(28), timed = month.filter((n) => n.from != null && n.to != null), last = own.at(-1) ?? null;
	let debt = 0;
	for (const n of span(tuning.debt_nights)) { const age = daysBetween(n.day, today); debt += Math.max(-60, need - n.minutes) * 0.5 ** (age / 7); }
	debt = Math.max(0, Math.round(debt));
	const beds = timed.map((n) => n.from!), wakes = timed.map((n) => n.to!), bedtime = beds.length >= 4 ? Math.round(median(beds)) : null, wake = wakes.length >= 4 ? Math.round(median(wakes)) : null;
	const free = (n: Night) => [0, 6].includes(parseDateStr(n.day)!.getDay()), middle = (list: Night[]) => mean(list.map((n) => (n.from! + n.to!) / 2));
	const off = timed.filter(free), work = timed.filter((n) => !free(n)), regular = regularity(month), late = month.flatMap((n) => n.late_screen != null ? [n.late_screen] : []);
	const average = week.length >= 3 ? Math.round(mean(week.map((n) => n.minutes))) : null, earlier = span(35, 7);
	const parts: [number, number][] = [];
	if (average != null) parts.push([50, Math.max(0, Math.min(100, 100 - Math.max(0, need - average) / 1.2 - Math.max(0, average - need - 90) / 3))]);
	if (regular != null) parts.push([30, Math.max(0, Math.min(100, (regular - 40) * 2))]);
	if (span(tuning.debt_nights).length >= 5) parts.push([20, Math.max(0, 100 - debt / 6)]);
	const quality = week.flatMap((n) => n.quality ? [n.quality] : []); if (quality.length >= 3) parts.push([20, (mean(quality) - 1) * 25]);
	const weight = parts.reduce((sum, [w]) => sum + w, 0), slack = tuning.bedtime_slack;
	let streak = 0; for (let i = own.length - 1; i >= 0 && own[i].minutes >= need - 30 && (i === own.length - 1 ? daysBetween(own[i].day, today) <= 1 : own[i + 1].day === addDays(own[i].day, 1)); i--) streak++;
	const up = wakeAt ?? wake, extra = Math.min(60, Math.round(debt / 6 / 5) * 5);
	return {
		need, last: last && daysBetween(last.day, today) <= 1 ? last : null, average, before: earlier.length >= 7 ? Math.round(mean(earlier.map((n) => n.minutes))) : null, nights: month.length, guessed: month.filter((n) => n.kind === 'guess').length,
		debt, regular, bedtime, wake, bedtime_spread: beds.length >= 5 ? Math.round(spread(beds)) : null, weekend_shift: off.length >= 2 && work.length >= 4 ? Math.round(middle(off) - middle(work)) : null,
		efficiency: timed.some((n) => n.awake > 0) ? Math.round(100 * mean(timed.filter((n) => n.awake > 0).map((n) => 1 - n.awake / (n.to! - n.from!)))) : null, late_screen: late.length >= 5 ? Math.round(mean(late)) : null,
		score: weight >= 50 ? Math.round(parts.reduce((sum, [w, s]) => sum + w * s, 0) / weight) : null, streak,
		tonight: up == null ? null : { bed: Math.round((up - need - extra - 15) / 5) * 5, minutes: need + extra, why: wakeAt != null ? 'Counted back from your alarm.' : extra >= 15 ? 'A little earlier than usual, to pay back short nights.' : bedtime != null && Math.abs(up - need - 15 - bedtime) <= slack ? 'Close to your usual time.' : 'Counted back from when you usually wake up.' }
	};
}
/** A guess is only as good as the window it was looked for in. */
export const nightWindow = (athlete: Athlete) => ({ from: clockMinutes(athlete.tuning.sleep_from ?? '20:00'), until: clockMinutes(athlete.tuning.sleep_until ?? '13:00') });
