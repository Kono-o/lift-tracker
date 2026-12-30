import { addDays, daysBetween } from '$lib/dates';
import { median } from './activity';
import type { Point } from './forecast';

export type WeighIn = { measured_at: string; weight_kg: number | string };
export type WeightReview = { weights: Point[]; review: string[] };
const saneDay = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;

/** Preserve all readings in history. Give each observed local day one vote in coaching.
 * Quarantine isolated large jumps until a second day corroborates them. Never invent missing days. */
export function dailyWeights(rows: WeighIn[], today: string, dayOf: (iso:string)=>string): WeightReview {
	const days = new Map<string, number[]>();
	for (const r of rows) {
		const kg = Number(r.weight_kg);
		if (!(kg >= 20 && kg <= 500) || !Number.isFinite(Date.parse(r.measured_at))) continue;
		const day = dayOf(r.measured_at);
		if (!saneDay(day) || day > today) continue;
		const values = days.get(day) ?? [];
		values.push(kg);
		days.set(day, values);
	}
	const weights: Point[] = [], review: string[] = [];
	let pending: Point | null = null;
	let baselineStart = 0;
	for (const [date, values] of [...days].sort(([a],[b])=>a.localeCompare(b))) {
		const history = weights.slice(Math.max(baselineStart, weights.length-7)).filter(p => daysBetween(p.date,date) <= 28);
		const base = history.length ? median(history.map(p=>p.value)) : null;
		const close = (kg:number, reference:number) => Math.abs(kg-reference) <= Math.max(3,reference*0.08);
		const nearby = base == null ? values : values.filter(kg => close(kg,base));
		const value = median(nearby.length ? nearby : values);
		if (!values.some(kg=>close(kg,value))) { review.push(date); continue; }
		if (base != null && !nearby.length) {
			if (!pending || daysBetween(pending.date,date)>7 || !close(value,pending.value)) {
				review.push(date);
				pending = { date, value };
				continue;
			}
			// A repeated change is evidence of a new baseline. Keep the actual dates.
			review.splice(review.indexOf(pending.date),1);
			baselineStart = weights.length;
			weights.push({ ...pending, baselineReset: true });
		} else if (nearby.length !== values.length) review.push(date);
		const resumed = weights.length > 0 && daysBetween(weights[weights.length - 1].date, date) > 28;
		weights.push(resumed ? { date, value, baselineReset: true } : { date, value });
		pending = null;
	}
	return { weights, review };
}

/** Infer daily, weekly and less frequent habits from actual intervals. Stop after a lapse. */
export function nextLog(dates: string[], today: string): string | null {
	const start = addDays(today,-90);
	const recent = [...new Set(dates.filter(d=>d>=start && d<=today && saneDay(d)))].sort().slice(-12);
	if (recent.length < 4) return null;
	const gaps = recent.slice(1).map((d,i)=>daysBetween(recent[i],d));
	const cadence = Math.round(median(gaps));
	if (cadence > 28 || gaps.filter(g=>Math.abs(g-cadence)<=Math.max(1,cadence*0.3)).length < gaps.length*0.6) return null;
	const due = addDays(recent.at(-1)!,cadence);
	return daysBetween(due,today)>Math.max(3,cadence) ? null : due < today ? today : due;
}

/** One evidence rule for reports, the coach and forecasts. */
export function weightWindow(points: Point[], today: string) {
	const from = addDays(today,-41);
	const observed = points.filter(p=>p.date >= from && p.date <= today);
	const last = observed.at(-1);
	const age = last ? daysBetween(last.date,today) : null;
	// Retain full coverage counts while fitting only comparable observations.
	const series = observed.slice(Math.max(0, observed.findLastIndex(p => p.baselineReset)));
	const span = last ? daysBetween(series[0].date,last.date) : 0;
	const status = age == null ? 'missing' : age > 10 ? 'stale' :
		series.length < 4 || span < 14 ? 'sparse' : 'ready';
	return { from, observed, series, status, age, span };
}
