/** Chart data ready to draw: points, the range to aim for, and the days worth marking. Values are metric; `unit` says which. */
import { addDays, daysBetween } from '$lib/dates';
import { MUSCLES } from '$lib/catalog/vocab';
import { isFinished, muscleSets, restsOf, weekStartOf, weeklyTotals } from '$lib/training/analytics';
import { muscleName } from '$lib/training/library';
import { median, type ActivityDay } from './activity';
import { SITES } from './body';
import { isMark, MARKS, type MarkKey } from './marks';
import { spanFor } from './athlete';
import { PHASES, weekAt } from './block';
import type { Coach } from './coach';
import { forecast, maxPoints, smoothWeight } from './forecast';
import { loadSeries } from './recovery';
import { maxFrom } from './strength';
import { clockText } from './tuning';

export const CHARTS = {
	strength: 'Estimated max of one lift, with where it is heading', volume: 'Weekly sets, volume and time', muscles: 'Weekly sets per muscle against the useful range', load: 'Recent training load against what you are used to',
	effort: 'How close to failure your sets end', reps: 'Sets by rep range, per week', steps: 'Steps a day against your goal', active: 'Brisk minutes a day', sleep: 'Hours of sleep', heart: 'Resting pulse and heart rate variability',
	weight: 'Body weight and its trend', calendar: 'Sets on every day of the year', discipline: 'Discipline, day by day', punctuality: 'How late each session started', bedtimes: 'When you went to bed and got up', sleep_debt: 'Sleep you owe', readiness: 'Readiness in the mornings you can look back on',
	monotony: 'How alike your training days are', intensity: 'Sets by share of your max, per week', adherence: 'Planned sessions by what came of them, per week', times: 'When you train, by weekday and hour', records: 'New bests per month', dose: 'Weekly sets of one muscle against how its lifts moved', phone: 'Screen time, and how much of it late', rest: 'Rest between sets, and what it does to the next one', feeling: 'Energy, stress, soreness, mood and drive', sessions: 'How hard and how enjoyable each workout was', mark: 'One daily note over time', body: 'Body measurements', plan: 'Planned sets and intensity of the current block'
} as const;
export type ChartName = keyof typeof CHARTS;
export type Chart = {
	name: ChartName; title: string; kind: 'line' | 'bar' | 'stacked' | 'heatmap'; unit: string; x: 'date' | 'category';
	series: { key: string; label: string; unit: string; points: { x: string; y: number }[]; /** Best and worst case, for a forecast. */ band: { x: string; low: number; high: number }[] | null }[];
	/** Where a value should sit: one for the chart, or one per category. */
	ranges: { x: string | null; low: number; high: number; label: string }[]; marks: { x: string; label: string }[];
};
const r1 = (n: number) => Math.round(n * 10) / 10;

