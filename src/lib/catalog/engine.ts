/** Turns catalog records and chosen options into something you can log, search and compare. */
import { AREAS, EVERYDAY, isLower, JOINTS, MUSCLES, NAME_ORDER, OPTIONS, REGIONS, SPORTS, TRAITS, TWO_HANDED, USUAL, EQUIPMENT, type Counts, type LogKind, type Role, type Trait } from './vocab.ts';

/** One catalog exercise, as stored in data.json. Short keys keep the file small. */
export type Record_ = {
	id: string; n: string; f: string; p: string; k: string;
	/** Option name to its values. The first value is implied and never appears in a key. */
	o: Record<string, string[]>;
	m: Record<string, number>; t: number[]; j?: Record<string, number>;
	/** Rough strength compared with the implied equipment. */
	r?: Record<string, number>;
	/** Changes made by an option value, on top of the usual ones. */
	a?: Record<string, string>;
	x?: string[]; l?: LogKind; w?: Record<string, Counts>; d?: number; b?: number; u?: 1;
	s?: Record<string, Role>; q?: string[]; v?: Record<string, string>; as?: Record<string, string>;
	c: string; e?: string; g?: string[];
};
export type Choice = Record<string, string>;
export type Variation = {
	key: string; id: string; name: string; choice: Choice; record: Record_;
	regions: Record<string, number>; muscles: Map<number, number>; traits: Record<Trait, number>; stress: Record<string, number>;
	equipment: string; needs: string[]; log: LogKind; counts: Counts; jump: number; timed: boolean; ratio: number | null;
};

let records: Record_[] = [];
let byId = new Map<string, Record_>();
let redirects: Record<string, string> = {};
export function loadCatalog(data: { exercises: Record_[]; redirects: Record<string, string> }) {
	records = data.exercises; redirects = data.redirects;
	byId = new Map(records.map((row) => [row.id, row]));
	cache.clear(); index = null; nameCache.clear();
}
export const allRecords = () => records;

/** Every option on a lift, including the ones all strength work shares. */
export function optionsOf(row: Record_): Record<string, string[]> {
	if (row.k !== 'strength' || row.p === 'carry' || !['wr', 'r'].includes(row.l ?? 'wr')) return row.o;
	const out = { ...row.o };
	for (const [name, values] of Object.entries(EVERYDAY)) out[name] = [...new Set([...(row.o[name] ?? []), ...values])];
	return out;
}
const matches = (rule: string, choice: Choice) => rule.split('&').every((part) => { const [k, v] = part.split('='); return v.split(',').includes(choice[k]); });
/** Null when it can be done, otherwise why not. */
export function impossible(row: Record_, choice: Choice): string | null {
	const kit = choice.equipment;
	if (choice.sides && choice.sides !== 'both' && TWO_HANDED.has(kit) && !isLower(row.p)) return 'That equipment needs both hands.';
	if (choice.grip === 'neutral' && ['barbell', 'ezbar', 'smith', 'axle'].includes(kit)) return 'That bar has no neutral grip.';
	if (choice.attachment && choice.attachment !== row.o.attachment?.[0] && kit !== 'cable') return 'Attachments need a cable.';
	if (choice.height && choice.height !== row.o.height?.[0] && row.o.equipment.includes('cable') && kit !== 'cable' && kit !== 'band') return 'Pulley height needs a cable.';
	return (row.x ?? []).some((rule) => matches(rule, choice)) ? 'That combination does not work.' : null;
}

