import { expect, it } from 'vitest';
import { clampBaseKgFieldInput } from './exerciseSanitize';

it('accepts either decimal key without silently multiplying a load by ten', () => {
	expect(clampBaseKgFieldInput('42,5')).toEqual(clampBaseKgFieldInput('42.5'));
	expect(clampBaseKgFieldInput('0,5').value).toBe(0.5);
});
