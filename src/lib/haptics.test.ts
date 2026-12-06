import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/native', () => ({ isNativeApp: () => false }));

describe('haptics coalescing', () => {
	let vibrate: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		vi.resetModules();
		vibrate = vi.fn();
		vi.stubGlobal('navigator', { vibrate });
		vi.stubGlobal('matchMedia', () => ({ matches: true }));
	});

	it('fires only the strongest haptic requested in one task', async () => {
		const { haptic } = await import('./haptics');
		haptic('select');
		haptic('success');
		haptic('impact');
		await new Promise((r) => setTimeout(r, 0));
		expect(vibrate).toHaveBeenCalledTimes(1);
		expect(vibrate).toHaveBeenCalledWith([12, 60, 18]);
	});

	it('respects the preference gate', async () => {
		const { haptic, setHapticsEnabled } = await import('./haptics');
		setHapticsEnabled(false);
		haptic('heavy');
		await new Promise((r) => setTimeout(r, 0));
		expect(vibrate).not.toHaveBeenCalled();
	});
});
