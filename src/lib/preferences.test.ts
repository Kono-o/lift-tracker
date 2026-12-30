import { expect, test } from 'vitest';
import { DEFAULT_PREFERENCES, MAX_FAVORITES, readPreferences } from './preferences';

test('saved gym and favorites survive, and anything unusable is left out', () => {
	expect(readPreferences({ gym: ['dumbbell', 'dumbbell', 4, null], favorites: ['curl', 'x'.repeat(500)] })).toMatchObject({ gym: ['dumbbell'], favorites: ['curl'] });
	expect(readPreferences({ gym: 'dumbbell', favorites: {} })).toEqual(DEFAULT_PREFERENCES);
	const many = Array.from({ length: 300 }, (_, i) => `${'k'.repeat(130)}${i}`);
	const full = readPreferences({ favorites: many });
	expect(full.favorites).toHaveLength(MAX_FAVORITES);
	// The database refuses anything over 16 KB.
	expect(JSON.stringify(full).length).toBeLessThan(16_384);
});
