/**
 * Reads a routine the way a good coach would: against a goal, a level, the time and kit
 * available and the joints to look after. Every finding says what, why and how to fix it,
 * and most carry a ready-made change. Fixed rules only, so the same routine always gets the same answer.
 */
import { setLoadFrom, wholeLoad } from './estimate';
import { JOINTS, MUSCLES, REGIONS, SPORTS, EQUIPMENT, isLower } from '$lib/catalog/vocab';
import { easyStart, learnable, likeness, resolve, search, swaps } from '$lib/catalog/engine';
import { muscleName, type Variation } from '$lib/training/library';
import { GOALS, PARTS, RULES, spanFor, type Athlete, type Level, type Part, type Span } from './athlete';
import { isCompound, isMain, minutesOf, newLift, perWeek, shareOf, variant, type Day, type Lift, type Routine } from './routine';
import { loadFor, rirAt, snap } from './strength';

export type Change =
	| { op: 'sets' | 'rest' | 'increment'; day: string; lift: string; to: number }
	| { op: 'reps'; day: string; lift: string; to: number; max: number | null }
	| { op: 'load'; day: string; lift: string; to: number }
	| { op: 'add'; day: string; new: Lift; at?: number }
	| { op: 'swap'; day: string; lift: string; new: Lift }
	| { op: 'remove'; day: string; lift: string }
	| { op: 'move'; day: string; lift: string; to: number }
	| { op: 'link'; day: string; lift: string; to: number }
	| { op: 'schedule'; slots: (string | null)[] };
export type Finding = {
	id: string; part: Part; level: 'fix' | 'improve' | 'note'; title: string; why: string; fix: string | null;
	day: string | null; lift: string | null; muscle: number | null; changes: Change[];
	/** Points the total score loses to this. */
	cost: number;
};
export type MuscleRow = { muscle: number; sets: number; direct: number; days: number; most: number; span: Span; state: 'none' | 'low' | 'good' | 'high' | 'too_high' };
export type Analysis = {
	score: number; grade: 'excellent' | 'good' | 'fair' | 'needs_work'; parts: Record<Part, number>; findings: Finding[]; strengths: string[]; muscles: MuscleRow[];
	regions: { code: string; name: string; muscle: number; sets: number }[]; patterns: { pattern: string; sets: number }[];
	days: { id: string; name: string; minutes: number; sets: number; fatigue: number; times: number }[]; joints: { joint: string; stress: number; limit: number }[];
	reps: { heavy: number; middle: number; high: number }; weekly: { sessions: number; sets: number; minutes: number };
};
export type Setting = {
	athlete: Athlete; level: Level;
	/** What the gym has. Empty means everything. */
	gym?: string[];
	/** Best current max per lift id, in kg. */
	maxes?: Map<string, number>;
	/** Body weight inside a lift, by its id. */
	bases?: Map<string, number>;
	/** Writes a load in the reader's unit. */
	load?: (kg: number) => string;
};
const inKg = (kg: number) => `${Math.round(kg * 100) / 100} kg`;

const SESSION_FATIGUE: Record<Level, number> = { beginner: 13, intermediate: 18, advanced: 22, elite: 26 };
const JOINT_LIMIT: Record<Level, number> = { beginner: 22, intermediate: 30, advanced: 36, elite: 42 };
const one = (n: number) => Math.round(n * 10) / 10;
const list = (words: string[]) => words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
const sets = (n: number) => `${one(n)} ${one(n) === 1 ? 'set' : 'sets'}`;

/** Parts of a muscle that its usual lifts leave short, with a lift that covers them. */
const GAPS: { region: string; of: string[]; ratio: number; from: number; name: string; why: string; pick: string[] }[] = [
	{ region: 'ucp', of: ['mcp', 'lcp'], ratio: 0.3, from: 6, name: 'upper chest', why: 'Flat and decline pressing trains it least.', pick: ['incline-bench-press|equipment=dumbbell', 'incline-bench-press'] },
	{ region: 'tlg', of: ['tlt'], ratio: 0.5, from: 6, name: 'long head of the triceps', why: 'Presses and pushdowns leave it slack. It grows best with the arm overhead.', pick: ['overhead-triceps-extension'] },
	{ region: 'hms', of: ['hml'], ratio: 0.3, from: 4, name: 'hamstrings at the knee', why: 'Hinges train the hip end. Only a curl bends the knee against load.', pick: ['seated-leg-curl', 'lying-leg-curl', 'sliding-leg-curl', 'nordic-curl'] },
	{ region: 'hml', of: ['hms'], ratio: 0.9, from: 4, name: 'hamstrings at the hip', why: 'Curls alone skip the stretch at the hip that a hinge gives.', pick: ['romanian-deadlift', 'romanian-deadlift|equipment=dumbbell'] },
	{ region: 'rfe', of: ['vas'], ratio: 0.25, from: 8, name: 'front of the thigh (rectus femoris)', why: 'It crosses the hip, so squats barely load it.', pick: ['leg-extension', 'reverse-nordic-curl'] }
];