/** Fill in implied values. Unknown options are dropped, so an old or foreign key still opens. */
function complete(row: Record_, choice: Choice): Choice {
	const out: Choice = {};
	for (const [name, values] of Object.entries(optionsOf(row))) out[name] = values.includes(choice[name]) ? choice[name] : values[0];
	return out;
}
/** Keep what was asked for and move the other options until the combination works. */
export function settle(id: string, asked: Choice): string | null {
	const row = byId.get(id);
	if (!row) return null;
	const options = optionsOf(row);
	const pinned = Object.fromEntries(Object.entries(asked).filter(([name, value]) => options[name]?.includes(value)));
	const start = complete(row, pinned);
	if (!impossible(row, start)) return keyOf(id, start);
	const free = Object.keys(row.o).filter((name) => !pinned[name]);
	const pairs = free.flatMap((name) => row.o[name].slice(1).map((value) => ({ [name]: value })));
	for (const change of [...pairs, ...pairs.flatMap((a, i) => pairs.slice(i + 1).map((b) => ({ ...a, ...b })))]) if (!impossible(row, { ...start, ...change })) return keyOf(id, { ...start, ...change });
	return null;
}
/** Pick one option and keep the rest of the choice as far as the combination allows. */
export function change(v: Variation, name: string, value: string): Variation {
	const options = optionsOf(v.record);
	const held = Object.entries(v.choice).filter(([other, picked]) => other !== name && picked !== options[other][0]);
	const tries = [held, ...held.map((drop) => held.filter((item) => item !== drop)), []];
	for (const keep of tries) {
		const key = settle(v.id, { ...Object.fromEntries(keep), [name]: value });
		if (key) return resolve(key)!;
	}
	return v;
}
export function keyOf(id: string, choice: Choice): string {
	const row = byId.get(id);
	if (!row) return id;
	const options = optionsOf(row);
	return [id, ...Object.keys(options).sort().filter((name) => choice[name] && choice[name] !== options[name][0]).map((name) => `${name}=${choice[name]}`)].join('|');
}
export function readKey(key: string): { id: string; choice: Choice } {
	let [id, ...parts] = key.split('|');
	let choice: Choice = {};
	for (let i = 0; i < 5 && redirects[id]; i++) { const next = readParts(redirects[id]); id = next.id; choice = { ...choice, ...next.choice }; }
	for (const part of parts) { const at = part.indexOf('='); if (at > 0) choice[part.slice(0, at)] = part.slice(at + 1); }
	return { id, choice };
}
const readParts = (key: string) => { const [id, ...parts] = key.split('|'); return { id, choice: Object.fromEntries(parts.map((part) => part.split('='))) as Choice }; };

function adjust(text: string | undefined, regions: Record<string, number>, traits: Record<string, number>, stress: Record<string, number>) {
	for (const [, code, by] of (text ?? '').matchAll(/([a-z]+)([+-]\d+)/g)) {
		const into = code in REGIONS ? regions : code in JOINTS ? stress : traits;
		// Usual changes describe existing load. They never invent a stressed joint.
		if (into === stress && !(code in stress) && Number(by) < 0) continue;
		into[code] = Math.max(0, Math.min(10, (into[code] ?? 0) + Number(by)));
	}
}

const cache = new Map<string, Variation | null>();
const NAME_WORDS: Record<string, string> = {
	'style=deadstop': 'Dead-stop', 'style=slow': 'Slow', 'style=hold': 'Isometric', 'range=partial': 'Partial', 'range=raised': 'Raised', 'range=deficit': 'Deficit',
	'position=halfkneeling': 'Half-kneeling', 'support=none': 'Free', 'support=pad': 'Chest-supported', 'support=flat': 'Bench', 'support=incline': 'Incline', 'support=preacher': 'Preacher',
	'grip=underhand': 'Underhand', 'grip=neutral': 'Neutral-grip', 'width=narrow': 'Narrow-grip', 'width=wide': 'Wide-grip', 'stance=narrow': 'Narrow-stance', 'stance=wide': 'Wide-stance',
	'height=high': 'High', 'height=low': 'Low', 'height=mid': 'Mid', 'attachment=handle': 'Handle', 'attachment=bar': 'Bar', 'bar=low': 'Low-bar', 'bar=high': 'High-bar',
	'equipment=smith': 'Smith', 'equipment=straps': 'Ring', 'equipment=bodyweight': 'Bodyweight', 'equipment=plate': 'Plate', 'shape=oneleg': 'One-leg', 'shape=advtuck': 'Advanced tuck', 'shape=knees': 'Kneeling'
};
/** Names of people, places and shapes keep their capital inside a longer name. */
const CAPITAL = /^([A-Z]{2}|[A-Z][ -]|(Arnold|Atlas|Bayesian|Bulgarian|Copenhagen|Cossack|Cuban|Hercules|Hindu|Jefferson|Kang|Kelso|Larsen|Lu|Meadows|Nordic|Pallof|Pendlay|Romanian|Russian|Smith|Sots|Tate|Turkish|Zercher|Zottman)\b)/;
function nameOf(row: Record_, choice: Choice): string {
	const left = { ...choice };
	let base = row.n;
	// The idiom that covers most of the choice wins: "Machine chest press", not "Machine bench press".
	const idiom = Object.entries(row.as ?? {}).filter(([rule]) => matches(rule, choice)).sort((a, b) => b[0].split('&').length - a[0].split('&').length)[0];
	if (idiom) { base = idiom[1]; for (const part of idiom[0].split('&')) delete left[part.split('=')[0]]; }
	const options = optionsOf(row);
	// A pec deck is always seated, so its name need not say so.
	const forced = (name: string) => { if (name === 'equipment') return false; const { [name]: value, ...rest } = choice; const usual = complete(row, rest); return !!impossible(row, usual) && !impossible(row, { ...usual, [name]: value }) && row.o[name].filter((other) => !impossible(row, { ...usual, [name]: other })).length === 1; };
	const words = NAME_ORDER.filter((name) => left[name] && left[name] !== options[name]?.[0] && !(name === 'attachment' && left[name] === 'handle' && choice.sides === 'one') && !forced(name)).map((name) => {
		const value = left[name];
		if (name === 'sides') return value === 'alternating' ? 'Alternating' : isLower(row.p) ? 'Single-leg' : 'One-arm';
		return NAME_WORDS[`${name}=${value}`] ?? (name === 'equipment' ? EQUIPMENT[value] : OPTIONS[name].values[value]);
	});
	if (!words.length) return base;
	const text = [...words, base].map((word, i) => i && !CAPITAL.test(word) ? word[0].toLowerCase() + word.slice(1) : word).join(' ');
	return text[0].toUpperCase() + text.slice(1);
}

