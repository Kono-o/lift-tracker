import { expect, test, vi } from 'vitest';
import { cancelRestEndNotification, scheduleRestEndNotification, syncWorkoutReminders } from './notifications';

const calls = vi.hoisted(() => ({
	createChannel: vi.fn(),
	checkPermissions: vi.fn(async () => ({ display: 'granted' })),
	cancel: vi.fn(),
	schedule: vi.fn()
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: calls }));

test('cancelling before permission resolves suppresses the stale rest alert', async () => {
	await Promise.all([scheduleRestEndNotification(50), cancelRestEndNotification()]);
	expect(calls.schedule).not.toHaveBeenCalled();
	await scheduleRestEndNotification(60);
	expect(calls.schedule).toHaveBeenCalledTimes(1);
});

test('weekly reminders replace older schedules and validate days and time', async () => {
	await Promise.all([syncWorkoutReminders(true, '12:00', [1]), syncWorkoutReminders(true, '', [0,0,-1,1.5,7])]);
	const last = calls.schedule.mock.calls.at(-1)?.[0].notifications;
	expect(last).toHaveLength(1);
	expect(last[0].schedule.on).toEqual({weekday:1, hour:18, minute:0});
	expect(await syncWorkoutReminders(true, '08:00', [])).toBe(false);
});