export function analyze(routine: Routine, setting: Setting): Analysis | null {
	const { athlete, level, maxes, bases } = setting;
	const rules = RULES[athlete.goal], load = setting.load ?? inKg;
	const times = perWeek(routine);
	const active = routine.days.filter((d) => times.has(d.id) && d.lifts.length);
	if (!active.length) return null;
	const gym = setting.gym?.length ? new Set(setting.gym) : null;
	const findings: Finding[] = [], strengths: string[] = [];
	const add = (part: Part, cost: number, id: string, title: string, why: string, more: Partial<Finding> = {}) => findings.push({
		id: `${part}.${id}`, part, level: cost >= 12 ? 'fix' : cost >= 4 ? 'improve' : 'note', title, why, fix: null, day: null, lift: null, muscle: null, changes: [], cost, ...more
	});
	const beginner = level === 'beginner';

	/* ---- measure ---- */
	const muscle = new Map<number, { sets: number; direct: number; days: number; most: number }>();
	const region = new Map<string, number>(), pattern = new Map<string, number>(), joint = new Map<string, number>();
	const zones = { heavy: 0, middle: 0, high: 0 };
	let mainHeavy = 0, mainSets = 0, allSets = 0;
	const dayMuscle = new Map<string, Map<number, number>>();
	const days = active.map((day) => {
		const n = times.get(day.id)!;
		const own = new Map<number, number>(), real = new Map<number, number>();
		let count = 0, fatigue = 0;
		for (const lift of day.lifts) {
			const v = variant(lift);
			const strength = !v || v.record.k === 'strength' || v.record.k === 'power' || v.record.k === 'skill';
			fatigue += lift.sets * (v?.traits.fatigue ?? 4) / 10;
			if (!strength) continue;
			count += lift.sets; allSets += lift.sets * n;
			// Carries and holds train muscle too, but a long easy effort is not a hard set.
			const worth = lift.timed && lift.seconds > 90 ? 0.5 : 1;
			for (const [id, share] of shareOf(lift)) {
				const m = muscle.get(id) ?? { sets: 0, direct: 0, days: 0, most: 0 };
				m.sets += lift.sets * share * n * worth; if (share >= 0.7) m.direct += lift.sets * n * worth;
				muscle.set(id, m); own.set(id, (own.get(id) ?? 0) + lift.sets * share * worth);
				if (share >= 0.5) real.set(id, (real.get(id) ?? 0) + lift.sets * worth);
			}
			if (!v) continue;
			for (const [code, score] of Object.entries(v.regions)) region.set(code, (region.get(code) ?? 0) + lift.sets * score / 10 * n);
			pattern.set(v.record.p, (pattern.get(v.record.p) ?? 0) + lift.sets * n);
			for (const [code, score] of Object.entries(v.stress)) joint.set(code, (joint.get(code) ?? 0) + lift.sets * score / 10 * n);
			if (!lift.timed && lift.reps) {
				zones[lift.reps <= 6 ? 'heavy' : lift.reps <= 12 ? 'middle' : 'high'] += lift.sets * n;
				if (isMain(lift)) { mainSets += lift.sets * n; if (lift.reps <= 6) mainHeavy += lift.sets * n; }
			}
		}
		for (const [id, amount] of own) { const m = muscle.get(id)!; if ((real.get(id) ?? 0) >= 2) m.days += n; m.most = Math.max(m.most, amount); }
		dayMuscle.set(day.id, own);
		return { id: day.id, name: day.name, minutes: minutesOf(day), sets: count, fatigue: one(fatigue), times: one(n), day };
	});
	const sessions = [...times.values()].reduce((sum, n) => sum + n, 0);
	const near = nearDays(routine);
	const allIds = new Set(active.flatMap((d) => d.lifts.map((l) => variant(l)?.id)).filter(Boolean));
	const fits = (v: Variation) => (!gym || ((v.equipment === 'bodyweight' || gym.has(v.equipment)) && v.needs.every((need) => need === 'wall' || gym.has(need))))
		&& !athlete.protect.some((code) => (v.stress[code] ?? 0) >= 4) && (!beginner || learnable(v));

	/** The day with the most room for a muscle: not trained the day before or after, not already long. */
	const roomFor = (id: number, minutes = 8) => [...days].sort((a, b) => cost(a) - cost(b))[0];
	function cost(d: (typeof days)[number], id = current) {
		const own = dayMuscle.get(d.id)!.get(id) ?? 0;
		const beside = near.get(d.id)?.some((other) => (dayMuscle.get(other)?.get(id) ?? 0) >= 4) ? 6 : 0;
		const area = d.day.lifts.some((l) => { const v = variant(l); return v && [...v.muscles].some(([m, s]) => s >= 6 && MUSCLES[m].area === MUSCLES[id]?.area); }) ? -2 : 0;
		return d.minutes / 10 + own * 1.2 + beside + area + (athlete.minutes && d.minutes + 8 > athlete.minutes ? 5 : 0);
	}
	let current = 0;
	const pickFor = (id: number, prefer: string[] = []): Variation | null => {
		for (const key of prefer) { const v = resolve(key); if (v && !allIds.has(v.id) && fits(v)) return v; }
		return search({ muscle: id, kit: gym, beginner }).slice(0, 30).find((v) => !allIds.has(v.id) && fits(v) && (!beginner || easyStart(v)) && (v.muscles.get(id) ?? 0) >= 7 && (v.record.k === 'strength') && (!v.timed || [25, 27].includes(id))) ?? null;
	};
	/** More sets on a lift that has room, or a new lift on the best day. */
	const more = (id: number, need: number, prefer: string[] = [], region?: string): { changes: Change[]; fix: string } | null => {
		current = id;
		const strongEnough = (l: Lift) => region ? (variant(l)?.regions[region] ?? 0) >= 7 : (shareOf(l).get(id) ?? 0) >= 0.7;
		const spare = days.flatMap((d) => d.day.lifts.filter((l) => strongEnough(l) && l.sets < 5 && (dayMuscle.get(d.id)!.get(id) ?? 0) < 8).map((l) => ({ d, l })))
			.sort((a, b) => a.l.sets - b.l.sets || cost(a.d) - cost(b.d));
		const freq = muscle.get(id)?.days ?? 0;
		if (spare.length && (need <= 3 * spare[0].d.times || freq >= rules.frequency)) {
			const { d, l } = spare[0];
			const to = Math.min(5, l.sets + Math.max(1, Math.ceil(need / d.times)));
			return { changes: [{ op: 'sets', day: d.id, lift: l.id, to }], fix: `Do ${to} sets of ${l.name} on ${d.name} instead of ${l.sets}.` };
		}
		const v = pickFor(id, prefer);
		if (!v) return null;
		const d = roomFor(id);
		const amount = Math.max(2, Math.min(4, Math.ceil(need / d.times / ((v.muscles.get(id) ?? 10) / 10))));
		const lift = newLift(v, { sets: amount, reps: v.timed ? 0 : isCompound(v) ? rules.main[1] >= 8 ? 8 : 6 : 10, repsMax: v.timed ? null : isCompound(v) ? rules.main[1] >= 8 ? 10 : 8 : 15, rest: isCompound(v) ? rules.restMain - 30 : rules.restSide });
		return { changes: [{ op: 'add', day: d.id, new: lift }], fix: `Add ${amount} × ${lift.timed ? `${lift.seconds} s` : `${lift.reps}–${lift.repsMax}`} ${lift.name} on ${d.name}.` };
	};

	/* ---- weekly volume and balance ---- */
	const rows: MuscleRow[] = Object.keys(MUSCLES).map(Number).map((id) => {
		const m = muscle.get(id) ?? { sets: 0, direct: 0, days: 0, most: 0 };
		const span = spanFor(id, athlete, level);
		const state = m.sets > span.max ? 'too_high' : m.sets > span.high ? 'high' : m.sets >= span.low - 0.25 ? 'good' : m.sets < 1 && span.low > 0 ? 'none' : m.sets < span.low - 0.25 ? 'low' : 'good';
		return { muscle: id, sets: one(m.sets), direct: one(m.direct), days: one(m.days), most: one(m.most), span, state };
	});
	const covered: string[] = [];
	for (const row of rows) {
		const { span, muscle: id } = row, name = muscleName(id), weight = span.key ? 1 : 0.4;
		if (row.state === 'good' && span.key) covered.push(name.toLowerCase());
		if (row.state === 'none' || row.state === 'low') {
			const gap = (span.low - row.sets) / span.low;
			const points = (row.sets < span.min ? 8 + gap * 10 : 3 + gap * 8) * weight * (athlete.focus.includes(id) ? 1.6 : 1);
			const plan = more(id, span.low - row.sets);
			add('volume', points, `low.${id}`, row.state === 'none' ? `Nothing trains your ${name.toLowerCase()}` : `Not enough ${name.toLowerCase()}`,
				`${sets(row.sets)} a week. To ${goalVerb(athlete)}, aim for ${span.low} to ${span.high}.`, { muscle: id, fix: plan?.fix ?? null, changes: plan?.changes ?? [] });
		} else if (row.state === 'too_high' || row.state === 'high') {
			const least = days.flatMap((d) => d.day.lifts.filter((l) => (shareOf(l).get(id) ?? 0) >= 0.7 && l.sets > 2).map((l) => ({ d, l }))).sort((a, b) => b.l.sets - a.l.sets || Number(isMain(a.l)) - Number(isMain(b.l)))[0];
			add('volume', (row.state === 'too_high' ? 8 : 2) * weight, `high.${id}`, row.state === 'too_high' ? `More ${name.toLowerCase()} than you can recover from` : `A lot of ${name.toLowerCase()}`,
				`${sets(row.sets)} a week, past the useful range of ${span.low} to ${span.high}. ${row.state === 'too_high' ? 'The extra sets cost recovery and add little.' : 'It works while you recover well. Add nothing more here.'}`,
				{ muscle: id, ...(least && row.state === 'too_high' ? { fix: `Drop a set of ${least.l.name} on ${least.d.name}.`, changes: [{ op: 'sets', day: least.d.id, lift: least.l.id, to: least.l.sets - 1 }] } : {}) });
		}
		if (row.most > 11 && span.key) add('volume', 5, `session.${id}`, `Too much ${name.toLowerCase()} in one session`, `${sets(row.most)} in a single workout. Past about 10 the last ones add little. Spread them over another day.`, { muscle: id });
	}
	if (covered.length >= 5) strengths.push(`Weekly volume fits your goal for ${list(covered.slice(0, 6))}.`);

	const push = (pattern.get('hpush') ?? 0) + (pattern.get('vpush') ?? 0), pull = (pattern.get('hpull') ?? 0) + (pattern.get('vpull') ?? 0);
	if (push >= 4 && pull < push * 0.75) {
		const v = pickFor(9, ['chest-supported-row|equipment=dumbbell', 'seated-cable-row', 'one-arm-dumbbell-row']);
		current = 9; const d = roomFor(9), need = Math.max(2, Math.min(4, Math.ceil((push * 0.9 - pull) / d.times)));
		add('balance', 12 * Math.min(1, 1 - pull / push) + 4, 'pull', 'More pushing than pulling', `${sets(push)} of presses against ${sets(pull)} of rows and pulldowns a week. Shoulders last longer with at least as much pulling.`,
			v ? { fix: `Add ${need} sets of ${v.name} on ${d.name}.`, changes: [{ op: 'add', day: d.id, new: newLift(v, { sets: need, reps: 8, repsMax: 12 }) }] } : {});
	} else if (push >= 4 && pull <= push * 1.6) strengths.push('Pushing and pulling are balanced.');
	const knee = muscle.get(10)?.sets ?? 0, hip = muscle.get(11)?.sets ?? 0;
	if (knee >= 6 && hip < knee * 0.45) { const plan = more(11, Math.ceil(knee * 0.6 - hip), ['romanian-deadlift', 'seated-leg-curl']); add('balance', 8, 'hamstrings', 'Hamstrings lag behind quads', `${sets(hip)} against ${sets(knee)} a week. A wider gap goes with more hamstring strains.`, { muscle: 11, ...plan }); }
	const front = muscle.get(2)?.sets ?? 0, rear = muscle.get(17)?.sets ?? 0;
	if (front >= 6 && rear < front * 0.4) { const plan = more(17, Math.ceil(front * 0.5 - rear), ['rear-delt-fly', 'face-pull', 'reverse-pec-deck']); add('balance', 6, 'rear', 'Rear delts get little next to front delts', `${sets(rear)} against ${sets(front)} a week. Presses already work the front of the shoulder.`, { muscle: 17, ...plan }); }
	for (const gap of athlete.goal === 'muscle' || athlete.goal === 'strength' ? GAPS : GAPS.filter((g) => g.region === 'hms' || g.region === 'hml')) {
		const have = region.get(gap.region) ?? 0, rest = Math.max(...gap.of.map((code) => region.get(code) ?? 0));
		if (rest < gap.from * rules.volume || have >= rest * gap.ratio) continue;
		const plan = more(REGIONS[gap.region][1], Math.max(2, rest * gap.ratio - have), gap.pick, gap.region);
		add('balance', gap.region === 'rfe' ? 3 : 5, `region.${gap.region}`, `Little for the ${gap.name}`, `${sets(have)} a week. ${gap.why}`, { muscle: REGIONS[gap.region][1], ...plan });
	}
	const BASICS: [string, string[], string, string[]][] = [
		['knee', ['squat', 'lunge'], 'squat or lunge', ['back-squat', 'leg-press', 'goblet-squat', 'bulgarian-split-squat']], ['hinge', ['hinge', 'olympic'], 'hip hinge', ['romanian-deadlift', 'romanian-deadlift|equipment=dumbbell', 'glute-bridge']],
		['push', ['hpush', 'vpush'], 'press', ['bench-press', 'bench-press|equipment=dumbbell', 'push-up']], ['pull', ['hpull', 'vpull'], 'row or pulldown', ['seated-cable-row', 'one-arm-dumbbell-row', 'inverted-row']]
	];
	for (const [id, codes, name, pick] of BASICS) if (!codes.some((code) => pattern.get(code))) {
		const v = pick.map((key) => resolve(key)).find((x) => x && fits(x)); current = { knee: 10, hinge: 11, push: 4, pull: 12 }[id]!; const d = roomFor(current);
		add('balance', 14, `basic.${id}`, `No ${name}`, 'It is one of the four movements that cover most of the body.', v ? { fix: `Add 3 sets of ${v.name} on ${d.name}.`, changes: [{ op: 'add', day: d.id, at: 0, new: newLift(v, { sets: 3, reps: 8, repsMax: 10 }) }] } : {});
	}
	const oneSided = active.some((d) => d.lifts.some((l) => { const v = variant(l); return v && (v.record.p === 'lunge' || (isLower(v.record.p) && v.choice.sides === 'one')); }));
	if (['sport', 'endurance', 'power'].includes(athlete.goal) && !oneSided) {
		const v = ['bulgarian-split-squat|equipment=dumbbell', 'step-up', 'lunge'].map((key) => resolve(key)).find((x) => x && fits(x)); current = 10; const d = roomFor(10);
		add('balance', 6, 'one-leg', 'No single-leg work', 'Running, jumping and changing direction happen on one leg at a time.', v ? { fix: `Add 3 sets of ${v.name} on ${d.name}.`, changes: [{ op: 'add', day: d.id, new: newLift(v, { sets: 3, reps: 8, repsMax: 10 }) }] } : {});
	}

	/* ---- frequency ---- */
	for (const row of rows) if (row.span.key && row.sets >= row.span.low * 0.6 && row.days < rules.frequency - 0.35) {
		const name = muscleName(row.muscle).toLowerCase(), crowded = row.sets > 8;
		const from = days.find((d) => (dayMuscle.get(d.id)!.get(row.muscle) ?? 0) >= 4);
		const donor = from?.day.lifts.filter((l) => (shareOf(l).get(row.muscle) ?? 0) >= 0.7 && !isMain(l)).at(-1);
		current = row.muscle;
		const to = donor && days.filter((d) => d.id !== from!.id && !near.get(from!.id)?.includes(d.id)).sort((a, b) => cost(a) - cost(b))[0];
		add('frequency', (crowded ? 9 : 4) * Math.min(1.2, rules.frequency - row.days), `muscle.${row.muscle}`, row.days < 0.5 ? `${muscleName(row.muscle)}: no direct work` : `${muscleName(row.muscle)} trained ${row.days < 1.5 ? 'once' : `${row.days} times`} a week`,
			row.days < 0.5 ? 'It only helps on other lifts, which rarely takes it close to its limit.' : `${rules.frequency >= 2 ? 'Two or more sessions' : 'More than one session'} let you do the same work fresher, with better sets.`,
			{ muscle: row.muscle, ...(donor && to ? { fix: `Move ${donor.name} from ${from!.name} to ${to.name}.`, changes: [{ op: 'remove', day: from!.id, lift: donor.id }, { op: 'add', day: to.id, new: donor }] } : { fix: `Train ${name} on another day too.` }) });
	}
	if (athlete.days_per_week && Math.abs(sessions - athlete.days_per_week) >= 0.9)
		add('frequency', 6 * Math.min(2, Math.abs(sessions - athlete.days_per_week)), 'days', `Planned for ${one(sessions)} days, you have ${athlete.days_per_week}`, sessions > athlete.days_per_week ? 'Workouts that rarely happen leave holes in the week. Merge two, or use a rotating plan.' : 'Another day would spread the same work out.', { fix: sessions > athlete.days_per_week ? 'Turn it into a cycle, so a missed day is only delayed.' : null });

	/* ---- loads and reps ---- */
	if (mainSets >= 3) {
		const share = mainHeavy / mainSets, [least, most] = rules.heavy;
		const candidates = days.flatMap((d) => d.day.lifts.filter(isMain).map((l) => ({ d, l })));
		if (share < least) {
			const c = candidates.filter(({ l }) => l.reps > 6).sort((a, b) => variant(b.l)!.traits.fatigue - variant(a.l)!.traits.fatigue)[0], low = Math.min(5, rules.main[1]);
			if (c) add('intensity', 16 * (1 - share / least) + 4, 'light', 'Too little heavy work for strength', `${Math.round(share * 100)}% of your main sets use 6 reps or fewer. Strength is a skill you practise with heavy loads.`, { day: c.d.id, lift: c.l.id, fix: `Do ${c.l.name} for sets of ${low}, with 3 minutes of rest.`, changes: [{ op: 'reps', day: c.d.id, lift: c.l.id, to: low, max: null }, { op: 'rest', day: c.d.id, lift: c.l.id, to: Math.max(c.l.rest, rules.restMain) }] });
		} else if (share > most) {
			const c = candidates.filter(({ l }) => l.reps <= 6).sort((a, b) => variant(a.l)!.traits.fatigue - variant(b.l)!.traits.fatigue)[0];
			if (c) add('intensity', 8, 'heavy', 'Almost everything is heavy', `${Math.round(share * 100)}% of your main sets use 6 reps or fewer. Lighter sets add muscle for less joint stress.`, { day: c.d.id, lift: c.l.id, fix: `Do ${c.l.name} for 8 to 10 reps.`, changes: [{ op: 'reps', day: c.d.id, lift: c.l.id, to: 8, max: 10 }] });
		} else if (least > 0) strengths.push('Enough heavy practice for your goal.');
	}
	for (const d of days) for (const l of d.day.lifts) {
		const v = variant(l);
		if (l.timed || !v || !['strength', 'power'].includes(v.record.k)) continue;
		if (!isCompound(v) && v.record.k === 'strength' && l.reps <= 5) add('intensity', 4, `iso.${d.id}.${l.id}`, `${l.name} is very heavy for a small lift`, 'Small joints take the strain and the muscle gains nothing extra.', { day: d.id, lift: l.id, fix: 'Do 10 to 15 reps.', changes: [{ op: 'reps', day: d.id, lift: l.id, to: 10, max: 15 }] });
		if (v.record.k === 'power' && l.reps > 6) add('intensity', 5, `power.${d.id}.${l.id}`, `Too many reps for ${l.name}`, 'Explosive lifts only train speed while you are fresh. Tired reps teach slow ones.', { day: d.id, lift: l.id, fix: 'Do 3 to 5 reps and rest longer.', changes: [{ op: 'reps', day: d.id, lift: l.id, to: 3, max: 5 }] });
		else if (isMain(l) && l.reps > 15) add('intensity', 4, `long.${d.id}.${l.id}`, `Long sets of ${l.name}`, 'Breath and back give out before the muscles do. The same work is easier to recover from in shorter sets.', { day: d.id, lift: l.id, fix: 'Do 8 to 12 reps with more weight.', changes: [{ op: 'reps', day: d.id, lift: l.id, to: 8, max: 12 }] });
		const max = maxes?.get(l.id) ?? 0, base = bases?.get(l.id) ?? 0, helped = v.counts === 'assist', whole = wholeLoad(l.kg ?? 0, base, helped), fit = (rir: number, reps: number) => snap(setLoadFrom(loadFor(max, reps, rir), base, helped), v.jump || 2.5, !helped), spare = l.kg || base ? rirAt(max, whole, l.repsMax ?? l.reps) : null;
		if (spare != null && spare > rules.rir[1] + 2 && l.reps <= 12) {
			const to = fit(rules.rir[1], l.repsMax ?? l.reps);
			if (helped ? to < l.kg! : to > (l.kg ?? 0)) add('intensity', 4, `easy.${d.id}.${l.id}`, `${l.name} is lighter than it needs to be`, `Your recent best suggests about ${Math.round(spare)} reps left over at the planned load. Sets that far from failure build little.`, { day: d.id, lift: l.id, fix: helped ? `Take ${load(to)} of help instead of ${load(l.kg!)}.` : l.kg ? `Raise it from ${load(l.kg)} to ${load(to)}.` : `Add ${load(to)}.`, changes: [{ op: 'load', day: d.id, lift: l.id, to }] });
		} else if (spare != null && spare < -1 && rirAt(max, whole, l.reps)! < -0.5 && (l.kg || helped)) {
			const to = fit(Math.max(1, rules.rir[0]), l.reps);
			add('intensity', 5, `hard.${d.id}.${l.id}`, `${l.name} is planned past your current best`, `${l.reps} reps ${helped ? 'with' : 'at'} ${load(l.kg!)}${helped ? ' of help' : ''} would be a record.`, { day: d.id, lift: l.id, fix: `Start from ${load(to)}.`, changes: [{ op: 'load', day: d.id, lift: l.id, to }] });
		}
	}

	/* ---- recovery ---- */
	const clashes = clashList(routine, dayMuscle);
	if (clashes.length) {
		const slots = bestOrder(routine, dayMuscle);
		const names = [...new Set(clashes.map((c) => muscleName(c.muscle).toLowerCase()))].slice(0, 3);
		add('recovery', Math.min(24, 7 * clashes.length ** 0.7), 'back-to-back', `${list(names).replace(/^./, (c) => c.toUpperCase())} trained hard on back-to-back days`, 'A muscle needs about two days after a hard session. The second one comes before it has recovered.',
			slots ? { fix: 'Reorder the week. The workouts and rest days stay the same.', changes: [{ op: 'schedule', slots }] } : { fix: 'Put a rest day or an unrelated workout between them.' });
	} else if (sessions >= 3) strengths.push('Every muscle gets time to recover between sessions.');
	if (routine.slots.every(Boolean)) add('recovery', 10, 'no-rest', 'No rest day', 'Progress happens between sessions. One easy day a week keeps performance up.', { fix: 'Leave one day free.' });
	const limit = SESSION_FATIGUE[level] * (athlete.goal === 'endurance' || athlete.goal === 'sport' ? 0.85 : 1);
	for (const d of days) if (d.fatigue > limit) {
		const last = [...d.day.lifts].reverse().find((l) => l.sets > 2 && !isMain(l)) ?? d.day.lifts.find((l) => l.sets > 3);
		add('recovery', Math.min(12, 4 + (d.fatigue - limit)), `session.${d.id}`, `${d.name} is very demanding`, `${d.sets} sets with this many big lifts leave the last ones tired and the next days heavy.`, { day: d.id, ...(last ? { fix: `Drop a set of ${last.name}.`, changes: [{ op: 'sets', day: d.id, lift: last.id, to: last.sets - 1 }] } : {}) });
	}
	const joints = [...joint].map(([code, stress]) => ({ joint: code, stress: one(stress), limit: JOINT_LIMIT[level] * (athlete.protect.includes(code) ? 0.4 : code === 'nck' || code === 'wri' || code === 'ank' ? 0.7 : 1) })).sort((a, b) => b.stress / b.limit - a.stress / a.limit);
	for (const { joint: code, stress, limit: cap } of joints) if (stress > cap && !athlete.protect.includes(code)) add('recovery', Math.min(10, 4 + (stress - cap) / 3), `joint.${code}`, `A lot of load on the ${JOINTS[code].toLowerCase()}`, 'Several lifts stress it in the same week. Aches tend to start this way.', gentler(code));

	/** Swap the hardest lift on a joint for one that trains the same and spares it. */
	function gentler(code: string): Partial<Finding> {
		for (const { d, l, v } of days.flatMap((d) => d.day.lifts.flatMap((l) => { const v = variant(l); return v ? [{ d, l, v }] : []; })).sort((a, b) => (b.v.stress[code] ?? 0) * b.l.sets - (a.v.stress[code] ?? 0) * a.l.sets)) {
			if ((v.stress[code] ?? 0) < 3) break;
			const to = swaps(v, 12, gym).find((s) => (s.to.stress[code] ?? 0) <= Math.min(3, (v.stress[code] ?? 0) - 2) && fits(s.to) && !allIds.has(s.to.id));
			if (to) return { day: d.id, lift: l.id, fix: `Swap ${l.name} for ${to.to.name} on ${d.name}. ${to.why}.`, changes: [{ op: 'swap', day: d.id, lift: l.id, new: like(l, to.to) }] };
		}
		return {};
	}

	/* ---- exercise choice ---- */
	for (const d of days) for (const [i, l] of d.day.lifts.entries()) {
		const v = variant(l);
		if (!v) { add('selection', 0, `unknown.${l.id}`, `${l.name} is not in the exercise library`, l.muscle_ids.length ? 'It counts by the muscles saved with it.' : 'It is left out of the volume counts. Pick the matching exercise to include it.', { day: d.id, lift: l.id }); continue; }
		const sore = athlete.protect.filter((code) => (v.stress[code] ?? 0) >= 4);
		if (sore.length) {
			const to = swaps(v, 12, gym).find((s) => fits(s.to) && !allIds.has(s.to.id));
			add('selection', 14, `protect.${d.id}.${l.id}`, `${l.name} is hard on your ${list(sore.map((code) => JOINTS[code].toLowerCase()))}`, 'You asked to look after it.', { day: d.id, lift: l.id, ...(to ? { fix: `Use ${to.to.name} instead. ${to.why}.`, changes: [{ op: 'swap', day: d.id, lift: l.id, new: like(l, to.to) }] } : { fix: 'Leave it out until it feels better.', changes: [{ op: 'remove', day: d.id, lift: l.id }] }) });
			continue;
		}
		if (gym && ((v.equipment !== 'bodyweight' && !gym.has(v.equipment)) || v.needs.some((need) => need !== 'wall' && !gym.has(need)))) {
			const to = swaps(v, 12, gym).find((s) => fits(s.to) && !d.day.lifts.some((other) => variant(other)?.key === s.to.key));
			add('selection', 10, `kit.${d.id}.${l.id}`, `Your gym has no ${(EQUIPMENT[v.equipment] && v.equipment !== 'bodyweight' && !gym.has(v.equipment) ? EQUIPMENT[v.equipment] : 'setup').toLowerCase()} for ${l.name}`, 'It is missing from your equipment list.', { day: d.id, lift: l.id, ...(to ? { fix: `Use ${to.to.name}. ${to.why}.`, changes: [{ op: 'swap', day: d.id, lift: l.id, new: like(l, to.to) }] } : {}) });
			continue;
		}
		if (beginner && v.traits.skill >= 7) {
			const to = swaps(v, 12, gym).find((s) => fits(s.to) && !allIds.has(s.to.id));
			add('selection', 7, `skill.${d.id}.${l.id}`, `${l.name} takes months to learn`, 'An easier lift lets you train the muscles hard from the first week.', { day: d.id, lift: l.id, ...(to ? { fix: `Start with ${to.to.name}.`, changes: [{ op: 'swap', day: d.id, lift: l.id, new: like(l, to.to) }] } : {}) });
		}
		const twin = d.day.lifts.slice(0, i).find((other) => { const o = variant(other); return o && o.record.p === v.record.p && o.record.k === 'strength' && likeness(o, v) >= 0.96 && !(isMain(other) !== isMain(l)); });
		if (twin) {
			const to = swaps(v, 20, gym).find((s) => likeness(s.to, variant(twin)!) < 0.93 && fits(s.to) && !allIds.has(s.to.id));
			add('selection', 5, `twin.${d.id}.${l.id}`, `${twin.name} and ${l.name} do the same job`, 'Two near-copies in one session tire the same fibres. A different angle covers more.', { day: d.id, lift: l.id, ...(to ? { fix: `Swap ${l.name} for ${to.to.name}.`, changes: [{ op: 'swap', day: d.id, lift: l.id, new: like(l, to.to) }] } : {}) });
		}
		// Heavy or technical lifts belong before the small ones that tire the same muscles.
		const spoiler = isMain(l) || v.record.k === 'power' ? d.day.lifts.slice(0, i).findIndex((other) => { const o = variant(other); return o && !isCompound(o) && o.record.k === 'strength' && other.sets >= 2 && [...v.muscles].some(([m, s]) => s >= 6 && (o.muscles.get(m) ?? 0) >= 8); }) : -1;
		if (spoiler >= 0 && !d.day.lifts[Math.max(0, i - 1)].linked) add('selection', 7, `order.${d.id}.${l.id}`, `${l.name} comes after ${d.day.lifts[spoiler].name}`, 'What you do first improves most, and tired small muscles hold the big lift back.', { day: d.id, lift: l.id, fix: `Do ${l.name} first.`, changes: [{ op: 'move', day: d.id, lift: l.id, to: spoiler }] });
	}
	if (athlete.goal === 'muscle') {
		const flat = rows.filter((row) => row.span.key && row.sets >= row.span.low).filter((row) => !active.some((d) => d.lifts.some((l) => { const v = variant(l); return v && (v.muscles.get(row.muscle) ?? 0) >= 7 && v.traits.stretch >= 7; })));
		for (const row of flat.slice(0, 3)) {
			const owner = days.flatMap((d) => d.day.lifts.map((l) => ({ d, l, v: variant(l) }))).filter(({ v }) => v && !isCompound(v) && (v.muscles.get(row.muscle) ?? 0) >= 8)[0];
			const to = owner && swaps(owner.v!, 20, gym).find((s) => s.to.traits.stretch >= 7 && fits(s.to) && !allIds.has(s.to.id) && (s.to.muscles.get(row.muscle) ?? 0) >= 7);
			add('selection', 3, `stretch.${row.muscle}`, `No ${muscleName(row.muscle).toLowerCase()} lift that is hard at long lengths`, 'Loading a muscle while it is stretched seems to build a little more.', { muscle: row.muscle, ...(to ? { day: owner.d.id, lift: owner.l.id, fix: `Swap ${owner.l.name} for ${to.to.name}.`, changes: [{ op: 'swap', day: owner.d.id, lift: owner.l.id, new: like(owner.l, to.to) }] } : {}) });
		}
	}
	if (athlete.goal === 'power' || athlete.goal === 'sport') {
		const fast = active.some((d) => d.lifts.some((l) => { const v = variant(l); return v && (v.record.k === 'power' || v.choice.style === 'explosive'); }));
		const v = ['box-jump', 'kettlebell-swing', 'medicine-ball-slam', 'broad-jump', 'squat-jump'].map((key) => resolve(key)).find((x) => x && fits(x)); current = 10; const d = roomFor(10);
		if (!fast) add('selection', athlete.goal === 'power' ? 22 : 9, 'fast', 'Nothing explosive', 'Power needs fast, fresh reps: jumps, throws or Olympic lifts.', v ? { fix: `Start ${d.name} with 4 × 3 ${v.name}.`, changes: [{ op: 'add', day: d.id, at: 0, new: newLift(v, { sets: 4, reps: 3, repsMax: null, rest: 120 }) }] } : {});
	}
	if (athlete.sport && ['strength', 'power', 'sport'].includes(athlete.goal) && ['pl', 'wl', 'sm', 'ks', 'ca'].includes(athlete.sport)) {
		const want = athlete.sport === 'pl' ? ['back-squat', 'bench-press', 'deadlift'] : athlete.sport === 'wl' ? ['snatch', 'clean-and-jerk', 'front-squat'] : [];
		const missing = want.filter((id) => !allIds.has(id) && !(id === 'deadlift' && allIds.has('sumo-deadlift')));
		const any = active.some((d) => d.lifts.some((l) => variant(l)?.record.s?.[athlete.sport!] === 'competition'));
		for (const id of missing) { const v = resolve(id)!; current = [...v.muscles].sort((a, b) => b[1] - a[1])[0][0]; const d = roomFor(current); add('selection', 12, `sport.${id}`, `${v.name} is missing`, `You compete in it in ${SPORTS[athlete.sport].toLowerCase()}. Nothing replaces practising the lift.`, { fix: `Add it at the start of ${d.name}.`, changes: [{ op: 'add', day: d.id, at: 0, new: newLift(v, { sets: 4, reps: 4, repsMax: null, rest: 180 }) }] }); }
		if (!want.length && !any) add('selection', 9, 'sport', `None of the lifts of ${SPORTS[athlete.sport].toLowerCase()}`, 'General strength helps, but the event itself has to be practised.', {});
	}

	/* ---- progression ---- */
	for (const d of days) for (const l of d.day.lifts) {
		const v = variant(l);
		if (l.timed || !v || v.record.k !== 'strength' || !['total', 'hand', 'added'].includes(v.counts)) continue;
		const loaded = v.counts !== 'added' || (l.kg ?? 0) > 0;
		if (loaded && !l.increment) add('progress', 6, `none.${d.id}.${l.id}`, `${l.name} never gets heavier`, 'It has no step to add when you reach your reps.', { day: d.id, lift: l.id, fix: `Add ${load(v.jump || 2.5)} at a time.`, changes: [{ op: 'increment', day: d.id, lift: l.id, to: v.jump || 2.5 }] });
		else if (loaded && l.kg && l.increment / l.kg > 0.075 && !l.repsMax) add('progress', 4, `jump.${d.id}.${l.id}`, `Big jumps on ${l.name}`, `${load(l.increment)} is ${Math.round(l.increment / l.kg * 100)}% more at once. A rep range lets you earn it first.`, { day: d.id, lift: l.id, fix: `Do ${l.reps} to ${l.reps + 4} reps, then add load.`, changes: [{ op: 'reps', day: d.id, lift: l.id, to: l.reps, max: l.reps + 4 }] });
		else if (!isCompound(v) && !l.repsMax && athlete.goal !== 'strength') add('progress', 2, `range.${d.id}.${l.id}`, `${l.name} has a single rep target`, 'Small lifts progress better by adding reps first.', { day: d.id, lift: l.id, fix: `Do ${l.reps} to ${l.reps + 4} reps.`, changes: [{ op: 'reps', day: d.id, lift: l.id, to: l.reps, max: l.reps + 4 }] });
		if (l.sets === 1 && athlete.goal !== 'maintain' && isMain(l)) add('progress', 3, `single.${d.id}.${l.id}`, `One set of ${l.name}`, 'A second hard set adds more than almost any other change.', { day: d.id, lift: l.id, fix: 'Do 2 or 3 sets.', changes: [{ op: 'sets', day: d.id, lift: l.id, to: 2 }] });
	}
	if (!findings.some((f) => f.part === 'progress')) strengths.push('Every loaded lift has a way to progress.');

	/* ---- time and rest ---- */
	for (const d of days) {
		if (athlete.minutes && d.minutes > athlete.minutes * 1.1 + 2) {
			const pair = pairs(d.day)[0];
			const cut = [...d.day.lifts].reverse().find((l) => !isMain(l) && l.sets > 1);
			add('time', Math.min(24, 5 + (d.minutes - athlete.minutes) * 0.7), `long.${d.id}`, `${d.name} takes about ${d.minutes} minutes`, `You have ${athlete.minutes}.`, { day: d.id, ...(pair ? { fix: `Alternate ${pair[0].name} with ${pair[1].name}. They use different muscles, so you save the rest between them.`, changes: [...(pair[2] !== d.day.lifts.indexOf(pair[0]) + 1 ? [{ op: 'move' as const, day: d.id, lift: pair[1].id, to: d.day.lifts.indexOf(pair[0]) + 1 }] : []), { op: 'link', day: d.id, lift: pair[0].id, to: 1 }] } : cut ? { fix: `Drop a set of ${cut.name}.`, changes: [{ op: 'sets', day: d.id, lift: cut.id, to: cut.sets - 1 }] } : {}) });
		}
		for (const l of d.day.lifts) {
			const v = variant(l);
			if (!v || l.timed || l.linked || l.sets < 2 || v.record.k === 'mobility') continue;
			const before = d.day.lifts[d.day.lifts.indexOf(l) - 1];
			if (before?.linked) continue;
			if (isMain(l) && l.rest < rules.restMain * 0.6) add('time', 5, `short.${d.id}.${l.id}`, `Short rest on ${l.name}`, `${l.rest} seconds is not enough to repeat a hard set. More rest means more reps and more progress.`, { day: d.id, lift: l.id, fix: `Rest ${rules.restMain} seconds.`, changes: [{ op: 'rest', day: d.id, lift: l.id, to: rules.restMain }] });
			else if (!isCompound(v) && l.rest > 180 && (!athlete.minutes || d.minutes > athlete.minutes * 0.9)) add('time', 3, `slow.${d.id}.${l.id}`, `Long rest on ${l.name}`, 'Small lifts recover in a minute or so.', { day: d.id, lift: l.id, fix: `Rest ${rules.restSide} seconds.`, changes: [{ op: 'rest', day: d.id, lift: l.id, to: rules.restSide }] });
		}
	}
	if (athlete.minutes && !findings.some((f) => f.id.startsWith('time.long'))) strengths.push(`Every session fits in ${athlete.minutes} minutes.`);

	/* ---- score ---- */
	const parts = Object.fromEntries((Object.keys(PARTS) as Part[]).map((part) => [part, Math.max(0, Math.round(100 - findings.filter((f) => f.part === part).reduce((sum, f) => sum + f.cost, 0)))])) as Record<Part, number>;
	const exact = (Object.keys(PARTS) as Part[]).reduce((sum, part) => sum + rules.weights[part] * Math.max(0, 100 - findings.filter((f) => f.part === part).reduce((total, f) => total + f.cost, 0)) / 100, 0);
	const score = Math.round(exact * 10) / 10;
	for (const f of findings) f.cost = one(f.cost * rules.weights[f.part] / 100);
	findings.sort((a, b) => b.cost - a.cost || Number(!!b.changes.length) - Number(!!a.changes.length) || a.id.localeCompare(b.id));
	return {
		score, grade: score >= 88 ? 'excellent' : score >= 74 ? 'good' : score >= 58 ? 'fair' : 'needs_work', parts, findings, strengths, muscles: rows,
		regions: [...region].map(([code, n]) => ({ code, name: REGIONS[code][0], muscle: REGIONS[code][1], sets: one(n) })).sort((a, b) => b.sets - a.sets),
		patterns: [...pattern].map(([code, n]) => ({ pattern: code, sets: one(n) })).sort((a, b) => b.sets - a.sets),
		days: days.map(({ day: _, ...d }) => d), joints, reps: { heavy: one(zones.heavy), middle: one(zones.middle), high: one(zones.high) },
		weekly: { sessions: one(sessions), sets: one(allSets), minutes: Math.round(days.reduce((sum, d) => sum + d.minutes * times.get(d.id)!, 0)) }
	};
}
const goalVerb = (athlete: Athlete) => GOALS[athlete.goal].toLowerCase();
const like = (old: Lift, v: Variation): Lift => newLift(v, { sets: old.sets, ...(v.timed ? {} : { reps: old.reps || 10, repsMax: old.repsMax }), rest: old.rest, linked: old.linked });

