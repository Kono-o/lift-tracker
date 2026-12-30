import { Capacitor } from '@capacitor/core';

type LocalNotificationsModule = typeof import('@capacitor/local-notifications');

let modulePromise: Promise<LocalNotificationsModule | null> | null = null;
let channelReady = false;

const REST_NOTIFICATION_ID = 4100;
const REMINDER_ID_BASE = 4200;
const COACH_ID_BASE = 4310, COACH_MAX = 60;

function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

async function loadModule(): Promise<LocalNotificationsModule | null> {
  if (!isNative()) return null;
  modulePromise ??= import('@capacitor/local-notifications').catch(() => null);
  return modulePromise;
}

async function ensureChannels(): Promise<LocalNotificationsModule | null> {
  const mod = await loadModule();
  if (!mod) return null;
  if (channelReady) return mod;
  try {
    await mod.LocalNotifications.createChannel({
      id: 'lift-rest',
      name: 'Rest timer',
      description: 'Alerts when a rest period ends',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    await mod.LocalNotifications.createChannel({
      id: 'lift-reminders',
      name: 'Workout reminders',
      description: 'Weekly reminders to train',
      importance: 3,
      visibility: 1,
      vibration: true,
    });
    await mod.LocalNotifications.createChannel({
      id: 'lift-coach',
      name: 'Coaching',
      description: 'Missed workouts, weekly review, deloads and goals. At most one a day unless you choose more',
      importance: 3,
      visibility: 1,
      vibration: false,
    });
    channelReady = true;
  } catch {
    /* channels are Android-only; ignore elsewhere */
  }
  return mod;
}

/** Ask for notification permission if needed. Returns true when notifications can be posted. */
export async function ensureNotificationPermission(): Promise<boolean> {
  const mod = await ensureChannels();
  if (!mod) return false;
  try {
    const current = await mod.LocalNotifications.checkPermissions();
    if (current.display === 'granted') return true;
    const requested = await mod.LocalNotifications.requestPermissions();
    return requested.display === 'granted';
  } catch {
    return false;
  }
}

// Native schedule and cancel calls are asynchronous. A rapid stop/restart or
// two day toggles must leave the OS with the last requested schedule.
let restQueue = Promise.resolve();
let reminderQueue = Promise.resolve(true);
let restVersion = 0;

export function scheduleRestEndNotification(seconds: number): Promise<void> {
  if (!Number.isFinite(seconds) || seconds <= 0) return Promise.resolve();
  const at = Date.now() + Math.round(seconds * 1000);
  const version = ++restVersion;
  restQueue = restQueue.then(() => scheduleRest(at, version));
  return restQueue;
}

export function cancelRestEndNotification(): Promise<void> {
  ++restVersion;
  restQueue = restQueue.then(cancelRest);
  return restQueue;
}

export const reminderTypes = {
  train: ['Time to train', 'Open your plan and start a session.'],
  weigh: ['Weigh-in', 'Record your weight or connect your scale.'],
  walk: ['Time for a walk', 'Take a break and check your steps.'],
  review: ['Training review', 'Look back at your sessions and plan your next workout.'],
  stretch: ['Mobility break', 'Take a moment to stretch and move.'],
} as const;
export type Reminder = {kind:keyof typeof reminderTypes; time:string; days:number[]};
export const MAX_REMINDERS = 6;
const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export function cleanReminders(value: unknown): Reminder[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0,MAX_REMINDERS).flatMap(r=>{
    if (!r || !Object.hasOwn(reminderTypes,r.kind) || !validTime.test(r.time) || !Array.isArray(r.days)) return [];
    const days = [...new Set<number>(r.days.filter((d:number)=>Number.isInteger(d) && d>=0 && d<=6))];
    return days.length ? [{kind:r.kind,time:r.time,days}] : [];
  });
}

let reminderVersion = 0;
export function syncWorkoutReminders(enabled: boolean, time: string, days: number[], extra: Reminder[]=[]): Promise<boolean> {
  const schedule = cleanReminders(extra);
  if (enabled) {
    const validDays = [...new Set(days.filter(day => Number.isInteger(day) && day >= 0 && day <= 6))];
    if (!validDays.length) return Promise.resolve(false);
    schedule.unshift({kind:'train',time:validTime.test(time)?time:'18:00',days:validDays});
  }
  const version = ++reminderVersion;
  reminderQueue = reminderQueue.then(() => version===reminderVersion ? replaceReminders(schedule) : true).catch(() => false);
  return reminderQueue;
}

// Never launch the Android special-access screen during a set or app startup.
export async function exactAlarmAccess(request = false): Promise<boolean> {
  const mod = await loadModule();
  if (!mod) return false;
  try {
    const result = request ? await mod.LocalNotifications.changeExactNotificationSetting()
      : await mod.LocalNotifications.checkExactNotificationSetting();
    return result.exact_alarm === 'granted';
  } catch { return false; }
}

async function scheduleRest(at: number, version: number): Promise<void> {
  if (version !== restVersion) return;
  const mod = await ensureChannels();
  if (!mod) return;
  if (!(await ensureNotificationPermission())) return;
  try {
    await mod.LocalNotifications.cancel({
      notifications: [{ id: REST_NOTIFICATION_ID }],
    });
  } catch {
    /* nothing scheduled */
  }
  try {
    const isExactNotification = await exactAlarmAccess();
    if (version !== restVersion || at <= Date.now()) return;
    await mod.LocalNotifications.schedule({
      notifications: [
        {
          id: REST_NOTIFICATION_ID, isExactNotification,
          title: 'Rest complete',
          body: 'Time for your next set.',
          channelId: 'lift-rest',
          smallIcon: 'ic_workout',
          schedule: {
            at: new Date(at),
            allowWhileIdle: true,
          },
        },
      ],
    });
  } catch {
    /* exact alarms can be blocked by the OS; the in-app timer still runs */
  }
}

async function cancelRest(): Promise<void> {
  const mod = await loadModule();
  if (!mod) return;
  try {
    await mod.LocalNotifications.cancel({
      notifications: [{ id: REST_NOTIFICATION_ID }],
    });
  } catch {
    /* ignore */
  }
}

/**
 * Replace weekly workout reminders.
 * `days` uses JS weekday numbers (0 = Sunday). Returns false when permission
 * was denied or the platform has no native scheduler.
 */
async function replaceReminders(schedule: Reminder[]): Promise<boolean> {
  const mod = await ensureChannels();
  if (!mod) return false;
  const ids = Array.from({length:(MAX_REMINDERS+1)*7},(_,i)=>({id:REMINDER_ID_BASE+i}));
  const seen = new Set<string>();
  const notifications = schedule.flatMap(({kind,time,days},slot)=>{
    const [hour,minute] = time.split(':').map(Number);
    const [title,body] = reminderTypes[kind];
    return days.flatMap(day=>{
      const key = [kind,day,time].join('/');
      if (seen.has(key)) return [];
      seen.add(key);
      return [{id:REMINDER_ID_BASE+slot*7+day,title,body,channelId:'lift-reminders',smallIcon:'ic_workout',
        schedule:{on:{weekday:day+1,hour,minute,second:0},repeats:true,allowWhileIdle:true}}];
    });
  });
  await mod.LocalNotifications.cancel({notifications:ids});
  if (!notifications.length) return true;
  if (!(await ensureNotificationPermission())) return false;
  const isExactNotification = await exactAlarmAccess();
  await mod.LocalNotifications.schedule({notifications:notifications.map(row=>({...row,isExactNotification}))});
  return true;
}

export function notificationsAvailable(): boolean {
  return isNative();
}

let coachQueue = Promise.resolve();
let coachPlan = '';
/**
 * Replace what the coach has scheduled. Android delivers it with the app closed. Never asks for
 * permission: without it nothing is scheduled.
 */
export function syncCoachNudges(plan: { at: string; title: string; body: string }[]): Promise<void> {
  const rows = plan.slice(0, COACH_MAX), key = JSON.stringify(rows);
  if (!isNative() || key === coachPlan) return Promise.resolve();
  coachPlan = key;
  coachQueue = coachQueue.then(async () => {
    const mod = await ensureChannels();
    if (!mod || key !== coachPlan) return;
    await mod.LocalNotifications.cancel({notifications:Array.from({length:COACH_MAX},(_,i)=>({id:COACH_ID_BASE+i}))});
    if (!rows.length) return;
    if ((await mod.LocalNotifications.checkPermissions()).display !== 'granted') { coachPlan = ''; return; }
    await mod.LocalNotifications.schedule({notifications:rows.flatMap(({at,title,body},i)=>{
      const date = new Date(at);
      return date.getTime() > Date.now() ? [{id:COACH_ID_BASE+i,title,body,channelId:'lift-coach',smallIcon:'ic_workout',schedule:{at:date,allowWhileIdle:true}}] : [];
    })});
  }).catch(() => { coachPlan = ''; });
  return coachQueue;
}
