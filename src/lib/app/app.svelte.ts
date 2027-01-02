/**
 * Everything the app does, without any markup: account, today's session, timers, rest, offline
 * queues, reminders and the Android notification. Screens read it through `useApp()`.
 * Call `createApp()` once, while a component is being set up, because it registers effects.
 */
import { getContext, setContext } from 'svelte';
import { formatDistance, formatLoad } from '$lib/units';
import { DraftCancellations } from '$lib/workout/draftCancellations';
import { nextSet } from '$lib/workout/nextSet';
import { applySession, clearLift, closeLift, emptyDetail, forget, MAX_SETS_LOGGED, meetsTarget, patchPain, patchSet, plannedIdFor, readDetail, removeExtra, setKey, setLoad, setTotal, stampSets, type Fit, type LiftPain, type SessionDetail } from '$lib/workout/detail';
import { dropFinish, finishKey, isRetryable, pendingFinishes, pendingLog, queueFinish, type PendingFinish } from '$lib/workout/outbox';
import { liveCounts, loggedSet, snapshotCounts, snapshotOutcome } from '$lib/workout/status';
import { dayLog, describeSets, exerciseHistory, isFinished, keyOf, logKey, nextSession, records, setRecords } from '$lib/training/analytics';
import { carryOver } from '$lib/catalog/engine';
import { exerciseFrom, sameLift, variationOf, type Variation } from '$lib/training/library';
import { training } from '$lib/training/store.svelte';
import { kit } from '$lib/training/kit.svelte';
import { fitLift } from '$lib/training/places';
import { catchUp } from '$lib/training/waiting';
import { keepAwake } from '$lib/awake';
import { coaching } from '$lib/coach/store.svelte';
import { planNudges } from '$lib/coach/nudges';
import { shareWorkout, unshareWorkout, workoutRunning } from '$lib/coach/phone';
import type { SetPatch } from '$lib/workout/detail';
import { diagnostics } from '$lib/reliability';
import { starterRoutine } from '$lib/workout/starter';
import { onMount, onDestroy, tick, untrack } from 'svelte';
import { pendingChanges, stage, settle, type Change } from '$lib/offline/changes';
import { toBodyReading } from '$lib/bodySanitize';
import { finishPayload, OFFLINE_SCHEMA } from '$lib/db';
import { enqueue, provision, removeUpload, revoke } from '$lib/offline/background';
import { snapshot } from '$lib/offline/storage';
import { clearBootCache, loadBootCache, saveBootCache } from '$lib/bootCache';
import { dropOldCopies } from '$lib/oldCopies';
import { startOfLocalDay, toDateStr, parseDateStr } from '$lib/dates';
import { ACTIVE_SESSION_BACKUP_VERSION, clearBackup, preferLocalDraft, loadBackupRaw, judgeBackup, resolveBackup, saveBackup, type ActiveSessionBackup, type ActiveRestBackup, type OngoingTimerBackup, type PendingRestBackup } from '$lib/workout/sessionBackup';
import { db, type WorkoutSetInput, type WorkoutSnapshotExercise, CATALOG_SCHEMA, COACH_SCHEMA, DETAIL_SCHEMA, SESSION_SCHEMA, SMART_SCHEMA, storedSchemaVersion, readPreferences, supabase, canChangePassword, formatAccountError, formatAuthError, formatDbError, getAuthDisplayName, isTemplateAssignable, isWorkoutInProgress, sanitizeUsernameInput, validatePassword, validateUsername, DEFAULT_PREFERENCES, resolveRoutineTemplateForDate, type Template, type Exercise, type TrackedStat, type StatLogSnapshotRow, type WorkoutHistory, type RoutineWithOwner, type UserRoutineListItem, type ActiveRoutinePlan, type AppPreferences } from '$lib/db';
import type { BodyProfile, BodyProfileInput, BodyReading, BodyReadingInput } from '$lib/bodySanitize';
import { runDbActivityBatch } from '$lib/dbActivity';
import { checkConnection } from '$lib/supabaseStatus';
import { sanitizeStatLogValue } from '$lib/statSanitize';
import { checkForPostUpdateChangelog, dismissUpdateThisLaunch, openInstallPermissionSettings, promptInstallApk, shouldShowUpdatePrompt, UpdaterNative, type UpdateInfo } from '$lib/updater';
import { isNativeApp } from '$lib/native';
import { AUTH_KEY, isSessionRevoked, storedSession } from '$lib/session';
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { remainingSets, mergeNoticeSets, type NoticeChanges } from '$lib/workout/noticePlan';
import { timer as minutesText } from './fmt';
import { liveNotice, noticeButtons, type NoticeButton } from '$lib/workout/liveNotice';
import { showUndoToast } from '$lib/undo.svelte';
import { hapticError, hapticLight, hapticSuccess, hapticWarning, setHapticsEnabled } from '$lib/haptics';
import { playError, playRestEnd, playRestStart, playSetLogged, playWorkoutComplete, setSoundsEnabled } from '$lib/sounds';
import { ensureNotificationPermission, notificationsAvailable, cancelRestEndNotification, scheduleRestEndNotification, syncWorkoutReminders, syncCoachNudges, exactAlarmAccess, cleanReminders, type Reminder } from '$lib/notifications';