/** Workouts that fall on the day before or after each one. */
function nearDays(routine: Routine): Map<string, string[]> {
	const out = new Map<string, string[]>(), { slots } = routine, n = slots.length;
	slots.forEach((slot, i) => { if (slot) out.set(slot, [...(out.get(slot) ?? []), ...[slots[(i + 1) % n], slots[(i + n - 1) % n]].filter((x): x is string => !!x)]); });
	return out;
}
/** Muscles worked hard two days running. Small ones that recover overnight are left out. */
const FAST = new Set([6, 14, 25, 7, 15, 19, 24, 27, 18, 3, 22]);
function clashList(routine: Pick<Routine, 'slots'>, load: Map<string, Map<number, number>>): { muscle: number; size: number }[] {
	const { slots } = routine, out: { muscle: number; size: number }[] = [];
	if (slots.length < 2) return out;
	slots.forEach((slot, i) => {
		const next = slots[(i + 1) % slots.length];
		if (!slot || !next) return;
		for (const [muscle, amount] of load.get(slot) ?? []) { const after = load.get(next)?.get(muscle) ?? 0; if (!FAST.has(muscle) && amount >= 4 && after >= 4) out.push({ muscle, size: Math.min(amount, after) }); }
	});
	return out;
}
/** The order of the same workouts on the same training days with the fewest clashes. Null when nothing beats the current one. */
export function bestOrder(routine: Routine, load: Map<string, Map<number, number>> = new Map(routine.days.map((d) => { const own = new Map<number, number>(); for (const l of d.lifts) for (const [id, share] of shareOf(l)) own.set(id, (own.get(id) ?? 0) + l.sets * share); return [d.id, own]; }))): (string | null)[] | null {
	const places = routine.slots.flatMap((slot, i) => slot ? [i] : []), work = places.map((i) => routine.slots[i]!);
	if (places.length < 2 || places.length > 7) return null;
	const cost = (slots: (string | null)[]) => clashList({ slots }, load).reduce((sum, c) => sum + c.size, 0) + slots.filter((slot, i) => slot !== routine.slots[i]).length * 0.01;
	let best = cost(routine.slots), found: (string | null)[] | null = null;
	const seen = new Set<string>();
	const attempt = (slots: (string | null)[]) => { const id = slots.join(); if (seen.has(id)) return; seen.add(id); const c = cost(slots); if (c < best - 0.5) { best = c; found = slots; } };
	// Heap's algorithm over at most seven workouts.
	const walk = (k: number) => { if (k === 1) { const slots = [...routine.slots]; places.forEach((at, i) => { slots[at] = work[i]; }); return attempt(slots); } for (let i = 0; i < k; i++) { walk(k - 1); const j = k % 2 ? 0 : i; [work[j], work[k - 1]] = [work[k - 1], work[j]]; } };
	walk(work.length);
	// With a free day to spare, moving the rest days helps too.
	if (best > 1 && places.length < routine.slots.length && places.length <= 5) for (const spot of choose(routine.slots.length, places.length)) { const slots = Array<string | null>(routine.slots.length).fill(null); spot.forEach((at, i) => { slots[at] = routine.slots[places[i]]; }); attempt(slots); }
	return found;
}
function* choose(n: number, k: number, from = 0): Generator<number[]> { if (!k) { yield []; return; } for (let i = from; i <= n - k; i++) for (const rest of choose(n, k - 1, i + 1)) yield [i, ...rest]; }

