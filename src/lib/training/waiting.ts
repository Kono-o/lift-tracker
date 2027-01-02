/**
 * A cycle that waits. A missed workout stays next until it is done, and one done early moves the rest up.
 * The cycle keeps its slots; only the day it is counted from moves, so everything that reads a cycle agrees.
 */
import { addDays, daysBetween, parseDateStr } from '$lib/dates';

/** `from` is the first day not looked at yet. `sent` is the start the server has, to notice changes made elsewhere. `moved` is the day the cycle last shifted. */
export type Waiting = { anchor: string; from: string; sent: string; moved: string };
export function readWaiting(raw: unknown): Waiting | null {
	const row = raw as Partial<Waiting> | null, day = (value: unknown): value is string => typeof value === 'string' && !!parseDateStr(value);
	return row && typeof row === 'object' && day(row.anchor) && day(row.from) ? { anchor: row.anchor, from: row.from, sent: day(row.sent) ? row.sent : row.anchor, moved: day(row.moved) ? row.moved : row.from } : null;
}
const at = (slots: readonly unknown[], anchor: string, date: string) => ((daysBetween(anchor, date) % slots.length) + slots.length) % slots.length;

/** Looks at every day up to yesterday. `doneOn` names the workouts of this routine finished or skipped that day. Same object when nothing moved. */
export function catchUp(slots: (string | null)[], held: Waiting, doneOn: (date: string) => string[], today: string): Waiting {
	if (!slots.some(Boolean) || held.from >= today) return held;
	let { anchor, moved } = held;
	// Someone back after a year does not need every day replayed: nothing was done on them, so the cycle stands still.
	const behind = daysBetween(held.from, today), from = behind > 400 ? addDays(today, -400) : held.from;
	if (from !== held.from) anchor = addDays(anchor, daysBetween(held.from, from));
	for (let date = from; date < today; date = addDays(date, 1)) {
		const i = at(slots, anchor, date), done = doneOn(date);
		if (slots[i]) { if (!done.length) { anchor = addDays(anchor, 1); moved = addDays(date, 1); } continue; }
		if (!done.length) continue;
		// Trained on a rest day. If it was the next workout, the cycle goes on from there.
		const ahead = slots.findIndex((_, n) => n > 0 && !!slots[(i + n) % slots.length]);
		if (ahead > 0 && done.includes(slots[(i + ahead) % slots.length]!)) { anchor = addDays(anchor, -ahead); moved = date; }
	}
	return { ...held, anchor, moved, from: today };
}
