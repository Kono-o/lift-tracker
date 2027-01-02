import { getContext, setContext } from 'svelte';
const KEY = Symbol('embedded');
/** Call while setting up a page that shows other pages as its sections. */
export const embed = () => setContext(KEY, true);
export const embedded = () => getContext<boolean | undefined>(KEY) ?? false;
