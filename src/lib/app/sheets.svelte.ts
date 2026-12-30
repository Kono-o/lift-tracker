/** Sheets that several pages can open. The shell draws whichever is on top. */
import type { Template, TrackedStat } from '$lib/db';
import type { BodyReading } from '$lib/bodySanitize';
import type { Planned } from '$lib/coach/agenda';

export type OpenSheet =
	| { kind: 'weigh'; editing?: BodyReading | null; manual?: boolean }
	| { kind: 'check_in'; day: string }
	| { kind: 'metric'; stat: TrackedStat; day?: string }
	| { kind: 'activity'; day: string; /** Open on steps, sleep and pulse instead of a session. */ numbers?: boolean }
	| { kind: 'plan'; date: string; planned: Planned | null }
	| { kind: 'add_log'; date: string; plan: Pick<Template, 'name' | 'exercises'> | null };
class Sheets {
	current = $state.raw<OpenSheet | null>(null);
	open(sheet: OpenSheet) { this.current = sheet; }
	close = () => { this.current = null; };
}
export const sheets = new Sheets();
