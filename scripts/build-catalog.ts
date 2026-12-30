#!/usr/bin/env node
/**
 * Check catalog/*.txt and write the compact files the app ships.
 *
 *   npm run catalog            build
 *   npm run catalog -- --check fail if the built files are out of date
 *
 * The rules are explained in docs/EXERCISE-DB.md.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { impossible, keyOf, loadCatalog, optionsOf, readRule, resolve, settle, tokens, type Record_ } from '../src/lib/catalog/engine.ts';
import { EQUIPMENT, FIXTURES, JOINTS, KINDS, OPTIONS, PATTERNS, REGIONS, SPORTS, TRAITS } from '../src/lib/catalog/vocab.ts';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'catalog');
const out = path.join(root, 'src/lib/catalog');
const problems: string[] = [];
const fail = (where: string, text: string) => problems.push(`${where}: ${text}`);
export const slug = (name: string) => name.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const parts = (text: string, by: string) => text.split(by).map((part) => part.trim()).filter(Boolean);

function scores(text: string, known: Record<string, unknown>, where: string) {
	const row: Record<string, number> = {};
	for (const item of parts(text, ' ')) {
		const hit = /^([a-z]+)(\d+)$/.exec(item);
		if (!hit || !(hit[1] in known) || Number(hit[2]) > 10 || hit[1] in row) fail(where, `bad score "${item}"`);
		else row[hit[1]] = Number(hit[2]);
	}
	return row;
}

type Row = Record_ & { where: string };
const rows: Row[] = [];
const how: Record<string, [string, string]> = {};
const DATA = ['push', 'pull', 'legs', 'core', 'power', 'skills', 'cardio', 'mobility', 'special'];
for (const name of readdirSync(source).filter((file) => file.endsWith('.txt'))) if (![...DATA, 'ladders', 'redirects', 'wger', 'ids'].includes(name.slice(0, -4))) fail(name, 'unknown file');

for (const file of DATA) {
	let section: string[] = [];
	let row: Row | null = null;
	for (const [i, raw] of readFileSync(path.join(source, `${file}.txt`), 'utf8').split('\n').entries()) {
		const where = `${file}.txt:${i + 1}`;
		if (!raw.trim() || raw.startsWith('#')) continue;
		if (raw.startsWith('@')) { section = parts(raw.slice(1), ' '); if (!(section[1] in PATTERNS) || !(section[2] in KINDS)) fail(where, 'bad section'); continue; }
		if (!raw.startsWith(' ')) {
			const [name, kit, muscles, traits, joints, sports, extra] = raw.split('|').map((part) => part.trim());
			if (sports === undefined || extra !== undefined) { fail(where, 'needs six columns'); row = null; continue; }
			row = { id: slug(name), n: name, f: section[0], p: section[1], k: section[2], o: { equipment: [] }, m: scores(muscles, REGIONS, where), t: parts(traits, ' ').map(Number), c: '', where };
			if (section[3] && section[3] !== 'wr') row.l = section[3] as Record_['l'];
			if (joints !== '-') row.j = scores(joints, JOINTS, where);
			for (const item of parts(kit, ' ')) {
				const hit = /^([a-z]+)([*~]?)(?:@([\d.]+))?$/.exec(item);
				if (!hit || !(hit[1] in EQUIPMENT)) { fail(where, `unknown equipment "${item}"`); continue; }
				row.o.equipment.push(hit[1]);
				if (hit[3]) (row.r ??= {})[hit[1]] = Number(hit[3]);
				if (hit[2]) (row.w ??= {})[hit[1]] = hit[2] === '*' ? 'total' : 'assist';
			}
			for (const item of parts(sports, ' ')) {
				const hit = /^([a-z]{2})([!-]?)$/.exec(item);
				if (!hit || !(hit[1] in SPORTS)) { fail(where, `unknown sport "${item}"`); continue; }
				(row.s ??= {})[hit[1]] = hit[2] === '!' ? 'competition' : hit[2] === '-' ? 'support' : 'staple';
			}
			rows.push(row);
			continue;
		}
		if (!row) continue;
		const [, code, value = ''] = /^ (\S+)\s*(.*)$/.exec(raw) ?? [];
		const pairs = (separator: RegExp) => parts(value, ';').map((item) => { const at = item.search(separator); if (at < 0) fail(where, `bad pair "${item}"`); return [item.slice(0, at).trim(), item.slice(at + 1).trim()] as const; });
		if (code === 'o') for (const item of parts(value, ';')) {
			const [name, ...values] = parts(item, ' ');
			if (!OPTIONS[name] || values.some((one) => !OPTIONS[name].values[one]) || row.o[name]) fail(where, `bad option "${item}"`);
			else row.o[name] = values;
		}
		else if (code === 'n') row.q = parts(value, ';');
		else if (code === 'v') row.v = Object.fromEntries(pairs(/=/));
		else if (code === 'as') row.as = Object.fromEntries(pairs(/:/));
		else if (code === 'a') row.a = Object.fromEntries(pairs(/:/));
		else if (code === 'no') row.x = parts(value, ';');
		else if (code === 'd') row.d = Number(value);
		else if (code === 'b') row.b = Number(value);
		else if (code === 'u') row.u = 1;
		else if (code === 'l') { if (value === 'wr') delete row.l; else row.l = value as Record_['l']; }
		else if (code === 'g') row.g = parts(value, ' ');
		else if (code === 'e') row.e = value;
		else if (code === 'c') row.c = value;
		else if (code === 'h') how[row.id] = [value, how[row.id]?.[1] ?? ''];
		else if (code === '!') how[row.id] = [how[row.id]?.[0] ?? '', value];
		else fail(where, `unknown line "${code}"`);
	}
}

const redirects: Record<string, string> = {};
for (const line of readFileSync(path.join(source, 'redirects.txt'), 'utf8').split('\n')) if (line.trim() && !line.startsWith('#')) { const [from, to] = line.split(' = '); redirects[from.trim()] = to?.trim(); }
loadCatalog({ exercises: rows, redirects });

/* ---- every rule the design promises ---- */
const topOf = (regions: Record<string, number>) => { const best = Math.max(...Object.values(regions)); return Object.keys(regions).filter((code) => regions[code] === best); };
const names = new Map<string, string>();
const claim = (name: string, key: string, where: string) => {
	const id = tokens(name).join(' ');
	const held = names.get(id);
	if (held && held !== key) fail(where, `"${name}" already opens ${held}`);
	names.set(id, key);
};
let variations = 0;
const badKey = (key: string) => {
	const [id, ...rest] = key.split('|');
	const row = rows.find((item) => item.id === id);
	return !row || !resolve(key) || rest.some((part) => { const [name, value] = part.split('='); return !optionsOf(row)[name]?.includes(value) || (value === optionsOf(row)[name][0]); });
};
for (const row of rows) {
	const { where } = row;
	if (rows.find((other) => other.id === row.id) !== row) fail(where, `duplicate id ${row.id}`);
	if (row.n.length > 32) fail(where, 'name is too long');
	if (row.t.length !== TRAITS.length || row.t.some((n) => !Number.isInteger(n) || n < 0 || n > 10)) fail(where, 'needs seven traits from 0 to 10');
	if (row.k === 'strength' && Math.max(...Object.values(row.m)) < 8) fail(where, 'a strength lift needs a muscle scored 8 or more');
	if (!row.c.endsWith('.') || row.c.length > 90) fail(where, 'needs a cue of up to 90 characters');
	if (!how[row.id]?.[0].endsWith('.') || !how[row.id][1].endsWith('.')) fail(where, 'needs steps and a common mistake');
	if (!row.s) fail(where, 'needs a sport');
	if (row.e && !/^[AB] \S+ \d{4}, /.test(row.e)) fail(where, 'evidence needs a grade and a source');
	for (const need of row.g ?? []) if (!FIXTURES[need]) fail(where, `unknown fixture ${need}`);
	const options = optionsOf(row);
	for (const rule of [...Object.keys(row.a ?? {}), ...(row.x ?? []).filter((rule) => rule !== 'support=pad' && !/=none$/.test(rule)), ...Object.keys(row.as ?? {}), ...Object.values(row.v ?? {})]) for (const part of rule.split('&')) {
		const [name, values = ''] = part.split('=');
		for (const value of values.split(',')) if (!options[name]?.includes(value)) fail(where, `"${rule}" uses a value this lift does not have`);
	}
	for (const [rule, change] of Object.entries(row.a ?? {})) for (const item of parts(change, ' ')) {
		const code = /^([a-z]+)[+-]\d+$/.exec(item)?.[1];
		if (!code || !(code in REGIONS || code in JOINTS || (TRAITS as readonly string[]).includes(code))) fail(where, `${rule} has a bad change "${item}"`);
	}
	if (impossible(row, Object.fromEntries(Object.entries(options).map(([name, values]) => [name, values[0]])))) fail(where, 'the implied variation is impossible');
	// One option, or two together, may not hand the lift to a different muscle.
	const base = resolve(row.id);
	if (!base) { fail(where, 'does not resolve'); continue; }
	const top = topOf(base.regions);
	const listed = Object.entries(row.o).flatMap(([name, values]) => values.slice(1).map((value) => [name, value] as const));
	for (const [i, a] of listed.entries()) for (const b of [null, ...listed.slice(i + 1)]) {
		if (b?.[0] === a[0]) continue;
		const v = resolve(keyOf(row.id, Object.fromEntries(b ? [a, b] : [a])));
		if (v && !topOf(v.regions).some((code) => top.includes(code))) fail(where, `${v.key} moves the main muscle from ${top} to ${topOf(v.regions)}`);
		if (v && v.name.length > 60) fail(where, `${v.name} is too long`);
	}
	for (const [name, value] of listed) if (!Object.keys(row.o).some(() => resolve(keyOf(row.id, { [name]: value }))) && !listed.some(([n, v]) => n !== name && resolve(keyOf(row.id, { [name]: value, [n]: v })))) fail(where, `${name}=${value} can never be chosen`);
	const total = (list: [string, string[]][], choice: Record<string, string>): number => { if (!list.length) return impossible(row, choice) ? 0 : 1; const [[name, values], ...rest] = list; return values.reduce((sum, value) => sum + total(rest, { ...choice, [name]: value }), 0); };
	variations += total(Object.entries(row.o).filter(([name]) => OPTIONS[name]?.track !== 'note'), {});
	claim(row.n, row.id, where);
}
for (const row of rows) {
	for (const name of row.q ?? []) claim(name, row.id, row.where);
	for (const [name, rule] of Object.entries(row.v ?? {})) {
		const key = settle(row.id, readRule(rule)) ?? '';
		if (!key) fail(row.where, `"${name}" opens an impossible variation`);
		claim(name, key, row.where);
	}
	for (const [rule, name] of Object.entries(row.as ?? {})) {
		// The idiom for the implied variation is just its name.
		const key = settle(row.id, readRule(rule)) ?? '';
		if (!key) fail(row.where, `"${name}" cannot be opened`);
		claim(name, key, row.where);
	}
}
const ladders = parts(readFileSync(path.join(source, 'ladders.txt'), 'utf8'), '\n').filter((line) => !line.startsWith('#')).map((line) => parts(line, '>').map((step) => {
	const [id, rule] = step.split('|');
	const key = rule ? keyOf(id, readRule(rule)) : id;
	if (badKey(key)) fail('ladders.txt', `bad step "${step}"`);
	return key;
}));
for (const [from, to] of Object.entries(redirects)) if (rows.some((row) => row.id === from) || badKey(to)) fail('redirects.txt', `bad line for ${from}`);
// Ids are permanent. A lift can only leave through redirects.txt.
const idFile = path.join(source, 'ids.txt');
const known = existsSync(idFile) ? parts(readFileSync(idFile, 'utf8'), '\n') : [];
for (const id of known) if (!rows.some((row) => row.id === id) && !redirects[id]) fail('ids.txt', `${id} disappeared. Add a line to redirects.txt.`);

