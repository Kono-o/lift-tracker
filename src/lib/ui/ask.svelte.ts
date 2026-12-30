/** One question at a time, answered with a promise. `confirm()` without the browser's look, and it works in the Android app. */
export type Question = { title: string; body?: string; yes: string; no?: string; /** Shown apart from the usual answers. */ other?: string };
type Open = Question & { answer: (value: 'yes' | 'no' | 'other') => void };
let open = $state.raw<Open | null>(null);
export const question = () => open;
export function choose(q: Question): Promise<'yes' | 'no' | 'other'> {
	open?.answer('no');
	return new Promise((resolve) => { open = { ...q, answer: (value) => { open = null; resolve(value); } }; });
}
export const confirm = async (q: Question) => (await choose(q)) === 'yes';
