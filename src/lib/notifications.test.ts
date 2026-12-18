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
	expect(last[0].schedule.on).toEqual({weekday:1, hour:18, minute:0, second:0});
	expect(await syncWorkoutReminders(true, '08:00', [])).toBe(false);
});

test('independent schedules support midnight, deduplicate and clear all slots',async()=>{
	await syncWorkoutReminders(false,'18:00',[],[
		{kind:'walk',time:'00:00',days:[0,0,6]},
		{kind:'walk',time:'00:00',days:[6]},
		{kind:'weigh',time:'07:15',days:[1]},
		{kind:'train',time:'25:00',days:[1]}
	]);
	const rows=calls.schedule.mock.calls.at(-1)?.[0].notifications;
	expect(rows).toHaveLength(3);
	expect(rows[0].schedule.on).toEqual({weekday:1,hour:0,minute:0,second:0});
	expect(rows[2].schedule.on).toEqual({weekday:2,hour:7,minute:15,second:0});
	expect(new Set(rows.map((r:{id:number})=>r.id)).size).toBe(3);
	await syncWorkoutReminders(false,'',[]);
	expect(calls.cancel.mock.calls.at(-1)?.[0].notifications).toHaveLength(49);
});

test('uses inexact scheduling when precise alarm access is unavailable',async()=>{
	await syncWorkoutReminders(true,'06:30',[5]);
	expect(calls.schedule.mock.calls.at(-1)?.[0].notifications[0].isExactNotification).toBe(false);
});