/** Smaller lifts that can alternate without getting in each other's way, best pair first. */
export function pairs(day: Day): [Lift, Lift, number][] {
	const free = day.lifts.map((l, i) => ({ l, i, v: variant(l) })).filter(({ l, i, v }) => v && !isMain(l) && !l.linked && !day.lifts[i - 1]?.linked && v.record.k === 'strength' && l.rest >= 40);
	const out: { pair: [Lift, Lift, number]; score: number }[] = [];
	for (let a = 0; a < free.length; a++) for (let b = a + 1; b < free.length; b++) {
		const x = free[a], y = free[b];
		const shared = [...x.v!.muscles].reduce((sum, [m, s]) => sum + s * (y.v!.muscles.get(m) ?? 0), 0);
		if (shared > 25 || (x.v!.traits.grip >= 6 && y.v!.traits.grip >= 6)) continue;
		// The same station means no walking across the gym.
		out.push({ pair: [x.l, y.l, y.i], score: (x.v!.equipment === y.v!.equipment ? 3 : 0) - (y.i - x.i) - shared / 10 + Math.min(x.l.rest, y.l.rest) / 60 });
	}
	return out.sort((p, q) => q.score - p.score).map((item) => item.pair);
}

export function applyChanges(routine: Routine, changes: Change[]): Routine {
	const out: Routine = { ...routine, slots: [...routine.slots], days: routine.days.map((d) => ({ ...d, lifts: d.lifts.map((l) => ({ ...l })) })) };
	for (const change of changes) {
		if (change.op === 'schedule') { out.slots = [...change.slots]; continue; }
		const day = out.days.find((d) => d.id === change.day);
		if (!day) continue;
		if (change.op === 'add') { if (!day.lifts.some((l) => l.id === change.new.id)) day.lifts.splice(change.at ?? day.lifts.length, 0, { ...change.new, linked: false }); continue; }
		const at = day.lifts.findIndex((l) => l.id === change.lift), lift = day.lifts[at];
		if (!lift) continue;
		if (change.op === 'sets') lift.sets = Math.max(1, Math.min(12, change.to));
		else if (change.op === 'rest') lift.rest = change.to;
		else if (change.op === 'increment') lift.increment = change.to;
		else if (change.op === 'load') lift.kg = change.to;
		else if (change.op === 'reps') { lift.reps = change.to; lift.repsMax = change.max; }
		else if (change.op === 'link') lift.linked = !!change.to && at < day.lifts.length - 1;
		else if (change.op === 'swap') day.lifts[at] = { ...change.new, linked: lift.linked };
		else if (change.op === 'remove') { if (at && lift.linked === false) day.lifts[at - 1].linked = false; day.lifts.splice(at, 1); }
		else if (change.op === 'move') { if (at) day.lifts[at - 1].linked = lift.linked && day.lifts[at - 1].linked; lift.linked = false; day.lifts.splice(at, 1); day.lifts.splice(change.to, 0, lift); }
	}
	return out;
}