/** Bench, rack and the like. Machines, cables and straps bring their own. */
const OWN_FRAME = new Set(['machine', 'cable', 'straps', 'band', 'smith']);
const needsOf = (row: Record_, choice: Choice) => (row.g ?? []).filter((need) => !(need === 'rack' && OWN_FRAME.has(choice.equipment) && choice.equipment !== 'straps') && !((need === 'bench' || need === 'incline') && ((OWN_FRAME.has(choice.equipment) && choice.equipment !== 'smith') || choice.position === 'standing')));
/** Work out one variation. Null for an unknown exercise or an impossible combination. */
export function resolve(key: string): Variation | null {
	const held = cache.get(key);
	if (held !== undefined) return held;
	const { id, choice: asked } = readKey(key);
	const row = byId.get(id);
	let out = row ? build(row, complete(row, asked)) : null;
	// "chest-fly|equipment=machine" leaves out that the machine is seated. Fill that in instead of refusing.
	if (row && !out) { const near = settle(id, asked); out = near ? resolve(near) : null; }
	if (cache.size > 6000) cache.clear();
	cache.set(key, out);
	return out;
}
function build(row: Record_, choice: Choice): Variation | null {
	if (impossible(row, choice)) return null;
	const regions = { ...row.m };
	const traits = Object.fromEntries(TRAITS.map((name, i) => [name, row.t[i]])) as Record<Trait, number>;
	const stress = { ...row.j };
	const options = optionsOf(row);
	for (const [name, value] of Object.entries(choice)) {
		const rule = `${name}=${value}`;
		if (value !== options[name][0]) adjust(USUAL[rule], regions, traits, stress);
		adjust(row.a?.[rule], regions, traits, stress);
	}
	const muscles = new Map<number, number>();
	for (const [code, score] of Object.entries(regions)) if (score > 0) {
		const muscle = REGIONS[code][1];
		muscles.set(muscle, Math.max(muscles.get(muscle) ?? 0, score));
	}
	const kit = choice.equipment ?? 'bodyweight';
	const log = row.l ?? 'wr';
	const counts = row.w?.[kit] ?? (kit === 'dumbbell' || kit === 'kettlebell' ? choice.sides === 'one' ? 'total' : 'hand' : kit === 'bodyweight' || kit === 'straps' ? 'added' : kit === 'band' ? 'none' : 'total');
	const ratio = kit === options.equipment?.[0] ? 1 : row.r?.[kit] ?? null;
	return {
		key: keyOf(row.id, choice), id: row.id, name: nameOf(row, choice), choice, record: row, regions, muscles, traits, stress,
		equipment: kit, needs: needsOf(row, choice), log, counts, jump: row.d ?? (kit === 'dumbbell' ? 2 : counts === 'none' || counts === 'assist' || kit === 'bodyweight' ? 0 : 2.5),
		timed: log !== 'wr' && log !== 'r', ratio
	};
}
/** The key history and records are kept under. Choices marked `note` share one. */
export function trackKey(key: string): string {
	const { id, choice } = readKey(key);
	return keyOf(id, Object.fromEntries(Object.entries(choice).filter(([name]) => OPTIONS[name]?.track !== 'note')));
}
/** Muscles worth calling main and supporting. Supporting starts at a fifth of a set. */
export function split(muscles: Map<number, number>) {
	const rows = [...muscles].sort((a, b) => b[1] - a[1]);
	const top = rows[0]?.[1] ?? 0;
	const main = rows.filter(([, score]) => score >= 7 && score >= top - 2);
	const primary = (main.length ? main : rows.slice(0, 1)).map(([id]) => id);
	return { primary, secondary: rows.filter(([id, score]) => !primary.includes(id) && score >= 2).map(([id]) => id) };
}
export const beginnerFriendly = (v: Variation) => v.traits.skill <= 3 && v.traits.stability <= 4 && v.traits.fatigue <= 6;
/** Worth teaching a beginner even though it takes some practice, like the bench press. */
export const learnable = (v: Variation) => beginnerFriendly(v) || (v.traits.skill <= 5 && v.traits.stability <= 7 && v.traits.fatigue <= 8);
/** Safe to hand a beginner without anyone having picked it for them: easy, and easy on every joint. */
export const easyStart = (v: Variation) => beginnerFriendly(v) && Object.values(v.stress).every((n) => (n ?? 0) < 6);