export function chart(coach: Coach, name: ChartName, options: { from?: string; lift?: string; muscle?: number; mark?: string } = {}): Chart | null {
	type Line = { key: string; label: string; unit?: string; points: { x: string; y: number }[]; band: Chart['series'][number]['band'] };
	const { today, logs, athlete, days, weights, weekStart, block } = coach.facts;
	const from = options.from ?? addDays(today, -89), out = (kind: Chart['kind'], unit: string, series: Line[], more: Partial<Chart> = {}): Chart => ({ name, title: CHARTS[name], kind, unit, x: 'date', series: series.map((s) => ({ unit, ...s })), ranges: [], marks: [], ...more });
	const line = (key: string, label: string, points: { x: string; y: number }[], band: Line['band'] = null, unit?: string): Line => ({ key, label, points, band, ...(unit ? { unit } : {}) });
	const daily = (field: keyof ActivityDay, by = 1) => days.filter((d) => d.day >= from && d.day <= today && typeof d[field] === 'number').sort((a, b) => a.day.localeCompare(b.day)).map((d) => ({ x: d.day, y: r1((d[field] as number) / by) }));
	const weeks = Math.max(1, Math.min(156, Math.ceil((daysBetween(weekStartOf(from, weekStart), today) + 1) / 7)));
	const starts = Array.from({ length: weeks }, (_, i) => addDays(weekStartOf(today, weekStart), (i - weeks + 1) * 7));
	const sets = coach.histories.flatMap((h) => h.filter((s) => s.date >= starts[0]).flatMap((s) => s.sets.filter((set) => set.kind !== 'warmup').map((set) => ({ week: weekStartOf(s.date, weekStart), set }))));
	const stacked = (labels: string[], pick: (set: (typeof sets)[number]['set']) => number | null) => labels.map((label, k) => line(label, label, starts.map((x) => ({ x, y: sets.filter((s) => s.week === x && pick(s.set) === k).length }))));
	switch (name) {
		case 'strength': {
			const sessions = options.lift ? coach.sessionsOf(options.lift) : [...coach.histories].sort((a, b) => b.length - a.length).find((h) => h.at(-1)!.e1rm > 0);
			if (!sessions?.length) return null;
			const points = coach.pointsOf(sessions), f = forecast(points, today), own = sessions.at(-1)!.name;
			return out('line', 'kg', [line('max', own, points.filter((p) => p.date >= from).map((p) => ({ x: p.date, y: r1(p.value) }))), ...(f ? [line('ahead', 'At this pace', [{ x: today, y: f.now }, ...f.in.map((w) => ({ x: addDays(today, w.weeks * 7), y: w.likely }))], f.in.map((w) => ({ x: addDays(today, w.weeks * 7), low: w.low, high: w.high })))] : [])],
				{ title: `Estimated max: ${own}`, marks: sessions.filter((s) => s.date >= from && s.sets.some((set) => set.prs.includes('weight') || set.prs.includes('e1rm'))).map((s) => ({ x: s.date, label: 'New best' })) });
		}
		case 'volume': { const rows = weeklyTotals(logs, today, weeks, weekStart); return out('bar', 'sets', [line('sets', 'Sets', rows.map((w) => ({ x: w.start, y: w.sets }))), line('volume', 'Volume', rows.map((w) => ({ x: w.start, y: Math.round(w.volume) })), null, 'kg'), line('minutes', 'Minutes', rows.map((w) => ({ x: w.start, y: w.minutes })), null, 'min')]); }
		case 'muscles': {
			const span = Math.max(7, daysBetween(from, today) + 1), counted = muscleSets(logs, from, today, coach.savedRef);
			const ids = Object.keys(MUSCLES).map(Number).filter((id) => (counted.get(id) ?? 0) > 0 || spanFor(id, athlete, coach.level).key);
			return out('bar', 'sets', [line('sets', 'Sets a week', ids.map((id) => ({ x: muscleName(id), y: r1((counted.get(id) ?? 0) / span * 7) })))], { x: 'category', ranges: ids.map((id) => { const s = spanFor(id, athlete, coach.level); return { x: muscleName(id), low: s.low, high: s.high, label: 'Useful range' }; }) });
		}
		case 'load': { const rows = loadSeries(logs, today, daysBetween(from, today) + 1, coach.others); return out('line', 'points', [line('acute', 'This week', rows.map((p) => ({ x: p.date, y: p.acute }))), line('chronic', 'What you are used to', rows.map((p) => ({ x: p.date, y: p.chronic }))), line('strain', 'Session', rows.filter((p) => p.strain > 0).map((p) => ({ x: p.date, y: p.strain })))], { marks: rows.filter((p, i) => (p.ratio ?? 0) >= 1.45 && (rows[i - 1]?.ratio ?? 0) < 1.45).map((p) => ({ x: p.date, label: 'Big jump' })) }); }
		case 'effort': return out('stacked', 'sets', stacked(['To failure', '1–2 left', '3–4 left', '5 or more left'], (set) => set.kind === 'failure' || set.rir === 0 ? 0 : set.rir == null ? null : set.rir <= 2 ? 1 : set.rir <= 4 ? 2 : 3));
		case 'reps': return out('stacked', 'sets', stacked(['1–5', '6–8', '9–12', '13–20', '21+'], (set) => !set.reps ? null : set.reps <= 5 ? 0 : set.reps <= 8 ? 1 : set.reps <= 12 ? 2 : set.reps <= 20 ? 3 : 4));
		case 'steps': return out('bar', 'steps', [line('steps', 'Steps', daily('steps'))], { ranges: [{ x: null, low: coach.stepGoal, high: coach.stepGoal, label: 'Goal' }] });
		case 'active': return out('bar', 'min', [line('active', 'Brisk', daily('active_minutes')), line('vigorous', 'Vigorous', daily('vigorous_minutes'))]);
		case 'sleep': { const own = (guess: boolean) => coach.nights.filter((n) => n.day >= from && (n.kind === 'guess') === guess).map((n) => ({ x: n.day, y: r1(n.minutes / 60) })), guessed = own(true); return out('bar', 'h', [line('sleep', 'Sleep', own(false)), ...(guessed.length ? [line('guess', 'Worked out from the phone', guessed)] : [])], { ranges: [{ x: null, low: athlete.sleep_goal - 0.5, high: athlete.sleep_goal + 1, label: 'Goal' }] }); }
		case 'heart': return out('line', 'bpm', [line('resting', 'Resting pulse', daily('resting_hr')), line('hrv', 'Variability', daily('hrv_ms'), null, 'ms')]);
		case 'weight': { const smooth = smoothWeight(weights); const own = (list: typeof weights) => list.filter((p) => p.date >= from).map((p) => ({ x: p.date, y: Math.round(p.value * 100) / 100 })); return out('line', 'kg', [line('weight', 'Weigh-ins', own(weights)), line('trend', 'Trend', own(smooth))], { ranges: athlete.weight_target ? [{ x: null, low: athlete.weight_target.kg, high: athlete.weight_target.kg, label: 'Goal' }] : [] }); }
		case 'calendar': {
			// One square a day, however many sessions it had.
			const by = new Map<string, number>(); for (const sessions of coach.histories) for (const s of sessions) if (s.date > addDays(today, -365)) by.set(s.date, (by.get(s.date) ?? 0) + s.sets.filter((set) => set.kind !== 'warmup').length);
			return out('heatmap', 'sets', [line('sets', 'Sets', [...by].map(([x, y]) => ({ x, y })))]);
		}
		case 'discipline': return out('line', 'points', [line('score', 'Discipline', athlete.tuning.discipline ? coach.disciplineSince(from).map((p) => ({ x: p.date, y: p.score })) : [])], { ranges: [{ x: null, low: 75, high: 100, label: 'Strong' }] });
		case 'punctuality': { const items = coach.agenda.range(from, today).flatMap((d) => d.items).filter((i) => i.punctual); return out('bar', 'min', [line('late', 'Minutes after the start time', items.map((i) => ({ x: i.date, y: i.late! })))], { ranges: [{ x: null, low: -athlete.tuning.early, high: athlete.tuning.grace, label: 'On time' }] }); }
		case 'bedtimes': { const own = coach.nights.filter((n) => n.day >= from && n.from != null && n.to != null), goal = coach.sleep.tonight?.bed; return out('line', 'minutes from midnight', [line('bed', 'To bed', own.map((n) => ({ x: n.day, y: n.from! }))), line('up', 'Up', own.map((n) => ({ x: n.day, y: n.to! })))], { ranges: goal != null ? [{ x: null, low: goal - athlete.tuning.bedtime_slack, high: goal + athlete.tuning.bedtime_slack, label: `Bedtime around ${clockText(goal)}` }] : [] }); }
		case 'sleep_debt': { const need = athlete.sleep_goal * 60, own = coach.nights, back = athlete.tuning.debt_nights; return out('line', 'h', [line('debt', 'Sleep debt', own.filter((n) => n.day >= from).map((n) => ({ x: n.day, y: r1(Math.max(0, own.filter((m) => m.day <= n.day && m.day > addDays(n.day, -back)).reduce((sum, m) => sum + Math.max(-60, need - m.minutes) * 0.5 ** (daysBetween(m.day, n.day) / 7), 0)) / 60) })))]); }
		case 'readiness': {
			// Only days that had something to go on: a check-in, a night or a pulse.
			const said = new Map(coach.facts.checkIns.map((c) => [c.day, c])), known = new Set([...said.keys(), ...coach.nights.map((n) => n.day)]), start = from > addDays(today, -89) ? from : addDays(today, -89);
			const points = Array.from({ length: daysBetween(start, today) + 1 }, (_, i) => addDays(start, i)).filter((d) => known.has(d)).map((d) => ({ x: d, y: d === today ? coach.readiness.score : coach.readinessOn(d).score }));
			return out('line', 'points', [line('score', 'Readiness', points)], { ranges: [{ x: null, low: athlete.tuning.ease_below, high: athlete.tuning.push_from, label: 'Train as planned' }] });
		}
		case 'monotony': return out('line', '×', [line('monotony', 'Monotony', loadSeries(logs, today, daysBetween(from, today) + 1, coach.others).flatMap((p) => p.monotony == null ? [] : [{ x: p.date, y: p.monotony }]))], { ranges: [{ x: null, low: 0, high: 2, label: 'Varied enough' }] });
		case 'intensity': {
			// Each set against the best of the eight weeks before it, so old sets are not judged by today's strength.
			const rows = coach.strong.filter((h) => !h.at(-1)!.timed && !h.at(-1)!.assisted).flatMap((h) => { const curve = coach.curveOf(h), points = maxPoints(h, curve); return h.filter((s) => s.date >= starts[0]).flatMap((s) => { const max = Math.max(0, ...points.filter((p) => p.date <= s.date && p.date > addDays(s.date, -56)).map((p) => p.value)); return max ? s.sets.filter((set) => set.kind !== 'warmup' && set.kg > 0).map((set) => ({ week: weekStartOf(s.date, weekStart), share: maxFrom(set.kg, 1, null, curve) / max })) : []; }); });
			return out('stacked', 'sets', (['Under 60%', '60–70%', '70–80%', '80–90%', '90% and up'] as const).map((label, k) => line(label, label, starts.map((x) => ({ x, y: rows.filter((r) => r.week === x && Math.min(4, Math.max(0, Math.floor(r.share * 10 + 1e-6) - 5)) === k).length })))));
		}
		case 'adherence': {
			const items = coach.agenda.range(starts[0], today).flatMap((d) => d.items).filter((i) => i.planned), of = (week: string, states: string[]) => items.filter((i) => weekStartOf(i.date, weekStart) === week && states.includes(i.state)).length;
			return out('stacked', 'sessions', ([['Done', ['done', 'active']], ['Caught up', ['moved']], ['Excused', ['excused']], ['Missed', ['missed', 'skipped']]] as [string, string[]][]).map(([label, states]) => line(label, label, starts.map((x) => ({ x, y: of(x, states) })))));
		}
		case 'times': {
			const own = logs.filter((log) => isFinished(log) && log.workout_date >= from).flatMap((log) => { const at = coach.startOf(log); return at == null ? [] : [{ day: new Date(`${log.workout_date}T12:00:00`).getDay(), hour: Math.floor(at / 60) }]; }), week = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
			return out('heatmap', 'sessions', Array.from({ length: 7 }, (_, i) => (i + weekStart) % 7).map((d) => line(week[d].toLowerCase(), week[d], Array.from({ length: 24 }, (_, hour) => ({ x: `${String(hour).padStart(2, '0')}:00`, y: own.filter((o) => o.day === d && o.hour === hour).length })))), { x: 'category' });
		}
		case 'records': { const by = new Map<string, number>(); for (const h of coach.histories) for (const s of h) if (s.date >= from && s.sets.some((set) => set.prs.some((p) => p !== 'reps'))) by.set(s.date.slice(0, 7), (by.get(s.date.slice(0, 7)) ?? 0) + 1); return out('bar', 'bests', [line('records', 'New bests', [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([month, y]) => ({ x: `${month}-01`, y })))]); }
		case 'dose': {
			const counted = muscleSets(logs, addDays(today, -89), today, coach.savedRef), muscle = options.muscle ?? [...counted].sort((a, b) => b[1] - a[1])[0]?.[0]; if (!muscle) return null;
			const found = coach.responseOf(muscle), span = spanFor(muscle, athlete, coach.level);
			return out('bar', '% a month', [line('gain', 'Strength gained', [...found.months].sort((a, b) => a.sets - b.sets).map((m) => ({ x: `${r1(m.sets)} sets`, y: Math.round(m.gain * 1000) / 10 })))], { x: 'category', title: `Weekly sets and progress: ${muscleName(muscle)}`, ranges: [{ x: null, low: 0, high: 0, label: found.best ? `Best so far: ${r1(found.best.low)} to ${r1(found.best.high)} sets a week` : `Research suggests ${span.low} to ${span.high}` }] });
		}
		case 'phone': { const own = days.filter((d) => d.day >= from && d.phone).sort((a, b) => a.day.localeCompare(b.day)); return out('bar', 'min', [line('screen', 'Screen time', own.flatMap((d) => d.phone!.screen == null ? [] : [{ x: d.day, y: d.phone!.screen }])), line('late', 'In the two hours before bed', own.flatMap((d) => d.phone!.late == null ? [] : [{ x: d.day, y: d.phone!.late }]))]); }
		case 'rest': {
			// Median rest of each session, and the share of strength lost from the first set to the last.
			const by = new Map<string, number[]>(); for (const h of options.lift ? [coach.sessionsOf(options.lift)] : coach.histories) for (const s of h) if (s.date >= from) for (const n of restsOf(s)) if (n != null) by.set(s.date, [...(by.get(s.date) ?? []), n]);
			const { enough } = coach.dropOff; return out('line', 's', [line('rest', 'Rest between sets', [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([x, list]) => ({ x, y: Math.round(median(list)) })))], { ranges: enough ? [{ x: null, low: enough, high: enough + 60, label: 'Enough for you' }] : [{ x: null, low: 90, high: 180, label: 'Usually enough' }] });
		}
		case 'feeling': {
			const said = coach.facts.checkIns.filter((c) => c.day >= from && c.day <= today).sort((a, b) => a.day.localeCompare(b.day)), of = (key: string, label: string, get: (c: (typeof said)[number]) => number | null | undefined) => line(key, label, said.flatMap((c) => { const y = get(c); return y == null ? [] : [{ x: c.day, y }]; }));
			return out('line', '1 to 5', [of('energy', 'Energy', (c) => c.energy), of('stress', 'Stress', (c) => c.stress), of('soreness', 'Soreness', (c) => c.soreness), of('mood', 'Mood', (c) => c.marks?.mood), of('motivation', 'Motivation', (c) => c.marks?.motivation)].filter((l) => l.points.length));
		}
		case 'sessions': { const own = logs.filter((log) => isFinished(log) && log.workout_date >= from).sort((a, b) => a.workout_date.localeCompare(b.workout_date)); return out('line', '1 to 10', [line('effort', 'How hard', own.flatMap((l) => l.effort == null ? [] : [{ x: l.workout_date, y: l.effort }])), line('enjoyment', 'How enjoyable', own.flatMap((l) => l.enjoyment == null ? [] : [{ x: l.workout_date, y: l.enjoyment }]), null, '1 to 5')]); }
		case 'mark': {
			const said = coach.facts.checkIns.filter((c) => c.day >= from).sort((a, b) => a.day.localeCompare(b.day)), count = (key: MarkKey) => said.filter((c) => c.marks?.[key] != null).length, key = options.mark && isMark(options.mark) ? options.mark : (Object.keys(MARKS) as MarkKey[]).sort((a, b) => count(b) - count(a))[0];
			return count(key) ? out('bar', MARKS[key].unit, [line(key, MARKS[key].label, said.flatMap((c) => c.marks?.[key] == null ? [] : [{ x: c.day, y: c.marks[key]! }]))], { title: MARKS[key].label }) : null;
		}
		case 'body': { const own = coach.facts.measures ?? []; return own.length ? out('line', 'cm', own.map((m) => line(m.site, SITES[m.site].label, m.points.filter((p) => p.date >= from).map((p) => ({ x: p.date, y: p.value })), null, m.site === 'fat' ? '%' : undefined))) : null; }
		case 'plan': {
			if (!block) return null;
			const all = coach.preview(block.starts_on, block.weeks.length * 7), of = (n: number) => all.filter((d) => d.week.n === n), x = (n: number) => addDays(block.starts_on, (n - 1) * 7);
			return out('bar', 'sets', [line('sets', 'Sets', block.weeks.map((w) => ({ x: x(w.n), y: of(w.n).reduce((sum, d) => sum + d.day.lifts.reduce((n, l) => n + l.sets, 0), 0) }))), line('intensity', 'Heaviest work, % of max', block.weeks.flatMap((w) => { const top = Math.max(0, ...of(w.n).flatMap((d) => d.targets.map((t) => t.share ?? 0))); return top ? [{ x: x(w.n), y: Math.round(top * 100) }] : []; }), null, '%')],
				{ title: block.name, marks: [...block.weeks.filter((w, i) => w.phase !== block.weeks[i - 1]?.phase).map((w) => ({ x: x(w.n), label: PHASES[w.phase] })), ...(weekAt(block, today) ? [{ x: today, label: 'Today' }] : [])] });
		}
	}
}