export function createApp() {
  const noticePlugin = registerPlugin<{
    update(value: (ReturnType<typeof liveNotice> & {
      token:string;buttons:NoticeButton[];owner:string;template:string;revision:number;ack:string;
      queue:ReturnType<typeof remainingSets>;restAlerts:boolean;confirmUntil:number|null;timer:OngoingTimerBackup|null;rest:ActiveRestBackup|null;restUntil:number|null;
    }) | {start:0; finishing?:true}): Promise<NoticeChanges|undefined>;
    addListener(event:'control', fn:(event:{token:string;command:string;sentAt:number})=>void): Promise<PluginListenerHandle>;
    addListener(event:'openSession', fn:()=>void): Promise<PluginListenerHandle>;
    keepAwake(options:{on:boolean}): Promise<void>;
  }>('WorkoutNotice');
  const canShowLive = Capacitor.isPluginAvailable('WorkoutNotice');

  // Constants
  const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  /** Render GitHub release notes (markdown) to sanitized HTML.
   *  Falls back to basic <br> replacement if no DOM (SSR/build) or DOMPurify not ready.
   */
  async function renderChangelog(text: string): Promise<string> {
    if (!text) return '';
    try {
      const [{ marked }, { default: DOMPurify }] = await Promise.all([
        import('marked'),
        import('dompurify'),
      ]);
      const rawHtml = marked.parse(text, { breaks: true, gfm: true }) as string;
      return DOMPurify.sanitize(rawHtml, { ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'a', 'code', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote'] });
    } catch {
      return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
    }
  }

  // "Today" must roll over at midnight. A module-load constant made the whole UI
  // (week strip, past/future gating, stats cutoffs, workout dates) stay on the
  // launch day until a full reload, while DB writes already used the live date.
  /**
   * A workout that crosses midnight stays on the day it started. If the app is
   * relaunched after midnight with that session still open, keep "today"
   * pinned to the session's day until it is finished or cancelled.
   */
  const INITIAL_TODAY_EPOCH = (() => {
    const now = Date.now();
    const backup = loadBackupRaw();
    if (!backup) return now;
    const realToday = toDateStr(new Date(now));
    if (backup.date === realToday) return now;
    if (judgeBackup(backup, { today: realToday, now, userId: null }) !== 'ok') return now;
    return parseDateStr(backup.date)?.getTime() ?? now;
  })();
  let todayEpoch = $state(INITIAL_TODAY_EPOCH);
  /** True until the first data load decides whether the pinned session resumes. */
  let sessionDayPinPending = toDateStr(new Date(INITIAL_TODAY_EPOCH)) !== toDateStr(new Date());
  let REAL_TODAY = $derived(startOfLocalDay(new Date(todayEpoch)));
  let REAL_TODAY_STR = $derived(toDateStr(REAL_TODAY));
  let TODAY_WEEKDAY = $derived(REAL_TODAY.getDay());
  let todayCheckTimer: ReturnType<typeof setInterval> | null = null;

  /** Recompute "today"; move the selection forward only when it was on the old today. */
  function refreshTodayIfNeeded() {
    // Never roll the day over under a live session: its sets, timer and final
    // log all belong to the day it started on.
    if (workoutState === 'active' || finishSyncPending || skipSyncPending || sessionDayPinPending) return;
    const now = new Date();
    const nextStr = toDateStr(now);
    if (nextStr === REAL_TODAY_STR) return;
    const wasViewingPreviousToday = selectedDateStr === REAL_TODAY_STR;
    todayEpoch = now.getTime();
    if (wasViewingPreviousToday) {
      selectedDate = startOfLocalDay(now);
    }
    workoutState = 'idle';
    resetHeaderWorkoutTimer();

    todayLog = null;
    firstSession();
    if (wasViewingPreviousToday) viewedLog = null;
    const owner = currentUser?.id;
    // The new day may already have a log (another device, or a session crossing midnight).
    if (currentUser) {
      (offlineMode && training.ready ? Promise.resolve(training.logs.filter(row => row.workout_date === nextStr)) : db.getDayLogs(nextStr))
        .then((logs) => {
          if (REAL_TODAY_STR !== nextStr || owner !== currentUser?.id || workoutState !== 'idle') return;
          const log = todayLog = pickSession(logs);
          resolveSessionAfterLoad();
          weekLogs = { ...weekLogs, [nextStr]: log };
          if (selectedDateStr === nextStr) viewedLog = log;
        })
        .catch((err) => console.error('today log refresh after midnight failed', err));
    } else {
      todayLog = null;
    }
  }
  let activeRoutineId = $state<string | null>(null);
  let preloadedRoutineList = $state<UserRoutineListItem[]>([]);
  let preloadedAllRoutines = $state<RoutineWithOwner[]>([]);
  let preloadedBookmarkIds = $state<string[]>([]);
  let activeRoutineIsReadonly = $derived.by(() => {
    if (!activeRoutineId) return false;
    const r = preloadedRoutineList.find((r) => r.id === activeRoutineId);
    return r?.is_readonly === true || r?.source === 'bookmarked';
  });

  /** Full metadata for the active routine (cycle slot plan included). */
  let activeRoutinePlan = $state<ActiveRoutinePlan | null>(null);
  let activeRoutineMeta = $derived.by<ActiveRoutinePlan | UserRoutineListItem | null>(() => {
    if (!activeRoutineId) return null;
    return waits(preloadedRoutineList.find((r) => r.id === activeRoutineId) ?? (activeRoutinePlan?.id === activeRoutineId ? activeRoutinePlan : null));
  });
  /** A cycle that waits is counted from the day it last moved to. The server hears about it when there is a connection. */
  function waits<T extends { id: string; schedule_mode?: string } | null>(row: T): T {
    const held = row?.schedule_mode === 'cycle' ? kit.waiting[row.id] : undefined;
    return held ? { ...row, cycle_anchor_date: held.anchor, moved_on: held.moved } : row;
  }
  let activeRoutineIsCycle = $derived(activeRoutineMeta?.schedule_mode === 'cycle');

  /** User preference blob (theme, haptics, reminders, …). */
  let preferences = $state<Required<AppPreferences>>({ ...DEFAULT_PREFERENCES });
  let preferencesSaveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Several at once. */
  function setPreferences(next: Partial<AppPreferences>) {
    preferences = { ...preferences, ...next } as Required<AppPreferences>;
    queuePreferencesSave();
  }
  function setPreference<K extends keyof AppPreferences>(key: K, value: AppPreferences[K]) {
    preferences = { ...preferences, [key]: value } as Required<AppPreferences>;
    queuePreferencesSave();
  }
  /** Moves a waiting cycle past the days that were missed, and tells the server where it stands now. */
  let cyclePush = '';
  $effect(() => {
    const row = activeRoutineMeta, held = row && kit.waiting[row.id], today = REAL_TODAY_STR;
    // Logs of another device may still be on their way. Without a connection there is nothing better to go by.
    if (!row || !held || row.schedule_mode !== 'cycle' || !hasInitialLoad || !currentUser || !(offlineMode ? training.ready : training.fresh)) return;
    const slots = Array.from({ length: Math.max(1, row.cycle_length ?? 1) }, (_, i) => row.cycle_slots?.[i] ?? null), logs = training.logs;
    untrack(() => {
      const own = new Set(slots), done = new Map<string, string[]>();
      for (const log of logs) if (log.workout_date >= held.from && log.template_id && own.has(log.template_id) && (log.workout_status === 1 || isFinished(log))) done.set(log.workout_date, [...(done.get(log.workout_date) ?? []), log.template_id]);
      const next = catchUp(slots, held, (date) => done.get(date) ?? [], today);
      if (next !== held) kit.setWaiting(row.id, next);
      if (next.anchor === next.sent || offlineMode || cyclePush === next.anchor || activeRoutineIsReadonly) return;
      const anchor = cyclePush = next.anchor, owner = currentUser!.id;
      void db.saveRoutineCycle(row.id, slots.length, anchor, slots).then(() => {
        const now = kit.waiting[row.id];
        if (owner !== currentUser?.id || !now) return;
        changeRevision++;
        kit.setWaiting(row.id, { ...now, sent: anchor });
      }, (err) => console.warn('cycle start not saved', err)).finally(() => { if (cyclePush === anchor) cyclePush = ''; });
    });
  });
  /** Somebody set the day of the cycle elsewhere, such as through the API. That choice wins. */
  function adoptCycles(rows: { id: string; schedule_mode?: string; cycle_anchor_date?: string | null }[], asked: number) {
    for (const row of rows) {
      const held = kit.waiting[row.id], anchor = row.cycle_anchor_date;
      if (held && anchor && row.schedule_mode === 'cycle' && anchor !== held.sent && anchor !== held.anchor && kit.changedAt < asked) kit.setWaiting(row.id, { anchor, sent: anchor, from: REAL_TODAY_STR, moved: REAL_TODAY_STR });
    }
  }
  /** The screen stays on between sets. */
  $effect(() => { void keepAwake(workoutState === 'active' && preferences.keep_awake !== false, isNativeApp() ? noticePlugin.keepAwake : undefined); });
  /** Counts finished rests, so the screen can flash for each. */
  let restsEnded = $state(0);
  let preferenceRevision = 0;
  let preferenceDirty = false;
  let preferenceWriter: symbol | null = null;

  function queuePreferencesSave() {
    if (!currentUser) return;
    preferenceRevision++;
    preferenceDirty = true;
    try { localStorage.setItem('lift:prefs:' + currentUser.id, JSON.stringify(preferences)); } catch { /* Retry in memory. */ }
    if (preferencesSaveTimer) clearTimeout(preferencesSaveTimer);
    preferencesSaveTimer = setTimeout(flushPreferences, 400);
  }

  async function flushPreferences() {
    if (!preferenceDirty || preferenceWriter || !currentUser) return;
    if (preferencesSaveTimer) clearTimeout(preferencesSaveTimer);
    preferencesSaveTimer = null;
    const writer = Symbol();
    preferenceWriter = writer;
    const revision = preferenceRevision;
    try {
      const key = 'lift:prefs:' + currentUser.id, sent = $state.snapshot(preferences);
      await db.savePreferences(sent);
      if (writer === preferenceWriter && revision === preferenceRevision) {
        preferenceDirty = false;
        if (localStorage.getItem(key) === JSON.stringify(sent)) localStorage.removeItem(key);
        cacheRoutine();
      }
    } catch (err) {
      console.warn('Preferences pending sync', err);
    } finally {
      if (writer === preferenceWriter) {
        preferenceWriter = null;
        if (preferenceDirty && !preferencesSaveTimer) {
          preferencesSaveTimer = setTimeout(flushPreferences, revision === preferenceRevision ? 15000 : 400);
        }
      }
    }
  }

  let notificationPermissionHint = $state<string | null>(null);

  $effect(() => {
    setHapticsEnabled(preferences.haptics !== false);
    setSoundsEnabled(preferences.sounds !== false);
  });

  let remindersSyncKey = '';
  /** Set by the settings pages, so checks run only while someone looks. */
  let settingsOpen = $state(false);
  /** Metric whose whole history is on screen. */
  let openStat = $state<string | null>(null);
  let preciseAlarms = $state<boolean|null>(null);
  $effect(()=>{
    if (settingsOpen && canShowLive) void exactAlarmAccess().then(ok=>preciseAlarms=ok);
  });
  const extraReminders = $derived(cleanReminders(preferences.reminder_slots));
  async function changeReminder(index:number, slot:Reminder|null) {
    // The first notification someone wants can be one of these. Ask before scheduling it.
    const allowed = !slot || index < extraReminders.length || !notificationsAvailable() || await ensureNotificationPermission();
    const slots = extraReminders.slice();
    if (slot) slots[Math.min(index,slots.length)] = slot;
    else slots.splice(index,1);
    notificationPermissionHint = allowed ? null : 'Notification permission was denied. Allow notifications for Lift Tracker in Android settings.';
    setPreference('reminder_slots',slots);
  }
  function changeReminderDay(index:number, slot:Reminder, day:number) {
    const days = slot.days.includes(day) ? slot.days.filter(d=>d!==day) : [...slot.days,day];
    if (!days.length) {
      notificationPermissionHint = 'Choose at least one day or remove this reminder.';
      return;
    }
    void changeReminder(index,{...slot,days});
  }
  /** Re-register weekly reminders when their schedule changes (native only). */
  $effect(() => {
    if (!notificationsAvailable() || isAuthLoading || (currentUser && !hasInitialLoad)) return;
    const key = `${preciseAlarms === true}|${JSON.stringify(extraReminders)}|${currentUser?.id}|${preferences.workout_reminders === true}|${preferences.reminder_time}|${(preferences.reminder_days ?? []).join(',')}`;
    if (key === remindersSyncKey) return;
    remindersSyncKey = key;
    void syncWorkoutReminders(
      !!currentUser && preferences.workout_reminders === true,
      preferences.reminder_time,
      preferences.reminder_days ?? [],
      currentUser ? extraReminders : [],
    ).then((ok) => {
      if (key !== remindersSyncKey) return;
      if (!ok && currentUser) {
        notificationPermissionHint = 'Could not sync reminders. Check notification access, then retry.';
      }
    });
  });

  /** What the coach knows. Snapshots, because it keeps answers it already worked out. */
  coaching.give(() => currentUser && hasInitialLoad ? {
    today: REAL_TODAY_STR, logs: training.logs, preferences: $state.snapshot(preferences) as typeof preferences, routine: waits($state.snapshot(activeRoutinePlan) as typeof activeRoutinePlan),
    schedule: $state.snapshot(schedule), templates: $state.snapshot(templates) as Template[], library: $state.snapshot(exerciseLibrary) as Exercise[], readings: $state.snapshot(bodyReadings),
    stats: trackedStats.map((s) => ({ name: s.name, unit: s.unit, values: { ...fullStatHistory[s.id], ...statLogs[s.id] } })),
  } : null);
  /** Plan the coach's notifications again after anything they depend on changed. Android shows them with the app closed. */
  $effect(() => {
    if (!notificationsAvailable()) return;
    void [bodyReadings, statLogs, trackedStats, training.logs, training.ready, coaching.ready, coaching.athlete, coaching.block, schedule, templates, activeRoutinePlan, kit.waiting, kit.place, REAL_TODAY_STR, currentUser, hasInitialLoad];
    if (workoutState === 'active') return;
    const timer = setTimeout(() => {
      if (!currentUser) { void syncCoachNudges([]); return; }
      if (coaching.ready && training.ready && coaching.coach) void syncCoachNudges(planNudges(coaching.coach));
    }, 4000);
    return () => clearTimeout(timer);
  });
  /** One workout of the day is behind you and another is planned: bring it up. */
  $effect(() => {
    void [coaching.ready, training.ready, training.logs, hasInitialLoad, openLog];
    if (coaching.ready && training.ready && hasInitialLoad && coaching.todo.length) untrack(advanceSession);
  });
  let wasTraining = false;
  $effect(() => {
    const now = workoutState === 'active';
    if (now !== wasTraining) workoutRunning(now);
    wasTraining = now;
  });

  async function toggleNotificationPreference(
    key: 'rest_notifications' | 'workout_reminders' | 'live_workout_notification',
    next: boolean,
  ) {
    notificationPermissionHint = null;
    if (!next) {
      setPreference(key, false);
      return;
    }
    if (!notificationsAvailable()) {
      notificationPermissionHint = 'Notifications require the installed Android app.';
      return;
    }
    const granted = await ensureNotificationPermission();
    if (!granted) {
      notificationPermissionHint =
        'Notification permission was denied. Allow notifications for Lift Tracker in Android settings.';
      return;
    }
    if (key === 'workout_reminders' && !preferences.reminder_days.length) {
      setPreference('reminder_days', [TODAY_WEEKDAY]);
    }
    setPreference(key, true);
    void hapticLight();
  }

  function toggleReminderDay(day: number) {
    const current = new Set(preferences.reminder_days ?? []);
    if (current.size === 1 && current.has(day)) {
      notificationPermissionHint = 'Choose at least one day or turn reminders off.';
      return;
    }
    notificationPermissionHint = null;
    if (current.has(day)) current.delete(day);
    else current.add(day);
    setPreference('reminder_days', [...current].sort((a, b) => a - b));
  }

  /** Template assigned to a calendar date, honoring weekly vs. cycle plans. */
  function templateIdForDate(dateStr: string, weekday: number): string | null {
    const known = (id: string | null | undefined) => !!id && templates.some((t) => t.id === id);
    if (dateStr === REAL_TODAY_STR && known(sessionTemplateId)) return sessionTemplateId;
    if (dateStr === REAL_TODAY_STR && daySwap && known(daySwap.templateId)) return daySwap.templateId;
    const planned = coaching.mainOn(dateStr);
    if (planned && (!planned.id || known(planned.id))) return planned.id;
    return plannedTemplateId(dateStr, weekday);
  }

  function plannedTemplateId(dateStr: string, weekday: number): string | null {
    if (activeRoutineMeta?.schedule_mode === 'cycle') {
      // Before the cycle last moved it stood somewhere else, so only the logs can say.
      const moved = kit.waiting[activeRoutineMeta.id]?.moved;
      if (moved && dateStr < moved) return null;
      return resolveRoutineTemplateForDate(activeRoutineMeta, dateStr);
    }
    return scheduleByDay.get(weekday)?.template_id ?? null;
  }

  // Self-update (Android sideload only). Mirrors settings panel UX: centered + blur.
  let showUpdatePrompt = $state(false);
  let updateInfo = $state<UpdateInfo | null>(null);
  let updateDownloadProgress = $state(0);
  /** Once user taps Install we become unclosable until the OS install prompt or failure. */
  let updateInstalling = $state(false);
  let updateError = $state<string | null>(null);
  /** Path returned by native downloadUpdate (e.g. "updates/lift-tracker-update.apk").
   *  Lets us re-attempt *only* the install step after the user grants unknown-sources permission
   *  and returns to the app, without re-downloading or hitting the updateInstalling guard.
   */
  let downloadedApkPath = $state<string | null>(null);

  /** Reactive flag for the pre-download permission gate UI state. */
  let isWaitingForUpdatePermission = $derived(
    updateInstalling &&
    updateDownloadProgress === 0 &&
    !!updateError &&
    /unknown|permission|Install unknown apps/i.test(updateError)
  );

  // Post-update "what's new" shown on first launch of a new binary.
  let showPostUpdate = $state(false);
  let postUpdateVersion = $state('');
  let postUpdateNotes = $state('');
  let updateNotesHtml = $state('');
  let postUpdateNotesHtml = $state('');

  // Parse and sanitize update notes only when one of the update dialogs is shown.
  $effect(() => {
    const notes = updateInfo?.notes ?? '';
    if (!notes) { updateNotesHtml = ''; return; }
    let cancelled = false;
    void renderChangelog(notes).then((html) => { if (!cancelled) updateNotesHtml = html; });
    return () => { cancelled = true; };
  });

  $effect(() => {
    const notes = postUpdateNotes;
    if (!notes) { postUpdateNotesHtml = ''; return; }
    let cancelled = false;
    void renderChangelog(notes).then((html) => { if (!cancelled) postUpdateNotesHtml = html; });
    return () => { cancelled = true; };
  });

  let connectionOk = $state<boolean | null>(null);

  // State
  let selectedDate = $state(startOfLocalDay(new Date(INITIAL_TODAY_EPOCH)));
  let viewedLog = $state<any>(null);
  let weekLogs = $state.raw<Record<string, any | null>>({});
  /** Dates whose log fetch failed — stops the day view from spinning forever. */
  let weekLogLoadErrors = $state<Record<string, true>>({});
  let trackedStats = $state<TrackedStat[]>([]);
  let statLogs = $state<Record<string, Record<string, number>>>({});
  let statLogSnapshots = $state<StatLogSnapshotRow[]>([]);
  let statSaveError = $state<string | null>(null);

  // --- BODY tab: profile, weigh-ins and the sheets that write them ---
  let bodyProfile = $state<BodyProfile>({ sex: null, date_of_birth: null, height_cm: null, activity: null });
  let bodyReadings = $state<BodyReading[]>([]);
  let bodySaveError = $state<string | null>(null);

  // Persisted avatar seed from usernames table. Click the identicon in the user menu to shuffle to a new one.
  let avatarSeed = $state<string | null>(null);
  let avatarShuffleCooldown = $state(false);

  // Load persisted avatar seed whenever we have a logged in user.
  $effect(() => {
    if (currentUser) {
      void loadAvatarSeed();
    } else {
      avatarSeed = null;
    }
  });

  function selectDate(newD: Date) {
    if (!Number.isFinite(newD.getTime())) return;
    const newKey = toDateStr(newD);
    const oldKey = selectedDateStr;
    if (newKey !== oldKey && workoutState !== 'active') {
      activeTimerExerciseId = null;
      activeTimerSetIndex = null;
      countdownSeconds = 0;
      countdownRunning = false;
      clearInterval(countdownTimer);
      clearTimeout(restCountdownTimer);
      clearTimeout(restFadeTimer);
      timerStartTimestamp = null;

      activeTimerTargetSeconds = 0;

      // Switching days must also drop any rest/fade UI tied to the previous day's sets.
      activeRestExerciseId = null;
      activeRestSetIndex = null;
      restCountdownRunning = false;
      restTimerStartTimestamp = null;
      restCurrentTargetSeconds = 0;

      restFadeExerciseId = null;
      restFadeSetIndex = null;
    }
    selectedDate = new Date(newD);
    selectedDate.setHours(0, 0, 0, 0);
  }
  function effectiveAssignmentTemplateId(templateId: string | null): string | null {
    if (!templateId) return null;
    const tpl = templates.find((t) => t.id === templateId);
    return isTemplateAssignable(tpl) ? templateId : null;
  }

  let isLoading = $state(true);
  let bootMessage = $state('Checking session…');
  let isSyncing = $state(false);
  let hasInitialLoad = $state(false);
  let newcomerBootstrapPending = $state(false);

  /** Empty app shell for new sign-ups — skips boot overlay, shows START YOUR ROUTINE immediately. */
  function bootstrapNewcomerAppState() {
    schedule = [];
    templates = [];
    exerciseLibrary = [];

    todayLog = null;
    viewedLog = null;
    weekLogs = {};
    workoutState = 'idle';
    justFinishedStatus = null;
    clearSession();

    hasInitialLoad = true;
    isLoading = false;
    isAuthLoading = false;
    newcomerBootstrapPending = false;
  }

  // Auth state (username + password via Supabase Auth)
  let currentUser = $state<any>(null);
  let cancellationOwner = $derived(currentUser?.id);
  let cancellations = $derived.by(() => {
    const owner = cancellationOwner;
    return owner ? new DraftCancellations(owner, (day,start)=>db.cancelWorkoutDraft(day,start),
      ()=>currentUser?.id===owner) : null;
  });
  let isAuthLoading = $state(true);
  let showBootScreen = $derived(isAuthLoading || (currentUser !== null && isLoading));

  /** One-time startup update checks (Android native only). Non-blocking.
   *  ONLY after the user is logged in (currentUser) AND all their data has finished loading (hasInitialLoad)
   *  AND the main menu is fully visible (post boot, post reveal).
   */
  let didRunStartupUpdateCheck = false;
  $effect(() => {
    if (didRunStartupUpdateCheck) return;
    if (!isNativeApp()) return;

    // Strict guard: must be logged in + data loaded + main UI ready
    if (!currentUser || !hasInitialLoad || isLoading || showBootScreen) return;

    didRunStartupUpdateCheck = true;

    // Small delay so the main menu has time to fully settle and render before the update prompt (or post-update "UPDATED" screen) appears.
    // This prevents it from feeling like "the first thing" on app open.
    setTimeout(() => {
      // Fire and forget — we show modals when data arrives.
      // Errors (e.g. no network, GitHub rate limit) are non-fatal; we just skip the prompt.
      void (async () => {
        try {
          // Post-update changelog takes precedence in presentation order (only shows on fresh binary).
          const post = await checkForPostUpdateChangelog();
          if (post && !showUpdatePrompt) {
            postUpdateVersion = post.version;
            postUpdateNotes = post.notes ?? '';
            showPostUpdate = true;
            return; // don't also nag about "update available" on the same launch
          }

          const info = await shouldShowUpdatePrompt();
          if (info) {
            updateInfo = info;
            updateDownloadProgress = 0;
            updateInstalling = false;
            updateError = null;
            downloadedApkPath = null;
            showUpdatePrompt = true;
          }
        } catch (e) {
          // Silent — update is a nice-to-have. "Failed to fetch" etc. will appear in console only.
          console.error('[updater] startup check failed (non-fatal)', e);
        }
      })();
    }, 250);
  });

  let signingIn = $state(false);
  let authError = $state<string | null>(null);

  async function setAuthError(message: string | null) {
    authError = message;
    if (message) {
      await tick();
    }
  }

  let authMode = $state<'signin' | 'signup'>('signup');
  let authUsername = $state('');
  let authPassword = $state('');
  let authConfirmPassword = $state('');

  let accountBusy = $state(false);
  let accountError = $state<string | null>(null);
  let accountNameEditValue = $state('');
  let changePasswordNew = $state('');
  let changePasswordConfirm = $state('');
  let changePasswordError = $state<string | null>(null);
  let changePasswordSuccess = $state<string | null>(null);
  let changePasswordSubmitReady = $derived(
    !!changePasswordNew && !!changePasswordConfirm,
  );

  let accountDisplayName = $derived(getAuthDisplayName(currentUser));
  let accountCanChangePassword = $derived(canChangePassword(currentUser));
  let accountMemberSince = $derived.by(() => {
    const raw = currentUser?.created_at;
    if (!raw) return '—';
    return new Date(raw).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  });
  let workoutState = $state<'idle' | 'active' | 'done' | 'skipped'>('idle');
  /** Template locked in when START is pressed (finish uses this even if schedule changes). */
  let activeWorkoutTemplate = $state<Template | null>(null);
  /** The routine's template, before today's changes. */
  let sessionBase = $state.raw<Template | null>(null);
  /** Per-set loads and notes, swaps, trims and added exercises for this session only. */
  let sessionDetail = $state.raw<SessionDetail>(emptyDetail());
  /** Stays on screen while a finish is being sent. */
  let finishingTemplate = $state.raw<Template | null>(null);
  let liveTemplate = $derived(activeWorkoutTemplate ?? finishingTemplate);
  /** Finished workouts kept on this device until the server has them. */
  let waitingFinishes = $state.raw<PendingFinish[]>([]);
  let schemaVersion = $state(storedSchemaVersion());
  /** The server can store per-set loads, notes, extra sets and corrections. */
  let detailed = $derived(schemaVersion >= DETAIL_SCHEMA);
  /** The server keeps catalog keys, setup labels, and weight or distance on timed sets. */
  let withCatalog = $derived(schemaVersion >= CATALOG_SCHEMA);
  let units = $derived(preferences.load_units);
  /** Another template for today only. */
  let daySwap = $derived.by((): { date: string; templateId: string } | null => {
    if (swapChoice?.date === REAL_TODAY_STR) return swapChoice.templateId ? { date: swapChoice.date, templateId: swapChoice.templateId } : null;
    const templateId = coaching.swapOn(REAL_TODAY_STR);
    return templateId ? { date: REAL_TODAY_STR, templateId } : null;
  });
  /** Chosen just now, before the database has answered. */
  let swapChoice = $state.raw<{ date: string; templateId: string | null } | null>(null);

  // ---- Several sessions a day ---------------------------------------------------
  // One of today's sessions is on screen: the one running, the next one planned, or the last one done.
  let sessionNo = $state(1);
  /** The workout of this session, when it is not simply the day's own. */
  let sessionTemplateId = $state<string | null>(null);
  let todayLogs = $state.raw<WorkoutHistory[]>([]);
  let sessionKey = $derived(keyOf(REAL_TODAY_STR, sessionNo));
  /** When a workout was finished or skipped here. The next one waits a little, so the result can be looked at or undone. */
  let settledAt = 0;
  const NEXT_SESSION_MS = 10 * 60_000;

  function firstSession() { sessionNo = 1; sessionTemplateId = null; todayLogs = []; settledAt = 0; swapChoice = null; }

  /** Today's log to show, from what the server has, what waits to be sent and what runs on this device. */
  function pickSession(logs: WorkoutHistory[], stay = false): WorkoutHistory | null {
    const byNo = new Map(logs.filter((log) => !(isWorkoutInProgress(log) && cancellations?.has(logKey(log), log.performance_snapshot?.started_at ?? 0))).map((log) => [log.session_no ?? 1, log]));
    for (const item of waitingFinishes) { const n = item.detail.session ?? 1; if (item.date === REAL_TODAY_STR && !isFinished(byNo.get(n))) byNo.set(n, pendingLog(item)); }
    todayLogs = [...byNo.values()];
    if (stay) return byNo.get(sessionNo) ?? null;
    const backup = readActiveSessionBackup(), running = backup?.date === REAL_TODAY_STR ? backup.detail?.session ?? 1 : null;
    // A session this device was in the middle of comes before one that is already done.
    if (running != null && !isFinished(byNo.get(running)) && !logIsSkipped(byNo.get(running) ?? null)) { sessionNo = running; return byNo.get(running) ?? null; }
    const log = dayLog(todayLogs);
    sessionNo = log?.session_no ?? 1;
    return log;
  }

  function advanceSession() {
    if (!currentUser || schemaVersion < SESSION_SCHEMA || finishSyncPending || skipSyncPending || openLog || sessionDayPinPending) return;
    if ((workoutState !== 'done' && workoutState !== 'skipped') || Date.now() - settledAt < NEXT_SESSION_MS) return;
    const next = coaching.todo[0]?.planned?.day, free = nextSession([...todayLogs, ...training.logs], REAL_TODAY_STR);
    if (!next || !free || !templates.some((t) => t.id === next.id)) return;
    clearSession();
    resetHeaderWorkoutTimer();

    justFinishedStatus = null;
    workoutActionError = null;
    trackedReps = {};
    completedTimers = {};
    sessionNo = free;
    sessionTemplateId = next.id;
    workoutState = 'idle';
    applyWorkoutLogLocally(null, REAL_TODAY_STR);
  }

  /** One more workout today, planned or not. Several a day need a server that can tell them apart. */
  function anotherSession(templateId: string): string | null {
    if (!currentUser || finishSyncPending || skipSyncPending) return 'Wait until the last workout is saved.';
    if (workoutState === 'active') return 'Finish or cancel the running workout first.';
    if (workoutState !== 'idle') {
      if (schemaVersion < SESSION_SCHEMA) return 'This server keeps one workout a day.';
      const free = nextSession([...todayLogs, ...training.logs], REAL_TODAY_STR);
      if (!free) return 'Nine workouts is the most a day can hold.';
      clearSession();
      resetHeaderWorkoutTimer();
      justFinishedStatus = null;
      trackedReps = {};
      completedTimers = {};
      sessionNo = free;
      workoutState = 'idle';
      applyWorkoutLogLocally(null, REAL_TODAY_STR);
    }
    workoutActionError = null;
    sessionTemplateId = templateId;
    selectDate(REAL_TODAY);
    return null;
  }

  /** Put one of today's finished workouts on screen. */
  function viewSession(log: WorkoutHistory) {
    if (workoutState === 'active' || finishSyncPending || skipSyncPending) return;
    clearSession();
    sessionNo = log.session_no ?? 1;
    sessionTemplateId = null;
    settledAt = Date.now();
    applyWorkoutLogLocally(log, REAL_TODAY_STR);
    resolveSessionAfterLoad();
  }

  const FREE_NAME = 'FREESTYLE';
  /** A workout with nothing planned. The log still needs a workout to belong to, so one empty workout is kept for it. */
  async function startFree() {
    if (starterBusy) return;
    starterBusy = true;
    workoutActionError = null;
    const owner = currentUser?.id;
    try {
      let template = templates.find((t) => t.name === FREE_NAME && !t.is_readonly && !t.exercises.length);
      if (!template) {
        const routineId = preloadedRoutineList.find((r) => r.id === activeRoutineId && !r.is_readonly)?.id
          ?? preloadedRoutineList.find((r) => !r.is_readonly)?.id ?? (await db.createRoutine('MY ROUTINE')).id;
        const made = await db.createTemplate(routineId, FREE_NAME);
        if (!made) throw new Error('Could not set up a free workout.');
        if (owner !== currentUser?.id) return;
        template = { ...made, exercises: [] };
        templates = [...templates, template];
      }
      const problem = anotherSession(template.id);
      if (problem) { workoutActionError = problem; return; }
      startWorkout(template);
    } catch (err) {
      if (owner === currentUser?.id) workoutActionError = isRetryable(err) ? 'The first free workout needs a connection.' : formatDbError(err);
    } finally {
      starterBusy = false;
    }
  }

  function clearSession() {
    activeWorkoutTemplate = null;
    finishingTemplate = null;
    sessionBase = null;
    sessionDetail = emptyDetail();
    openLift = null;
  }

  let workoutActionError = $state<string | null>(null);
  let justFinishedStatus = $state<'green' | 'yellow' | 'untouched' | null>(null);

  // Data arrays
  let schedule = $state<any[]>([]);
  // schedule rows are sparse until every day has been materialized; never index by array position.
  let scheduleByDay = $derived(new Map<number, any>(schedule.map((s) => [Number(s.day_of_week), s])));
  let templates = $state<Template[]>([]);
  let exerciseLibrary = $state<Exercise[]>([]);
  let todayLog = $state.raw<any>(null);

  /** Sets of the running session, whatever day is on screen. */
  let sessionCounts = $derived.by(() => liveTemplate
    ? liveCounts(liveTemplate, sessionDetail, trackedReps, completedTimers) : { total: 0, done: 0, green: 0 });

  let setCounts = $derived.by(() => {
    if (isViewingToday && useLiveSessionTracking()) return sessionCounts;
    const log = isViewingToday ? todayLogForDisplay() : viewedLog;
    if (log?.workout_snapshot?.exercises?.length && !isWorkoutInProgress(log)) return snapshotCounts(log.workout_snapshot);
    return { total: (activeTemplate?.exercises ?? []).reduce((sum, ex) => sum + (ex.target_sets || 0), 0), done: 0, green: 0 };
  });

  let workoutProgress = $derived(setCounts.total > 0 ? Math.round((setCounts.done / setCounts.total) * 100) : 0);

  let isPerfectDay = $derived(setCounts.total > 0 && setCounts.green === setCounts.total);

  function isSkippedWorkoutView(): boolean {
    if (isViewingToday) {
      if (workoutState === 'idle') return false;
      return workoutState === 'skipped' || (!!todayLog && logIsSkipped(todayLog));
    }
    return logIsSkipped(viewedLog);
  }

  let headerCompletionDisplay = $derived.by((): HeaderCompletionStatus => {
    if (isViewingToday) {
      return (justFinishedStatus ?? todayCompletionStatus) as HeaderCompletionStatus;
    }
    return viewedCompletionStatus as HeaderCompletionStatus;
  });

  let sessionStatus = $derived.by(() => {
    if (isPerfectDay) return 'green';
    if (setCounts.done > 0) return 'yellow';
    return 'neutral';
  });

  function logIsSkipped(log: { is_skipped?: boolean; workout_snapshot?: { skipped?: boolean } } | null) {
    return !!log?.is_skipped || !!log?.workout_snapshot?.skipped;
  }

  let todayCompletionStatus = $derived.by(() => {
    if (workoutState === 'idle') return 'neutral';
    if (workoutState === 'skipped') return 'skipped';
    if (finishSyncPending && justFinishedStatus) return justFinishedStatus;
    if (workoutState === 'active' && isWorkoutInProgress(todayLog)) return 'neutral';
    if (!todayLog) return 'neutral';
    if (logIsSkipped(todayLog)) return 'skipped';
    if (todayLog.workout_snapshot?.is_rest) return 'neutral';
    if (isWorkoutInProgress(todayLog)) return 'neutral';
    const status = snapshotOutcome(todayLog.workout_snapshot);
    if (status === 'untouched') return 'untouched';
    // Any saved today workout (non-rest) with some work logged counts as at least yellow
    return status === 'neutral' ? 'yellow' : status;
  });

  // Timers and Clocks
  let workoutDuration = $state(0);
  let workoutStartedAt = $state<number | null>(null);
  let workoutTimer: any = null;
  let countdownSeconds = $state(0);
  let countdownRunning = $state(false);
  let countdownTimer: any = null;
  let timerStartTimestamp = $state<number | null>(null);

  // Target for the currently active timed set (to compute met in JS for phase capture)
  let activeTimerTargetSeconds = $state(0);
  let activeTimerExerciseId = $state<string | null>(null);
  let activeTimerSetIndex = $state<number | null>(null);

  // Rest timer state (post-set rest countdown, per exercise)
  let activeRestExerciseId = $state<string | null>(null);
  let activeRestSetIndex = $state<number | null>(null);
  let restCountdownSeconds = $state(0);
  let restCountdownRunning = $state(false);
  let restTimerStartTimestamp = $state<number | null>(null);
  let restCurrentTargetSeconds = $state(0);
  let restCountdownTimer: any = null;
  /** Native notification scheduled for the current rest; cancelled when rest stops early. */
  let restNotificationPending = false;

  // Post-log fade-to-rest state (1s visual fade before rest timer UI/countdown starts)
  let restFadeExerciseId = $state<string | null>(null);
  let restFadeSetIndex = $state<number | null>(null);
  let restFadeTimer: any = null;

  // Tracking data maps
  let trackedReps = $state<Record<string, number>>({});
  let completedTimers = $state<Record<string, { result: string; met: boolean; target?: number }>>({});
  let editingSetKey = $state<string | null>(null);
  const REST_START_DELAY_MS = 350;
  let restFadeEndsAt = 0;
  let workoutProgressSaveInFlight = false;
  let workoutProgressSavePending = false;
  /** Bumped on finish/cancel/start so late autosaves cannot overwrite the completed log. */
  let workoutProgressSaveGen = 0;
  /** Keep showing in-memory sets until submitWorkoutSession + loadData finish. */
  let skipSyncPending = $state(false);
  let finishSyncPending = $state(false);

  type HeaderSurfaceStatus = 'green' | 'yellow' | 'skipped' | 'neutral';
  type HeaderCompletionStatus = 'green' | 'yellow' | 'untouched' | 'neutral' | 'skipped';

  // Svelte 5 Derived State
  let selectedDateStr = $derived(toDateStr(selectedDate));
  let selectedWeekday = $derived(selectedDate.getDay());
  /** Date-aware template id — cycle routines resolve by elapsed days, weekly by weekday. */
  let currentDayTemplateId = $derived(templateIdForDate(selectedDateStr, selectedWeekday));
  let activeTemplate = $derived.by(() => {
    const tid = effectiveAssignmentTemplateId(currentDayTemplateId ?? null);
    if (!tid) return null;
    return templates.find((t) => t.id === tid) ?? null;
  });
  let isViewingToday = $derived(selectedDateStr === REAL_TODAY_STR);
  let isFuture = $derived(selectedDateStr > REAL_TODAY_STR);
  let isPastSelected = $derived(selectedDateStr < REAL_TODAY_STR && !isViewingToday);
  let accountCreatedDateStr = $derived.by(() => {
    const raw = currentUser?.created_at;
    if (!raw) return null;
    return toDateStr(new Date(raw));
  });
  let isBeforeAccountCreation = $derived(
    accountCreatedDateStr != null && selectedDateStr < accountCreatedDateStr,
  );
  /** No template on this weekday in the current routine. */
  let isScheduledRestDay = $derived(!activeTemplate && (templates.length > 0 || !!activeRoutineId));
  /** Real workout log for the selected day (completed, skipped, or in progress — not rest). */
  let hasViewedWorkoutLog = $derived(!!viewedLog && !viewedLog.workout_snapshot?.is_rest);
  /** Past day log fetch finished (null = confirmed no log). */
  let isSelectedDayLogResolved = $derived(
    isViewingToday ||
      weekLogs[selectedDateStr] !== undefined ||
      weekLogLoadErrors[selectedDateStr] === true,
  );
  let isSelectedDayLogLoading = $derived(!isViewingToday && !!currentUser && !isSelectedDayLogResolved);
  let isSelectedDayLogError = $derived(
    !isViewingToday &&
      !!currentUser &&
      weekLogs[selectedDateStr] === undefined &&
      weekLogLoadErrors[selectedDateStr] === true,
  );
  /** Past day with no log — includes every day before the account existed. */
  let isPastUnloggedWorkoutDay = $derived(
    isPastSelected &&
      isSelectedDayLogResolved &&
      weekLogs[selectedDateStr] === null &&
      (isBeforeAccountCreation || !!activeTemplate),
  );
  /** Rest day screen: logged rest or scheduled rest with no workout log to show. */
  let isRestDayView = $derived(
    !!viewedLog?.workout_snapshot?.is_rest ||
      (isScheduledRestDay && !hasViewedWorkoutLog && !isBeforeAccountCreation),
  );
  /** Reps/times/weight inputs — only while a live session is running. */
  let workoutExercisesEditable = $derived(
    isViewingToday && workoutState === 'active' && !isFuture,
  );
  let currentWeekDates = $derived.by(() => {
    const base = new Date(selectedDate);
    base.setHours(0, 0, 0, 0);
    const sunday = new Date(base);
    sunday.setDate(base.getDate() - base.getDay());
    const arr: Array<{date: Date; key: string; letter: string; num: number; weekday: number; isRealToday: boolean}> = [];
    for (let i = 0; i < 7; i++) {
      const dt = new Date(sunday);
      dt.setDate(sunday.getDate() + i);
      const k = toDateStr(dt);
      arr.push({
        date: dt,
        key: k,
        letter: DAYS[dt.getDay()],
        num: dt.getDate(),
        weekday: dt.getDay(),
        isRealToday: k === REAL_TODAY_STR,
      });
    }
    return arr;
  });

  // Precompute all per-day data for the week strip once per render.
  // This avoids repeating expensive lookups + function calls inside the Svelte {#each},
  // which helps a lot on lower-powered phones when expanding the week calendar.
  let weekDayData = $derived.by(() => {
    return currentWeekDates.map((dayInfo) => {
      const isSelected = dayInfo.key === selectedDateStr;
      const isRealToday = dayInfo.isRealToday;
      const hasTemplate = !!effectiveAssignmentTemplateId(
        templateIdForDate(dayInfo.key, dayInfo.weekday),
      );
      const isRest = !hasTemplate;
      const dayLog = isRealToday ? todayLog : (weekLogs[dayInfo.key] ?? null);
      const dayHasWorkoutLog = !!dayLog && !dayLog.workout_snapshot?.is_rest;
      const dayDone = isRealToday ? workoutState === 'done' : false;
      const daySkipped = isRealToday
        ? workoutState === 'skipped'
        : logIsSkipped(dayLog);
      const dayCompletion = dayCalendarCompletionStatus(dayLog, isRealToday);

      // Build the dynamic part of the class string once
      const dynamicClasses = [
        (dayDone || (!isRealToday && dayHasWorkoutLog && dayCompletion !== 'neutral' && dayCompletion !== 'skipped' && dayCompletion !== 'untouched'))
          ? (dayCompletion === 'green' ? 'w-cal-green' : dayCompletion === 'untouched' ? 'w-cal-skipped' : 'w-cal-yellow')
          : '',
        (daySkipped || dayCompletion === 'untouched') ? 'w-cal-skipped' : '',
        (isSelected && !isRealToday && !dayDone && !daySkipped && dayCompletion === 'neutral') ? '!bg-app-surface-3 !text-app-fg-primary' : '',
        (isRealToday && !dayDone && !daySkipped) ? '!bg-white !text-black hover:!text-black' : '',
        (isRest && !isSelected && !dayDone && !daySkipped) ? 'text-app-fg-muted' : '',
      ].filter(Boolean).join(' ');

      return {
        dayInfo,
        isSelected,
        isRealToday,
        hasTemplate,
        isRest,
        dayLog,
        dayHasWorkoutLog,
        dayDone,
        daySkipped,
        dayCompletion,
        dynamicClasses,
      };
    });
  });

  let viewedCompletionStatus = $derived.by(() =>
    completionStatusForLog(viewedLog),
  );

  type DayCalendarStatus = 'green' | 'yellow' | 'neutral' | 'untouched' | 'skipped';

  /** Per-day status for week strip (never reuse the selected day's status on other cells). */
  function completionStatusForLog(log: any | null | undefined): DayCalendarStatus {
    if (!log) return 'neutral';
    if (logIsSkipped(log)) return 'skipped';
    if (log.workout_snapshot?.is_rest) return 'neutral';
    if (isWorkoutInProgress(log)) return 'neutral';
    const status = snapshotOutcome(log.workout_snapshot);
    if (status === 'untouched') return 'untouched';
    return status === 'neutral' ? 'yellow' : status;
  }

  function dayCalendarCompletionStatus(
    dayLog: any | null | undefined,
    isRealToday: boolean,
  ): DayCalendarStatus {
    if (isRealToday) return todayCompletionStatus as DayCalendarStatus;
    return completionStatusForLog(dayLog);
  }

  /** Header + routine icons: green / yellow / red(skipped) / neutral */
  let headerSurfaceStatus = $derived.by((): HeaderSurfaceStatus => {
    if (
      isViewingToday &&
      (workoutState === 'skipped' ||
        todayCompletionStatus === 'skipped' ||
        logIsSkipped(todayLog))
    ) {
      return 'skipped';
    }
    if (!isViewingToday && viewedCompletionStatus === 'skipped') return 'skipped';
    if (workoutState === 'active' && isViewingToday) return sessionStatus as HeaderSurfaceStatus;
    const completion = headerCompletionDisplay;
    if (completion === 'untouched' || completion === 'skipped') return 'skipped';
    if (completion === 'green') return 'green';
    if (completion === 'yellow') return 'yellow';
    return 'neutral';
  });

  // Load viewedLog whenever selected date changes (for past/future history)
  $effect(() => {
    if (!currentUser) return;
    const owner = currentUser.id;
    const key = selectedDateStr;
    if (key === REAL_TODAY_STR) {
      viewedLog = todayLog;
      return;
    }
    if (weekLogs[key] !== undefined) {
      viewedLog = weekLogs[key];
      return;
    }
    viewedLog = null;
    if (offlineMode && training.ready) {
      viewedLog = dayLog(training.logs.filter(row => row.workout_date === key));
      weekLogs = { ...weekLogs, [key]: viewedLog };
      weekLogLoadErrors = withoutKey(weekLogLoadErrors, key);
      return;
    }
    db.getLogForDate(key)
      .then((log) => {
        if (owner !== currentUser?.id || weekLogs[key] !== undefined) return;
        if (selectedDateStr === key) {
          viewedLog = log;
        }
        weekLogLoadErrors = withoutKey(weekLogLoadErrors, key);
      })
      .catch((err) => {
        if (owner !== currentUser?.id) return;
        console.error('day log fetch failed', err);
        if (selectedDateStr === key) {
          viewedLog = null;
          weekLogLoadErrors = { ...weekLogLoadErrors, [key]: true };
        }
      });
  });

  function withoutKey<T>(source: Record<string, T>, key: string): Record<string, T> {
    if (!(key in source)) return source;
    const next = { ...source };
    delete next[key];
    return next;
  }

  async function retrySelectedDayLog() {
    const owner = currentUser.id;
    const key = selectedDateStr;
    if (key === REAL_TODAY_STR) return;
    weekLogLoadErrors = withoutKey(weekLogLoadErrors, key);
    try {
      const log = await db.getLogForDate(key);
      if (owner !== currentUser?.id) return;
      weekLogs = { ...weekLogs, [key]: log };
      if (selectedDateStr === key) viewedLog = log;
    } catch (err) {
      if (owner !== currentUser?.id) return;
      console.error('day log retry failed', err);
      weekLogLoadErrors = { ...weekLogLoadErrors, [key]: true };
    }
  }

  // Preload logs for the current visible week eagerly (even when the week dropdown/calendar is collapsed).
  // This ensures the week strip shows correct per-day status immediately, and selecting any day
  // in the week (via strip or arrows) shows the log without "Loading day…" delay or on-demand fetch.
  // The week dropdown will feel instant because data is already there before opening.
  $effect(() => {
    if (!currentUser) return;
    const owner = currentUser.id;
    const visible = currentWeekDates;
    const missing: string[] = [];
    for (const d of visible) {
      const k = d.key;
      if (k === REAL_TODAY_STR) {
        if (weekLogs[k] !== todayLog) {
          weekLogs = { ...weekLogs, [k]: todayLog };
        }
        continue;
      }
      if (!(k in weekLogs)) {
        missing.push(k);
      }
    }
    if (missing.length === 0) return;

    // Small or zero delay for eager preload; was previously deferred only for open animation.
    const delay = 0;

    setTimeout(() => {
      // Re-check visibility in case the user navigated away very quickly
      const stillVisibleNow = new Set(currentWeekDates.map((d) => d.key));
      const stillMissing = missing.filter((k) => stillVisibleNow.has(k) && !(k in weekLogs));
      if (stillMissing.length === 0) return;

      if (owner !== currentUser?.id) return;
      const cachedDays = () => Object.fromEntries(stillMissing.map(day =>
        [day, dayLog(training.logs.filter(row => row.workout_date === day))]));
      (offlineMode && training.ready ? Promise.resolve(cachedDays()) : db.getLogsForDates(stillMissing).catch(err => {
        if (!isRetryable(err) || !training.ready) throw err;
        return cachedDays();
      }))
        .then((logsByDate) => {
          if (owner !== currentUser?.id) return;
          const stillVisible = new Set(currentWeekDates.map((d) => d.key));
          const updates: Record<string, any | null> = {};
          for (const [k, log] of Object.entries(logsByDate)) {
            if (stillVisible.has(k) && !(k in weekLogs)) {
              updates[k] = log;
            }
          }
          if (Object.keys(updates).length > 0) {
            weekLogs = { ...weekLogs, ...updates };
            let nextErrors = weekLogLoadErrors;
            for (const k of Object.keys(updates)) nextErrors = withoutKey(nextErrors, k);
            weekLogLoadErrors = nextErrors;
          }
        })
        .catch((err) => {
          console.error('week log batch fetch failed', err);
          // Mark attempted days as failed so selecting one shows an error + retry
          // instead of an endless "Loading day…" spinner.
          const failed: Record<string, true> = {};
          for (const k of stillMissing) failed[k] = true;
          weekLogLoadErrors = { ...weekLogLoadErrors, ...failed };
        });
    }, delay);
  });

  // Keep viewedLog in sync if weekLogs gets populated for the currently selected day
  $effect(() => {
    const key = selectedDateStr;
    if (key !== REAL_TODAY_STR && weekLogs[key] !== undefined) {
      viewedLog = weekLogs[key];
    }
  });

  function formatTime(totalSeconds: number): string {
    const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
    const seconds = (totalSeconds % 60).toString().padStart(2, '0');
    return `${minutes}:${seconds}`;
  }

  function parseSecondsFromTimeResult(result: string | null | undefined): number {
    if (!result) return 0;
    // New format: MM:SS (or M:SS)
    let match = result.match(/(\d+):(\d{1,2})/);
    if (match) return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
    // Legacy format: 00m00s (or 0m0s)
    match = result.match(/(\d+)m(\d+)s/i);
    if (match) return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
    return 0;
  }

  function durationSecondsFromLog(log: { duration_seconds?: number | null; performance_snapshot?: { duration_seconds?: number }; workout_snapshot?: { duration_seconds?: number } } | null): number {
    if (!log) return 0;
    const raw =
      log.duration_seconds ??
      log.performance_snapshot?.duration_seconds ??
      log.workout_snapshot?.duration_seconds;
    if (raw == null || !Number.isFinite(raw)) return 0;
    return Math.max(0, Math.round(raw));
  }

  function resetHeaderWorkoutTimer() {
    clearInterval(workoutTimer);
    workoutTimer = null;
    workoutDuration = 0;
    workoutStartedAt = null;
  }

  function useLiveSessionTracking() {
    return workoutState === 'active' || finishSyncPending;
  }

  function todayLogForDisplay() {
    if (
      !isViewingToday ||
      workoutState === 'idle' ||
      !todayLog ||
      logIsSkipped(todayLog) ||
      todayLog.workout_snapshot?.is_rest
    ) {
      return null;
    }
    if (finishSyncPending || isWorkoutInProgress(todayLog)) {
      return null;
    }
    return todayLog;
  }

  type SetBubbleStatus = 'empty' | 'green' | 'yellow';

  /** One planned set as the current screen shows it: live, or from a log. */
  function shownSet(exercise: Exercise, index: number): { done: boolean; met: boolean } {
    if (isViewingToday && useLiveSessionTracking()) {
      const key = setKey(exercise.id, index);
      if (exercise.exercise_type === 'time') return { done: !!completedTimers[key], met: !!completedTimers[key]?.met };
      return { done: trackedReps[key] > 0, met: meetsTarget(sessionDetail, exercise, index, trackedReps[key]) };
    }
    const log = isViewingToday ? todayLogForDisplay() : viewedLog;
    return log ? loggedSet(getLoggedEx(log, exercise.id), index) : { done: false, met: false };
  }

  /** The exercises on screen: the running session, the saved log, or the plan. */
  let shownTemplate = $derived.by((): Pick<Template, 'id' | 'name' | 'color' | 'exercises' | 'superset_with_next'> | null => {
    if (isViewingToday && useLiveSessionTracking() && liveTemplate) return liveTemplate;
    const log = isViewingToday ? todayLog : viewedLog;
    if (log?.workout_snapshot?.exercises?.length && !logIsSkipped(log) && !isWorkoutInProgress(log)) {
      return {
        id: log.template_id ?? '', name: log.template_name_snapshot || 'Workout', color: 0,
        exercises: log.workout_snapshot.exercises.map(normalizeLoggedExForList),
      };
    }
    const skipped = isSkippedWorkoutView() && log?.template_id ? templates.find((t) => t.id === log.template_id) : null;
    return skipped ?? activeTemplate;
  });

  /** The finished log on screen, if there is one. */
  let shownLog = $derived.by((): WorkoutHistory | null => {
    const log = isViewingToday ? todayLogForDisplay() : viewedLog;
    return isFinished(log) && log.workout_snapshot?.exercises?.length ? log : null;
  });
  /** Something finished on this day has not reached the server. */
  const isWaiting = (log: WorkoutHistory) => waitingFinishes.some(item => finishKey(item) === logKey(log));

  /** Best and latest earlier results for each exercise on screen, from the whole history. */
  let shownLifts = $derived((shownTemplate?.exercises ?? []).map((ex) => JSON.stringify({ id: ex.id, name: ex.name, catalog_key: ex.catalog_key, setup_label: ex.setup_label, catalog_exercise_id: ex.catalog_exercise_id })).join('\n'));
  let pastResults = $derived.by(() => {
    const logs = training.logs, day = selectedDateStr;
    return new Map(shownLifts.split('\n').filter(Boolean).map((line) => {
      const lift = JSON.parse(line) as Exercise;
      const sessions = exerciseHistory(logs, lift).filter((s) => s.date < day);
      return [lift.id, sessions.length ? { best: records(sessions), last: sessions[sessions.length - 1] } : null] as const;
    }));
  });

  /** A set that beats everything before this day. A first session sets a baseline, not a record. */
  function showPrBadge(exercise: Exercise, loggedEx: WorkoutSnapshotExercise | null): boolean {
    const live = isViewingToday && useLiveSessionTracking();
    if (headerSurfaceStatus === 'skipped' || (!live && !loggedEx)) return false;
    const best = pastResults.get(exercise.id)?.best;
    if (!best) return !training.ready && !live && !!loggedEx?.prs?.length;
    const assisted = variationOf(exercise)?.counts === 'assist';
    if (!live) return (loggedEx!.sets ?? []).some((set) => set.type !== 'warmup' && setRecords(best,
      { kg: set.weight ?? loggedEx!.weight_before ?? 0, reps: set.reps_completed, seconds: set.seconds_completed, distance: set.distance }, assisted).length > 0);
    for (let i = 0; i < setTotal(sessionDetail, exercise); i++) {
      const key = setKey(exercise.id, i);
      if (sessionDetail.sets[key]?.type === 'warmup') continue;
      const set = exercise.exercise_type === 'time' ? { kg: setLoad(sessionDetail, exercise, i) ?? 0, seconds: parseSecondsFromTimeResult(completedTimers[key]?.result), distance: sessionDetail.sets[key]?.distance }
        : { kg: setLoad(sessionDetail, exercise, i) ?? 0, reps: trackedReps[key] };
      if (setRecords(best, set, assisted).length) return true;
    }
    return false;
  }

  /** "60 kg × 8, 8, 7" from the last time this was trained. */
  function lastTimeLine(exercise: Exercise): string {
    const last = pastResults.get(exercise.id)?.last;
    if (!last) return '';
    return describeSets(last, (kg) => formatLoad(kg, units), minutesText, (metres) => formatDistance(metres, units));
  }

  function getSetBubbleStatus(exercise: Exercise, index: number): SetBubbleStatus {
    const set = shownSet(exercise, index);
    return !set.done ? 'empty' : set.met ? 'green' : 'yellow';
  }

  /** For live session only: has this specific set already been logged (has a value)? */
  function isSetLoggedInLive(exerciseId: string, setIndex: number, isTimeEx: boolean): boolean {
    const key = `${exerciseId}-${setIndex}`;
    if (isTimeEx) {
      return !!completedTimers[key];
    }
    return trackedReps[key] > 0;
  }

  /**
   * In live today workout: a set can be logged (hold/activate) only if:
   * - it itself is not yet logged, AND
   * - every set before it has already been logged.
   * This enforces strict sequential logging within an exercise.
   */
  function isSetUnlockedForLogging(exerciseId: string, setIndex: number, isTimeEx: boolean): boolean {
    if (!isViewingToday || !useLiveSessionTracking()) return true;
    if (isSetLoggedInLive(exerciseId, setIndex, isTimeEx)) return true;
    for (let prev = 0; prev < setIndex; prev++) {
      if (!isSetLoggedInLive(exerciseId, prev, isTimeEx)) return false;
    }
    return true;
  }

  /**
   * Future sets (beyond the current next unlogged one) should show as locked.
   * (Previous logged sets are also not "unlocked for new logging" but we show their values.)
   */
  function isFutureSetLockedByOrder(exerciseId: string, setIndex: number, isTimeEx: boolean): boolean {
    if (!isViewingToday || !useLiveSessionTracking()) return false;
    if (isSetLoggedInLive(exerciseId, setIndex, isTimeEx)) return false;
    for (let prev = 0; prev < setIndex; prev++) {
      if (!isSetLoggedInLive(exerciseId, prev, isTimeEx)) return true;
    }
    return false;
  }

  // ============================================================
  // Helpers for new typed workout_snapshot shape (from updated db.ts)
  // Supports legacy snapshots during transition too.
  // ============================================================

  function getLoggedEx(log: any, exId: string) {
    const list = log?.workout_snapshot?.exercises || [];
    return list.find((e: any) => (e.exercise_id || e.id) === exId) || null;
  }

  function hydrateTrackingFromLog(log: any, template: Template | null) {
    const reps: Record<string, number> = {};
    const times: Record<string, { result: string; met: boolean }> = {};

    const perf = log?.performance_snapshot;
    if (perf?.reps) {
      for (const [key, val] of Object.entries(perf.reps)) {
        const n = val as number;
        if (n > 0) reps[key] = n;
      }
    }
    if (perf?.times) {
      for (const [key, entry] of Object.entries(perf.times)) {
        const e = entry as { result: string; target?: number };
        // Tracking keys are `<exercise-uuid>-<set-index>`; UUIDs contain hyphens,
        // so only the final segment is the set index.
        const sep = key.lastIndexOf('-');
        const exId = sep > 0 ? key.slice(0, sep) : key;
        let targetSecs = 0;
        if (e && typeof e === 'object' && e.target != null) {
          // Prefer the exact target that was in effect when this set was logged (frozen in perf for in-progress stability across refresh/template edits)
          targetSecs = e.target;
        } else {
          // Fallback: Prefer targets frozen in the log's snapshot at the time of logging
          const logEx = (log?.workout_snapshot?.exercises ?? []).find((ee: any) => (ee.exercise_id || ee.id) === exId);
          const ex = logEx || template?.exercises?.find((x) => x.id === exId);
          targetSecs =
            ex && ex.exercise_type === 'time'
              ? (ex.target_minutes || 0) * 60 + (ex.target_seconds || 0)
              : 0;
        }
        const secs = parseSecondsFromTimeResult(e.result);
        times[key] = {
          result: e.result,
          met: targetSecs > 0 ? secs >= targetSecs : secs > 0,
          ...(e && typeof e === 'object' && e.target != null ? { target: e.target } : {}),
        };
      }
    }

    for (const ex of log?.workout_snapshot?.exercises ?? []) {
      const exId = ex.exercise_id || ex.id;
      // Use the snapshot ex's own targets (frozen at log time) for met computation
      const targetSecs =
        ex && ex.exercise_type === 'time'
          ? (ex.target_minutes || 0) * 60 + (ex.target_seconds || 0)
          : 0;

      if (ex.sets && Array.isArray(ex.sets)) {
        for (let s = 0; s < ex.sets.length; s++) {
          const key = `${exId}-${s}`;
          const row = ex.sets[s];
          if (
            row?.reps_completed != null &&
            row.reps_completed > 0 &&
            reps[key] === undefined
          ) {
            reps[key] = row.reps_completed;
          }
          if (row?.seconds_completed != null && times[key] === undefined) {
            const secs = row.seconds_completed;
            times[key] = {
              result: formatTime(secs),
              met: targetSecs > 0 ? secs >= targetSecs : secs > 0,
              ...(targetSecs > 0 ? { target: targetSecs } : {}),
            };
          }
        }
      }
    }

    return { reps, times };
  }

  function templateForLog(log: any): Template | null {
    if (log?.template_id) {
      const match = templates.find((t) => t.id === log.template_id);
      if (match) return match;
    }
    if (log?.workout_snapshot?.template_name) {
      const byName = templates.find((t) => t.name === log.workout_snapshot.template_name);
      if (byName) return byName;
    }
    return activeTemplate;
  }

  function templateFromWorkoutLog(log: any): Template | null {
    const existing = templateForLog(log);
    if (existing) return existing;
    const snapEx = log?.workout_snapshot?.exercises;
    if (!snapEx?.length) return activeTemplate;
    return {
      id: log.template_id || 'snapshot',
      routine_id: activeRoutineId ?? '',
      name:
        log.workout_snapshot?.template_name ||
        log.template_name_snapshot ||
        'Workout',
      color: 0,
      exercises: snapEx.map(normalizeLoggedExForList),
    };
  }

  let activeSessionHeartbeat: ReturnType<typeof setInterval> | null = null;

  function ongoingTimerBackupFromState(): OngoingTimerBackup | null {
    if (activeTimerExerciseId == null || activeTimerSetIndex == null) return null;
    // Prefer wall-clock elapsed when running so kill/background mid-second is accurate.
    let secs = countdownSeconds;
    if (countdownRunning && timerStartTimestamp != null) {
      secs = Math.max(0, Math.floor((Date.now() - timerStartTimestamp) / 1000));
    }
    return {
      exerciseId: activeTimerExerciseId,
      setIndex: activeTimerSetIndex,
      countdownSeconds: secs,
      countdownRunning,
      timerStartTimestamp: countdownRunning ? timerStartTimestamp : null,
      targetSeconds: activeTimerTargetSeconds > 0 ? activeTimerTargetSeconds : undefined,
    };
  }

  function activeRestBackupFromState(): ActiveRestBackup | null {
    if (activeRestExerciseId == null || activeRestSetIndex == null) return null;
    let remaining = restCountdownSeconds;
    if (restCountdownRunning && restTimerStartTimestamp != null && restCurrentTargetSeconds > 0) {
      const elapsed = Math.floor((Date.now() - restTimerStartTimestamp) / 1000);
      remaining = Math.max(0, restCurrentTargetSeconds - elapsed);
    }
    return {
      exerciseId: activeRestExerciseId,
      setIndex: activeRestSetIndex,
      remainingSeconds: remaining,
      startTimestamp: restCountdownRunning ? restTimerStartTimestamp : null,
      targetSeconds: restCurrentTargetSeconds,
    };
  }

  function pendingRestBackupFromState(): PendingRestBackup | null {
    if (restFadeExerciseId == null || restFadeSetIndex == null) return null;
    const tpl = activeWorkoutTemplate ?? activeTemplate;
    const ex = tpl?.exercises?.find((e) => e.id === restFadeExerciseId);
    const targetSeconds =
      ex != null ? (ex.rest_minutes || 0) * 60 + (ex.rest_seconds || 0) : 0;
    if (targetSeconds <= 0) return null;
    // Fade is REST_START_DELAY_MS long; we don't store start of fade, so start rest soon.
    return {
      exerciseId: restFadeExerciseId,
      setIndex: restFadeSetIndex,
      targetSeconds,
      startAt: restFadeEndsAt,
    };
  }

  let progressDirty = false;
  let progressRevision = 0;
  const fit: Fit = (ex, snap, planned) => fitLift(ex, kit.place, snap, planned);
  function sessionWeights(template: Template | null | undefined): Record<string, number> {
    return Object.fromEntries((template?.exercises ?? []).flatMap(ex =>
      ex.current_weight != null && (ex.exercise_type === 'reps' || ex.current_weight) ? [[ex.id, ex.current_weight]] : []));
  }

  function writeActiveSessionBackup() {
    // Keyed to the session, not the viewed day: browsing history mid-workout must
    // never drop the crash-safe snapshot.
    if (finishSyncPending || workoutState !== 'active') return;
    const template = activeWorkoutTemplate ?? activeTemplate;
    const payload: ActiveSessionBackup = {
      v: ACTIVE_SESSION_BACKUP_VERSION,
      userId: currentUser?.id ?? null,
      date: REAL_TODAY_STR,
      templateId: template?.id ?? null,
      templateName: template?.name,
      weights: sessionWeights(template),
      detail: sessionDetail,
      unsynced: progressDirty,
      revision: progressRevision,
      noticeAck,
      stoppedAt: stoppedFromNotice,
      trackedReps: { ...trackedReps },
      completedTimers: { ...completedTimers },
      workoutStartedAt: workoutStartedAt ?? Date.now(),
      ongoingTimer: ongoingTimerBackupFromState(),
      activeRest: activeRestBackupFromState(),
      pendingRest: activeRestBackupFromState() ? null : pendingRestBackupFromState(),
    };
    if (!saveBackup(payload) && !workoutActionError) {
      workoutActionError = 'Device storage is unavailable. Keep this session open until it syncs.';
    }
    ensureActiveSessionHeartbeat();
  }

  function readActiveSessionBackup(): ActiveSessionBackup | null {
    return resolveBackup({ today: REAL_TODAY_STR, userId: currentUser?.id });
  }

  function clearActiveSessionBackup() {
    stopActiveSessionHeartbeat();
    clearBackup();
  }

  function ensureActiveSessionHeartbeat() {
    if (typeof window === 'undefined') return;
    if (activeSessionHeartbeat != null) return;
    if (workoutState !== 'active') return;
    // Periodic local snapshot so force-kills still leave a recent backup (timers use wall-clock).
    activeSessionHeartbeat = setInterval(() => {
      if (workoutState !== 'active') {
        stopActiveSessionHeartbeat();
        return;
      }
      writeActiveSessionBackup();
    }, 2500);
  }

  function stopActiveSessionHeartbeat() {
    if (activeSessionHeartbeat != null) {
      clearInterval(activeSessionHeartbeat);
      activeSessionHeartbeat = null;
    }
  }

  /** Recalc wall-clock timers after background/focus and re-snapshot local state. */
  function resyncActiveSessionFromWallClock() {
    if (workoutState !== 'active') return;
    if (workoutStartedAt != null) {
      workoutDuration = Math.max(0, Math.round((Date.now() - workoutStartedAt) / 1000));
    }
    if (activeTimerExerciseId != null && timerStartTimestamp != null && countdownRunning) {
      countdownSeconds = Math.max(0, Math.floor((Date.now() - timerStartTimestamp) / 1000));
    }
    if (activeRestExerciseId != null && restTimerStartTimestamp != null && restCountdownRunning) {
      const elapsed = Math.floor((Date.now() - restTimerStartTimestamp) / 1000);
      const remaining = Math.max(0, restCurrentTargetSeconds - elapsed);
      if (remaining <= 0) {
        // Expired while backgrounded: clear the bar instead of leaving a locked 0:00.
        stopRestTimer();
      } else {
        restCountdownSeconds = remaining;
      }
    }
    writeActiveSessionBackup();
  }

  function applyActiveSessionBackup(backup: ActiveSessionBackup): boolean {
    let template: Template | null =
      backup.templateId != null
        ? templates.find((t) => t.id === backup.templateId) ?? null
        : null;
    if (!template && backup.templateId != null) return false;
    if (!template && backup.templateName) {
      template = templates.find((t) => t.name === backup.templateName) ?? null;
    }
    if (!template) template = activeTemplate;
    if (!template) return false;

    progressRevision = backup.revision ?? 0;
    noticeAck = backup.noticeAck ?? '';
    stoppedFromNotice = backup.stoppedAt;
    progressDirty = !!backup.unsynced;
    sessionBase = $state.snapshot(template) as Template;
    sessionDetail = readDetail(backup.detail);
    activeWorkoutTemplate = applySession(sessionBase, exerciseLibrary, sessionDetail, backup.weights, fit);
    template = activeWorkoutTemplate;
    trackedReps = { ...backup.trackedReps };
    completedTimers = { ...backup.completedTimers };
    workoutState = 'active';
    restoreWorkoutTimerFromLog({
      performance_snapshot: {
        started_at: backup.workoutStartedAt,
        duration_seconds: 0,
      },
    });

    if (backup.ongoingTimer) {
      restoreOngoingExerciseTimer(backup.ongoingTimer, template);
    }
    if (backup.activeRest) {
      restoreActiveRest(backup.activeRest, template);
    } else if (backup.pendingRest) {
      restorePendingRest(backup.pendingRest);
    }
    ensureActiveSessionHeartbeat();
    writeActiveSessionBackup();
    return true;
  }

  function tryRestoreOngoingTimerFromBackup(backup: ActiveSessionBackup | null) {
    if (!backup?.ongoingTimer) return;
    const key = `${backup.ongoingTimer.exerciseId}-${backup.ongoingTimer.setIndex}`;
    if (completedTimers[key]) return;
    restoreOngoingExerciseTimer(
      backup.ongoingTimer,
      activeWorkoutTemplate ?? activeTemplate,
    );
  }

  function restoreActiveRest(r: NonNullable<ActiveSessionBackup['activeRest']>, template: Template | null) {
    if (!r) return;
    activeRestExerciseId = r.exerciseId;
    activeRestSetIndex = r.setIndex;
    const tplEx = template?.exercises?.find((e) => e.id === r.exerciseId);
    const tplRest = (tplEx?.rest_minutes || 0) * 60 + (tplEx?.rest_seconds || 0);
    restCurrentTargetSeconds = r.targetSeconds ?? (tplRest || r.remainingSeconds);
    restCountdownSeconds = r.remainingSeconds;
    restCountdownRunning = !!r.startTimestamp;
    restTimerStartTimestamp = r.startTimestamp;
    if (restCountdownRunning && r.startTimestamp) {
      // resume tick from wall clock
      const elapsed = Math.floor((Date.now() - r.startTimestamp) / 1000);
      restCountdownSeconds = Math.max(0, restCurrentTargetSeconds - elapsed);
      if (restCountdownSeconds > 0) {
        const elapsedMs = Date.now() - r.startTimestamp;

        startRestCountdownInterval();

        writeActiveSessionBackup();
      } else {
        // Rest finished while away — clear cleanly
        stopRestTimer();
      }
    } else if (restCountdownSeconds > 0) {
      // Paused rest (no startTimestamp): keep frozen remaining time visible
      restCountdownRunning = false;
    } else {
      // Nothing left to show (e.g. expiry was persisted before the tab closed).
      stopRestTimer();
    }
  }

  function restorePendingRest(p: PendingRestBackup) {
    if (!p || p.targetSeconds <= 0) return;
    // Count time spent away instead of restarting a full rest interval.
    if (Date.now() >= p.startAt) {
      const remaining = p.targetSeconds - Math.floor((Date.now() - p.startAt) / 1000);
      if (remaining > 0) startRestTimer(p.exerciseId, p.setIndex, remaining);
      return;
    }
    const delay = Math.max(0, p.startAt - Date.now());
    if (restFadeTimer) clearTimeout(restFadeTimer);
    restFadeExerciseId = p.exerciseId;
    restFadeSetIndex = p.setIndex;
    restFadeEndsAt = p.startAt;
    restFadeTimer = setTimeout(() => {
      restFadeTimer = null;
      const stillMatching =
        restFadeExerciseId === p.exerciseId && restFadeSetIndex === p.setIndex;
      restFadeExerciseId = null;
      restFadeSetIndex = null;
      if (stillMatching) {
        const remaining = p.targetSeconds - Math.max(0, Math.floor((Date.now() - p.startAt) / 1000));
        if (remaining > 0) startRestTimer(p.exerciseId, p.setIndex, remaining);
      }
    }, delay);
  }

  function tryRestoreActiveRestFromBackup(backup: ActiveSessionBackup | null) {
    if (!backup) return;
    if (activeRestExerciseId) return;
    const tpl = activeWorkoutTemplate ?? activeTemplate;
    if (backup.activeRest) {
      restoreActiveRest(backup.activeRest, tpl);
    } else if (backup.pendingRest) {
      restorePendingRest(backup.pendingRest);
    }
  }

  function tryRestoreActiveSessionFromStorageAndLog(): boolean {
    const local = readActiveSessionBackup();
    const server = todayLog?.performance_snapshot;
    const backup = local && (!server?.started_at || local.workoutStartedAt === server.started_at)
      && (!todayLog || local.templateId === todayLog.template_id) ? local : null;

    if (todayLog && isWorkoutInProgress(todayLog)) {
      if (applyInProgressSessionFromLog(todayLog)) {
        if (backup && preferLocalDraft(backup, server, trackedReps, completedTimers)) {
          // Local snapshot is ahead of DB (e.g. offline sets) — prefer local.
          applyActiveSessionBackup(backup);
          void persistWorkoutProgressNow();
        } else {
          tryRestoreOngoingTimerFromBackup(backup);
          tryRestoreActiveRestFromBackup(backup);
          ensureActiveSessionHeartbeat();
          writeActiveSessionBackup();
        }
        return true;
      }
    }

    // No in-progress DB row — still recover from localStorage (offline start, etc.).
    if (backup && applyActiveSessionBackup(backup)) {
      void persistWorkoutProgressNow();
      return true;
    }

    return false;
  }

  function restoreWorkoutTimerFromLog(log: any) {
    const perf = log?.performance_snapshot;
    const startedAt = perf?.started_at;
    const elapsed = perf?.duration_seconds ?? 0;
    if (startedAt != null) {
      workoutStartedAt = startedAt;
      workoutDuration = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
    } else {
      workoutStartedAt = Date.now() - elapsed * 1000;
      workoutDuration = elapsed;
    }
    clearInterval(workoutTimer);
    workoutTimer = setInterval(() => {
      if (workoutStartedAt != null) {
        workoutDuration = Math.max(0, Math.round((Date.now() - workoutStartedAt) / 1000));
      }
    }, 1000);
  }

  function applyInProgressSessionFromLog(log: any) {
    const template = templateFromWorkoutLog(log);
    if (!template || (log.template_id && template.id !== log.template_id)) return false;
    progressRevision = log.performance_snapshot?.revision ?? 0;
    progressDirty = false;
    sessionBase = $state.snapshot(template) as Template;
    sessionDetail = readDetail(log.performance_snapshot?.detail);
    activeWorkoutTemplate = applySession(sessionBase, exerciseLibrary, sessionDetail, log.performance_snapshot?.weights, fit);
    const { reps, times } = hydrateTrackingFromLog(log, template);
    trackedReps = reps;
    completedTimers = times;
    workoutState = 'active';
    restoreWorkoutTimerFromLog(log);

    return true;
  }

  function applyWorkoutLogLocally(log: WorkoutHistory | null, dateKey: string) {
    weekLogs = { ...weekLogs, [dateKey]: log };
    if (dateKey === selectedDateStr) viewedLog = log;
    if (dateKey === REAL_TODAY_STR) {
      todayLog = log;
      if (log) todayLogs = [...todayLogs.filter((row) => logKey(row) !== logKey(log)), log];
    }
  }

  // The session owns its working loads. Only a successful finish advances the library.
  function setWorkingWeight(exerciseId: string, kg: number) {
    if (!activeWorkoutTemplate || !workoutExercisesEditable || !(kg >= 0)) return;
    activeWorkoutTemplate = { ...activeWorkoutTemplate, exercises: activeWorkoutTemplate.exercises.map((ex) =>
      ex.id === exerciseId && ex.exercise_type === 'reps' ? { ...ex, current_weight: Math.min(500, kg) } : ex) };
    // The step to the next load depends on this one.
    if (kit.place && sessionBase) activeWorkoutTemplate = applySession(sessionBase, exerciseLibrary, sessionDetail, sessionWeights(activeWorkoutTemplate), fit);
    scheduleWorkoutProgressSave();
  }

  // ---- Changes made to this session only -------------------------------------

  type Lift = { id: string; name: string; catalog_key?: string | null; setup_label?: string | null };
  /** Exercise whose sheet is open. */
  let openLift = $state.raw<Lift | null>(null);
  let sheetBusy = $state(false);
  let sheetError = $state<string | null>(null);
  /** A finished workout on show; `fresh` right after finishing it. */
  let openLog = $state.raw<{ log: WorkoutHistory; fresh: boolean } | null>(null);

  let liveLift = $derived(openLift && workoutExercisesEditable
    ? activeWorkoutTemplate?.exercises.find((ex) => ex.id === openLift?.id) ?? null : null);
  let shownLift = $derived.by((): Exercise | null => {
    if (!openLift) return null;
    const lift = openLift, { id } = lift;
    // An exercise moved to another version keeps its id, so check it is still the lift that was asked for.
    const same = (ex: Exercise) => ex.id === id && (!lift.catalog_key || sameLift(ex, lift));
    return liveLift ?? shownTemplate?.exercises.find(same) ?? exerciseLibrary.find(same) ?? liftFromLogs(lift);
  });

  /** A lift that is no longer in the library still has a history worth reading. */
  function liftFromLogs(lift: Lift): Exercise {
    const last = exerciseHistory(training.logs, lift).at(-1);
    return {
      ...lift, user_id: currentUser?.id ?? '', exercise_type: last?.timed ? 'time' : 'reps', target_sets: last?.targetSets ?? 0,
      target_reps: last?.targetReps ?? 0, target_minutes: 0, target_seconds: 0, rest_minutes: 0, rest_seconds: 0,
      increment: 0, current_weight: last?.workingKg ?? null,
    } as Exercise;
  }

  /** Re-applies today's changes to the plan and saves the draft. */
  function changeSession(next: SessionDetail) {
    if (workoutState !== 'active') return;
    sessionDetail = next;
    if (sessionBase) activeWorkoutTemplate = applySession(sessionBase, exerciseLibrary, next, sessionWeights(activeWorkoutTemplate), fit);
    scheduleWorkoutProgressSave();
  }

  /** Train somewhere else. Loads of lifts that have not started follow the equipment there. */
  function goToPlace(id: string | null) {
    kit.goTo(id);
    if (kit.place) setPreference('gym', kit.place.kit);
    refitSession();
  }
  /** `only` is one lift whose machine was just described. The others keep the weight someone chose. */
  function refitSession(only?: string) {
    if (workoutState !== 'active' || !sessionBase) return;
    const weights = Object.entries(sessionWeights(activeWorkoutTemplate)).filter(([id]) => startedLifts.has(id) || (only && id !== only));
    activeWorkoutTemplate = applySession(sessionBase, exerciseLibrary, sessionDetail, Object.fromEntries(weights), fit);
    scheduleWorkoutProgressSave();
  }

  /** Back to nothing logged for one set. */
  function clearLiveSet(exercise: Exercise, index: number) {
    patchLiveSet(exercise, index, exercise.exercise_type === 'time' ? { seconds: 0 } : { reps: 0 });
  }

  function setSessionNote(note: string) { changeSession({ ...sessionDetail, note }); }
  function setLiftNote(id: string, note: string) { changeSession({ ...sessionDetail, notes: { ...sessionDetail.notes, [id]: note } }); }
  function setLiftPain(id: string, pain: LiftPain | null) { changeSession(patchPain(sessionDetail, id, pain)); }

  function patchLiveSet(exercise: Exercise, index: number, patch: SetPatch) {
    if (!workoutExercisesEditable) return;
    const key = setKey(exercise.id, index);
    const { reps, seconds, ...detail } = patch;
    if (Object.keys(detail).length) sessionDetail = patchSet(sessionDetail, key, detail);
    let added = false;
    if (reps !== undefined) {
      added = !!reps && !trackedReps[key];
      const { [key]: _, ...rest } = trackedReps;
      trackedReps = reps ? { ...rest, [key]: reps } : rest;
    }
    if (seconds !== undefined) {
      added = !!seconds && !completedTimers[key];
      const { [key]: _, ...rest } = completedTimers;
      const target = (exercise.target_minutes || 0) * 60 + (exercise.target_seconds || 0);
      completedTimers = seconds ? { ...rest, [key]: { result: formatTime(seconds), met: seconds >= target, target } } : rest;
    }
    scheduleWorkoutProgressSave();
    if (!added) return;
    playSetLogged();
    void hapticLight();
    if (!activeRestExerciseId && sessionDetail.sets[key]?.type !== 'warmup') restAfterSet(exercise.id, index);
  }

  function addLiveSet(exercise: Exercise, warmup?: { kg: number; reps: number }) {
    const index = setTotal(sessionDetail, exercise);
    if (!workoutExercisesEditable || index >= MAX_SETS_LOGGED) return;
    let next = { ...sessionDetail, extra: { ...sessionDetail.extra, [exercise.id]: (sessionDetail.extra[exercise.id] ?? 0) + 1 } };
    if (warmup) {
      const key = setKey(exercise.id, index);
      next = patchSet(next, key, { type: 'warmup', weight: warmup.kg });
      trackedReps = { ...trackedReps, [key]: warmup.reps };
      playSetLogged();
    }
    changeSession(next);
  }

  function removeLiveSet(exercise: Exercise, index: number) {
    if (activeTimerExerciseId === exercise.id) cancelActiveTimer();
    const timers = removeExtra(sessionDetail, exercise, index, completedTimers).logged;
    const { detail, logged } = removeExtra(sessionDetail, exercise, index, trackedReps);
    trackedReps = logged;
    completedTimers = timers;
    changeSession(detail);
  }

  /** A picked movement becomes one of the person's own exercises before it can hold a log. */
  async function ownExercise(choice: Exercise | Variation, from?: Exercise): Promise<Exercise> {
    if ('exercise_type' in choice) return choice;
    const mine = exerciseLibrary.find((ex) => sameLift(ex, { name: choice.name, catalog_key: choice.key }));
    if (mine) return mine;
    const old = from && variationOf(from);
    const [made] = await db.createExercises([{ ...exerciseFrom(choice), ...(old && from.current_weight ? { current_weight: carryOver(old, choice, from.current_weight) } : {}) }]);
    exerciseLibrary = [...exerciseLibrary, made];
    return made;
  }

  async function changeLifts(change: () => Promise<void>) {
    if (sheetBusy) return;
    sheetBusy = true;
    sheetError = null;
    try {
      await change();
    } catch (err) {
      sheetError = isRetryable(err) ? 'You need a connection to add a new exercise. Your own exercises work offline.' : formatDbError(err);
      void hapticWarning();
    } finally {
      sheetBusy = false;
    }
  }

  /** Forget what was entered for an exercise, and stop its timer or rest. */
  function vacate(id: string): SessionDetail {
    if (activeTimerExerciseId === id) cancelActiveTimer();
    if (activeRestExerciseId === id || restFadeExerciseId === id) stopRestTimer();
    trackedReps = forget(id, trackedReps);
    completedTimers = forget(id, completedTimers);
    return clearLift(sessionDetail, id);
  }

  const swapLift = (exercise: Exercise, to: Exercise | Variation | null) => changeLifts(async () => {
    const own = to && await ownExercise(to, exercise);
    if (workoutState !== 'active' || !activeWorkoutTemplate) return;
    if (own && (activeWorkoutTemplate.exercises.some((ex) => ex.id === own.id) || sessionBase?.exercises.some((ex) => ex.id === own.id && ex.id !== plannedIdFor(sessionDetail, exercise.id))))
      throw new Error(`${own.name} is already part of this workout.`);
    const next = vacate(exercise.id);
    if (next.added.includes(exercise.id)) {
      next.added = next.added.flatMap((id) => id !== exercise.id ? [id] : own ? [own.id] : []);
      // Something that finishes another lift hands over its place and its sets.
      const { [exercise.id]: place, ...after } = next.after ?? {}, { [exercise.id]: sets, ...trim } = next.trim;
      next.after = place && own ? { ...after, [own.id]: place } : after;
      next.trim = sets && own ? { ...trim, [own.id]: sets } : trim;
    } else {
      const planned = plannedIdFor(next, exercise.id);
      const { [planned]: _, ...swaps } = next.swaps;
      next.swaps = own && own.id !== planned ? { ...swaps, [planned]: own.id } : swaps;
      const back = sessionBase?.exercises.find((ex) => ex.id === planned);
      if (!own && back) openLift = { id: back.id, name: back.name };
    }
    changeSession(next);
    if (own) openLift = { id: own.id, name: own.name };
    void hapticSuccess();
  });

  /**
   * The equipment is taken, so do this instead. Sets already logged stay with the lift they were done on;
   * the backup takes the ones that are left. One tap, and one tap to take it back.
   */
  const useBackup = (exercise: Exercise, to: Exercise | Variation) => changeLifts(async () => {
    const own = await ownExercise(to, exercise);
    const live = activeWorkoutTemplate?.exercises.find((ex) => ex.id === exercise.id);
    if (workoutState !== 'active' || !activeWorkoutTemplate || !live) return;
    if (activeWorkoutTemplate.exercises.some((ex) => ex.id === own.id) || sessionBase?.exercises.some((ex) => ex.id === own.id && ex.id !== plannedIdFor(sessionDetail, live.id)))
      throw new Error(`${own.name} is already part of this workout.`);
    const before = { started: workoutStartedAt, detail: sessionDetail, reps: trackedReps, times: completedTimers, template: activeWorkoutTemplate };
    const timed = live.exercise_type === 'time', closed = closeLift<unknown>(sessionDetail, live, timed ? completedTimers : trackedReps);
    if (closed.work && !closed.left) throw new Error('Every set of this one is done.');
    if (!closed.work) {
      const next = vacate(live.id);
      if (next.added.includes(live.id)) {
        const { [live.id]: place, ...after } = next.after ?? {}, { [live.id]: sets, ...trim } = next.trim;
        Object.assign(next, { added: next.added.map((id) => id === live.id ? own.id : id), after: place ? { ...after, [own.id]: place } : after, trim: sets ? { ...trim, [own.id]: sets } : trim });
      } else {
        const planned = plannedIdFor(next, live.id), { [planned]: _, ...swaps } = next.swaps;
        next.swaps = own.id !== planned ? { ...swaps, [planned]: own.id } : swaps;
      }
      changeSession(next);
    } else {
      if (activeTimerExerciseId === live.id) cancelActiveTimer();
      // Rest goes on while walking over, unless its set moved.
      if (Object.keys(closed.logged).some((key) => !(key in (timed ? completedTimers : trackedReps)))) stopRestTimer();
      if (timed) completedTimers = closed.logged as typeof completedTimers; else trackedReps = closed.logged as typeof trackedReps;
      changeSession({ ...closed.detail, added: [...closed.detail.added, own.id], after: { ...closed.detail.after, [own.id]: plannedIdFor(sessionDetail, live.id) }, trim: { ...closed.detail.trim, [own.id]: closed.left } });
    }
    openLift = null;
    selectLift(own.id);
    void hapticSuccess();
    showUndoToast({ label: `${own.name} instead`, onUndo: () => {
      if (workoutState !== 'active' || workoutStartedAt !== before.started) return;
      // Sets logged since then are worth more than the undo.
      if (startedLifts.has(own.id)) { workoutActionError = `${own.name} has sets now. Swap back from its page instead.`; return; }
      if (activeTimerExerciseId === own.id) cancelActiveTimer();
      const others = <T,>(now: Record<string, T>, old: Record<string, T>) => ({ ...forget(live.id, now), ...Object.fromEntries(Object.entries(old).filter(([key]) => !(key in forget(live.id, { [key]: 1 })))) });
      trackedReps = others(trackedReps, before.reps);
      completedTimers = others(completedTimers, before.times);
      sessionDetail = { ...before.detail, sets: others(sessionDetail.sets, before.detail.sets) };
      activeWorkoutTemplate = applySession(sessionBase!, exerciseLibrary, sessionDetail, { ...sessionWeights(activeWorkoutTemplate), ...sessionWeights({ ...before.template, exercises: before.template.exercises.filter((ex) => ex.id === live.id) }) }, fit);
      selectLift(live.id);
      scheduleWorkoutProgressSave();
    } });
  });

  /** What to do when the equipment of a lift is taken. Added to the own exercises right away, so it is there without a signal. */
  async function setBackup(lift: Exercise, to: Exercise | Variation | null) {
    if (!to || 'exercise_type' in to) { kit.setBackup(lift, to); return; }
    kit.setBackup(lift, to);
    const own = await ownExercise(to, lift).catch(() => null);
    if (own) kit.setBackup(lift, own);
  }

  function leaveOutLift(exercise: Exercise) {
    if ((activeWorkoutTemplate?.exercises.length ?? 0) < 2) {
      sheetError = 'This is the only exercise left. Cancel the workout instead.';
      return;
    }
    const next = vacate(exercise.id);
    if (next.added.includes(exercise.id)) next.added = next.added.filter((id) => id !== exercise.id);
    else next.trim = { ...next.trim, [plannedIdFor(next, exercise.id)]: 0 };
    changeSession(next);
    openLift = null;
  }

  const addLift = (choice: Exercise | Variation) => changeLifts(async () => {
    const own = await ownExercise(choice);
    if (workoutState !== 'active' || !activeWorkoutTemplate) return;
    if (activeWorkoutTemplate.exercises.some((ex) => ex.id === own.id) || sessionBase?.exercises.some((ex) => ex.id === own.id))
      throw new Error(`${own.name} is already in today's plan. Restore it from the list above, or swap it back.`);
    changeSession({ ...sessionDetail, added: [...sessionDetail.added, own.id] });
    void hapticSuccess();
  });

  /** The plan with swaps and additions but nothing cut, keyed the way it is shown. */
  let untrimmedSession = $derived(sessionBase
    ? applySession(sessionBase, exerciseLibrary, { ...sessionDetail, trim: {} }, sessionWeights(activeWorkoutTemplate), fit) : null);
  let liveSeconds = $derived(Object.fromEntries(Object.entries(completedTimers).map(([key, row]) => [key, parseSecondsFromTimeResult(row.result)])));
  let shownTrim = $derived(Object.fromEntries(Object.entries(sessionDetail.trim).map(([id, sets]) => [sessionDetail.swaps[id] ?? id, sets])));
  let startedLifts = $derived(new Set([...Object.keys(trackedReps), ...Object.keys(completedTimers)].map((key) => key.slice(0, key.lastIndexOf('-')))));

  function trimSession(trim: Record<string, number>) {
    changeSession({ ...sessionDetail, trim: Object.fromEntries(Object.entries(trim).map(([id, sets]) => [plannedIdFor(sessionDetail, id), sets])) });
  }

  // ---- Finished workouts -----------------------------------------------------

  function showLog(log: WorkoutHistory, fresh = false) {
    if (isFinished(log)) openLog = { log, fresh };
  }

  async function amendLog(exercises: Record<string, { sets: WorkoutSetInput[]; note: string }>, notes: string) {
    const target = openLog?.log;
    if (!target) return;
    const owner = currentUser?.id;
    let saved: WorkoutHistory;
    try {
      saved = await db.amendWorkoutLog(logKey(target), exercises, notes);
    } catch (err) {
      throw new Error(isRetryable(err) ? 'You need a connection to change a saved workout.' : formatDbError(err));
    }
    if (owner !== currentUser?.id) return;
    if (saved.workout_date !== REAL_TODAY_STR || logKey(saved) === sessionKey) applyWorkoutLogLocally(saved, saved.workout_date);
    training.put(logKey(saved), saved);

    if (openLog) openLog = { log: saved, fresh: false };
    // Later sessions may gain or lose a record because of this change.
    void training.sync(true);
  }

  // ---- A different workout for today ------------------------------------------

  let trainableTemplates = $derived(templates.filter((t) => isTemplateAssignable(t)));

  /** Null goes back to the schedule. Kept with the account, so the coach, the API and other devices know. */
  function setDaySwap(templateId: string | null) {
    if (!currentUser) return;
    const date = REAL_TODAY_STR, owner = currentUser.id;

    void hapticLight();
    let request: Promise<unknown>;
    if (sessionNo > 1 && templateId) {
      const item = coaching.todo.find((i) => i.planned?.day?.id === sessionTemplateId)?.planned;
      sessionTemplateId = templateId;
      request = item?.id && !item.main ? coaching.savePlan({ on_date: date, replaces: item.id, template_id: templateId }) : Promise.resolve();
    } else {
      const other = templateId === plannedTemplateId(date, TODAY_WEEKDAY) ? null : templateId;
      swapChoice = { date, templateId: other };
      if (schemaVersion < SESSION_SCHEMA) return;
      request = coaching.swap(date, other).then(() => { if (swapChoice?.templateId === other) swapChoice = null; });
    }
    request.catch((err) => {
      if (owner !== currentUser?.id) return;
      console.warn('change of workout not saved', err);
      workoutActionError = 'This change is not saved yet. It applies until the app closes.';
    });
  }

  function patchExerciseWeights(
    updates: Array<{ id: string; current_weight: number | null }>,
    skipLibraryIds: Set<string> = new Set(),
    sourceTemplateId?: string,
  ) {
    if (!updates.length) return;
    const byId = new Map(updates.map((row) => [row.id, row.current_weight]));
    exerciseLibrary = exerciseLibrary.map((ex) =>
      byId.has(ex.id) && !skipLibraryIds.has(ex.id)
        ? { ...ex, current_weight: byId.get(ex.id) ?? ex.current_weight }
        : ex,
    );
    templates = templates.map((tpl) => ({
      ...tpl,
      exercises: tpl.exercises.map((ex) =>
        byId.has(ex.id) && (skipLibraryIds.has(ex.id) ? tpl.id === sourceTemplateId : !ex.override)
          ? { ...ex, current_weight: byId.get(ex.id) ?? ex.current_weight,
              override: ex.override ? { ...ex.override, current_weight: byId.get(ex.id) ?? ex.current_weight } : ex.override }
          : ex,
      ),
    }));
    if (activeWorkoutTemplate) {
      activeWorkoutTemplate = {
        ...activeWorkoutTemplate,
        exercises: activeWorkoutTemplate.exercises.map((ex) =>
          byId.has(ex.id) ? { ...ex, current_weight: byId.get(ex.id) ?? ex.current_weight } : ex,
        ),
      };
    }
  }

  function scheduleWorkoutProgressSave() {
    if (workoutState !== 'active') return;
    stoppedFromNotice = undefined;
    workoutActionError = null;
    progressDirty = true;
    progressRevision++;
    // Every logged set passes here, so this is where it gets its time. Rest between sets is worked out from it.
    if (schemaVersion >= SMART_SCHEMA) sessionDetail = stampSets(sessionDetail, trackedReps, completedTimers, workoutElapsedSeconds());
    writeActiveSessionBackup();
    void persistWorkoutProgressNow();
  }

  async function persistWorkoutProgressNow() {
    if (workoutState !== 'active' || finishSyncPending) return;
    if (navigator.onLine === false) {
      writeActiveSessionBackup();
      scheduleLoadRetry();
      return;
    }
    if (workoutProgressSaveInFlight) {
      workoutProgressSavePending = true;
      return;
    }

    const saveGen = workoutProgressSaveGen;
    const template = activeWorkoutTemplate ?? activeTemplate;
    if (!template) return;

    const perf = {
      revision: progressRevision,
      weights: sessionWeights(template),
      detail: sessionDetail,
      reps: { ...trackedReps },
      times: Object.fromEntries(
        Object.entries(completedTimers).map(([k, v]) => [
          k,
          v.target != null ? { result: v.result, target: v.target } : { result: v.result },
        ]),
      ),
    };
    const startedAt = workoutStartedAt ?? Date.now();

    workoutProgressSaveInFlight = true;
    try {
      const sessionDate = REAL_TODAY_STR, key = sessionKey;
      await cancellations?.flush();
      if (saveGen !== workoutProgressSaveGen || finishSyncPending) return;
      const refreshed = await db.saveWorkoutProgress(
        template,
        perf,
        workoutElapsedSeconds(),
        startedAt,
        key,
      );
      if (
        saveGen !== workoutProgressSaveGen ||
        workoutState !== 'active' ||
        finishSyncPending ||
        !refreshed
      ) {
        return;
      }
      if (!isWorkoutInProgress(refreshed)) {
        // Another tab finished or skipped this day while a save was in transit.
        applyWorkoutLogLocally(refreshed, sessionDate);
        resolveSessionAfterLoad();
        stopRestTimer();
        cancelProgressRetry();
        return;
      }
      cancelProgressRetry();
      if (!workoutProgressSavePending) {
        progressDirty = false;
        writeActiveSessionBackup();
      }
      applyWorkoutLogLocally(refreshed, REAL_TODAY_STR);
    } catch (err) {
      if (saveGen !== workoutProgressSaveGen || workoutState !== 'active') return;
      if ((err as {code?: string})?.code === 'PT409') {
        workoutActionError = formatDbError(err);
        cancelProgressRetry();
        return;
      }
      // Local snapshot already holds every set; keep retrying the server copy
      // with backoff so a flaky gym connection catches up on its own.
      if (isRetryable(err)) { offlineMode = true; scheduleLoadRetry(); }
      console.warn('workout progress save failed — will retry', err);
      scheduleProgressRetry();
    } finally {
      workoutProgressSaveInFlight = false;
      if (workoutProgressSavePending) {
        workoutProgressSavePending = false;
        void persistWorkoutProgressNow();
      }
    }
  }

  let progressRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let progressRetryDelayMs = 0;

  function scheduleProgressRetry() {
    if (progressRetryTimer || workoutState !== 'active') return;
    progressRetryDelayMs = Math.min(60_000, progressRetryDelayMs ? progressRetryDelayMs * 2 : 3_000);
    progressRetryTimer = setTimeout(() => {
      progressRetryTimer = null;
      void persistWorkoutProgressNow();
    }, progressRetryDelayMs);
  }

  function cancelProgressRetry() {
    if (progressRetryTimer) clearTimeout(progressRetryTimer);
    progressRetryTimer = null;
    progressRetryDelayMs = 0;
  }

  function flushWorkoutProgressSave() {
    void persistWorkoutProgressNow();
  }

  function normalizeLoggedExForList(e: any) {
    if (!e) return e;
    return {
      ...e,
      id: e.exercise_id || e.id,
      current_weight: e.weight_before ?? e.current_weight ?? null,
    };
  }

  function emptyWeekSchedule(uid: string): Array<{ user_id: string; day_of_week: number; template_id: string | null; updated_at: string }> {
    const now = new Date().toISOString();
    return Array.from({ length: 7 }, (_, dow) => ({
      user_id: uid,
      day_of_week: dow,
      template_id: null,
      updated_at: now,
    }));
  }

  function statLogsFromSnapshots(rows: StatLogSnapshotRow[]): Record<string, Record<string, number>> {
    const map: Record<string, Record<string, number>> = {};
    for (const row of rows) {
      if (!map[row.stat_id]) map[row.stat_id] = {};
      map[row.stat_id][row.log_date] = row.value;
    }
    return map;
  }

  function statSnapshotMeta(statId: string): { name: string; unit: string } {
    const active = trackedStats.find((s) => s.id === statId);
    if (active) return { name: active.name, unit: active.unit };
    const snap = statLogSnapshots.find((r) => r.stat_id === statId);
    return { name: snap?.name ?? 'STAT', unit: snap?.unit ?? '' };
  }

  function upsertLocalStatLogSnapshot(
    statId: string,
    logDate: string,
    value: number,
    name: string,
    unit: string,
  ) {
    const idx = statLogSnapshots.findIndex(
      (r) => r.stat_id === statId && r.log_date === logDate,
    );
    if (idx >= 0) {
      statLogSnapshots = statLogSnapshots.map((r, i) =>
        i === idx ? { ...r, value, name, unit } : r,
      );
    } else {
      statLogSnapshots = [
        ...statLogSnapshots,
        { stat_id: statId, log_date: logDate, value, name, unit },
      ];
    }
  }

  function removeLocalStatLogSnapshot(statId: string, logDate: string) {
    if (fullStatHistory[statId]) delete fullStatHistory[statId][logDate];
    statLogSnapshots = statLogSnapshots.filter(
      (r) => !(r.stat_id === statId && r.log_date === logDate),
    );
  }

  // Long histories are loaded only for the chosen metric. Keep edits made during the fetch.
  let fullStatHistory = $state<Record<string, Record<string, number>>>({});
  $effect(() => {
    const id = openStat;
    if (!currentUser || !id) return;
    let cancelled = false;
    const previous = untrack(() => statLogs[id]);
    void db.getMetricHistory(id).then(rows => {
      if (!cancelled && statLogs[id] === previous) {
        fullStatHistory[id] = rows;
        statLogs = { ...statLogs, [id]: { ...rows, ...previous } };
      }
    }).catch(() => {
      if (!cancelled) statSaveError = 'Showing cached measurements. Could not load the full history.';
    });
    return () => { cancelled = true; };
  });

  let starterBusy = $state(false);
  async function startWithExample() {
    if (starterBusy || !currentUser || activeRoutineId) return;
    starterBusy = true;

    const owner = currentUser.id;
    try {
      const routine = await db.importRoutineFromText(starterRoutine(REAL_TODAY.getDay()));
      if (owner !== currentUser?.id) return;
      await db.setActiveRoutine(routine.id);
      if (owner !== currentUser?.id) return;
      await loadData({ preserveSession: true });
      selectDate(REAL_TODAY);
      void hapticSuccess();
    } catch (err) {
      if (owner === currentUser?.id) workoutActionError = isRetryable(err) ? 'You need a connection to set up a routine.' : formatDbError(err);
    } finally {
      starterBusy = false;
    }
  }

  /** Re-pull weigh-ins so a save made on another device shows up without a reload. */
  async function refreshBodyReadings() {
    const owner = currentUser?.id;
    const previous = bodyReadings;
    const previousProfile = bodyProfile;
    try {
      // Load the full history so ALL and long-term trends mean what they say.
      const [readings, profile] = await Promise.all([db.getBodyReadings(), db.getProfile()]);
      if (owner !== currentUser?.id) return;
      if (previous === bodyReadings) {
        bodyReadings = readings;
        if (owner) overlayChanges(owner);
      }
      if (previousProfile === bodyProfile) bodyProfile = profile;
      bodySaveError = null;
    } catch (err) {
      if (owner !== currentUser?.id) return;
      console.warn('[body] refresh failed', err);
      bodySaveError = formatDbError(err);
    }
  }

  function mergeBodyReading(list: BodyReading[], row: BodyReading): BodyReading[] {
    const rest = list.filter((r) => r.id !== row.id);
    return [row, ...rest].sort(
      (a, b) => new Date(b.measured_at).getTime() - new Date(a.measured_at).getTime(),
    );
  }

  /** Throws so the sheet can show the reason next to its own SAVE button. */
  async function persistBodyReading(input: BodyReadingInput) {
    if (input.id?.startsWith('pending-')) throw new Error('Sync this weigh-in before editing it.');
    const owner = currentUser?.id;
    if (!owner) throw new Error('Sign in to save a reading.');
    if ((!input.id || input.id.startsWith('temp-')) && schemaVersion >= OFFLINE_SCHEMA) {
      stage(owner, { kind: 'reading', input: { ...input, profile_snapshot: $state.snapshot(bodyProfile), measured_at: input.measured_at ?? new Date().toISOString() } });
      overlayChanges(owner);
      void flushChanges(owner);
      return;
    }
    const saved = await db.saveBodyReading(input);
    if (currentUser?.id !== owner) return;
    bodyReadings = mergeBodyReading(bodyReadings, saved);
  }

  async function removeBodyReading(reading: BodyReading) {
    try {
      if (reading.id.startsWith('pending-')) throw new Error('Sync this weigh-in before deleting it.');
      await db.deleteBodyReading(reading.id);
    } catch (err) {
      bodySaveError = formatDbError(err);
      void hapticWarning();
      throw err;
    }
    bodyReadings = bodyReadings.filter((r) => r.id !== reading.id);
    showUndoToast({
      label: 'Weigh-in deleted',
      onUndo: () => {
        // Undo restores the data, not the key: the id is server-generated on insert.
        void db
          .saveBodyReading({
            measured_at: reading.measured_at,
            weight_kg: reading.weight_kg,
            heart_rate: reading.heart_rate,
            impedance_ohms: reading.impedance_ohms,
            impedance_source: reading.impedance_source,
            // A restored row that loses its provenance also loses its heart rate.
            captured_version: reading.captured_version,
            source: reading.source,
            device_label: reading.device_label,
          })
          .then((row) => {
            bodyReadings = mergeBodyReading(bodyReadings, row);
            void hapticSuccess();
          })
          .catch((err) => {
            bodySaveError = formatDbError(err);
            void hapticWarning();
          });
      },
    });
  }

  /** Throws so the sheet can retry with its own fields still filled in. */
  async function persistBodyProfile(input: BodyProfileInput) {
    bodyProfile = await db.saveProfile(input);
  }

  function getStatTodayInputValue(statId: string): number {
    return statLogs[statId]?.[REAL_TODAY_STR] ?? 0;
  }

  function setStatTodayInputDraft(statId: string, value: number) {
    const logDate = REAL_TODAY_STR;
    const prev = statLogs[statId] ?? {};
    if (value <= 0) {
      if (prev[logDate] === undefined) return;
      const next = { ...prev };
      delete next[logDate];
      statLogs = { ...statLogs, [statId]: next };
      return;
    }
    statLogs = {
      ...statLogs,
      [statId]: { ...prev, [logDate]: value },
    };
  }

  function persistStatLogEntry(statId: string, logDate: string, raw: number) {
    const value = sanitizeStatLogValue(raw);
    const owner = currentUser?.id;
    if (!owner) return;
    try {
      stage(owner, { kind: 'stat', stat: statId, date: logDate, value });
      overlayChanges(owner);
      void flushChanges(owner);
    } catch {
      statLogs = statLogsFromSnapshots(statLogSnapshots);
      workoutActionError = 'Could not keep this entry. Free up storage and try again.';
    }
  }

  let changes = $state.raw<Change[]>([]);
  let changeWriter: Promise<void> | null = null;
  let changeRevision = 0;

  function overlayChanges(owner: string) {
    changes = pendingChanges(owner);
    for (const row of changes) {
      if (row.kind === 'stat') {
        const meta = statSnapshotMeta(row.stat);
        if (row.value == null) removeLocalStatLogSnapshot(row.stat, row.date);
        else upsertLocalStatLogSnapshot(row.stat, row.date, row.value, meta.name, meta.unit);
      } else {
        const pending = toBodyReading({ ...row.input, user_id: owner, id: 'pending-' + row.id, profile_snapshot: row.input.profile_snapshot ?? bodyProfile });
        if (pending) bodyReadings = mergeBodyReading(bodyReadings, pending);
      }
    }
    statLogs = statLogsFromSnapshots(statLogSnapshots);
  }

  function flushChanges(owner: string): Promise<void> {
    if (changeWriter) return changeWriter;
    const writer = drainChanges(owner).finally(() => {
      if (writer === changeWriter) changeWriter = null;
    });
    return changeWriter = writer;
  }

  async function drainChanges(owner: string) {
    while (currentUser?.id === owner) {
      const row = pendingChanges(owner).find(item => !item.refused);
      if (!row) return;
      try {
        if (navigator.onLine === false) throw new TypeError('Failed to fetch');
        if (row.kind === 'stat') {
          if (row.value == null) await db.deleteStatLog(row.stat, row.date);
          else await db.saveStatLog(row.stat, row.date, row.value);
        } else {
          const { data, error } = await supabase.rpc('deliver_reading', { p_id: row.id, p_data: row.input, p_owner: owner });
          if (error) throw error;
          const saved = toBodyReading(data ?? {});
          if (!saved || saved.user_id !== owner) throw new Error('Unconfirmed reading');
          if (currentUser?.id !== owner) return;
          bodyReadings = mergeBodyReading(bodyReadings.filter(r => r.id !== 'pending-' + row.id), saved);
          void removeUpload(owner, 'reading:' + row.id);
        }
        if (currentUser?.id !== owner) return;
        settle(owner, row);
        changeRevision++;
        cacheRoutine();
      } catch (error) {
        if (currentUser?.id !== owner) return;
        if (isRetryable(error)) {
          offlineMode = true;
          for (const item of pendingChanges(owner)) {
            if (item.kind === 'reading' && !item.refused)
              void enqueue(owner, 'reading:' + item.id, 'reading', { p_id: item.id, p_data: item.input });
          }
          scheduleLoadRetry();
          return;
        }
        settle(owner, row, { ...row, refused: formatDbError(error) });
        if (row.kind === 'reading') void removeUpload(owner, 'reading:' + row.id);
      } finally {
        if (currentUser?.id === owner) changes = pendingChanges(owner);
      }
    }
  }

  function resolveChange(row: Change, discard: boolean) {
    const owner = currentUser?.id;
    if (!owner) return;
    settle(owner, row, discard ? undefined : { ...row, refused: undefined });
    changes = pendingChanges(owner);
    if (discard) void loadData({ preserveSession: true });
    else void flushChanges(owner);
  }

  function persistStatTodayLog(statId: string) {
    persistStatLogEntry(statId, REAL_TODAY_STR, getStatTodayInputValue(statId));
  }

  function deleteStatLogEntry(statId: string, logDate: string) {
    const prevValue = statLogs[statId]?.[logDate] ?? fullStatHistory[statId]?.[logDate];
    persistStatLogEntry(statId, logDate, 0);
    showUndoToast({
      label: 'Deleted log entry',
      onUndo: () => {
        if (prevValue != null) persistStatLogEntry(statId, logDate, prevValue);
      },
    });
  }

  $effect(() => {
    if (!settingsOpen || !currentUser || offlineMode) return;
    connectionOk = null;
    let poll: ReturnType<typeof setTimeout>;
    let request: AbortController | undefined;
    function refresh() {
      clearTimeout(poll);
      request?.abort();
      if (document.hidden) return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 8000);
      void checkConnection(controller.signal).then(ok => {
        clearTimeout(timeout);
        if (controller !== request || document.hidden) return;
        connectionOk = ok;
        poll = setTimeout(refresh, 30000);
      });
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      clearTimeout(poll);
      request?.abort();
      request = undefined;
    };
  });

  type SessionBootstrap = Awaited<ReturnType<typeof db.getSessionBootstrap>>;

  /** Showing cached data because the server could not be reached. */
  let offlineMode = $state(false);
  let lastSyncAt = 0;
  /** Refresh from the server when returning to the app after this long (other devices may have written). */
  const RESUME_SYNC_AFTER_MS = 2 * 60 * 1000;
  let loadRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let loadRetryDelayMs = 0;
  let loadInFlight: Promise<void> | null = null;

  function scheduleLoadRetry() {
    if (loadRetryTimer || !currentUser) return;
    loadRetryDelayMs = Math.min(30_000, loadRetryDelayMs ? loadRetryDelayMs * 2 : 2_000);
    loadRetryTimer = setTimeout(() => {
      loadRetryTimer = null;
      if (!currentUser) return;
      void loadData({ preserveSession: hasInitialLoad });
    }, loadRetryDelayMs);
  }

  function cancelLoadRetry() {
    if (loadRetryTimer) clearTimeout(loadRetryTimer);
    loadRetryTimer = null;
    loadRetryDelayMs = 0;
  }

  /** Reconcile the workout state machine with today's log + local snapshot (initial load only). */
  function resolveSessionAfterLoad() {
    const localBackup = readActiveSessionBackup();
    // Restore when DB says in-progress OR we only have a local snapshot
    // (offline start / first save never reached the server).
    if (logIsSkipped(todayLog)) {
      workoutState = 'skipped';
      clearSession();
      if (localBackup) clearActiveSessionBackup();
    } else if (isWorkoutInProgress(todayLog) || (!!localBackup && !todayLog)) {
      if (!tryRestoreActiveSessionFromStorageAndLog()) {
        workoutState = 'idle';
        clearSession();
        if (localBackup) workoutActionError = 'Could not find the saved workout. Restore its routine before starting another.';
      }
    } else if (!todayLog) {
      workoutState = 'idle';
      clearSession();
    } else {
      // Completed workout for today — drop any leftover active-session snapshot.
      workoutState = 'done';
      clearSession();
      workoutDuration = durationSecondsFromLog(todayLog);
      clearInterval(workoutTimer);
      workoutTimer = null;
      workoutStartedAt = null;
      if (localBackup) clearActiveSessionBackup();
    }
    justFinishedStatus = null;
    if (sessionDayPinPending) {
      sessionDayPinPending = false;
      // Pinned session did not resume — move on to the real today.
      if (workoutState !== 'active') queueMicrotask(refreshTodayIfNeeded);
    }
  }

  const dayLogs = (rows: WorkoutHistory[]) => Object.fromEntries([...new Set(rows.map((row) => row.workout_date))].map((date) => [date, dayLog(rows.filter((row) => row.workout_date === date))]));

  /** A finish still waiting on this device outranks an older draft from the server. */
  function withWaiting(date: string, log: WorkoutHistory | null): WorkoutHistory | null {
    const item = waitingFinishes.find((row) => row.date === date);
    return item && !isFinished(log) ? pendingLog(item) : log;
  }

  /** Full history for records, "last time" and charts, then which features the server supports. */
  function openTraining(userId: string) {
    void training.open(userId);
    const before = schemaVersion;
    void db.getSchemaVersion(true).then(async (version) => {
      if (userId !== currentUser?.id) return;
      schemaVersion = version;
      if (version >= OFFLINE_SCHEMA) void provision(userId, () => currentUser?.id === userId);
      if (version >= COACH_SCHEMA) void coaching.open(userId);
      if (before < SESSION_SCHEMA && version >= SESSION_SCHEMA) kit.open(userId, true);
      if (version < DETAIL_SCHEMA || before >= DETAIL_SCHEMA) return;
      // First contact with an upgraded server: replace the old "targets met" flags with real records.
      await db.refreshRecords();
      await training.sync(true);
    }).catch((err) => console.warn('server version check failed', err));
  }

  function applyBootstrap(boot: SessionBootstrap, opts: { isInitial: boolean; preserveSession: boolean }) {
    schedule = boot.schedule;
    if (currentUser) kit.open(currentUser.id, schemaVersion >= SESSION_SCHEMA);
    templates = boot.templates;
    exerciseLibrary = boot.exerciseLibrary ?? [];
     // server state is now authoritative
    waitingFinishes = currentUser ? pendingFinishes(currentUser.id) : [];
    // Don't let a background sync clobber the in-memory log of a live session.
    if (!finishSyncPending && !(opts.preserveSession && workoutState === 'active')) {
      todayLog = pickSession(boot.todayLogs ?? [], opts.preserveSession && workoutState !== 'skipped' && hasInitialLoad);
    }
    trackedStats = boot.trackedStats ?? [];
    statLogSnapshots = boot.statLogSnapshots ?? [];
    statLogs = statLogsFromSnapshots(statLogSnapshots);
    activeRoutineId = boot.activeRoutineId;
    activeRoutinePlan = boot.activeRoutinePlan ?? null;
    if (!preferenceDirty) {
      preferences = readPreferences(boot.preferences);
      try {
        const pending = currentUser && localStorage.getItem('lift:prefs:' + currentUser.id);
        if (pending) { preferences = readPreferences(JSON.parse(pending)); queuePreferencesSave(); }
      } catch { /* Use the last server preferences. */ }
    }
    preloadedRoutineList = boot.routineList ?? [];
    bodyProfile = boot.bodyProfile;
    bodyReadings = boot.bodyReadings ?? [];
    if (currentUser) overlayChanges(currentUser.id);

    if (opts.isInitial) {
      bootMessage = 'Almost ready…';
    }
    if (!opts.preserveSession && !finishSyncPending) resolveSessionAfterLoad();
    // sync today + week cache + viewed on (re)load
    weekLogs = { ...weekLogs, ...dayLogs(boot.recentLogs ?? []), [REAL_TODAY_STR]: todayLog };
    for (const { date } of waitingFinishes) if (date !== REAL_TODAY_STR) weekLogs[date] = withWaiting(date, weekLogs[date] ?? null);
    if (isViewingToday) viewedLog = todayLog;
  }

  /** Single-flight: overlapping triggers (auth events, online, retry) share one request. */
  function loadData(options: { preserveSession?: boolean } = {}): Promise<void> {
    // A save made while the first load is still running needs a newer answer than that load can give.
    if (loadInFlight) return openedEarly ? loadInFlight.then(() => loadData(options)) : loadInFlight;
    const request = loadDataOnce(options).finally(() => {
      if (loadInFlight === request) loadInFlight = null;
    });
    loadInFlight = request;
    return request;
  }

  /** True from opening on saved data until the server's first answer. */
  let openedEarly = false;

  let lastBoot = $state.raw<SessionBootstrap | null>(null);
  function cacheRoutine() {
    if (!currentUser || !lastBoot || offlineMode || !hasInitialLoad) return;
    saveBootCache(currentUser.id, REAL_TODAY_STR, {
      ...lastBoot, templates, schedule, exerciseLibrary, todayLogs, preferences, trackedStats,
      statLogSnapshots, bodyProfile, bodyReadings: bodyReadings.filter(r=>!r.id.startsWith('pending-')).slice(0,120), activeRoutinePlan, activeRoutineId
    });
  }

  /** Pick up a running workout without a connection; today's log only if it is still today. */
  function openFromCache(userId: string, preserveSession: boolean): boolean {
    const cached = loadBootCache<SessionBootstrap>(userId);
    if (!cached) return false;
    applyBootstrap({ ...cached.data, todayLogs: cached.todayStr === REAL_TODAY_STR ? cached.data.todayLogs : [] }, { isInitial: true, preserveSession });
    lastBoot = cached.data;
    offlineMode = true;
    void training.open(userId);
    if (schemaVersion >= COACH_SCHEMA) void coaching.open(userId);
    if (workoutState === 'active' && stoppedFromNotice && sessionCounts.done) finishWorkout(stoppedFromNotice);
    return true;
  }

  async function loadDataOnce(options: { preserveSession?: boolean } = {}) {
    if (newcomerBootstrapPending && !hasInitialLoad) {
      bootstrapNewcomerAppState();
    }
    const generation = workoutProgressSaveGen;
    let isInitial = !hasInitialLoad;
    let preserveSession = !!options.preserveSession;
    const userId = currentUser?.id ?? null;
    let slow: ReturnType<typeof setTimeout> | undefined;
    if (isInitial) {
      // A weak signal can take half a minute to fail. Don't make the lifter wait for that.
      if (userId) slow = setTimeout(() => {
        if (currentUser?.id !== userId || hasInitialLoad || !openFromCache(userId, preserveSession)) return;
        openedEarly = hasInitialLoad = true;
        isInitial = isLoading = false;
        isSyncing = true;
      }, navigator.onLine === false ? 0 : 1500);
      isLoading = true;
      bootMessage = 'Loading your workout data…';
    } else {
      isSyncing = true;
    }
    try {
      if (navigator.onLine === false) {
        if (isInitial && userId && !openFromCache(userId, preserveSession)) {
          bootMessage = 'Offline — waiting for a connection…';
        } else {
          offlineMode = true;
        }
        scheduleLoadRetry();
        return;
      }
      bootMessage = 'Syncing schedule and templates…';

      const todayStr = REAL_TODAY_STR;
      // One coordinated bootstrap (parallel queries + single activity-light flash)
      await cancellations?.flush().catch(() => {});
      if (!cancellations?.size) await flushFinishes();
      if (userId !== currentUser?.id) return;
      if (userId) await flushChanges(userId);
      if (userId !== currentUser?.id) return;
      const editsAtStart = changeRevision, askedAt = Date.now();
      const prefsAtStart = preferenceRevision;
      const editedBeforeLoad = preferenceDirty;
      const boot = await runDbActivityBatch(() =>
        db.getSessionBootstrap(userId, {
          historyDays: 21,
          statDays: 400,
          includeRoutines: true,
          includeStats: true,
          todayStr,
        }),
      );
      // Signed out / switched account while the request was in flight.
      if ((currentUser?.id ?? null) !== userId) return;
      if (editsAtStart !== changeRevision || todayStr !== REAL_TODAY_STR || generation !== workoutProgressSaveGen) {
        scheduleLoadRetry();
        return;
      }
      clearTimeout(slow);
      // Nothing was started meanwhile, so a session from another device can still be picked up.
      if (openedEarly && workoutState !== 'active') preserveSession = false;
      if (editedBeforeLoad || preferenceRevision !== prefsAtStart) boot.preferences = $state.snapshot(preferences);
      applyBootstrap(boot, { isInitial, preserveSession });
      adoptCycles(boot.routineList ?? [], askedAt);

      lastBoot = boot;
      if (userId) saveBootCache(userId, todayStr, boot);
      offlineMode = false;
      lastSyncAt = Date.now();
      if (cancellations?.size || changes.some(item => !item.refused) || waitingFinishes.some(item => !item.refused)) scheduleLoadRetry();
      else cancelLoadRetry();
      if (userId) openTraining(userId);
      // A session restored from the local snapshot may hold sets the server never saw.
      if (workoutState === 'active') {
        if (isInitial && stoppedFromNotice && sessionCounts.done) finishWorkout(stoppedFromNotice);
        else void persistWorkoutProgressNow();
      }
    } catch (err) {
      console.error('bootstrap failed', err);
      if ((currentUser?.id ?? null) !== userId) return;
      if (isInitial && userId) {
        if (!openFromCache(userId, preserveSession)) {
          bootMessage = navigator.onLine === false ? 'Offline — waiting for a connection…' : 'Can’t reach the server — retrying…';
          // Stay on the boot screen: an empty app would look like lost data and invite
          // duplicate routines. Retry until we have real data.
          scheduleLoadRetry();
          return;
        }
      } else if (!isInitial) {
        offlineMode = true;
      }
      scheduleLoadRetry();
    } finally {
      clearTimeout(slow);
      openedEarly = false;
      if (userId !== currentUser?.id) return;
      isSyncing = false;
      if (isInitial && (hasInitialLoad || offlineMode || workoutState !== 'idle' || !loadRetryTimer)) {
        isLoading = false;
        hasInitialLoad = true;
      } else if (!isInitial) {
        isLoading = false;
      }
    }
  }

  onMount(() => {
    let sessionCheck: AbortController | undefined;
    async function verifyCurrentSession() {
      if (sessionCheck || !currentUser || document.hidden || !navigator.onLine) return;
      const stored = storedSession();
      if (!stored || stored.user.id !== currentUser.id || stored.expired || !stored.accessToken) return;
      const request = new AbortController();
      sessionCheck = request;
      const timeout = setTimeout(() => request.abort(), 8000);
      try {
        if (!(await isSessionRevoked(stored.accessToken, request.signal)) || request.signal.aborted) return;
        if (currentUser?.id !== stored.user.id || storedSession()?.accessToken !== stored.accessToken) return;
        // Auth has already revoked the session. Drop the confirmed token so the
        // SDK can emit SIGNED_OUT without making another network request.
        localStorage.removeItem(AUTH_KEY);
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        if (error) throw error;
        if (!currentUser) void setAuthError('Your session ended. Sign in or create a new account.');
      } catch (error) {
        console.error('Clearing the revoked session failed', error);
      } finally {
        clearTimeout(timeout);
        sessionCheck = undefined;
      }
    }

    // Load the persisted auth preference (signup for first install, signin thereafter)
    loadPreferredAuthMode();
    dropOldCopies();

    refreshTodayIfNeeded();
    todayCheckTimer = setInterval(() => {
      refreshTodayIfNeeded();
      if (!document.hidden) advanceSession();
      void verifyCurrentSession();
    }, 30_000);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      void (async () => {
        // Never await another auth network call inside onAuthStateChange — Supabase
        // holds the auth lock and getUser() can deadlock the callback.
        const previousOwner = currentUser?.id;
        // No session at start can also mean the token could not be renewed without a connection.
        currentUser = session?.user ?? (event === 'INITIAL_SESSION' ? storedSession()?.user : null) ?? null;
        if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          void verifyCurrentSession();
        }
        if (previousOwner !== currentUser?.id) {
          if (previousOwner) {
            clearBootCache(previousOwner);
            void removeUpload(previousOwner);
            void snapshot.remove('history:' + previousOwner);
            void snapshot.remove('coach:' + previousOwner);
            training.forget();
            kit.forget();
            void coaching.forget();
          }
          diagnostics.clear();

          loadInFlight = null;
          workoutProgressSaveGen++;
          cancelProgressRetry();
          if (preferencesSaveTimer) clearTimeout(preferencesSaveTimer);
          preferencesSaveTimer = null;
          preferenceWriter = null;
          preferenceDirty = false;
          preferenceRevision++;
        }
        if (event === 'SIGNED_IN' && currentUser?.id === previousOwner && hasInitialLoad) return;

        if (
          event === 'INITIAL_SESSION' ||
          event === 'SIGNED_IN' ||
          event === 'SIGNED_OUT' ||
          event === 'TOKEN_REFRESHED'
        ) {
          isAuthLoading = false;
        }

        if ((previousOwner && previousOwner !== currentUser?.id) || !currentUser) {
          loadInFlight = null;
          if (preferencesSaveTimer) clearTimeout(preferencesSaveTimer);

          progressDirty = false;
          workoutProgressSaveGen++;
          cancelProgressRetry();
          stopRestTimer();

          resetHeaderWorkoutTimer();
          clearInterval(countdownTimer);
          activeTimerExerciseId = null;
          activeTimerSetIndex = null;
          countdownRunning = false;

          finishSyncPending = false;
          clearSession();
          trackedReps = {};
          completedTimers = {};

          bodyProfile = { sex:null, date_of_birth:null, height_cm:null, activity:null };
          bodyReadings = [];
          trackedStats = [];
          statLogSnapshots = [];
          statLogs = {};
          fullStatHistory = {};

          preferences = { ...DEFAULT_PREFERENCES };
          activeRoutineId = null;
          activeRoutinePlan = null;
          preloadedRoutineList = [];
          preloadedAllRoutines = [];
          schedule = [];
          templates = [];
          exerciseLibrary = [];

          todayLog = null;
          viewedLog = null;
          weekLogs = {};
          workoutState = 'idle';
          justFinishedStatus = null;
          waitingFinishes = [];
          changes = [];
          changeWriter = null;
          firstSession();
          lastBoot = null;
          openLog = null;

          hasInitialLoad = false;
          isLoading = false;
          newcomerBootstrapPending = false;
          bootMessage = 'Checking session…';
          // Don't leak in-progress sets across accounts on this device.
          if (event === 'SIGNED_OUT') {
            clearActiveSessionBackup();
            clearBootCache();
            training.forget();
            kit.forget();
            void coaching.forget();
          }
          cancelLoadRetry();
          offlineMode = false;
        }

        if (currentUser && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
          void savePreferredAuthMode('signin');
          if (newcomerBootstrapPending) {
            bootstrapNewcomerAppState();
            void loadData({ preserveSession: true });
          } else if (!hasInitialLoad) {
            bootMessage = 'Welcome back — loading data…';
            loadData();
          } else {
            void loadData({ preserveSession: true });
          }
        }
      })();
    });

    // Renewing an expired token can take half a minute on a bad connection. Open right away as the person this device knows.
    const known = storedSession();
    if (known?.expired) {
      currentUser = known.user;
      isAuthLoading = false;
      void loadData();
    }

    void (async () => {
      try {
        await supabase.auth.getSession();
      } catch (e) {
        console.error('getSession failed', e);
        isAuthLoading = false;
      }
    })();

    const persistOnBackground = () => {
      cacheRoutine();
      if (currentUser && finishSyncPending) {
        for (const item of pendingFinishes(currentUser.id)) if (!item.refused) backgroundFinish(item);
      }
      void flushPreferences();
      if (workoutState !== 'active') return;
      writeActiveSessionBackup();
      flushWorkoutProgressSave();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        persistOnBackground();
      } else if (document.visibilityState === 'visible') {
        void verifyCurrentSession();
        if (canShowLive && workoutState === 'active') noticeRefresh++;
        refreshTodayIfNeeded();
        resyncActiveSessionFromWallClock();
        advanceSession();
        if (currentUser && hasInitialLoad && (offlineMode || Date.now() - lastSyncAt > RESUME_SYNC_AFTER_MS)) {
          void loadData({ preserveSession: true });
        }
      }
    };
    const onOffline = () => {
      if (!currentUser) return;
      cacheRoutine();
      if (hasInitialLoad) offlineMode = true;
      if (workoutState === 'active') writeActiveSessionBackup();
      scheduleLoadRetry();
    };
    const onOnline = () => {
      void verifyCurrentSession();
      void cancellations?.flush().catch(() => {});
      void flushPreferences();
      if (!currentUser) return;
      if (loadRetryTimer || offlineMode || waitingFinishes.length || changes.length) {
        cancelLoadRetry();
        void loadData({ preserveSession: hasInitialLoad });
      }
      if (workoutState === 'active') {
        cancelProgressRetry();
        void persistWorkoutProgressNow();
      }
    };
    const onPageHide = () => {
      persistOnBackground();
    };
    const onFreeze = () => {
      persistOnBackground();
    };
    // beforeunload: best-effort last write (localStorage is sync; network flush may not complete).
    const onBeforeUnload = () => {
      writeActiveSessionBackup();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    // Page Lifecycle API (Chrome): fire when the page is frozen in the background.
    document.addEventListener('freeze', onFreeze);
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);

    return () => {
      sessionCheck?.abort();
      if (todayCheckTimer) {
        clearInterval(todayCheckTimer);
        todayCheckTimer = null;
      }
      subscription.unsubscribe();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('freeze', onFreeze);
      window.removeEventListener('beforeunload', onBeforeUnload);
      preferenceWriter = null;
      if (preferencesSaveTimer) clearTimeout(preferencesSaveTimer);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      cancelLoadRetry();
      cancelProgressRetry();
      // Last chance while the component tears down.
      writeActiveSessionBackup();
      stopActiveSessionHeartbeat();
    };
  });
  onDestroy(() => {
    writeActiveSessionBackup();
    flushWorkoutProgressSave();
    stopActiveSessionHeartbeat();
    clearInterval(workoutTimer);
    clearInterval(countdownTimer);
    timerStartTimestamp = null;
  });

  function startWorkout(chosen?: Template) {
    if (!currentUser || !isViewingToday || workoutState !== 'idle' || finishSyncPending || skipSyncPending) return;
    const template = chosen ?? activeTemplate;
    if (!template) {
      workoutActionError = 'Pick a workout to start.';
      return;
    }
    workoutActionError = null;

    progressDirty = true;
    progressRevision = 1;
    noticeAck = '';
    stoppedFromNotice = undefined;
    sessionBase = $state.snapshot(template) as Template;
    const plan = coaching.planFor(template.id, REAL_TODAY_STR);
    sessionDetail = { ...emptyDetail(), ...(plan ? { plan } : {}), ...(sessionNo > 1 ? { session: sessionNo } : {}), ...(schemaVersion >= SESSION_SCHEMA ? { start: coaching.startOf(template.id) } : {}) };
    activeWorkoutTemplate = plan || kit.place ? applySession(sessionBase, exerciseLibrary, sessionDetail, undefined, fit) : sessionBase;
    workoutProgressSaveGen++;
    cancelProgressRetry();
    finishSyncPending = false;
    workoutState = 'active';
    trackedReps = {};
    completedTimers = {};
    stopRestTimer();
    workoutDuration = 0;
    workoutStartedAt = Date.now();
    if (canShowLive && preferences.live_workout_notification !== false) {
      const owner = currentUser.id;
      const start = workoutStartedAt;
      void ensureNotificationPermission().then(granted=>{
        if (currentUser?.id !== owner || workoutStartedAt !== start) return;
        if (granted) noticeRefresh++;
        else notificationPermissionHint = 'Allow notifications in Android settings to see live workout progress.';
      });
    }
    clearInterval(workoutTimer);
    clearInterval(countdownTimer);
    activeTimerExerciseId = null;
    activeTimerSetIndex = null;
    countdownSeconds = 0;
    countdownRunning = false;
    timerStartTimestamp = null;

    activeTimerTargetSeconds = 0;

    justFinishedStatus = null;
    workoutTimer = setInterval(() => {
      if (workoutStartedAt != null) {
        workoutDuration = Math.max(0, Math.round((Date.now() - workoutStartedAt) / 1000));
      }
    }, 1000);

    writeActiveSessionBackup();
    ensureActiveSessionHeartbeat();
    void persistWorkoutProgressNow();
    void hapticLight();
  }

  /** DB rejects duration_seconds = 0 on completed workouts. */
  function workoutElapsedSeconds(): number {
    const seconds =
      workoutStartedAt != null
        ? Math.round((Date.now() - workoutStartedAt) / 1000)
        : workoutDuration;
    return Math.max(1, seconds);
  }

  function applyCancelWorkoutState() {
    const started = workoutStartedAt;
    const owner = currentUser?.id;
    const key = sessionKey;
    workoutProgressSavePending = false;
    workoutProgressSaveGen++;
    cancelProgressRetry();
    finishSyncPending = false;
    clearActiveSessionBackup();
    workoutState = 'idle';
    clearSession();
    workoutActionError = null;
    trackedReps = {};
    completedTimers = {};
    stopRestTimer();
    if (isViewingToday && todayLog && isWorkoutInProgress(todayLog)) {
      todayLog = null;
      weekLogs = { ...weekLogs, [REAL_TODAY_STR]: null };
      viewedLog = null;
    }
    // Cancel even when the first autosave has not returned yet.
    if (started != null && owner) {
      const generation = workoutProgressSaveGen;
      void cancellations?.cancel(key, started).catch(err => {
        if (owner === currentUser?.id && generation === workoutProgressSaveGen) workoutActionError = formatDbError(err);
      });
    }
    resetHeaderWorkoutTimer();

    clearInterval(countdownTimer);
    countdownSeconds = 0;
    countdownRunning = false;
    activeTimerExerciseId = null;
    activeTimerSetIndex = null;
    timerStartTimestamp = null;

    activeTimerTargetSeconds = 0;

    justFinishedStatus = null;
  }

  function finishWorkout(stoppedAt?:number) {
    if (!currentUser || workoutState !== 'active' || finishSyncPending || skipSyncPending) return;
    const template = activeWorkoutTemplate ?? activeTemplate;
    if (!template) {
      workoutActionError = 'No template to log this workout against.';
      return;
    }

    workoutActionError = null;
    saveActiveTimerIfAny();
    if (sessionCounts.done === 0 && !startedLifts.size) {
      workoutActionError = 'Log a set first, or cancel to discard this session.';
      return;
    }

    stoppedAt ??= stoppedFromNotice;
    const elapsed = stoppedAt && workoutStartedAt
      ? Math.max(1,Math.round((stoppedAt-workoutStartedAt)/1000)) : workoutElapsedSeconds();
    const sessionStartedAt = workoutStartedAt;
    workoutDuration = elapsed;

    clearInterval(workoutTimer);
    workoutTimer = null;
    workoutStartedAt = null;

    const snapshot = {
      reps: { ...trackedReps },
      times: { ...completedTimers },
    };
    const duration = elapsed;
    const counts = liveCounts(template, sessionDetail, trackedReps, completedTimers);
    const justFinished = counts.done === 0 && counts.total > 0 ? 'untouched' : counts.total > 0 && counts.green === counts.total ? 'green' : 'yellow';
    const rollbackBackup: ActiveSessionBackup = {
      date: REAL_TODAY_STR,
      templateId: template.id,
      templateName: template.name,
      weights: sessionWeights(template),
      detail: sessionDetail,
      unsynced: true,
      revision: progressRevision,
      noticeAck,
      stoppedAt: stoppedFromNotice,
      trackedReps: snapshot.reps,
      completedTimers: snapshot.times,
      workoutStartedAt: sessionStartedAt ?? Date.now() - elapsed * 1000,
      ongoingTimer: ongoingTimerBackupFromState(),
      activeRest: activeRestExerciseId && activeRestSetIndex != null ? {
        exerciseId: activeRestExerciseId,
        setIndex: activeRestSetIndex,
        remainingSeconds: restCountdownSeconds,
        startTimestamp: restCountdownRunning ? restTimerStartTimestamp : null,
        targetSeconds: restCurrentTargetSeconds,
      } : null,
    };

    const item: PendingFinish = {
      owner: currentUser.id,
      date: REAL_TODAY_STR,
      template: $state.snapshot(template) as Template,
      reps: snapshot.reps,
      times: snapshot.times,
      detail: sessionDetail,
      duration,
      startedAt: rollbackBackup.workoutStartedAt,
      revision: progressRevision,
    };
    // On the device first. From here a lost connection or a closed app cannot undo the finish.
    const kept = queueFinish(item);

    justFinishedStatus = justFinished;
    workoutProgressSavePending = false;
    workoutProgressSaveGen++;
    cancelProgressRetry();
    // Keep a recoverable copy until the server acknowledges completion.
    saveBackup({ ...rollbackBackup, v: ACTIVE_SESSION_BACKUP_VERSION, userId: currentUser?.id });
    stopActiveSessionHeartbeat();
    finishSyncPending = true;
    settledAt = Date.now();
    stopRestTimer();
    finishingTemplate = template;
    activeWorkoutTemplate = null;
    openLift = null;

    workoutState = 'done';

    void syncWorkoutFinish(item, rollbackBackup, kept);
  }

  async function syncWorkoutFinish(item: PendingFinish, rollbackBackup: ActiveSessionBackup, kept: boolean) {
    const { template, date: sessionDate, owner } = item, key = finishKey(item);
    const opGen = workoutProgressSaveGen;
    let succeeded = false;
    try {
      await cancellations?.flush();
      if (owner !== currentUser?.id || opGen !== workoutProgressSaveGen) return;
      if (kept && (offlineMode || navigator.onLine === false)) throw new TypeError('Failed to fetch');
      const result = await sendFinish(item);
      if (owner !== currentUser?.id || opGen !== workoutProgressSaveGen) return;
      dropFinish(owner, key);
      void removeUpload(owner, 'finish:' + key);
      shareWorkout(item);
      applyWorkoutLogLocally(result.workout, sessionDate);
      training.put(key, result.workout);
      const overrideIds = new Set(
        (template.exercises || []).filter((ex) => !!ex.override).map((ex) => ex.id),
      );
      patchExerciseWeights(result.updatedExercises, overrideIds, template.id);
      cacheRoutine();
      if (result.replayed || template.exercises.some(ex => ex.exercise_type === 'time' && ex.increment > 0)) {
        void loadData({ preserveSession: true });
      }
      if (opGen !== workoutProgressSaveGen) return;
      succeeded = true;
      void hapticSuccess();
      playWorkoutComplete();
      showLog(result.workout, true);
    } catch (err) {
      if (owner !== currentUser?.id || opGen !== workoutProgressSaveGen) return;
      if (kept && isRetryable(err)) {
        offlineMode = true;
        backgroundFinish(item);
        // Safe on this device. It goes out with the next successful load.
        const log = pendingLog(item);
        applyWorkoutLogLocally(log, sessionDate);
        training.put(key, log);
        waitingFinishes = pendingFinishes(owner);
        scheduleLoadRetry();
        succeeded = true;
        void hapticSuccess();
        playWorkoutComplete();
        showLog(log, true);
        return;
      }
      dropFinish(owner, key);
      void removeUpload(owner, 'finish:' + key);
      console.error('finish workout failed', err);
      playError();
      void hapticError();
      workoutActionError = formatDbError(err);
      if (applyActiveSessionBackup(rollbackBackup)) {
        writeActiveSessionBackup();
      } else {
        workoutState = 'active';
        activeWorkoutTemplate = template;
        sessionBase = template;
        trackedReps = { ...item.reps };
        completedTimers = { ...item.times };
        restoreWorkoutTimerFromLog({
          performance_snapshot: {
            started_at: rollbackBackup.workoutStartedAt,
            duration_seconds: 0,
          },
        });

        if (rollbackBackup.ongoingTimer) {
          restoreOngoingExerciseTimer(rollbackBackup.ongoingTimer, template);
        }
        writeActiveSessionBackup();
      }
    } finally {
      if (owner !== currentUser?.id || opGen !== workoutProgressSaveGen) return;
      finishSyncPending = false;
      justFinishedStatus = null;
      finishingTemplate = null;
      if (succeeded) {
        clearSession();
        const fromLog = durationSecondsFromLog(todayLog);
        if (fromLog > 0) workoutDuration = fromLog;

        clearActiveSessionBackup();
      }
    }
  }

  const finishPerformance = (item: PendingFinish) => ({
    reps: item.reps, times: item.times, detail: item.detail, started_at: item.startedAt, revision: item.revision
  });
  const sendFinish = (item: PendingFinish) => db.submitWorkoutSession(item.template,
    finishPerformance(item), item.duration, finishKey(item));

  function backgroundFinish(item: PendingFinish) {
    if (schemaVersion < OFFLINE_SCHEMA || cancellations?.size || currentUser?.id !== item.owner) return;
    const key = finishKey(item);
    void enqueue(item.owner, 'finish:' + key, 'finish',
      finishPayload(item.template, finishPerformance(item), item.duration, key, schemaVersion));
  }

  /** Send what finished without a connection. Stops at the first lost connection and keeps the rest. */
  async function flushFinishes() {
    const owner = currentUser?.id;
    if (!owner || finishSyncPending) return;
    for (const item of pendingFinishes(owner)) {
      if (item.refused) continue;
      try {
        const { workout } = await sendFinish(item);
        if (owner !== currentUser?.id) return;
        const key = finishKey(item);
        dropFinish(owner, key);
        void removeUpload(owner, 'finish:' + key);
        shareWorkout(item);
        if (item.date !== REAL_TODAY_STR || key === sessionKey) applyWorkoutLogLocally(workout, item.date);
        training.put(key, workout);
        if (openLog && logKey(openLog.log) === key) openLog = { ...openLog, log: workout };
      } catch (err) {
        if (owner !== currentUser?.id) return;
        if (isRetryable(err)) { backgroundFinish(item); break; }
        void removeUpload(owner, 'finish:' + finishKey(item));
        queueFinish({ ...item, refused: formatDbError(err) });
      }
    }
    waitingFinishes = pendingFinishes(owner);
  }

  function retryFinish(item: PendingFinish) {
    const { refused: _, ...rest } = item;
    queueFinish(rest);
    waitingFinishes = pendingFinishes(item.owner);
    cancelLoadRetry();
    void loadData({ preserveSession: true });
  }

  /** Drop a finished workout the server does not have. */
  function discardFinish(item: PendingFinish) {
    const key = finishKey(item);
    dropFinish(item.owner, key);
    void removeUpload(item.owner, 'finish:' + key);
    waitingFinishes = pendingFinishes(item.owner);
    training.put(key, null);
    todayLogs = todayLogs.filter((row) => logKey(row) !== key);
    if (item.date !== REAL_TODAY_STR) applyWorkoutLogLocally(dayLog(training.logs.filter((row) => row.workout_date === item.date)), item.date);
    else if (key === sessionKey) applyWorkoutLogLocally(null, item.date);
    if (key === sessionKey && workoutState === 'done') workoutState = 'idle';
    // The autosaved draft may still be on the server.
    void cancellations?.cancel(key, item.startedAt).catch(() => {});
    void loadData({ preserveSession: true });
  }

  /** Supersets flow straight into the next exercise: skip auto rest after their last set. */
  function shouldAutoRestAfterSet(exerciseId: string, setIndex: number): boolean {
    if (preferences.auto_rest_timer === false) return false;
    const t = activeWorkoutTemplate ?? activeTemplate;
    const ex = t?.exercises?.find((e) => e.id === exerciseId);
    if (!ex) return true;
    const isLastSet = setIndex === Math.max(0, (ex.target_sets || 0) - 1);
    const linked =
      Array.isArray(t?.superset_with_next) && (t!.superset_with_next as string[]).includes(exerciseId);
    return !(linked && upcoming && upcoming.exercise.id !== exerciseId && upcoming?.index === setIndex) && !(linked && isLastSet);
  }

  // Only set edits and timer transitions cross the bridge. Android ticks the clock.
  let noticeRefresh = $state(0);
  let lastNotice = '';
  let actionToken = '';
  let noticeAck = '';
  let stoppedFromNotice: number | undefined;
  const noticeLoad = (ex: Exercise, index: number) => setLoad(sessionDetail, ex, index);
  const loadLabel = (kg: number) => formatLoad(kg, units);
  function acceptClosedActions(changes:NoticeChanges) {
    const template = activeWorkoutTemplate;
    if (!template || changes.owner !== currentUser?.id || changes.template !== template.id ||
        changes.start !== workoutStartedAt || workoutState !== 'active') return;
    if (changes.token === noticeAck) return;
    const merged = mergeNoticeSets(template,trackedReps,completedTimers,changes,noticeLoad);
    if (!merged || changes.revision !== progressRevision) {
      workoutActionError = 'Workout changed on another device. Review your sets before continuing.';
      return;
    }
    if (changes.discard && !sessionCounts.done) {
      beginCancelRevert();
      return;
    }
    cancelActiveTimer();
    noticeAck = changes.token;
    trackedReps = merged.trackedReps;
    completedTimers = merged.completedTimers;
    if (changes.timer && !changes.finish) restoreOngoingExerciseTimer(changes.timer,template);
    if (changes.rest && !changes.finish) restoreActiveRest(changes.rest,template);
    noticeRefresh++;
    if (changes.finish && sessionCounts.done) {
      stoppedFromNotice = changes.finish;
      progressRevision++;
      writeActiveSessionBackup();
      finishWorkout(changes.finish);
    } else scheduleWorkoutProgressSave();
  }
  let confirmStop = $state<number | null>(null);
  let confirmUntil = 0;
  let allowedActions: NoticeButton[] = [];
  let confirmationTimeout: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    if (!canShowLive || isAuthLoading || (currentUser && !hasInitialLoad)) return;
    const session = currentUser && preferences.live_workout_notification !== false &&
      workoutState === 'active' && activeWorkoutTemplate && workoutStartedAt
      ? liveNotice(activeWorkoutTemplate, workoutStartedAt, trackedReps, completedTimers,
        restCountdownRunning && restTimerStartTimestamp ? restTimerStartTimestamp + restCurrentTargetSeconds*1000 : null,
        activeTimerExerciseId && activeTimerSetIndex != null
          ? {id:activeTimerExerciseId,index:activeTimerSetIndex,running:countdownRunning} : null,
        (ex, index) => { const kg = noticeLoad(ex, index); return kg ? loadLabel(kg) : ''; })
      : null;
    const confirming = session && confirmStop === session.start;
    const buttons = session && !editingSetKey && workoutExercisesEditable
      ? noticeButtons(upcoming,session.done,!!(restFadeExerciseId || activeRestExerciseId),
        activeTimerExerciseId ? (countdownRunning ? 'running' : 'paused') : null,!!confirming)
      : [];
    const value = session ? {...session,buttons,
      move:confirming ? 'Stop workout?' : session.move,
      detail:confirming ? 'Keep going or confirm below' : session.detail} : null;
    const restEnabled = preferences.auto_rest_timer !== false;
    const restAlerts = preferences.rest_notifications !== false;
    const queue = value && activeWorkoutTemplate
      ? remainingSets(activeWorkoutTemplate,trackedReps,completedTimers,restEnabled,null,noticeLoad,loadLabel) : [];
    const key = noticeRefresh + JSON.stringify([value,queue,restAlerts,finishSyncPending]);
    if (key === lastNotice) return;
    lastNotice = key;
    allowedActions = buttons;
    actionToken = value ? crypto.randomUUID() : '';
    const sentToken=actionToken;
    const timer=untrack(ongoingTimerBackupFromState);
    const rest=untrack(activeRestBackupFromState);
    const pending=untrack(pendingRestBackupFromState);
    void noticePlugin.update(value && activeWorkoutTemplate ? {
      ...value, token:actionToken,owner:currentUser.id,template:activeWorkoutTemplate.id,
      revision:progressRevision,ack:noticeAck,timer,restAlerts,confirmUntil:confirming ? confirmUntil : null,
      queue:timer ? remainingSets(activeWorkoutTemplate,trackedReps,completedTimers,restEnabled,timer,noticeLoad,loadLabel) : queue,
      rest:rest ?? (pending ? {...pending,remainingSeconds:pending.targetSeconds,startTimestamp:pending.startAt} : null),
      restUntil:restTimerStartTimestamp ? restTimerStartTimestamp+restCurrentTargetSeconds*1000 :
        pending ? pending.startAt+pending.targetSeconds*1000 : null
    } : finishSyncPending && noticeAck ? {start:0,finishing:true} : {start:0}).then(changes=>{
      if (changes && sentToken===actionToken) acceptClosedActions(changes);
    }).catch(()=>{
      if (lastNotice === key) lastNotice = '';
    });
  });

  function handleControl({token,command,sentAt}:{token:string;command:string;sentAt:number}) {
    if (!Number.isFinite(sentAt) || Math.abs(Date.now()-sentAt)>8000 || !token || token !== actionToken || !allowedActions.some(b=>b.command===command) ||
        !currentUser || !workoutExercisesEditable || !workoutStartedAt || editingSetKey ||
        finishSyncPending || preferences.live_workout_notification === false) return;
    // Consume synchronously, before any async persistence or Svelte effects.
    actionToken = '';
    noticeRefresh++;
    clearTimeout(confirmationTimeout);
    const confirmed = confirmStop === workoutStartedAt && Date.now() < confirmUntil;
    confirmStop = null;
    if (command === 'stop') {
      confirmStop = workoutStartedAt;
      confirmUntil = Date.now()+20000;
      confirmationTimeout = setTimeout(()=>confirmStop=null, 20000);
    } else if (command === 'finish' && confirmed) {
      finishWorkout();
    } else if (command === 'discard' && confirmed && !sessionCounts.done && !activeTimerExerciseId) {
      beginCancelRevert();
    } else if (command === 'skip') {
      stopRestTimer();
      void hapticLight();
    } else if (command === 'toggle' && activeTimerExerciseId) {
      toggleExerciseTimer();
    } else if (command === 'saveTime' && activeTimerExerciseId) {
      if (timerStartTimestamp ? Date.now()-timerStartTimestamp >= 1000 : countdownSeconds > 0) saveActiveTimerIfAny();
    } else if (command === 'log' || command === 'startTime') {
      quickLog();
    }
  }
  onMount(()=>{
    if (!canShowLive) return;
    const control = noticePlugin.addListener('control',handleControl);
    const subscription = noticePlugin.addListener('openSession',()=>{
      if (workoutState !== 'active') return;
      location.hash = '#/today';
    });
    return ()=>{
      clearTimeout(confirmationTimeout);
      void control.then(handle=>handle.remove());
      void subscription.then(handle=>handle.remove());
    };
  });

  // A manual selection takes priority for one set. After logging, resume
  // the normal ordering, including the alternating rounds of a superset.
  let selectedLift = $state<{ id: string; started: number | null; done: number } | null>(null);
  function selectLift(id: string | null) {
    selectedLift = id ? { id, started: workoutStartedAt, done: setCounts.done } : null;
  }
  const upcoming = $derived.by(() => {
    if (!workoutExercisesEditable || !activeWorkoutTemplate) return null;
    const lifts = activeWorkoutTemplate.exercises;
    if (selectedLift && selectedLift.started === workoutStartedAt && selectedLift.done === setCounts.done) {
      const selected = lifts.find(ex => ex.id === selectedLift?.id);
      const pending = selected && nextSet([selected], [], trackedReps, completedTimers);
      if (pending) return pending;
    }
    return nextSet(lifts, activeWorkoutTemplate.superset_with_next ?? [], trackedReps, completedTimers);
  });
  let lastQuickTap = -Infinity;

  /** Log the next set, as planned or with another number of reps. */
  function quickLog(reps?: number) {
    if (!upcoming || !workoutExercisesEditable || editingSetKey || activeRestExerciseId ||
        restFadeExerciseId || activeTimerExerciseId || performance.now() - lastQuickTap < 500) return;
    const { exercise, index } = upcoming;
    lastQuickTap = performance.now();

    if (exercise.exercise_type === 'time') {
      activateOrSwitchTimeSet(exercise.id, index);
    } else if (setLoad(sessionDetail, exercise, index) === null) {
      openLift = { id: exercise.id, name: exercise.name, catalog_key: exercise.catalog_key, setup_label: exercise.setup_label };
      return;
    } else {
      logTarget(exercise.id, index, reps ?? exercise.target_reps);
    }
    document.getElementById('exercise-' + exercise.id)?.scrollIntoView({ block: 'nearest' });
  }

  function logTarget(exerciseId: string, setIndex: number, targetReps: number) {
    const key = exerciseId + '-' + setIndex;
    const wasLogged = !!trackedReps[key];
    trackedReps = { ...trackedReps, [key]: targetReps };
    if (editingSetKey === key) editingSetKey = null;
    scheduleWorkoutProgressSave();
    playSetLogged();
    void hapticLight();
    if (!wasLogged) restAfterSet(exerciseId, setIndex);
  }

  function restAfterSet(exerciseId: string, setIndex: number) {
    const exercise = activeWorkoutTemplate?.exercises.find(ex => ex.id === exerciseId);
    if (!exercise || activeTimerExerciseId || (!upcoming && setIndex + 1 >= setTotal(sessionDetail, exercise)) || !shouldAutoRestAfterSet(exerciseId, setIndex)) return;
    const seconds = (exercise.rest_minutes || 0) * 60 + (exercise.rest_seconds || 0);
    if (seconds > 0) startRestFade(exerciseId, setIndex, seconds);
  }

  function startExerciseCountdownInterval() {
    clearInterval(countdownTimer);
    countdownTimer = setInterval(() => {
      if (timerStartTimestamp != null) {
        countdownSeconds = Math.max(0, Math.floor((Date.now() - timerStartTimestamp) / 1000));
      }
    }, 1000);
  }

  function restoreOngoingExerciseTimer(
    timer: OngoingTimerBackup,
    template: Template | null,
  ) {
    const ex = template?.exercises?.find((e) => e.id === timer.exerciseId);
    if (!ex || ex.exercise_type !== 'time') return;

    clearInterval(countdownTimer);

    activeTimerExerciseId = timer.exerciseId;
    activeTimerSetIndex = timer.setIndex;
    countdownRunning = timer.countdownRunning;

    activeTimerTargetSeconds =
      timer.targetSeconds != null && timer.targetSeconds > 0
        ? timer.targetSeconds
        : (ex.target_minutes || 0) * 60 + (ex.target_seconds || 0);

    if (timer.countdownRunning && timer.timerStartTimestamp != null) {
      timerStartTimestamp = timer.timerStartTimestamp;
      const elapsedMs = Date.now() - timerStartTimestamp;
      countdownSeconds = Math.max(0, Math.floor(elapsedMs / 1000));

      startExerciseCountdownInterval();
    } else {
      // Paused: freeze at last known elapsed; resume anchors to this value.
      timerStartTimestamp = null;
      countdownSeconds = Math.max(0, timer.countdownSeconds);
    }
  }

  function startTimedSet(exerciseId: string, setIndex: number) {
    stopRestTimer();
    clearInterval(countdownTimer);
    activeTimerExerciseId = exerciseId;
    activeTimerSetIndex = setIndex;
    countdownSeconds = 0;
    countdownRunning = true;
    timerStartTimestamp = Date.now();

    const template = activeWorkoutTemplate ?? activeTemplate;
    const ex = template?.exercises?.find((e) => e.id === exerciseId);
    activeTimerTargetSeconds = ex ? (ex.target_minutes || 0) * 60 + (ex.target_seconds || 0) : 0;

    startExerciseCountdownInterval();

    writeActiveSessionBackup();
  }

  function toggleExerciseTimer() {
    if (countdownRunning) {
      if (timerStartTimestamp != null) {
        countdownSeconds = Math.max(0, Math.floor((Date.now() - timerStartTimestamp) / 1000));
      }
      clearInterval(countdownTimer);
      countdownRunning = false;
      // Freeze the elapsed clock: paused time must not count toward this set.
      timerStartTimestamp = null;
    } else {
      countdownRunning = true;
      // Anchor to the frozen elapsed time so the pause gap is excluded.
      timerStartTimestamp = Date.now() - countdownSeconds * 1000;
      startExerciseCountdownInterval();
    }
    writeActiveSessionBackup();
  }

  function stopAndSaveTimedSet(exerciseId: string, setIndex: number, targetSeconds: number) {
    clearInterval(countdownTimer);

    const key = `${exerciseId}-${setIndex}`;
    // Prefer wall-time elapsed from the start timestamp (more accurate/robust than the 1s count var)
    // for the logged performed time. Fall back to countdownSeconds if no timestamp.
    let secs = countdownSeconds;
    if (countdownRunning && timerStartTimestamp != null) {
      secs = Math.max(0, Math.floor((Date.now() - timerStartTimestamp) / 1000));
    }
    countdownRunning = false;
    if (secs < 1) {
      cancelActiveTimer();
      return;
    }
    completedTimers = {
      ...completedTimers,
      [key]: {
        result: formatTime(secs),
        met: secs >= targetSeconds,
        target: targetSeconds,
      },
    };
    activeTimerExerciseId = null;
    activeTimerSetIndex = null;
    countdownSeconds = 0;
    timerStartTimestamp = null;

    activeTimerTargetSeconds = 0;
    scheduleWorkoutProgressSave();
    restAfterSet(exerciseId, setIndex);
  }

  function saveActiveTimerIfAny() {
    if (activeTimerExerciseId == null || activeTimerSetIndex == null) return;
    const template = activeWorkoutTemplate ?? activeTemplate;
    const exercise = template?.exercises?.find((e) => e.id === activeTimerExerciseId);
    if (!exercise || exercise.exercise_type !== 'time') {
      cancelActiveTimer();
      return;
    }
    const targetSeconds = (exercise.target_minutes || 0) * 60 + (exercise.target_seconds || 0);
    stopAndSaveTimedSet(activeTimerExerciseId, activeTimerSetIndex, targetSeconds);
  }

  function cancelActiveTimer() {
    clearInterval(countdownTimer);
    countdownRunning = false;
    activeTimerExerciseId = null;
    activeTimerSetIndex = null;
    countdownSeconds = 0;
    timerStartTimestamp = null;

    activeTimerTargetSeconds = 0;
    stopRestTimer();
    writeActiveSessionBackup();
  }

  function startRestFade(exerciseId: string, setIndex: number, totalSeconds: number) {
    if (totalSeconds <= 0) return;
    // clear any in-flight fade
    if (restFadeTimer) clearTimeout(restFadeTimer);
    restFadeExerciseId = exerciseId;
    restFadeSetIndex = setIndex;
    restFadeEndsAt = Date.now() + REST_START_DELAY_MS;
    writeActiveSessionBackup();
    restFadeTimer = setTimeout(() => {
      restFadeTimer = null;
      const stillMatching = restFadeExerciseId === exerciseId && restFadeSetIndex === setIndex;
      restFadeExerciseId = null;
      restFadeSetIndex = null;
      if (stillMatching) {
        const remaining = totalSeconds - Math.max(0, Math.floor((Date.now() - restFadeEndsAt) / 1000));
        if (remaining > 0) startRestTimer(exerciseId, setIndex, remaining);
      }
    }, REST_START_DELAY_MS);
  }

  // Rest timer functions (same layout as timed)
  function startRestTimer(exerciseId: string, setIndex: number, totalSeconds: number) {
    if (totalSeconds <= 0) return;
    cancelActiveTimer();
    stopRestTimer();
    activeRestExerciseId = exerciseId;
    activeRestSetIndex = setIndex;
    restCurrentTargetSeconds = totalSeconds;
    restCountdownSeconds = totalSeconds;
    restCountdownRunning = true;
    restTimerStartTimestamp = Date.now();

    startRestCountdownInterval();

    writeActiveSessionBackup();
    playRestStart();
    if (preferences.rest_notifications !== false) {
      restNotificationPending = true;
      void scheduleRestEndNotification(totalSeconds);
    }
  }

  /** Add or take time without restarting the rest. */
  function adjustRest(seconds: number) {
    if (activeRestExerciseId == null || restTimerStartTimestamp == null) return;
    const left = restCurrentTargetSeconds - Math.floor((Date.now() - restTimerStartTimestamp) / 1000) + seconds;
    void hapticLight();
    if (left <= 0) return stopRestTimer();
    restCurrentTargetSeconds += seconds;
    restCountdownSeconds = left;

    writeActiveSessionBackup();
    if (preferences.rest_notifications !== false) {
      restNotificationPending = true;
      void scheduleRestEndNotification(left);
    }
  }

  function stopRestTimer() {
    if (restCountdownTimer) clearInterval(restCountdownTimer);
    restCountdownTimer = null;
    restCountdownRunning = false;
    activeRestExerciseId = null;
    activeRestSetIndex = null;
    restCountdownSeconds = 0;
    restTimerStartTimestamp = null;
    restCurrentTargetSeconds = 0;

    if (restFadeTimer) clearTimeout(restFadeTimer);
    restFadeTimer = null;
    restFadeExerciseId = null;
    restFadeSetIndex = null;
    if (restNotificationPending) {
      restNotificationPending = false;
      void cancelRestEndNotification();
    }
    writeActiveSessionBackup();
  }

  function startRestCountdownInterval() {
    if (restCountdownTimer) clearInterval(restCountdownTimer);
    restCountdownTimer = setInterval(() => {
      if (!restCountdownRunning || restTimerStartTimestamp === null) return;
      const elapsed = Math.floor((Date.now() - restTimerStartTimestamp) / 1000);
      restCountdownSeconds = Math.max(0, restCurrentTargetSeconds - elapsed);
      if (restCountdownSeconds <= 0) {
        restCountdownSeconds = 0;
        // Freeze the visual at 100% (last cube in met state) and stop animation,
        // but keep the bar visible (activeRest not cleared yet) so user sees completed 100% fill.
        // The bar will be removed when user starts next set on this exercise (via guards calling stopRestTimer).
        if (restCountdownTimer) clearInterval(restCountdownTimer);
        restCountdownTimer = null;

        // Set rawStep to a value that maps to the last cube in the met bounce logic (using the internal visual count 42)

        restCountdownRunning = false;
        restNotificationPending = false;
        playRestEnd();
        void hapticSuccess();
        restsEnded++;
        writeActiveSessionBackup();
        // Show the 100% filled bar briefly (via the isPast force + effectiveRawDot), then stop the rest UI.
        // This makes the visual reach 100% at 00:00 and then the rest "completes" (bar disappears, back to sets).
        const ended = restTimerStartTimestamp;
        setTimeout(() => {
          if (!restCountdownRunning && restTimerStartTimestamp === ended) stopRestTimer();
        }, 250);
      } else {
        writeActiveSessionBackup();
      }
    }, 1000);
  }

  async function syncSkipWorkout(previous?: {
    todayLog: any;
    viewedLog: any;
    weekLogHasKey: boolean;
    weekLog: any;
  }) {
    const opGen = workoutProgressSaveGen;
    const skipDate = REAL_TODAY_STR, key = sessionKey;
    skipSyncPending = true;
    try {
      workoutActionError = null;
      const log = await db.skipWorkout(activeTemplate?.id || null, activeTemplate?.name || null, key,
        schemaVersion >= SESSION_SCHEMA && activeTemplate ? { ...coaching.startOf(activeTemplate.id), at: null } : null);
      if (opGen !== workoutProgressSaveGen) return;
      applyWorkoutLogLocally(log, skipDate);
      training.put(key, log);
      settledAt = Date.now();
      if (opGen !== workoutProgressSaveGen) return;
      if (logIsSkipped(todayLog)) {
        workoutState = 'skipped';
      }
    } catch (err) {
      if (opGen !== workoutProgressSaveGen) return;
      console.error('skip workout failed', err);
      void hapticError();
      workoutActionError = formatDbError(err);
      workoutState = 'idle';
      // The optimistic skip is not persisted — put the previous day state back so the
      // UI does not show a skipped workout that the server never accepted.
      if (previous) {
        todayLog = previous.todayLog;
        const nextWeekLogs = { ...weekLogs };
        if (previous.weekLogHasKey) nextWeekLogs[REAL_TODAY_STR] = previous.weekLog;
        else delete nextWeekLogs[REAL_TODAY_STR];
        weekLogs = nextWeekLogs;
        viewedLog = previous.viewedLog;
      }
    } finally {
      skipSyncPending = false;
    }
  }

  function applySkipOptimisticLog() {
    if (!isViewingToday) return;
    todayLog = {
      template_id: activeTemplate?.id ?? null,
      template_name_snapshot: activeTemplate?.name ?? null,
      is_skipped: true,
      workout_snapshot: { skipped: true, template_name: activeTemplate?.name ?? undefined },
    };
    weekLogs = { ...weekLogs, [REAL_TODAY_STR]: todayLog };
    viewedLog = todayLog;
  }

  function beginSkipRevert() {
    if (workoutState !== 'idle' || !isViewingToday) return;

    justFinishedStatus = null;

    const previous = {
      todayLog,
      viewedLog,
      weekLogHasKey: Object.prototype.hasOwnProperty.call(weekLogs, REAL_TODAY_STR),
      weekLog: weekLogs[REAL_TODAY_STR],
    };
    applySkipOptimisticLog();
    workoutState = 'skipped';
    void syncSkipWorkout(previous);
  }

  function beginCancelRevert() {
    if (workoutState !== 'active' || !isViewingToday) return;

    applyCancelWorkoutState();
  }

  function applyEraseLocalReset() {
    workoutProgressSavePending = false;
    workoutProgressSaveGen++;
    cancelProgressRetry();
    finishSyncPending = false;
    justFinishedStatus = null;

    clearActiveSessionBackup();
    resetHeaderWorkoutTimer();
    trackedReps = {};
    completedTimers = {};
    stopRestTimer();
    clearSession();
    const dateKey = selectedDateStr;
    weekLogs = { ...weekLogs, [dateKey]: null };
    if (dateKey === REAL_TODAY_STR) {
      todayLog = null;
    }
    if (selectedDateStr === dateKey) {
      viewedLog = null;
    }
  }

  function beginEraseRevert() {
    if (finishSyncPending || skipSyncPending) return;
    // Support erasing previous (past) workout logs in addition to today's.
    const canErase = isViewingToday
      ? (workoutState === 'done' || workoutState === 'skipped')
      : !!viewedLog;
    if (!canErase) return;
    const dateKey = selectedDateStr;
    const waiting = waitingFinishes.find((item) => item.date === dateKey && (!isViewingToday || finishKey(item) === sessionKey));
    if (waiting) return discardFinish(waiting);
    const rollback = {
      log: weekLogs[dateKey] ?? null,
      workoutState,
      activeWorkoutTemplate,
      trackedReps,
      completedTimers,
    };
    if (isViewingToday) applyEraseLocalReset();
    else applyWorkoutLogLocally(null, dateKey);
    if (isViewingToday) {
      workoutState = 'idle';
    }
    void eraseWorkoutLog({ localAlreadyApplied: true, rollback });
  }

  async function eraseWorkoutLog(
    options: {
      localAlreadyApplied?: boolean;
      rollback?: {
        log: WorkoutHistory | null;
        workoutState: typeof workoutState;
        activeWorkoutTemplate: Template | null;
        trackedReps: Record<string, number>;
        completedTimers: Record<string, { result: string; met: boolean; target?: number }>;
      };
    } = {},
  ) {
    const dateKey = selectedDateStr;
    const opGen = workoutProgressSaveGen;

    const rollback = options.rollback ?? {
      log: weekLogs[dateKey] ?? null,
      workoutState,
      activeWorkoutTemplate,
      trackedReps,
      completedTimers,
    };
    if (!options.localAlreadyApplied) {
      applyEraseLocalReset();
      if (isViewingToday) {
        workoutState = 'idle';
      }
    }
    const key = dateKey === REAL_TODAY_STR || !rollback.log ? (dateKey === REAL_TODAY_STR ? sessionKey : dateKey) : logKey(rollback.log);
    try {
      workoutActionError = null;
      await db.deleteWorkoutLog(key);
      training.put(key, null);
      unshareWorkout(key);
      if (dateKey === REAL_TODAY_STR) todayLogs = todayLogs.filter((row) => logKey(row) !== key);
      else applyWorkoutLogLocally(dayLog(training.logs.filter((row) => row.workout_date === dateKey)), dateKey);
      if (opGen !== workoutProgressSaveGen) return;
      // Erasing takes back the load increase this workout earned.
      void loadData({ preserveSession: true });
    } catch (err) {
      if (opGen !== workoutProgressSaveGen) return;
      console.error('erase workout failed', err);
      workoutActionError = 'Could not erase workout log.';
      applyWorkoutLogLocally(rollback.log, dateKey);
      if (dateKey === REAL_TODAY_STR) {
        workoutState = rollback.workoutState;
        activeWorkoutTemplate = rollback.activeWorkoutTemplate;
        trackedReps = rollback.trackedReps;
        completedTimers = rollback.completedTimers;
      }
    }
  }

  function applyLocalScheduleAssignment(dayOfWeek: number, templateId: string | null) {
    const uid = currentUser?.id;
    if (!uid) return;
    templateId = effectiveAssignmentTemplateId(templateId);
    const now = new Date().toISOString();
    const idx = schedule.findIndex((s) => s.day_of_week === dayOfWeek);
    if (idx >= 0) {
      schedule = schedule.map((s, i) =>
        i === idx ? { ...s, template_id: templateId, updated_at: now } : s,
      );
    } else {
      schedule = [
        ...schedule,
        {
          user_id: uid,
          day_of_week: dayOfWeek,
          template_id: templateId,
          updated_at: now,
        },
      ].sort((a, b) => a.day_of_week - b.day_of_week);
    }
  }

  async function handleUsernameAuth() {
    const username = authUsername.trim();
    if (!username || !authPassword) {
      setAuthError('Enter your username and password.');
      return;
    }
    const usernameErr = validateUsername(username);
    if (usernameErr) {
      setAuthError(usernameErr);
      return;
    }
    if (authMode === 'signup' && authPassword !== authConfirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    const passwordErr = validatePassword(authPassword);
    if (passwordErr) {
      setAuthError(passwordErr);
      return;
    }

    signingIn = true;
    setAuthError(null);
    await tick();
    try {
      if (authMode === 'signup') {
        newcomerBootstrapPending = true;
        const { session, user } = await db.signUpWithUsername(username, authPassword);
        if (session) {
          currentUser = user;
          void savePreferredAuthMode('signin');
          bootstrapNewcomerAppState();
          authPassword = '';
          authConfirmPassword = '';
        } else {
          newcomerBootstrapPending = false;
          setAuthError(
            'Sign-up is unavailable. Contact the server administrator.',
          );
          authMode = 'signin';
          authPassword = '';
          authConfirmPassword = '';
        }
      } else {
        const { session, user } = await db.signInWithUsername(username, authPassword);
        if (session?.user) currentUser = session.user;
        else if (user) currentUser = user;
        void savePreferredAuthMode('signin');
        authPassword = '';
      }
    } catch (e) {
      console.error('Username auth failed', e);
      newcomerBootstrapPending = false;
      setAuthError(formatAuthError(e, 'username'));
    } finally {
      signingIn = false;
    }
  }

  /** Someone picked a tab. The saved one may only arrive after that, and must not undo it. */
  let authModePicked = false;
  function setAuthMode(mode: 'signin' | 'signup') {
    authModePicked = true;
    authMode = mode;
    setAuthError(null);
    if (mode === 'signin') authConfirmPassword = '';
  }

  /** Persist which auth tab should be shown by default on future launches.
   *  'signup' for very first launch on a device.
   *  'signin' after the user has successfully authenticated at least once.
   *  This data is deleted on app uninstall, so reinstalls start fresh with signup.
   */
  async function savePreferredAuthMode(mode: 'signin' | 'signup') {
    try {
      const { Preferences } = await import('@capacitor/preferences');
      await Preferences.set({ key: 'preferredAuthMode', value: mode });
    } catch (err) {
      // Non-fatal; web or storage unavailable
      console.warn('[auth] Could not persist preferred auth mode', err);
    }
  }

  async function loadPreferredAuthMode() {
    let saved: string | null = null;
    try {
      const { Preferences } = await import('@capacitor/preferences');
      saved = (await Preferences.get({ key: 'preferredAuthMode' })).value;
    } catch { /* Starts on sign-up, as on a new device. */ }
    if (!authModePicked) authMode = saved === 'signin' ? 'signin' : 'signup';
  }

  async function setChangePasswordError(message: string | null) {
    changePasswordError = message;
    if (message) {
      changePasswordSuccess = null;

      await tick();
    }
  }

  async function setChangePasswordSuccess(message: string | null) {
    changePasswordSuccess = message;
    if (message) {
      changePasswordError = null;

      await tick();
    }
  }

  // --- Self-update flow (matches account menu UX: centered dialog + blur backdrop) ---

  function closeUpdatePrompt() {
    if (updateInstalling) return; // unclosable while downloading/installing
    if (updateInfo) {
      dismissUpdateThisLaunch(updateInfo.version);
    }
    showUpdatePrompt = false;
    // keep info around briefly in case of quick re-trigger; cleared on next check
  }

  async function startUpdateInstall() {
    if (!updateInfo) return;
    // Block only while a non-error "in progress" (e.g. actively downloading).
    // If we have a permission error (updateError set) we *want* to allow re-tapping INSTALL
    // to retry just the installApk step (after user returns from settings).
    if (updateInstalling && !updateError) return;

    updateError = null;
    updateInstalling = true;
    if (!downloadedApkPath) {
      updateDownloadProgress = 0;
    }

    if (!isNativeApp()) {
      // Website / browser demo path: trigger a real file download using
      // a temporary <a> element. This avoids CORS problems with fetch()
      // on GitHub asset URLs. The browser will handle the download.
      try {
        const link = document.createElement('a');
        link.href = updateInfo.downloadUrl;
        link.download = `lift-tracker-v${updateInfo.version}.apk`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        // fake cool delay to start the "download" a bit late
        await new Promise(r => setTimeout(r, 750));

        updateDownloadProgress = 0;

        // play the progress
        for (let p = 0; p <= 100; p += 5) {
          updateDownloadProgress = p;
          await new Promise(r => setTimeout(r, 70));
        }

        // stop instantly at 100%
        updateDownloadProgress = 100;

        setTimeout(() => {
          updateInstalling = false;
          downloadedApkPath = null;
        }, 150);  // tiny pause so UI shows 100% briefly before hiding
      } catch (e: any) {
        updateError = 'Could not start download. Please visit the releases page manually.';
        updateInstalling = false;
        downloadedApkPath = null;
      }
      return;
    }

    // === Pre-flight permission check (the key improvement) ===
    // We check *before* downloading so the user never wastes bandwidth on an APK
    // they can't install yet. If the permission is missing we send them to settings
    // immediately and keep the dialog in the "installing" (unclosable) state with
    // guidance. When they return and tap INSTALL again we re-check and only then
    // start the real download.
    try {
      // The method may not exist if running against an old native plugin build.
      // Guard + try/catch so we degrade gracefully (the final installApk still enforces).
      const canInstallFn = (UpdaterNative as any).canInstallFromUnknownSources;
      let canInstall = true;
      if (typeof canInstallFn === 'function') {
        const res = await canInstallFn();
        canInstall = !!res?.canInstall;
      }
      if (!canInstall) {
        updateError = 'Lift Tracker needs permission to install updates from unknown sources.';
        updateInstalling = true;
        updateDownloadProgress = 0;
        downloadedApkPath = null;
        try {
          await openInstallPermissionSettings();
        } catch {}
        return;
      }
    } catch (permErr) {
      // If the check call itself fails (very old plugin, etc.) we fall through.
      // The final installApk still enforces the permission as a safety net.
      console.warn('[updater] permission pre-check failed, will let installApk enforce it', permErr);
    }

    // Permission OK at this moment.

    // If we already successfully downloaded on a previous attempt in this prompt
    // (edge case), just re-try the *install* handoff.
    if (downloadedApkPath) {
      try {
        await promptInstallApk(downloadedApkPath);
        updateInstalling = false;
        // On success the OS package installer activity should appear and cover us.
        // Leave the dialog in the installing state (unclosable) briefly.
      } catch (e: any) {
        const msg = String(e?.message || e || 'Install failed');
        if (msg.includes('permission_required')) {
          // Should be rare now that we pre-check, but handle gracefully.
          updateError = 'Please allow "Install unknown apps" for Lift Tracker in the settings screen, then return here and tap INSTALL.';
          try {
            await openInstallPermissionSettings();
          } catch {}
        } else {
          updateError = msg;
          updateInstalling = false;
          downloadedApkPath = null;
        }
      }
      return;
    }

    let downloadListener: PluginListenerHandle | undefined;

    // Native Android path (real sideloaded APK flow) - full download + install.
    try {
      // Listen for progress from the native plugin (emitted during downloadUpdate)
      const progressListener = (data: { progress?: number }) => {
        if (data.progress != null) {
          updateDownloadProgress = Math.min(100, Math.max(0, data.progress));
        }
      };
      downloadListener = await UpdaterNative.addListener('downloadProgress', progressListener);

      const result = await UpdaterNative.downloadUpdate({
        url: updateInfo.downloadUrl,  // use the direct browser download URL for the binary
        expectedSize: updateInfo.size || 0,
      });

      // Remember the path so that a later (very unexpected) permission error can be recovered.
      downloadedApkPath = result.path;

      // Download done — stop instantly at 100%
      updateDownloadProgress = 100;

      // now really hand off to native installer.
      // The modal stays visible (unclosable) until the activity switch.
      await promptInstallApk(result.path);
      updateInstalling = false;

      // If we reach here without exception, the intent was launched.
      // We leave the sheet up briefly; the OS installer will cover the screen.
      // On next fresh launch of the *new* version the post-update changelog will appear.
    } catch (e: any) {
      const msg = String(e?.message || e || 'Update failed');
      if (msg.includes('permission_required')) {
        // This can still happen in rare races (permission revoked between check and install).
        updateError = 'Please allow "Install unknown apps" for Lift Tracker in the settings screen, then return here and tap INSTALL.';
        // Proactively surface the OS settings.
        try {
          await openInstallPermissionSettings();
        } catch {}
        // Keep installing=true + downloadedApkPath (we may have partially downloaded) so user can retry.
      } else if (msg.toLowerCase().includes('parsing') || msg.toLowerCase().includes('corrupted') || msg.toLowerCase().includes('size mismatch')) {
        updateError = msg + ' Tap "Download manually from GitHub" below as a fallback.';
        updateInstalling = false;
        downloadedApkPath = null;
      } else {
        updateError = msg;
        // Allow the user to dismiss on error so they aren't stuck.
        updateInstalling = false;
        downloadedApkPath = null;
      }
    } finally {
      await downloadListener?.remove().catch(() => {});
    }
  }

  // Timer pause/resume: save accurate state on background and recalculate from wall-clock on resume.
  // This ensures timers don't drift when the app is backgrounded or the process is suspended.
  if (isNativeApp()) {
    const w = (typeof window !== 'undefined' ? (window as any) : {}) as any;
    if (!w.__LIFT_TIMER_PAUSE_RESUME_LISTENER) {
      w.__LIFT_TIMER_PAUSE_RESUME_LISTENER = true;
      App.addListener('pause', () => {
        writeActiveSessionBackup();
        flushWorkoutProgressSave();
      }).catch(() => {});
      App.addListener('resume', () => {
        refreshTodayIfNeeded();
        resyncActiveSessionFromWallClock();
        advanceSession();
        if (workoutState === 'active') {
          flushWorkoutProgressSave();
        }
      }).catch(() => {});
    }
  }

  // One-time resume listener for a smoother permission flow:
  // After the user grants "Install unknown apps" in settings and returns to the app,
  // we automatically re-invoke startUpdateInstall(). Because we now do the permission
  // pre-check *before* downloading, this will start the download (and later the real
  // package installer) without the user having to tap the button a second time.
  if (isNativeApp()) {
    // Guard so we don't attach multiple listeners across HMR / re-renders.
    const w = (typeof window !== 'undefined' ? (window as any) : {}) as any;
    if (!w.__LIFT_UPDATER_RESUME_LISTENER) {
      w.__LIFT_UPDATER_RESUME_LISTENER = true;
      App.addListener('resume', () => {
        // Only auto-advance if we are visibly waiting for the unknown-sources permission
        // for the current update prompt (no download has started yet).
        if (
          showUpdatePrompt &&
          updateInstalling &&
          updateError &&
          /unknown|permission|Install unknown apps/i.test(updateError) &&
          !downloadedApkPath
        ) {
          // Small delay lets the activity / view settle after returning from settings.
          setTimeout(() => {
            if (showUpdatePrompt && updateInstalling && !downloadedApkPath) {
              void UpdaterNative.canInstallFromUnknownSources().then(({canInstall}) => {
                if (canInstall && showUpdatePrompt && updateInstalling) void startUpdateInstall();
                else updateInstalling = false;
              }).catch(() => { updateInstalling = false; });
            }
          }, 220);
        }
      }).catch(() => {
        /* non-fatal */
      });
    }
  }

  function closePostUpdate() {
    showPostUpdate = false;
    // lastSeenVersion was already recorded by the check helper.
  }

  function openGitHubReleases() {
    const url = updateInfo?.tag
      ? `https://github.com/Kono-o/lift-tracker/releases/tag/${updateInfo.tag}`
      : 'https://github.com/Kono-o/lift-tracker/releases';
    if (typeof window !== 'undefined') {
      window.open(url, '_blank');
    }
  }

  async function commitAccountNameEdit() {
    const next = sanitizeUsernameInput(accountNameEditValue);
    const current = sanitizeUsernameInput(getAuthDisplayName(currentUser));
    if (!next || next === current) {
      return;
    }

    const validationErr = validateUsername(next);
    if (validationErr) {
      accountError = validationErr;

      return;
    }

    accountBusy = true;
    accountError = null;
    try {
      const user = await db.renameUsername(next);
      currentUser = user;
    } catch (e) {
      console.error('Rename username failed', e);
      accountError = formatAccountError(e);
    } finally {
      accountBusy = false;
    }
  }

  async function loadAvatarSeed() {
    if (!currentUser) {
      avatarSeed = null;
      return;
    }
    try {
      avatarSeed = await db.getAvatarSeed();
    } catch (e) {
      console.error("load avatar seed failed", e);
      avatarSeed = null;
    }
  }

  async function saveAvatarSeed(seed: string | null) {
    try {
      await db.saveAvatarSeed(seed);
      avatarSeed = seed;
    } catch (e) {
      console.error("save avatar seed failed", e);
    }
  }

  // Shuffle the avatar seed (random) and persist it. Called on click of the avatar in user menu.
  function shuffleAvatarSeed() {
    if (avatarShuffleCooldown) return;
    avatarShuffleCooldown = true;
    const newSeed = Math.random().toString(36).slice(2, 10);
    avatarSeed = newSeed;
    void saveAvatarSeed(newSeed);
    setTimeout(() => {
      avatarShuffleCooldown = false;
    }, 50);
  }

  async function handleChangePassword() {
    if (
      accountBusy ||
      !accountCanChangePassword ||
      !changePasswordSubmitReady
    ) {
      return;
    }

    const passwordErr = validatePassword(changePasswordNew);
    if (passwordErr) {
      setChangePasswordError(passwordErr);
      return;
    }
    if (changePasswordNew !== changePasswordConfirm) {
      setChangePasswordError('Passwords do not match.');
      return;
    }

    accountBusy = true;

    await tick();
    try {
      await db.changePassword(changePasswordNew);
      changePasswordNew = '';
      changePasswordConfirm = '';
      setChangePasswordSuccess('Password updated.');
    } catch (e) {
      console.error('Change password failed', e);
      setChangePasswordError(formatAuthError(e));
    } finally {
      accountBusy = false;
    }
  }

  async function handleSignOut() {
    if (accountBusy) return;
    accountBusy = true;
    accountError = null;

    try {
      if (workoutState === 'active' && progressDirty) {
        await persistWorkoutProgressNow();
        if (progressDirty) throw new Error('This workout has unsynced sets. Reconnect before signing out.');
      }
      if (currentUser) await revoke(currentUser.id);
      await db.signOut();
    } catch (e) {
      console.error('Sign out failed', e);
      accountError = formatAuthError(e);
      // Keep the settings panel open so the failure is visible.
    } finally {
      accountBusy = false;
    }
  }

  async function handleDeleteAccount() {
    if (accountBusy || !currentUser) return;
    accountBusy = true;
    accountError = null;

    try {
      const owner = currentUser?.id;
      await db.deleteAccount();
      if (owner) {
        for (const item of pendingChanges(owner)) settle(owner, item);
        for (const item of pendingFinishes(owner)) dropFinish(owner, finishKey(item));
        localStorage.removeItem('lift:prefs:' + owner);
        kit.forget(true);
        localStorage.removeItem('lift:cancel:1:' + owner);
      }
      currentUser = null;

      schedule = [];
      templates = [];
      exerciseLibrary = [];
      todayLog = null;
      viewedLog = null;
      weekLogs = {};
      workoutState = 'idle';
      justFinishedStatus = null;
    } catch (e) {
      console.error('Delete account failed', e);
      accountError = formatAccountError(e);
    } finally {
      accountBusy = false;
    }
  }

  function undoRestLog(dateStr: string) {
    const prev = weekLogs[dateStr] ?? null;
    applyWorkoutLogLocally(null, dateStr);
    void db.deleteLogForDate(dateStr).catch((err) => {
      console.error('undo rest log failed', err);
      applyWorkoutLogLocally(prev, dateStr);
    });
  }

  function activateOrSwitchTimeSet(exId: string, s: number) {
    if (workoutState !== 'active') return;
    const blockingRestId = activeRestExerciseId ?? restFadeExerciseId;
    if (blockingRestId != null && blockingRestId !== exId) return;
    if (!isSetUnlockedForLogging(exId, s, true)) return;
    if (activeTimerExerciseId === exId && activeTimerSetIndex === s) {
      toggleExerciseTimer();
      return;
    }
    if (activeTimerExerciseId) {
      cancelActiveTimer();
    }
    startTimedSet(exId, s);
  }

  /** Follow a routine, then load what it brings. */
  async function activateRoutine(routineId: string | null) {
    await db.setActiveRoutine(routineId);
    activeRoutineId = routineId;
    await loadData({ preserveSession: true });
  }

  /** Reload after an edit elsewhere in the app. */
  const refresh = () => loadData({ preserveSession: true });
  const setTrackedStats = (rows: TrackedStat[]) => { trackedStats = rows; cacheRoutine(); };
  const setTemplates = (rows: Template[]) => { templates = rows; };
  const setLibrary = (rows: Exercise[]) => { exerciseLibrary = rows; };
  const setRoutineList = (rows: UserRoutineListItem[]) => { preloadedRoutineList = rows; };

  return {
    get REAL_TODAY() { return REAL_TODAY; },
    get REAL_TODAY_STR() { return REAL_TODAY_STR; },
    get activeRoutineId() { return activeRoutineId; },
    get preloadedRoutineList() { return preloadedRoutineList; },
    get activeRoutineMeta() { return activeRoutineMeta; },
    get activeRoutinePlan() { return activeRoutinePlan; },
    get activeRoutineIsCycle() { return activeRoutineIsCycle; },
    get activeRoutineIsReadonly() { return activeRoutineIsReadonly; },
    get preferences() { return preferences; },
    get extraReminders() { return extraReminders; },
    get preciseAlarms() { return preciseAlarms; },
    get showUpdatePrompt() { return showUpdatePrompt; },
    get updateInfo() { return updateInfo; },
    get updateDownloadProgress() { return updateDownloadProgress; },
    get updateInstalling() { return updateInstalling; },
    get updateError() { return updateError; },
    get isWaitingForUpdatePermission() { return isWaitingForUpdatePermission; },
    get showPostUpdate() { return showPostUpdate; },
    get postUpdateVersion() { return postUpdateVersion; },
    get updateNotesHtml() { return updateNotesHtml; },
    get postUpdateNotesHtml() { return postUpdateNotesHtml; },
    get connectionOk() { return connectionOk; },
    get selectedDate() { return selectedDate; },
    get selectedDateStr() { return selectedDateStr; },
    get viewedLog() { return viewedLog; },
    get weekLogs() { return weekLogs; },
    get trackedStats() { return trackedStats; },
    get statLogs() { return statLogs; },
    get fullStatHistory() { return fullStatHistory; },
    get bodyProfile() { return bodyProfile; },
    get bodyReadings() { return bodyReadings; },
    get avatarSeed() { return avatarSeed; },
    get isLoading() { return isLoading; },
    get bootMessage() { return bootMessage; },
    get hasInitialLoad() { return hasInitialLoad; },
    get isSyncing() { return isSyncing; },
    get currentUser() { return currentUser; },
    get isAuthLoading() { return isAuthLoading; },
    get signingIn() { return signingIn; },
    get accountBusy() { return accountBusy; },
    get accountDisplayName() { return accountDisplayName; },
    get accountMemberSince() { return accountMemberSince; },
    get accountCanChangePassword() { return accountCanChangePassword; },
    get workoutState() { return workoutState; },
    get activeWorkoutTemplate() { return activeWorkoutTemplate; },
    get sessionBase() { return sessionBase; },
    get sessionDetail() { return sessionDetail; },
    get sessionNo() { return sessionNo; },
    get sessionTemplateId() { return sessionTemplateId; },
    get todayLogs() { return todayLogs; },
    get todayLog() { return todayLog; },
    get schemaVersion() { return schemaVersion; },
    get detailed() { return detailed; },
    get withCatalog() { return withCatalog; },
    get units() { return units; },
    get restsEnded() { return restsEnded; },
    get daySwap() { return daySwap; },
    get trainableTemplates() { return trainableTemplates; },
    get waitingFinishes() { return waitingFinishes; },
    get schedule() { return schedule; },
    get scheduleByDay() { return scheduleByDay; },
    get templates() { return templates; },
    get exerciseLibrary() { return exerciseLibrary; },
    get sessionCounts() { return sessionCounts; },
    get setCounts() { return setCounts; },
    get workoutProgress() { return workoutProgress; },
    get todayCompletionStatus() { return todayCompletionStatus; },
    get workoutDuration() { return workoutDuration; },
    get workoutStartedAt() { return workoutStartedAt; },
    get countdownSeconds() { return countdownSeconds; },
    get countdownRunning() { return countdownRunning; },
    get activeTimerTargetSeconds() { return activeTimerTargetSeconds; },
    get activeTimerExerciseId() { return activeTimerExerciseId; },
    get activeTimerSetIndex() { return activeTimerSetIndex; },
    get activeRestExerciseId() { return activeRestExerciseId; },
    get activeRestSetIndex() { return activeRestSetIndex; },
    get restCountdownSeconds() { return restCountdownSeconds; },
    get restCountdownRunning() { return restCountdownRunning; },
    get restCurrentTargetSeconds() { return restCurrentTargetSeconds; },
    get restFadeExerciseId() { return restFadeExerciseId; },
    get trackedReps() { return trackedReps; },
    get completedTimers() { return completedTimers; },
    get isViewingToday() { return isViewingToday; },
    get isFuture() { return isFuture; },
    get isPastSelected() { return isPastSelected; },
    get isBeforeAccountCreation() { return isBeforeAccountCreation; },
    get isScheduledRestDay() { return isScheduledRestDay; },
    get isSelectedDayLogLoading() { return isSelectedDayLogLoading; },
    get isSelectedDayLogError() { return isSelectedDayLogError; },
    get isPastUnloggedWorkoutDay() { return isPastUnloggedWorkoutDay; },
    get isRestDayView() { return isRestDayView; },
    get activeTemplate() { return activeTemplate; },
    get finishSyncPending() { return finishSyncPending; },
    get skipSyncPending() { return skipSyncPending; },
    get shownTemplate() { return shownTemplate; },
    get shownLog() { return shownLog; },
    get pastResults() { return pastResults; },
    get liveLift() { return liveLift; },
    get shownLift() { return shownLift; },
    get untrimmedSession() { return untrimmedSession; },
    get liveSeconds() { return liveSeconds; },
    get shownTrim() { return shownTrim; },
    get startedLifts() { return startedLifts; },
    get sheetBusy() { return sheetBusy; },
    get changes() { return changes; },
    get starterBusy() { return starterBusy; },
    get offlineMode() { return offlineMode; },
    get lastSyncAt() { return lastSyncAt; },
    get lastBoot() { return lastBoot; },
    selectLift,
    get upcoming() { return upcoming; },
    get notificationPermissionHint() { return notificationPermissionHint; }, set notificationPermissionHint(value) { notificationPermissionHint = value; },
    get settingsOpen() { return settingsOpen; }, set settingsOpen(value) { settingsOpen = value; },
    get openStat() { return openStat; }, set openStat(value) { openStat = value; },
    get authError() { return authError; }, set authError(value) { authError = value; },
    get authMode() { return authMode; }, set authMode(value) { authMode = value; },
    get authUsername() { return authUsername; }, set authUsername(value) { authUsername = value; },
    get authPassword() { return authPassword; }, set authPassword(value) { authPassword = value; },
    get authConfirmPassword() { return authConfirmPassword; }, set authConfirmPassword(value) { authConfirmPassword = value; },
    get accountError() { return accountError; }, set accountError(value) { accountError = value; },
    get accountNameEditValue() { return accountNameEditValue; }, set accountNameEditValue(value) { accountNameEditValue = value; },
    get changePasswordNew() { return changePasswordNew; }, set changePasswordNew(value) { changePasswordNew = value; },
    get changePasswordConfirm() { return changePasswordConfirm; }, set changePasswordConfirm(value) { changePasswordConfirm = value; },
    get changePasswordError() { return changePasswordError; }, set changePasswordError(value) { changePasswordError = value; },
    get changePasswordSuccess() { return changePasswordSuccess; }, set changePasswordSuccess(value) { changePasswordSuccess = value; },
    get workoutActionError() { return workoutActionError; }, set workoutActionError(value) { workoutActionError = value; },
    get openLift() { return openLift; }, set openLift(value) { openLift = value; },
    get sheetError() { return sheetError; }, set sheetError(value) { sheetError = value; },
    get openLog() { return openLog; }, set openLog(value) { openLog = value; },
    get statSaveError() { return statSaveError; }, set statSaveError(value) { statSaveError = value; },
    get bodySaveError() { return bodySaveError; }, set bodySaveError(value) { bodySaveError = value; },
    setPreference, setPreferences, toggleNotificationPreference, toggleReminderDay, changeReminder, changeReminderDay, templateIdForDate, plannedTemplateId, startUpdateInstall, closeUpdatePrompt, closePostUpdate, openGitHubReleases, selectDate, retrySelectedDayLog, completionStatusForLog, refreshBodyReadings, persistBodyReading, removeBodyReading, persistBodyProfile, shuffleAvatarSeed, handleUsernameAuth, setAuthMode, commitAccountNameEdit, handleChangePassword, handleSignOut, handleDeleteAccount, setDaySwap, shownSet, isWaiting, showPrBadge, lastTimeLine, getSetBubbleStatus, isSetUnlockedForLogging, setWorkingWeight, liftFromLogs, changeSession, patchLiveSet, clearLiveSet, addLiveSet, removeLiveSet, swapLift, useBackup, setBackup, goToPlace, refitSession, leaveOutLift, addLift, trimSession, showLog, amendLog, setSessionNote, setLiftNote, setLiftPain, ownExercise, persistStatLogEntry, persistStatTodayLog, setStatTodayInputDraft, deleteStatLogEntry, resolveChange, flushChanges, startWithExample, loadData, refresh, startWorkout, startFree, anotherSession, viewSession, finishWorkout, retryFinish, discardFinish, quickLog, logTarget, startTimedSet, toggleExerciseTimer, stopAndSaveTimedSet, cancelActiveTimer, activateOrSwitchTimeSet, adjustRest, stopRestTimer, beginSkipRevert, beginCancelRevert, beginEraseRevert, undoRestLog, durationSecondsFromLog, activateRoutine, setTrackedStats, setTemplates, setLibrary, setRoutineList,
  };
}

export type AppStore = ReturnType<typeof createApp>;
const KEY = Symbol('app');
export const provideApp = () => setContext(KEY, createApp());
export const useApp = () => getContext<AppStore>(KEY);