export type Improvement = { routine: Routine; before: number; after: number; steps: { title: string; fix: string; gain: number; changes: Change[] }[]; analysis: Analysis };
/** Applies the most useful fixes one by one and keeps only those that raise the score and do not push a day past the time there is. */
export function improve(routine: Routine, setting: Setting, limit = 12, constraints?: { fixedDays?: boolean; minutes?: number }): Improvement | null {
	let now = routine, analysis: Analysis | null = analyze(routine, setting);
	if (!analysis) return null;
	const before = analysis.score, steps: Improvement['steps'] = [], tried = new Set<string>(), room = constraints?.minutes ?? (setting.athlete.minutes ? setting.athlete.minutes * 1.1 : Infinity);
	const tooLong = (next: Routine) => next.days.some((d) => { const long = minutesOf(d), was = now.days.find((x) => x.id === d.id); return long > room && (!was || long > minutesOf(was)); });
	while (steps.length < limit) {
		let hit: { next: Routine; result: Analysis; f: Finding; gain: number } | null = null, looked = 0;
		const findings: Finding[] = analysis.findings;
		for (const f of findings) {
			if (!f.changes.length || !f.fix || tried.has(f.id + JSON.stringify(f.changes))) continue;
			if (constraints?.fixedDays && f.changes.some((c) => c.op === 'schedule' && c.slots.some((slot, i) => !!slot !== !!routine.slots[i]))) continue;
			if (++looked > 6) break;
			const next: Routine = applyChanges(now, f.changes), result: Analysis | null = tooLong(next) ? null : analyze(next, setting);
			const gain: number = result ? result.score - analysis.score : -1;
			if (gain < 0.25) { tried.add(f.id + JSON.stringify(f.changes)); continue; }
			if (!hit || gain > hit.gain) hit = { next, result: result!, f, gain };
		}
		if (!hit) { if (looked > 6) continue; break; }
		steps.push({ title: hit.f.title, fix: hit.f.fix!, gain: one(hit.gain), changes: hit.f.changes });
		now = hit.next; analysis = hit.result;
	}
	return { routine: now, before, after: analysis.score, steps, analysis };
}