/* ---- every old wger exercise is accounted for ---- */
const ledger = path.join(source, 'wger.txt');
const wger: Record<string, string> = {};
if (existsSync(ledger)) for (const [i, line] of readFileSync(ledger, 'utf8').split('\n').entries()) {
	if (!line.trim() || line.startsWith('#')) continue;
	const hit = /^(\d+) (.+) => (.+)$/.exec(line);
	if (!hit) { fail(`wger.txt:${i + 1}`, 'bad line'); continue; }
	if (wger[hit[1]] !== undefined) fail(`wger.txt:${i + 1}`, `id ${hit[1]} is listed twice`);
	wger[hit[1]] = '';
	if (hit[3].startsWith('dropped: ')) continue;
	if (badKey(hit[3])) fail(`wger.txt:${i + 1}`, `unknown target ${hit[3]}`);
	wger[hit[1]] = hit[3];
}
else fail('wger.txt', 'missing');

if (problems.length) { console.error(problems.slice(0, 80).join('\n') + `\n${problems.length} problems`); process.exit(1); }

const exercises = rows.map(({ where: _, ...row }) => row).sort((a, b) => a.id < b.id ? -1 : 1);
const files: Record<string, string> = {
	[path.join(out, 'data.json')]: JSON.stringify({ exercises, redirects, ladders, wger: Object.fromEntries(Object.entries(wger).filter(([, key]) => key)) }),
	[path.join(out, 'how.json')]: JSON.stringify(Object.fromEntries(Object.entries(how).sort(([a], [b]) => a < b ? -1 : 1))),
	[idFile]: [...new Set([...known, ...exercises.map((row) => row.id)])].sort().join('\n') + '\n'
};
const check = process.argv.includes('--check');
for (const [file, text] of Object.entries(files)) {
	if (check) { if (!existsSync(file) || readFileSync(file, 'utf8') !== text) { console.error(`${path.relative(root, file)} is out of date. Run npm run catalog.`); process.exitCode = 1; } }
	else writeFileSync(file, text);
}
console.log(`${exercises.length} exercises, ${variations} tracked variations, ${names.size} searchable names, ${Object.keys(wger).length} wger entries accounted for`);
