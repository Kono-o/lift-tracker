import type { GlyphName } from '$lib/ui/Glyph.svelte';
/** What Settings is made of, in order. The key is also its address: #/you/<key>. */
export const SECTIONS: readonly (readonly [key: string, name: string, icon: GlyphName, about: string])[] = [
	['settings', 'General', 'gear', 'Units, the calendar, and how a workout behaves.'],
	['notifications', 'Notifications', 'bell', 'Every message has its own switch.'],
	['phone', 'Phone and health', 'phone', 'Steps, sleep and workouts from your phone.'],
	['sharing', 'Public profile', 'link', 'A page anyone with the link can open.'],
	['api', 'API keys', 'code', 'For scripts, spreadsheets, calendars and assistants.'],
	['data', 'Your data', 'download', 'Bring a history in, or take everything out.'],
	['account', 'Account', 'user', 'Name, picture, password, and the way out.'],
	['about', 'About', 'info', 'Version, updates and where to get help.']
];