/** The same routine with what another place has: a hotel gym, home, or no equipment at all. */
export function adaptTo(routine: Routine, kit: string[], protect: string[] = []): { routine: Routine; swapped: { day: string; from: string; to: string; why: string }[]; kept_out: { day: string; name: string }[] } {
	const have = new Set(kit), swapped: { day: string; from: string; to: string; why: string }[] = [], kept_out: { day: string; name: string }[] = [];
	const days = routine.days.map((day) => {
		const taken = new Set<string>();
		return { ...day, lifts: day.lifts.flatMap((lift): Lift[] => {
			const v = variant(lift);
			if (!v) return [lift];
			const ok = (x: Variation) => (x.equipment === 'bodyweight' || have.has(x.equipment)) && x.needs.every((need) => need === 'wall' || have.has(need)) && !protect.some((code) => (x.stress[code] ?? 0) >= 4) && !taken.has(x.key);
			if (ok(v)) { taken.add(v.key); return [lift]; }
			const main = [...v.muscles].sort((a, b) => b[1] - a[1])[0]?.[0];
			const to = swaps(v, 40, have).find((s) => ok(s.to))?.to ?? search({ muscle: main, kit: have }).find((x) => ok(x) && x.timed === v.timed && x.record.k === v.record.k);
			if (!to) { kept_out.push({ day: day.name, name: lift.name }); return []; }
			taken.add(to.key);
			swapped.push({ day: day.name, from: lift.name, to: to.name, why: to.id === v.id ? 'Same exercise, other equipment' : 'Closest match with what is there' });
			// Lighter kit is made up for with more reps.
			const lighter = isMain(lift) && ['bodyweight', 'band'].includes(to.equipment);
			return [{ ...like(lift, to), ...(lighter && !to.timed ? { reps: Math.max(lift.reps, 10), repsMax: 20 } : {}) }];
		}) };
	});
	return { routine: { ...routine, days }, swapped, kept_out };
}