/* ---- names and search ---- */
const WORDS: Record<string, string> = {
	db: 'dumbbell', dbs: 'dumbbell', dumbell: 'dumbbell', dumbells: 'dumbbell', bb: 'barbell', kb: 'kettlebell', bw: 'bodyweight', ez: 'ezbar', sz: 'ezbar', ohp: 'overhead press', rdl: 'romanian deadlift',
	rdls: 'romanian deadlift', sldl: 'stiff leg deadlift', cgbp: 'close grip bench press', bss: 'bulgarian split squat', ghr: 'glute ham raise', pullup: 'pull up', chinup: 'chin up', pushup: 'push up', situp: 'sit up', stepup: 'step up',
	pulldowns: 'pulldown', pushdowns: 'pushdown', flye: 'fly', flies: 'fly', flys: 'fly', tricep: 'triceps', tri: 'triceps', ext: 'extension', bicep: 'biceps', quad: 'quads', ab: 'abs', ups: 'up', armed: 'arm', legged: 'leg', delt: 'delts', hammy: 'hamstrings', glute: 'glutes', calf: 'calf',
	single: 'one', unilateral: 'one', smyth: 'smith', multipress: 'smith', trx: 'straps', rings: 'straps', ring: 'straps', suspension: 'straps', hex: 'trapbar', ssb: 'ssb', seating: 'seated', sitting: 'seated', laying: 'lying', prone: 'lying',
	left: 'one', right: 'one', supinated: 'underhand', pronated: 'overhand', reverse: 'reverse', pause: 'paused', isometric: 'hold', supported: 'support', bodyweight: 'bodyweight', calves: 'calf', flat: '', the: '', with: '', on: '', using: '', a: '', and: '', to: '', of: '', in: '', for: '', exercise: '', '': ''
};
const KEEP_S = new Set(['triceps', 'biceps', 'abs', 'press', 'lats', 'delts', 'quads', 'glutes', 'hamstrings', 'straps', 'cross', 'across', 'pass', 'skis', 'adductors', 'traps', 'obliques', 'forearms', 'stairs']);
export function tokens(text: string): string[] {
	const flat = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(t)[- ](bar|raise)/g, '$1$2').replace(/\b(ez|sz)[- ]?(curl )?bar\b/g, 'ezbar').replace(/\b(trap|hex)[- ]bar\b/g, 'trapbar')
		.replace(/\bsafety[- ](squat )?bar\b/g, 'ssb').replace(/\bsmith[- ]machine\b/g, 'smith').replace(/\bpulls?[- ]?downs?\b/g, 'pulldown').replace(/\bpush[- ]?downs?\b/g, 'pushdown').replace(/\bskull[- ]?crush\w*/g, 'skullcrusher')
		.replace(/\bstraight[- ]bar\b/g, 'bar').replace(/\bbent[- ]over\b/g, 'bentover').replace(/\bbody ?weight\b/g, 'bodyweight').replace(/'/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
	const out: string[] = [];
	for (const raw of flat.split(' ')) {
		let word = WORDS[raw];
		if (word === undefined) {
			const cut = KEEP_S.has(raw) || raw.length < 4 ? raw : raw.replace(/(ss|x|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1');
			word = WORDS[cut] ?? cut;
		}
		for (const part of word.split(' ')) if (part && !out.includes(part)) out.push(part);
	}
	return out;
}
/** Words that pick an option instead of an exercise. */
const OPTION_WORDS: Record<string, [string, string]> = {
	paused: ['style', 'paused'], slow: ['style', 'slow'], tempo: ['style', 'slow'], explosive: ['style', 'explosive'], speed: ['style', 'explosive'], hold: ['style', 'hold'], deadstop: ['style', 'deadstop'],
	partial: ['range', 'partial'], deficit: ['range', 'deficit'], one: ['sides', 'one'], alternating: ['sides', 'alternating'], alternate: ['sides', 'alternating'], standing: ['position', 'standing'], seated: ['position', 'seated'], kneeling: ['position', 'kneeling'], lying: ['position', 'lying'],
	incline: ['support', 'incline'], preacher: ['support', 'preacher'], support: ['support', 'pad'], overhand: ['grip', 'overhand'], underhand: ['grip', 'underhand'], neutral: ['grip', 'neutral'], mixed: ['grip', 'mixed'],
	narrow: ['width', 'narrow'], close: ['width', 'narrow'], wide: ['width', 'wide'], rope: ['attachment', 'rope'], tuck: ['shape', 'tuck'], straddle: ['shape', 'straddle'], knee: ['shape', 'knees'], toe: ['shape', 'toes'], high: ['bar', 'high'], low: ['bar', 'low'], arm: ['sides', ''], leg: ['sides', ''], grip: ['grip', ''], stance: ['stance', '']
};
for (const kit of Object.keys(EQUIPMENT)) OPTION_WORDS[kit] ??= ['equipment', kit];
OPTION_WORDS.weighted = ['equipment', '']; OPTION_WORDS.bar = ['equipment', 'barbell'];

type Entry = { row: Record_; words: string[]; text: string; choice: Choice; main: boolean };
let index: { entries: Entry[]; exact: Map<string, Entry>; phrase: Map<string, Entry> } | null = null;
/** Word order matters only when two names use the same words: high-to-low and low-to-high. */
const surely = (words: string[]) => getIndex().phrase.get(words.join(' ')) ?? getIndex().exact.get(bag(words));
const bag = (words: string[]) => [...words].sort().join(' ');
function getIndex() {
	if (index) return index;
	const entries: Entry[] = [];
	const add = (row: Record_, text: string, choice: Choice, main: boolean) => entries.push({ row, words: tokens(text), text: text.toLowerCase(), choice, main });
	for (const row of records) {
		add(row, row.n, {}, true);
		const own = new Set(tokens(row.n));
		// "Dumbbell front squat" is just another name, but it still says which kind.
		for (const name of row.q ?? []) add(row, name, choose(row, {}, tokens(name).filter((word) => !own.has(word))).choice, false);
		for (const [name, rule] of Object.entries(row.v ?? {})) add(row, name, readRule(rule), false);
		for (const [rule, name] of Object.entries(row.as ?? {})) add(row, name, readRule(rule), false);
	}
	const exact = new Map<string, Entry>();
	const phrase = new Map<string, Entry>();
	for (const main of [true, false]) for (const entry of entries) if (entry.main === main) {
		const id = bag(entry.words); if (!exact.has(id)) exact.set(id, entry);
		const text = entry.words.join(' '); if (!phrase.has(text)) phrase.set(text, entry);
	}
	return (index = { entries, exact, phrase });
}
export const readRule = (rule: string): Choice => Object.fromEntries(rule.split('&').map((part) => { const [k, v] = part.split('='); return [k, v.split(',')[0]]; }));

/** Options named by leftover words, or null when a word fits nothing. */
function choose(row: Record_, start: Choice, spare: string[]): { choice: Choice; unused: number } {
	const options = optionsOf(row);
	const choice = { ...start };
	let unused = 0;
	for (const word of spare) {
		const hit = OPTION_WORDS[word];
		if (hit && !hit[1]) continue;
		const slots: [string, string][] = hit ? [hit, ...(word === 'narrow' || word === 'close' || word === 'wide' ? [['stance', word === 'close' ? 'narrow' : word]] as [string, string][] : []), ...(word === 'high' || word === 'low' ? [['height', word], ['stance', word]] as [string, string][] : []), ...(word === 'incline' ? [['support', 'incline']] as [string, string][] : [])] : [];
		const slot = slots.find(([name, value]) => options[name]?.includes(value));
		if (slot) choice[slot[0]] = slot[1];
		else unused += hit ? 0.55 : 1;
	}
	return { choice, unused };
}
/** One wrong, missing or swapped letter in a longer word. */
function near(a: string, b: string): boolean {
	if (a === b) return true;
	if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
	let i = 0; while (i < a.length && a[i] === b[i]) i++;
	return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export type Hit = { row: Record_; key: string; score: number };
/** Best variation per exercise for some words, best first. */
export function rank(query: string, typing = true): Hit[] {
	const wanted = tokens(query);
	if (!wanted.length) return [];
	const { entries } = getIndex();
	const best = new Map<string, Hit>();
	const sure = surely(wanted);
	const last = wanted[wanted.length - 1];
	for (const entry of entries) {
		const used = new Set<string>();
		let shared = 0, partial = 0;
		for (const word of wanted) {
			const found = entry.words.find((other) => !used.has(other) && (other === word || (typing && word === last && other.startsWith(word)) || near(other, word)));
			if (!found) continue;
			used.add(found);
			if (found === word) shared++; else { shared += 0.8; partial++; }
			if (OPTION_WORDS[word] && !['preacher', 'incline'].includes(word)) shared -= 0.6;
		}
		if (shared < 0.7) continue;
		const spare = wanted.filter((word) => !entry.words.some((other) => other === word || (typing && word === last && other.startsWith(word)) || near(other, word)));
		const { choice, unused } = choose(entry.row, entry.choice, spare);
		if (unused >= (typing ? 1 : 1.2)) continue;
		const missing = entry.words.reduce((sum, word) => sum + (used.has(word) ? 0 : OPTION_WORDS[word] ? Object.keys(entry.choice).length ? 0.8 : 0.4 : 1), 0);
		// An import must not guess: one loose word, or words left over on both sides, is not a match.
		if (!typing && entry !== sure && (missing >= shared || wanted.length < 2 || (missing > 0 && unused >= 1))) continue;
		const key = settle(entry.row.id, choice) ?? entry.row.id;
		const kindly = entry.row.k === 'strength' ? 0.6 : entry.row.k === 'mobility' || entry.row.k === 'rehab' || entry.row.k === 'breathing' ? -0.4 : 0;
		const score = shared * 2 - missing * (typing ? 0.55 : 1.1) - unused * 1.5 - partial * 0.2 + (entry === sure ? 5 : 0) + (entry.main ? 0.15 : 0) + entry.row.t[5] * 0.14 + kindly;
		const held = best.get(entry.row.id);
		if (!held || score > held.score) best.set(entry.row.id, { row: entry.row, key, score });
	}
	if (!best.size && typing) {
		// "hipthrust", then "21s curl": join the letters up, or set aside words no exercise uses.
		const joined = wanted.join('');
		const glued = joined.length > 4 && entries.find((entry) => entry.words.join('').startsWith(joined));
		if (glued) return rank(glued.words.join(' '));
		const known = wanted.filter((word) => entries.some((entry) => entry.words.some((other) => near(other, word))));
		if (known.length && known.length < wanted.length) return rank(known.join(' '));
	}
	return [...best.values()].sort((a, b) => b.score - a.score || a.row.n.localeCompare(b.row.n));
}
const nameCache = new Map<string, Variation | null>();
/** Match a whole name typed by a person or exported by another app. Null when unsure. */
export function findByName(name: string): Variation | null {
	const held = nameCache.get(name);
	if (held !== undefined) return held;
	const wanted = tokens(name);
	const hits = wanted.length ? rank(name, false) : [];
	const topic = topicsIn(name);
	const plain = wanted.every((word) => OPTION_WORDS[word]) || (topic && Object.keys(topic).every((part) => part === 'muscle' || part === 'area'));
	const sure = wanted.length ? surely(wanted) : undefined;
	const top = sure && !(plain && !sure.main) ? { key: settle(sure.row.id, sure.choice) ?? sure.row.id } : plain ? null : hits[0];
	const out = top ? resolve(top.key) : null;
	if (nameCache.size > 4000) nameCache.clear();
	nameCache.set(name, out);
	return out;
}

export type Filters = {
	query?: string; area?: string | null; muscle?: number | null; equipment?: string | null; sport?: string | null; kind?: string | null; pattern?: string | null;
	/** Only what this gym has. Bodyweight is always allowed. */
	kit?: ReadonlySet<string> | null; beginner?: boolean; stretch?: boolean; easyOn?: string | null;
};
/** Words that name a muscle, an area, a sport or equipment instead of an exercise: "back", "rear delts", "hyrox". */
const TOPICS: [string, Filters][] = [
	...AREAS.map((area) => [area, { area }] as [string, Filters]),
	...Object.entries(MUSCLES).map(([id, muscle]) => [muscle.name, { muscle: Number(id) }] as [string, Filters]),
	...Object.entries(EQUIPMENT).filter(([kit]) => kit !== 'bodyweight').map(([kit, name]) => [name, { equipment: kit }] as [string, Filters]),
	...Object.entries(SPORTS).map(([code, name]) => [name, { sport: code }] as [string, Filters]),
	...Object.entries({ pecs: 4, pec: 4, delts: 0, lat: 12, tricep: 5, bicep: 1, bi: 1, tri: 5, bis: 1, tris: 5, quad: 10, quadriceps: 10, hams: 11, ham: 11, glute: 8, butt: 8, bum: 8, calf: 7, trap: 26, 'mid back': 9, rhomboids: 9, 'lower abs': 6, sixpack: 6, 'six pack': 6, oblique: 14, 'love handles': 14, groin: 20, 'inner thigh': 20, 'inner thighs': 20, 'side delt': 16, 'lateral delts': 16, 'rear delt': 17, 'front delt': 2, 'rotator cuffs': 18, forearm: 19, shin: 24, tibialis: 24, gluteus: 8, gastrocnemius: 7, soleus: 15, brachialis: 13, serratus: 3, abductors: 23, 'hip flexor': 22 }).filter(([, id]) => id).map(([word, muscle]) => [word, { muscle }] as [string, Filters]),
	...Object.entries({ shoulder: 'Shoulders', deltoid: 'Shoulders', deltoids: 'Shoulders', delt: 'Shoulders', delts: 'Shoulders', arm: 'Arms', leg: 'Legs', 'upper legs': 'Legs', stomach: 'Core', midsection: 'Core' } as const).map(([word, area]) => [word, { area }] as [string, Filters]),
	...Object.entries({ hyrox: 'ff', crossfit: 'ff', climbing: 'cl', climber: 'cl', bouldering: 'cl', mma: 'cb', boxing: 'cb', bjj: 'cb', wrestling: 'cb', judo: 'cb', running: 'ru', runner: 'ru', marathon: 'ru', cyclist: 'cy', swimmer: 'sw', swimming: 'sw', oly: 'wl', weightlifting: 'wl', 'olympic lifting': 'wl', football: 'fs', soccer: 'fs', basketball: 'fs', rugby: 'fs', tennis: 'fs', volleyball: 'fs', hypertrophy: 'bb', physique: 'bb', rehabilitation: 're', physio: 're', yoga: 'yo', mobility: 'yo', calisthenic: 'ca', gymnast: 'gy' }).map(([word, sport]) => [word, { sport }] as [string, Filters]),
	...Object.entries({ db: 'dumbbell', kb: 'kettlebell', bb: 'barbell', trx: 'straps', rings: 'straps', cables: 'cable', machines: 'machine', dumbbells: 'dumbbell', barbells: 'barbell', kettlebells: 'kettlebell', bands: 'band', 'at home': 'bodyweight', 'no equipment': 'bodyweight', bodyweight: 'bodyweight', calisthenics: '' }).filter(([, kit]) => kit).map(([word, equipment]) => [word, { equipment }] as [string, Filters]),
	...Object.entries({ cardio: 'cardio', stretch: 'mobility', stretching: 'mobility', stretches: 'mobility', breathing: 'breathing', plyometrics: 'power', plyo: 'power', plyos: 'power', throws: 'power' }).map(([word, kind]) => [word, { kind }] as [string, Filters])
];
const TOPIC = new Map(TOPICS.map(([name, filter]) => [name.toLowerCase(), filter]));
/** Read a search as filters when every word names a topic, so "dumbbell back" lists back lifts with dumbbells. */
export function topicsIn(query: string): Filters | null {
	const words = query.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((word) => !['exercises', 'exercise', 'workout', 'for', 'with', 'my', 'and', 'day', ''].includes(word));
	let out: Filters = {};
	for (let i = 0; i < words.length;) {
		let take = Math.min(4, words.length - i), hit: Filters | undefined;
		for (; take && !(hit = TOPIC.get(words.slice(i, i + take).join(' '))); take--);
		if (!hit) return null;
		out = { ...hit, ...out }; i += take;
	}
	return words.length ? out : null;
}
/** Exercises that fit, each opened on a variation that fits the filters too. */
export function search(filters: Filters, mine?: ReadonlySet<string>): Variation[] {
	let words = filters.query?.trim() ?? '';
	const topics = words ? topicsIn(words) : null;
	if (topics) { filters = { ...topics, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)), query: '' }; words = ''; }
	const hits: Hit[] = words ? rank(words) : records.map((row) => ({ row, key: row.id, score: row.t[5] - (row.k === 'strength' || row.k === 'power' ? 0 : 6) }));
	const allowed = (kit: string) => kit === 'bodyweight' || !filters.kit || filters.kit.has(kit);
	const out: { v: Variation; score: number }[] = [];
	for (const { row, key, score } of hits) {
		if (filters.kind && row.k !== filters.kind) continue;
		if (filters.pattern && row.p !== filters.pattern) continue;
		if (filters.sport && !row.s?.[filters.sport]) continue;
		let v = resolve(key);
		if (!v) continue;
		if (filters.equipment ? v.equipment !== filters.equipment : !allowed(v.equipment)) {
			const kit = filters.equipment ? (row.o.equipment ?? []).find((value) => value === filters.equipment) : (row.o.equipment ?? []).find(allowed);
			v = kit ? resolve(settle(row.id, { ...v.choice, equipment: kit }) ?? settle(row.id, { equipment: kit }) ?? '') : null;
			if (!v) continue;
		}
		if (filters.kit && v.needs.some((need) => need !== 'wall' && !filters.kit!.has(need))) continue;
		let extra = 0;
		if (filters.muscle || filters.area) {
			const level = Math.max(0, ...[...v.muscles].filter(([id]) => filters.muscle ? id === filters.muscle : MUSCLES[id].area === filters.area).map(([, n]) => n));
			const top = Math.max(...v.muscles.values());
			if (level < 5 || (filters.area && level < top - 1)) continue;
			// Lifts that spend most of their effort here come before ones that also train everything else.
			extra += level * 0.5 + (filters.muscle ? 8 : 2) * level / [...v.muscles.values()].reduce((sum, n) => sum + n, 0) - (row.k === 'power' ? 3 : 0);
		}
		if (filters.beginner && !beginnerFriendly(v)) continue;
		if (filters.stretch && v.traits.stretch < 7) continue;
		if (filters.easyOn && (v.stress[filters.easyOn] ?? 0) > 2) continue;
		if (mine?.has(row.id)) extra += 1.2;
		if (filters.sport) extra += row.s![filters.sport] === 'support' ? 0 : row.s![filters.sport] === 'competition' ? 6 : 4;
		out.push({ v, score: score + extra });
	}
	return out.sort((a, b) => b.score - a.score || a.v.name.localeCompare(b.v.name)).map((item) => item.v);
}

export type Swap = { to: Variation; score: number; why: string };
/** How alike two lifts are in what they train, 0 to 1. */
export function likeness(a: Variation, b: Variation): number {
	let dot = 0, x = 0, y = 0;
	for (const code of new Set([...Object.keys(a.regions), ...Object.keys(b.regions)])) { const p = a.regions[code] ?? 0, q = b.regions[code] ?? 0; dot += p * q; x += p * p; y += q * q; }
	return x && y ? dot / Math.sqrt(x * y) : 0;
}
/** Lifts that could stand in for this one, closest first, each with the reason to pick it. */
export function swaps(from: Variation, limit = 8, kit?: ReadonlySet<string> | null): Swap[] {
	const out: Swap[] = [];
	const others = (from.record.o.equipment ?? []).filter((value) => value !== from.equipment).map((equipment) => resolve(settle(from.id, { ...from.choice, equipment }) ?? settle(from.id, { equipment }) ?? ''));
	const pool = [...others, ...records.filter((row) => row.id !== from.id && row.k === from.record.k).map((row) => {
		const own = (row.o.equipment ?? []).find((value) => value === 'bodyweight' || !kit || kit.has(value));
		return resolve((own && settle(row.id, { equipment: own })) || row.id);
	})];
	for (const to of pool) {
		if (!to || to.timed !== from.timed || (kit && ((to.equipment !== 'bodyweight' && !kit.has(to.equipment)) || to.needs.some((need) => need !== 'wall' && !kit.has(need))))) continue;
		const alike = likeness(from, to);
		if (alike < 0.72) continue;
		const score = alike + (to.record.p === from.record.p ? 0.12 : 0) + to.traits.common * 0.012 - Math.max(0, to.traits.skill - from.traits.skill) * 0.015 - (to.id === from.id ? 0.04 : 0);
		const worst = Object.keys(from.stress).filter((joint) => from.stress[joint] >= 3 && (to.stress[joint] ?? 0) <= from.stress[joint] - 2).sort((a, b) => from.stress[b] - from.stress[a])[0];
		const same = alike >= 0.9 ? 'Same muscles' : 'Similar muscles';
		const why = worst ? `${same}, easier on the ${JOINTS[worst].toLowerCase()}` : to.traits.stability <= from.traits.stability - 2 ? `${same}, steadier`
			: to.traits.fatigue <= from.traits.fatigue - 2 ? `${same}, less tiring` : to.traits.stretch >= from.traits.stretch + 2 ? `${same}, more stretch` : same;
		out.push({ to, score, why });
	}
	return out.sort((a, b) => b.score - a.score || a.to.name.localeCompare(b.to.name)).slice(0, limit);
}
export const sportName = (code: string) => SPORTS[code] ?? code;
/** A cautious first load after switching equipment, or null when the two do not compare. */
export function carryOver(from: Variation, to: Variation, kg: number): number | null {
	if (from.id !== to.id || from.key === to.key || !from.ratio || !to.ratio || !(kg > 0)) return null;
	return Math.floor(kg / from.ratio * to.ratio * 0.9 / 2.5) * 2.5 || null;
}
