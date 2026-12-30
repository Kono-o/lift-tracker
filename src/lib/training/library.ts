/** The app's view of the built-in exercise catalog. It ships with the app, so it works with no signal. */
import data from '$lib/catalog/data.json';
import { findByName, loadCatalog, resolve, settle, split, trackKey, type Variation } from '$lib/catalog/engine';
import { MUSCLES } from '$lib/catalog/vocab';
import { MAX_EXERCISE_NAME_LEN } from '$lib/exerciseSanitize';

const file = data;
loadCatalog(file);
export const ladders = file.ladders;

export { MUSCLES };
export type { Variation };
export const muscleName = (id: number) => MUSCLES[id]?.name ?? 'Other';

/** Anything saved or logged that may name a catalog exercise. */
export type ExerciseRef = { name: string; catalog_key?: string | null; setup_label?: string | null; catalog_exercise_id?: number | null; catalog_muscle_ids?: number[] | null };

/** The variation an exercise refers to: its saved key, then the id from the older catalog, then its name. */
export function variationOf(ref: ExerciseRef): Variation | null {
	const old = ref.catalog_exercise_id ? file.wger[ref.catalog_exercise_id] : undefined;
	return (ref.catalog_key ? resolve(ref.catalog_key) : null) ?? (old ? resolve(old) : null) ?? findByName(ref.name ?? '');
}

const plain = (text: string | null | undefined) => (text ?? '').trim().toLowerCase();
const identities = new Map<string, string>();
/** What history and records are kept under: the tracked variation and the person's own setup label. */
export function identityOf(ref: ExerciseRef): string {
	const id = `${ref.catalog_key ?? ''}\n${ref.catalog_exercise_id ?? ''}\n${ref.setup_label ?? ''}\n${ref.name ?? ''}`;
	let held = identities.get(id);
	if (held === undefined) {
		const v = variationOf(ref);
		held = (v ? trackKey(v.key) : `name:${plain(ref.name)}`) + (plain(ref.setup_label) ? `#${plain(ref.setup_label)}` : '');
		if (identities.size > 4000) identities.clear();
		identities.set(id, held);
	}
	return held;
}
/** The same lift, whichever routine it was copied into. Two plain names must match exactly: a guess would mix two histories. */
export function sameLift(a: ExerciseRef, b: ExerciseRef): boolean {
	return a.catalog_key || b.catalog_key ? identityOf(a) === identityOf(b) : plain(a.name) === plain(b.name) && plain(a.setup_label) === plain(b.setup_label);
}

/** Muscles for an exercise, with the share of a set each one gets. Unknown exercises use the ids saved with them. */
export function musclesFor(ref: ExerciseRef): { primary: number[]; secondary: number[]; share: Map<number, number> } {
	const v = variationOf(ref);
	if (v) return { ...split(v.muscles), share: new Map([...v.muscles].filter(([, score]) => score >= 2).map(([id, score]) => [id, score / 10])) };
	const primary = (ref.catalog_muscle_ids ?? []).filter((id) => MUSCLES[id]);
	return { primary, secondary: [], share: new Map(primary.map((id) => [id, 1])) };
}

/** Scores per region of the drawing, 0 to 1. Muscles the drawing leaves out are not shown. */
export function drawn(share: Iterable<[number, number]>): Map<number, number> {
	const out = new Map<number, number>();
	for (const [id, value] of share) {
		const region = MUSCLES[id]?.diagram;
		if (region) out.set(region, Math.max(out.get(region) ?? 0, value));
	}
	return out;
}

/** Fit a generated name into the name field without cutting a word. */
export function fitName(name: string): string {
	if (name.length <= MAX_EXERCISE_NAME_LEN) return name;
	const cut = name.slice(0, MAX_EXERCISE_NAME_LEN + 1);
	return cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).trim();
}
/** You have to choose a weight for these. The rest start at bodyweight. */
export const isLoaded = (v: Variation) => v.log.includes('w') && (v.counts === 'total' || v.counts === 'hand' || v.counts === 'assist');
/** A timed exercise that also takes a weight, such as a carry. */
export const takesWeight = (v: Variation | null) => !!v && v.timed && v.log.includes('w');
export const takesDistance = (v: Variation | null) => !!v && v.log.includes('d');

const plans: Record<string, { sets: number; reps: number; seconds: number; rest: number }> = {
	strength: { sets: 3, reps: 10, seconds: 30, rest: 90 }, power: { sets: 4, reps: 4, seconds: 20, rest: 120 }, skill: { sets: 4, reps: 5, seconds: 15, rest: 120 },
	cardio: { sets: 1, reps: 20, seconds: 600, rest: 0 }, mobility: { sets: 2, reps: 8, seconds: 30, rest: 15 }, rehab: { sets: 2, reps: 12, seconds: 30, rest: 45 }, breathing: { sets: 1, reps: 8, seconds: 180, rest: 0 }
};
/** Sensible starting targets for a catalog exercise added to someone's own. A loaded lift has no weight until they enter one. */
export function exerciseFrom(v: Variation) {
	const { timed } = v;
	const plan = plans[v.record.k] ?? plans.strength;
	const loaded = isLoaded(v);
	return {
		name: fitName(v.name), exercise_type: timed ? 'time' as const : 'reps' as const, target_sets: plan.sets, target_reps: timed ? null : plan.reps,
		target_minutes: timed ? Math.floor(plan.seconds / 60) : null, target_seconds: timed ? plan.seconds % 60 : null,
		rest_minutes: Math.floor(plan.rest / 60), rest_seconds: plan.rest % 60, increment: timed ? 0 : loaded ? v.jump : 0,
		current_weight: timed || loaded ? null : 0, catalog_key: v.key, catalog_muscle_ids: [...v.muscles].filter(([, score]) => score >= 2).sort((a, b) => b[1] - a[1]).map(([id]) => id)
	};
}
/** Best-matching variation for a name that is known to be in the catalog. */
export const variation = (id: string, choice: Record<string, string> = {}) => resolve(settle(id, choice) ?? id);

let how: Promise<Record<string, [string, string]>> | null = null;
/** Steps and the common mistake. Loaded on first use, because most sessions never open them. */
export const howTo = (id: string) => (how ??= import('$lib/catalog/how.json').then((module) => module.default)).then((all) => all[id] ?? null);
