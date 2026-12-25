<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import Overview from '$lib/components/Overview.svelte';
  import { formatBodyMass, formatLoad, formatVolume, fromDisplayLoad, toDisplayLoad } from '$lib/units';
  import TrainingDesk from '$lib/components/TrainingDesk.svelte';
  import ProfileSharing from '$lib/components/ProfileSharing.svelte';
  import { DraftCancellations } from '$lib/workout/draftCancellations';
  import { nextSet } from '$lib/workout/nextSet';
  import { applySession, clearLift, emptyDetail, estimateSeconds, forget, MAX_SETS_LOGGED, meetsTarget, patchSet, plannedIdFor, readDetail, removeExtra, setKey, setLoad, setTotal, type SessionDetail } from '$lib/workout/detail';
  import { dropFinish, isRetryable, pendingFinishes, pendingLog, queueFinish, type PendingFinish } from '$lib/workout/outbox';
  import { liveCounts, loggedSet, snapshotCounts, snapshotOutcome } from '$lib/workout/status';
  import { describeSets, exerciseHistory, isFinished, records, setRecords } from '$lib/training/analytics';
  import { exerciseFrom, findMovement, isLoaded, LIBRARY, type Movement } from '$lib/training/library';
  import { training } from '$lib/training/store.svelte';
  import { saveFile } from '$lib/saveFile';
  import Sheet from '$lib/components/Sheet.svelte';
  import ExerciseSheet, { type SetPatch } from '$lib/components/ExerciseSheet.svelte';
  import SessionSheet from '$lib/components/SessionSheet.svelte';
  import LogSheet from '$lib/components/LogSheet.svelte';
  import Insights from '$lib/components/Insights.svelte';
  import DataTools from '$lib/components/DataTools.svelte';
  import ApiAccess from '$lib/components/ApiAccess.svelte';
  import PhoneSteps from '$lib/components/PhoneSteps.svelte';
  import ProgramLab from '$lib/components/ProgramLab.svelte';
  import { diagnostics } from '$lib/reliability';
  let programLabOpen = $state(false);
  import { starterRoutine } from '$lib/workout/starter';
  import { onMount, onDestroy, tick, untrack } from 'svelte';
  import { fade, slide } from 'svelte/transition';
  import {
    listItemSlideIn,
    listItemSlideOut,
    menuPanelIn,
    menuPanelOut,
    menuViewIn,
    menuViewOut,
    OVERLAY_MS,
    userMenuIn,
    userMenuOut,
    userMenuOverlayIn,
    userMenuOverlayOut,
  } from '$lib/menuTransitions';
  import { cubicOut } from 'svelte/easing';
  import { clearBootCache, loadBootCache, saveBootCache } from '$lib/bootCache';
  import { shortDateLabel, startOfLocalDay, toDateStr, parseDateStr } from '$lib/dates';
  import {
    ACTIVE_SESSION_BACKUP_VERSION,
    clearBackup,
    preferLocalDraft,
    loadBackupRaw,
    judgeBackup,
    resolveBackup,
    saveBackup,
    type ActiveSessionBackup,
    type ActiveRestBackup,
    type OngoingTimerBackup,
    type PendingRestBackup,
  } from '$lib/workout/sessionBackup';
  import { PUBLIC_SUPABASE_URL } from '$lib/publicConfig';
  import { db, type WorkoutSetInput, type WorkoutSnapshotExercise, DETAIL_SCHEMA, storedSchemaVersion, readPreferences, supabase, canChangePassword, formatAccountError, formatAuthError, formatDbError, getAuthDisplayName, isTemplateAssignable, isUsernameAccount, isWorkoutInProgress, MAX_PASSWORD_LEN, MAX_USERNAME_LEN, sanitizePasswordInput, sanitizeUsernameInput, validatePassword, validateUsername, DEFAULT_PREFERENCES, applyExerciseOverride, resolveRoutineTemplateForDate, type Template, type Exercise, type TrackedStat, type StatLogSnapshotRow, type WorkoutHistory, type RoutineWithOwner, type UserRoutineListItem, type ActiveRoutinePlan, type AppPreferences, type ExerciseOverride, type CatalogExerciseDetail } from '$lib/db';
  import GeneratedAvatar from '$lib/components/GeneratedAvatar.svelte';
  import RoutinesMenu from '$lib/components/RoutinesMenu.svelte';
  import TemplateColorPicker from '$lib/components/TemplateColorPicker.svelte';
  import ItemIconPicker from '$lib/components/ItemIconPicker.svelte';
  import ConfirmDeletePopup from '$lib/components/ConfirmDeletePopup.svelte';
  import BodyPanel from '$lib/components/BodyPanel.svelte';
  import MeasureSheet from '$lib/components/MeasureSheet.svelte';
  import ProfileSheet from '$lib/components/ProfileSheet.svelte';
  import type { BodyProfile, BodyProfileInput, BodyReading, BodyReadingInput } from '$lib/bodySanitize';
  import type ExerciseCatalog from '$lib/components/ExerciseCatalog.svelte';
  import { touchReorder } from '$lib/touchReorder';
  import { promotionsFromSave, promoteId, promoteIdSet, promoteKeyedRecord } from '$lib/listReconcile';
  import { clampTemplateColor, DEFAULT_TEMPLATE_COLOR, getTemplateColor } from '$lib/templateColor';
  import {
    clampItemIcon,
    DEFAULT_ITEM_ICON,
    DEFAULT_TEMPLATE_ICON,
    getItemIcon,
    ITEM_ICON_STROKE,
  } from '$lib/itemIcons';
  import SessionHeader from '$lib/components/SessionHeader.svelte';
  import Brand from '$lib/components/Brand.svelte';
  import HeaderClock from '$lib/components/HeaderClock.svelte';
  import { horizontalSwipe } from '$lib/horizontalSwipe';
  import { scrollEdgeFade } from '$lib/scrollEdgeFade';
  import { getDbActivitySnapshot, runDbActivityBatch, subscribeDbActivity, subscribeDbActivitySnapshot } from '$lib/dbActivity';
  import { checkConnection } from '$lib/supabaseStatus';
  import {
    clampTrackedRepsFieldInput,
    clampBaseKgFieldInput,
    clampSetsFieldInput,
    clampRepsFieldInput,
    clampMinsFieldInput,
    clampSecsFieldInput,
    clampIncrementKgFieldInput,
    clampIncrementSecFieldInput,
    clampRestMinsFieldInput,
    clampRestSecsFieldInput,
    formatOneDecimal,
    sanitizeTemplateName,
    sanitizeExerciseName,
    validateDraftExercises,
    normalizeDraftExercise,
    captureExerciseTypeFields,
    mergeExerciseTypeStash,
    applyDraftExerciseType,
    DEFAULT_TARGET_MINUTES,
    DEFAULT_TARGET_REPS,
    DEFAULT_BASE_KG,
    DEFAULT_INCREMENT_KG,
    DEFAULT_TARGET_SECONDS,
    DEFAULT_REST_MINUTES,
    DEFAULT_REST_SECONDS,
    type ExerciseTypeFieldStash,
    syncClampedInput,
  } from '$lib/exerciseSanitize';
  import {
    MAX_STATS,
    normalizeDraftStat,
    toTrackedStat,
    sanitizeStatLogValue,
    validateDraftStats,
  } from '$lib/statSanitize';
  import {
    clampedNumericProp,
    clampedTemplateNameProp,
    clampedExerciseNameProp,
    clampedStatNameProp,
    clampedStatUnitProp,
  } from '$lib/clampedInputs';
  import {
    ArrowLeft,
    Dna,
    Bed,
    CalendarDays,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    ChevronUp,
    Dumbbell,
    Download,
    FileX,
    HardDrive,
    History,
    List,
    Lock,
    Minus,
    LockKeyhole,
    LogOut,
    Pause,
    Pencil,
    Play,
    Plus,
    Check,
    CircleAlert,
    CircleCheck,
    RefreshCw,
    Repeat,
    Scale,
    SkipForward,
    Square,
    Timer,
    Trash2,
    User,
    X,
    Bookmark,
    BookOpen,
    Bell,
    BellRing,
    Clock3,
    Moon,
    Settings2,
    TimerReset,
    Vibrate,
    Volume2,
    ZapOff,
    Search,
    Link2,
    SlidersHorizontal,
  } from '@lucide/svelte';
  import {
    APP_VERSION,
  } from '$lib/version';
  import {
    checkForPostUpdateChangelog,
    dismissUpdateThisLaunch,
    openInstallPermissionSettings,
    promptInstallApk,
    shouldShowUpdatePrompt,
    UpdaterNative,
    type UpdateInfo,
  } from '$lib/updater';
  import { isNativeApp, applyChrome } from '$lib/native';
  import { storedSession } from '$lib/session';
  import { App } from '@capacitor/app';
  import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
  import { remainingSets, mergeNoticeSets, type NoticeChanges } from '$lib/workout/noticePlan';
  import { liveNotice, noticeButtons, type NoticeButton } from '$lib/workout/liveNotice';
  const noticePlugin = registerPlugin<{
    update(value: (ReturnType<typeof liveNotice> & {
      token:string;buttons:NoticeButton[];owner:string;template:string;revision:number;ack:string;
      queue:ReturnType<typeof remainingSets>;restAlerts:boolean;confirmUntil:number|null;timer:OngoingTimerBackup|null;rest:ActiveRestBackup|null;restUntil:number|null;
    }) | {start:0; finishing?:true}): Promise<NoticeChanges|undefined>;
    addListener(event:'control', fn:(event:{token:string;command:string;sentAt:number})=>void): Promise<PluginListenerHandle>;
    addListener(event:'openSession', fn:()=>void): Promise<PluginListenerHandle>;
  }>('WorkoutNotice');
  const canShowLive = Capacitor.isPluginAvailable('WorkoutNotice');
  import { showUndoToast } from '$lib/undo.svelte';
  import UndoToast from '$lib/components/UndoToast.svelte';
  import { hapticError, hapticLight, hapticMedium, hapticPlace, hapticSuccess, hapticWarning, setHapticsEnabled } from '$lib/haptics';
  import { playError, playRestEnd, playRestStart, playSetLogged, playWorkoutComplete, setSoundsEnabled } from '$lib/sounds';
  import {
    ensureNotificationPermission,
    notificationsAvailable,
    cancelRestEndNotification,
    scheduleRestEndNotification,
    syncWorkoutReminders, exactAlarmAccess, cleanReminders, reminderTypes, MAX_REMINDERS, type Reminder,
  } from '$lib/notifications';

  // Constants
  const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Stat/template icons — shared set in $lib/itemIcons (0–15). */
const getStatIcon = getItemIcon;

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
    resetHeaderTimerDisplay();
    todayLog = null;
    if (wasViewingPreviousToday) viewedLog = null;
    const owner = currentUser?.id;
    // The new day may already have a log (another device, or a session crossing midnight).
    if (currentUser) {
      db.getLogForDate(nextStr)
        .then((log) => {
          if (REAL_TODAY_STR !== nextStr || owner !== currentUser?.id || workoutState !== 'idle') return;
          todayLog = log;
          resolveSessionAfterLoad();
          weekLogs = { ...weekLogs, [nextStr]: log };
          if (selectedDateStr === nextStr) viewedLog = log;
        })
        .catch((err) => console.error('today log refresh after midnight failed', err));
    } else {
      todayLog = null;
    }
  }

  let dbIoFlash = $state(false);
  let dbIoFlashTimer: ReturnType<typeof setTimeout> | null = null;
  let dbActivitySnapshot = $state(getDbActivitySnapshot());
  let showSettingsPanel = $state(false);
  let activeRoutineId = $state<string | null>(null);
  let preloadedRoutineList = $state<UserRoutineListItem[]>([]);
  let preloadedAllRoutines = $state<RoutineWithOwner[]>([]);
  let preloadedBookmarkIds = $state<string[]>([]);
  let activeRoutineIsReadonly = $derived.by(() => {
    if (!activeRoutineId) return false;
    const r = preloadedRoutineList.find((r) => r.id === activeRoutineId);
    return r?.is_readonly === true || r?.source === 'bookmarked';
  });
  let activeBookmarkedOwner = $derived.by(() => {
    if (!activeRoutineId) return null;
    const r = preloadedRoutineList.find((r) => r.id === activeRoutineId);
    if (r?.source === 'bookmarked' && r.owner_username) return r.owner_username;
    return null;
  });
  let activeRoutineName = $derived.by(() => {
    if (!activeRoutineId) return 'NO ROUTINE ACTIVE';
    const r = preloadedRoutineList.find((r) => r.id === activeRoutineId);
    if (r) {
      if (r.source === 'bookmarked' && r.owner_username) {
        return `${r.name} @${r.owner_username}`;
      }
      return r.name;
    }
    return 'ROUTINE';
  });

  /** Full metadata for the active routine (cycle slot plan included). */
  let activeRoutinePlan = $state<ActiveRoutinePlan | null>(null);
  let activeRoutineMeta = $derived.by<ActiveRoutinePlan | UserRoutineListItem | null>(() => {
    if (!activeRoutineId) return null;
    const listed = preloadedRoutineList.find((r) => r.id === activeRoutineId);
    if (listed) return listed;
    if (activeRoutinePlan?.id === activeRoutineId) return activeRoutinePlan;
    return null;
  });
  let activeRoutineIsCycle = $derived(activeRoutineMeta?.schedule_mode === 'cycle');

  /** User preference blob (theme, haptics, reminders, …). */
  let preferences = $state<Required<AppPreferences>>({ ...DEFAULT_PREFERENCES });
  let preferencesSaveTimer: ReturnType<typeof setTimeout> | null = null;
  function setPreference<K extends keyof AppPreferences>(key: K, value: AppPreferences[K]) {
    preferences = { ...preferences, [key]: value } as Required<AppPreferences>;
    queuePreferencesSave();
  }
  let preferenceRevision = 0;
  let preferenceDirty = false;
  let preferenceWriter: symbol | null = null;

  function queuePreferencesSave() {
    if (!currentUser) return;
    preferenceRevision++;
    preferenceDirty = true;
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
      await db.savePreferences($state.snapshot(preferences));
      if (writer === preferenceWriter && revision === preferenceRevision) preferenceDirty = false;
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

  /** Apply device-wide preference classes + module gates. */
  $effect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('oled-theme', !!currentUser && preferences.theme === 'oled');
    void applyChrome();
    root.classList.toggle('reduce-motion', preferences.reduce_motion === true);
    setHapticsEnabled(preferences.haptics !== false);
    setSoundsEnabled(preferences.sounds !== false);
  });

  let remindersSyncKey = '';
  let preciseAlarms = $state<boolean|null>(null);
  $effect(()=>{
    if (showSettingsPanel && canShowLive) void exactAlarmAccess().then(ok=>preciseAlarms=ok);
  });
  const extraReminders = $derived(cleanReminders(preferences.reminder_slots));
  function changeReminder(index:number, slot:Reminder|null) {
    const slots = extraReminders.slice();
    if (slot) slots[index] = slot;
    else slots.splice(index,1);
    notificationPermissionHint = null;
    setPreference('reminder_slots',slots);
  }
  function changeReminderDay(index:number, slot:Reminder, day:number) {
    const days = slot.days.includes(day) ? slot.days.filter(d=>d!==day) : [...slot.days,day];
    if (!days.length) {
      notificationPermissionHint = 'Choose at least one day or remove this reminder.';
      return;
    }
    changeReminder(index,{...slot,days});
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
    if (dateStr === REAL_TODAY_STR && daySwap?.date === dateStr && templates.some((t) => t.id === daySwap?.templateId)) return daySwap.templateId;
    return plannedTemplateId(dateStr, weekday);
  }

  function plannedTemplateId(dateStr: string, weekday: number): string | null {
    if (activeRoutineMeta?.schedule_mode === 'cycle') {
      return resolveRoutineTemplateForDate(activeRoutineMeta, dateStr);
    }
    return scheduleByDay.get(weekday)?.template_id ?? null;
  }

  /**
   * Templates newly created while editing the active routine (not yet on any day).
   * Cleared on routine switch so empty routines don't inherit the previous list.
   */
  let routineEditorExtraTemplateIds = $state<Set<string>>(new Set());
  /**
   * Stable each-block keys for template rows so optimistic temp→real id swaps
   * don't remount (which kills enter/exit animations and flashes the row).
   */
  let templateListKeyById = $state<Record<string, string>>({});
  function templateListKey(id: string): string {
    return templateListKeyById[id] ?? id;
  }
  function rememberTemplateListKey(id: string, key: string = id) {
    if (templateListKeyById[id] === key) return;
    templateListKeyById = { ...templateListKeyById, [id]: key };
  }
  function promoteTemplateListKey(fromId: string, toId: string) {
    if (fromId === toId) return;
    const key = templateListKeyById[fromId] ?? fromId;
    const next = { ...templateListKeyById };
    delete next[fromId];
    next[toId] = key;
    templateListKeyById = next;
  }
  function forgetTemplateListKey(id: string) {
    if (!(id in templateListKeyById)) return;
    const next = { ...templateListKeyById };
    delete next[id];
    templateListKeyById = next;
  }

  /** Stable keys for exercise / stat editor rows (survive temp→real id on save). */
  let exerciseListKeyById = $state<Record<string, string>>({});
  let statListKeyById = $state<Record<string, string>>({});
  function listKey(map: Record<string, string>, id: string): string {
    return map[id] ?? id;
  }
  function rememberListKey(
    map: Record<string, string>,
    id: string,
    key: string = id,
  ): Record<string, string> {
    if (map[id] === key) return map;
    return { ...map, [id]: key };
  }
  function promoteListKey(
    map: Record<string, string>,
    fromId: string,
    toId: string,
  ): Record<string, string> {
    if (fromId === toId) return map;
    const key = map[fromId] ?? fromId;
    const next = { ...map };
    delete next[fromId];
    next[toId] = key;
    return next;
  }
  function forgetListKey(map: Record<string, string>, id: string): Record<string, string> {
    if (!(id in map)) return map;
    const next = { ...map };
    delete next[id];
    return next;
  }

  /** Skip enter animations when bulk-hydrating a list (open editor / load). Deletes still animate. */
  let suppressListEnterAnim = $state(false);
  function withSuppressedListEnter(run: () => void) {
    suppressListEnterAnim = true;
    run();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        suppressListEnterAnim = false;
      });
    });
  }
  function listRowIn(node: Element) {
    if (suppressListEnterAnim) return { duration: 0 };
    return listItemSlideIn(node);
  }
  /** Template list delete: slide out. */
  function listRowOut(node: Element) {
    return listItemSlideOut(node);
  }
  /**
   * Stats/exercise lists: never use a long outro. Svelte keeps outro nodes in the DOM;
   * rapid add/delete stacks them as "ghost" rows. Instant remove is the only reliable fix.
   */
  function listRowOutInstant(_node: Element) {
    return { duration: 0 };
  }

  /**
   * Templates shown in the routine builder for the *active* routine only:
   * schedule assignments + in-session creates. Empty routine ⇒ empty list
   * (does not show templates from the previously assigned routine).
   */
  let builderTemplates = $derived.by(() => {
    if (activeRoutineId) {
      return templates
        .filter((t) => t.routine_id === activeRoutineId)
        .slice()
        .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
    }
    // Fallback: no active routine — use the old ID-set approach
    const ids = new Set<string>();
    for (const s of schedule) {
      if (s.template_id) ids.add(s.template_id);
    }
    for (const tid of Object.values(builderAssignments)) {
      if (tid) ids.add(tid);
    }
    for (const id of routineEditorExtraTemplateIds) {
      ids.add(id);
    }
    return templates
      .filter((t) => ids.has(t.id))
      .slice()
      .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
  });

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

  // Keep the celebration optional: load the animation code only when an update dialog opens.
  $effect(() => {
    const shouldCelebrate = showPostUpdate || (showUpdatePrompt && !isNativeApp());
    if (!shouldCelebrate) return;
    let cancelled = false;
    void import('canvas-confetti').then(({ default: confetti }) => {
      if (cancelled) return;
      confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
      confetti({ particleCount: 50, angle: 90, spread: 50, origin: { y: 0.6 } });
    });
    return () => { cancelled = true; };
  });

  let connectionOk = $state<boolean | null>(null);

  function flashDbIoIndicator() {
    // Longer pulse so coalesced boot/refocus traffic reads as one calm blink
    dbIoFlash = true;
    if (dbIoFlashTimer) clearTimeout(dbIoFlashTimer);
    dbIoFlashTimer = setTimeout(() => {
      dbIoFlash = false;
      dbIoFlashTimer = null;
    }, 380);
  }

  // State
  let selectedDate = $state(startOfLocalDay(new Date(INITIAL_TODAY_EPOCH)));
  let viewedLog = $state<any>(null);
  let weekLogs = $state.raw<Record<string, any | null>>({});
  /** Dates whose log fetch failed — stops the day view from spinning forever. */
  let weekLogLoadErrors = $state<Record<string, true>>({});
  let trackedStats = $state<TrackedStat[]>([]);
  let statLogs = $state<Record<string, Record<string, number>>>({});
  let statLogSnapshots = $state<StatLogSnapshotRow[]>([]);
  let selectedStatsViewStatId = $state<string | null>(null);
  let statEditEntry = $state<string | null>(null);
  type RangeMode = '3weeks' | '3m' | '6m' | 'ytd' | 'all';
  let statRangeMode = $state<RangeMode>('3weeks');
  const rangeModes: RangeMode[] = ['3weeks', '3m', '6m', 'ytd', 'all'];
  type StatsTab = 'insights' | 'tracked' | 'body' | 'history';
  let statsTab = $state<StatsTab>('insights');
  let historyEntries = $state<WorkoutHistory[]>([]);
  let historyLoading = $state(false);
  let historyLoadingMore = $state(false);
  let historyHasMore = $state(true);
  let historyError = $state<string | null>(null);
  let historyExpandedDate = $state<string | null>(null);
  let draftStats = $state<TrackedStat[]>([]);
  let selectedDraftStatId = $state<string | null>(null);
  let editingStatNameId = $state<string | null>(null);
  let statSaveError = $state<string | null>(null);
  let statDraftSavePromise: Promise<void> | null = null;
  let statDraftSavePending = false;
  let statDraggedIndex = $state<number | null>(null);
  let statDragOverIndex = $state<number | null>(null);
  let statRowDragged = false;
  let statListBody = $state<HTMLDivElement | undefined>();

  // --- BODY tab: profile, weigh-ins and the sheets that write them ---
  let bodyProfile = $state<BodyProfile>({ sex: null, date_of_birth: null, height_cm: null, activity: null });
  let bodyReadings = $state<BodyReading[]>([]);
  let measureSheetOpen = $state(false);
  /** Opened straight to the form (MANUAL), or to correct one stored reading. */
  let measureManual = $state(false);
  let measureEditing = $state<BodyReading | null>(null);
  let profileSheetOpen = $state(false);
  let profileSheetOnboarding = $state(false);
  let bodySaveError = $state<string | null>(null);

  const ROW_TOTAL = 48;
  function dragShift(draggedIdx: number | null, overIdx: number | null, itemIdx: number): number {
      if (draggedIdx == null || overIdx == null || draggedIdx === overIdx) return 0;
      if (itemIdx === draggedIdx) return 0;
      if (draggedIdx < overIdx) {
          if (itemIdx > draggedIdx && itemIdx <= overIdx) return -ROW_TOTAL;
      } else {
          if (itemIdx >= overIdx && itemIdx < draggedIdx) return ROW_TOTAL;
      }
      return 0;
  }

  /**
   * Resolve drop target from pointer Y against real row boxes (not fixed math).
   * Rows live inside `.list-row-shell` wrappers, so scanning direct children
   * always missed them and silently fell back to fixed-height math that ignored
   * scroll position — the source of erratic desktop drops in long lists.
   */
  function computeRowIndex(e: DragEvent, container: HTMLElement, maxIndex: number, _firstRowOffset: number = 0): number {
    if (maxIndex < 0) return 0;
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-list-row]')).filter(
      (el) => el.getClientRects().length > 0,
    );
    if (rows.length > 0) {
      const y = e.clientY;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) return Math.max(0, Math.min(maxIndex, i));
      }
      return Math.max(0, Math.min(maxIndex, rows.length - 1));
    }
    // Fallback: uniform row height estimate, including this container's scroll.
    const rect = container.getBoundingClientRect();
    const y = e.clientY - rect.top + container.scrollTop;
    const idx = Math.floor(y / ROW_TOTAL);
    return Math.max(0, Math.min(maxIndex, idx));
  }

  /** Splice-reorder with guards so a bad index never drops an item. */
  function reorderByIndex<T>(list: T[], from: number, to: number): T[] | null {
    if (from === to) return null;
    if (from < 0 || from >= list.length) return null;
    if (to < 0 || to >= list.length) return null;
    const arr = [...list];
    const [moved] = arr.splice(from, 1);
    if (moved === undefined) return null;
    arr.splice(to, 0, moved);
    return arr;
  }
  let currentView = $state<'track' | 'swap_template' | 'edit_template' | 'stats' | 'edit_stats' | 'routines_menu'>('track');
  let templateEditorReturnView = $state<'track' | 'swap_template'>('track');

  // Persisted avatar seed from usernames table. Click the identicon in the user menu to shuffle to a new one.
  let avatarSeed = $state<string | null>(null);
  let avatarShuffleCooldown = $state(false);

  let selectedDateDisplay = $derived.by(() => {
    const ud = selectedDate;
    const umons = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
    const nice = `${ud.getDate()} ${umons[ud.getMonth()]} ${ud.getFullYear()}`;
    const sci = `D ${String(ud.getDate()).padStart(2,'0')} ${umons[ud.getMonth()]} Y ${String(ud.getFullYear()).slice(-2)}`;
    return { nice, sci };
  });

  let weekBarLabel = $derived(`${DAY_NAMES[selectedDate.getDay()].slice(0, 3).toUpperCase()} · ${selectedDateDisplay.nice.slice(0, -5)}`);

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
      clearInterval(visualUpdateTimer);
      clearTimeout(restCountdownTimer);
      clearInterval(restVisualUpdateTimer);
      clearTimeout(restFadeTimer);
      timerStartTimestamp = null;
      wasMet = false;
      metPhaseShift = 0;
      activeTimerTargetSeconds = 0;
      currentVisualDot = 0;
      visualMsPerDot = 0;
      visualRawStep = 0;

      // Switching days must also drop any rest/fade UI tied to the previous day's sets.
      activeRestExerciseId = null;
      activeRestSetIndex = null;
      restCountdownRunning = false;
      restTimerStartTimestamp = null;
      restCurrentTargetSeconds = 0;
      restVisualMsPerDot = 0;
      restVisualRawStep = 0;
      restFadeExerciseId = null;
      restFadeSetIndex = null;
    }
    selectedDate = new Date(newD);
    selectedDate.setHours(0, 0, 0, 0);
    currentView = 'track';
  }

  function goPrevWeek() {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() - 7);
    selectDate(d);
  }

  function goNextWeek() {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + 7);
    selectDate(d);
  }

  function shiftSelectedDate(days: number) {
    if (weekCalendarLocked) return;
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + days);
    selectDate(d);
  }

  function goPrevDay() {
    shiftSelectedDate(-1);
  }

  function goNextDay() {
    shiftSelectedDate(1);
  }

  function goToToday() {
    if (isViewingToday || weekCalendarLocked) return;
    selectDate(REAL_TODAY);
  }
  let builderAssignments = $state<Record<number, string | null>>({});
  let builderEditingDay = $state<number>(0);
  let editingRoutineTemplateNameId = $state<string | null>(null);
  let routineTemplateNameEditOriginal = $state<string | null>(null);
  const routineEditorPendingCreates = new Map<number, Promise<string | null>>();
  function effectiveAssignmentTemplateId(templateId: string | null): string | null {
    if (!templateId) return null;
    const tpl = templates.find((t) => t.id === templateId);
    return isTemplateAssignable(tpl) ? templateId : null;
  }

  let builderAssignedTemplateId = $derived(
    effectiveAssignmentTemplateId(builderAssignments[builderEditingDay] ?? null),
  );
  let builderDayAssignmentLabel = $derived.by(() => {
    if (builderScheduleMode === 'cycle') {
      const tid = effectiveAssignmentTemplateId(builderAssignments[builderEditingDay] ?? null);
      if (tid === null) return `DAY ${builderEditingDay + 1} - [ REST ]`;
      const tpl = templates.find((t) => t.id === tid);
      return `DAY ${builderEditingDay + 1} - [ ${tpl?.name ?? 'Workout'} ]`;
    }
    const day = DAY_NAMES[builderEditingDay].toUpperCase();
    const tid = effectiveAssignmentTemplateId(builderAssignments[builderEditingDay] ?? null);
    if (tid === null) return `${day} - [ REST DAY ]`;
    const tpl = templates.find((t) => t.id === tid);
    return `${day} - [ ${tpl?.name ?? 'Workout'} ]`;
  });

  // --- Repeating cycle plans (not tied to weekdays) ---
  let builderScheduleMode = $state<'weekly' | 'cycle'>('weekly');
  let builderCycleLength = $state(7);
  let builderCycleAnchor = $state('');
  let builderCycleSaving = $state(false);
  let builderCycleError = $state<string | null>(null);
  let builderCycleSaveTimer: ReturnType<typeof setTimeout> | null = null;
  const MAX_CYCLE_LENGTH = 28;

  function applyLocalRoutineCycleMeta(
    mode: 'weekly' | 'cycle',
    length: number,
    anchor: string,
    slots: Array<string | null>,
  ) {
    if (!activeRoutineId) return;
    const patch = {
      schedule_mode: mode,
      cycle_length: length,
      cycle_anchor_date: anchor,
      cycle_slots: mode === 'cycle' ? slots : [],
    };
    preloadedRoutineList = preloadedRoutineList.map((r) =>
      r.id === activeRoutineId ? { ...r, ...patch } : r,
    );
    if (activeRoutinePlan?.id === activeRoutineId) {
      activeRoutinePlan = { ...activeRoutinePlan, ...patch };
    }
  }

  function builderCycleSlots(): Array<string | null> {
    return Array.from({ length: builderCycleLength }, (_, i) =>
      effectiveAssignmentTemplateId(builderAssignments[i] ?? null),
    );
  }

  /** Seed cycle editor state from the routine plan (or the current week). */
  function seedBuilderCycleState(seedFromWeek: boolean) {
    const meta = activeRoutineMeta;
    const len = Math.max(
      1,
      Math.min(MAX_CYCLE_LENGTH, meta?.schedule_mode === 'cycle' ? (meta.cycle_length ?? 7) : 7),
    );
    builderCycleLength = len;
    builderCycleAnchor =
      (meta?.schedule_mode === 'cycle' ? meta.cycle_anchor_date : null) || REAL_TODAY_STR;
    const existing =
      meta?.schedule_mode === 'cycle' && Array.isArray(meta.cycle_slots) ? meta.cycle_slots : [];
    const next: Record<number, string | null> = {};
    for (let i = 0; i < len; i++) {
      if (existing.length > 0) {
        next[i] = effectiveAssignmentTemplateId(existing[i] ?? null);
      } else if (seedFromWeek) {
        next[i] = effectiveAssignmentTemplateId(
          scheduleByDay.get((TODAY_WEEKDAY + i) % 7)?.template_id ?? null,
        );
      } else {
        next[i] = null;
      }
    }
    builderAssignments = next;
    builderScheduleMode = 'cycle';
  }

  function builderCycleTodayIndex(): number {
    if (!builderCycleAnchor) return 0;
    const [ay, am, ad] = builderCycleAnchor.split('-').map(Number);
    const [ty, tm, td] = REAL_TODAY_STR.split('-').map(Number);
    if (!ay || !am || !ad || !ty || !tm || !td) return 0;
    const diff = Math.round(
      (Date.UTC(ty, tm - 1, td) - Date.UTC(ay, am - 1, ad)) / 86_400_000,
    );
    return ((diff % builderCycleLength) + builderCycleLength) % builderCycleLength;
  }

  // Keep changes in input order, including a switch back to weekly while a cycle is saving.
  let scheduleQueue = Promise.resolve();
  function queuePlanWrite(write: () => Promise<void>) {
    const owner = currentUser?.id;
    const request = scheduleQueue.then(async () => {
      if (owner && owner === currentUser?.id) await write();
    });
    scheduleQueue = request.catch(() => {});
    return request;
  }

  async function persistBuilderCyclePlan(snapshot?: {
    length: number;
    anchor: string;
    slots: Array<string | null>;
  }) {
    if (activeRoutineIsReadonly) return;
    const routineId = activeRoutineId;
    if (!routineId || routineId.startsWith('temp-')) return;
    const length = snapshot?.length ?? builderCycleLength;
    const anchor = snapshot?.anchor ?? builderCycleAnchor;
    const slots = snapshot?.slots ?? builderCycleSlots();
    builderCycleSaving = true;
    builderCycleError = null;
    try {
      await queuePlanWrite(async () => {
        await runDbActivityBatch(() => db.saveRoutineCycle(routineId, length, anchor, slots));
      });
      if (activeRoutineId !== routineId || builderScheduleMode !== 'cycle') return;
      applyLocalRoutineCycleMeta('cycle', length, anchor, slots);
    } catch (e) {
      console.error('save routine cycle failed', e);
      builderCycleError = formatDbError(e) || 'Failed to save cycle';
    } finally {
      builderCycleSaving = false;
    }
  }

  function queueBuilderCycleSave() {
    if (builderCycleSaveTimer) clearTimeout(builderCycleSaveTimer);
    builderCycleSaveTimer = setTimeout(() => {
      builderCycleSaveTimer = null;
      void persistBuilderCyclePlan();
    }, 300);
  }

  function setBuilderScheduleMode(mode: 'weekly' | 'cycle') {
    if (activeRoutineIsReadonly || mode === builderScheduleMode) return;
    builderCycleError = null;
    if (mode === 'cycle') {
      seedBuilderCycleState(true);
      builderEditingDay = builderCycleTodayIndex();
      void persistBuilderCyclePlan();
    } else {
      if (builderCycleSaveTimer) clearTimeout(builderCycleSaveTimer);
      builderCycleSaveTimer = null;
      builderScheduleMode = 'weekly';
      const routineId = activeRoutineId;
      if (routineId && !routineId.startsWith('temp-')) {
        void queuePlanWrite(async () => { await runDbActivityBatch(() => db.resetRoutineToWeekly(routineId)); })
          .then(() => {
            if (routineId !== activeRoutineId || builderScheduleMode !== 'weekly') return;
            applyLocalRoutineCycleMeta('weekly', 7, builderCycleAnchor, []);
            void loadData({ preserveSession: true });
          })
          .catch((e) => {
            console.error('reset routine to weekly failed', e);
            builderCycleError = 'Failed to switch to weekly';
          });
      }
      builderEditingDay = selectedWeekday;
      syncBuilderAssignmentsFromSchedule(schedule);
    }
  }

  function setBuilderCycleLength(next: number) {
    if (activeRoutineIsReadonly) return;
    const len = Math.max(1, Math.min(MAX_CYCLE_LENGTH, Math.round(next) || 1));
    if (len === builderCycleLength) return;
    const prev = builderAssignments;
    const resized: Record<number, string | null> = {};
    for (let i = 0; i < len; i++) resized[i] = prev[i] ?? null;
    builderCycleLength = len;
    builderAssignments = resized;
    if (builderEditingDay >= len) builderEditingDay = len - 1;
    queueBuilderCycleSave();
  }

  function setBuilderCycleAnchor(value: string) {
    if (activeRoutineIsReadonly || !value) return;
    builderCycleAnchor = value;
    queueBuilderCycleSave();
  }


  // --- Routine export (JSON v2 .lift.json) ---

  /** A success line in the slot editor errors use. Clears itself. */
  function flashTemplateNotice(message: string) {
    templateError = message;
    templateErrorFading = false;
    window.setTimeout(() => {
      if (templateError === message) templateError = null;
    }, 2400);
  }

  async function exportRoutineFile(routineId?: string) {
    const id = routineId ?? activeRoutineId;
    if (!id) {
      templateError = 'Select a routine to export';
      templateErrorFading = false;
      return;
    }
    try {
      const { json, filename } = await db.exportRoutineToJson(id);
      flashTemplateNotice(await saveFile(filename, json));
      const successMsg = 'Routine exported';
      templateError = successMsg;
      templateErrorFading = false;
      window.setTimeout(() => {
        if (templateError === successMsg) {
          templateError = null;
          templateErrorFading = false;
        }
      }, 2000);
    } catch (e) {
      console.error('exportRoutineFile failed', e);
      templateError = formatDbError(e) || 'Failed to export routine';
      templateErrorFading = false;
    }
  }

  /** After RoutinesMenu finishes import + activate — refresh templates/cache. */
  async function onRoutineImported(routineId: string) {
    try {
      preloadedRoutineList = await db.getUserRoutineList();
    } catch {
      /* ignore */
    }
    // Ensure newly created templates land in local cache (activate already
    // pulls missing IDs; full load covers library + any edge cases).
    await onRoutineActivate(routineId);
    void loadData({ preserveSession: true });
  }

  let isLoading = $state(true);
  let bootMessage = $state('Checking session…');
  function enterRoutineBuilder(opts: { fromWeeklyPlan?: boolean } = {}) {
    if (workoutState === 'active') return;
    if (!opts.fromWeeklyPlan && !showHeaderEditActions) return;
    withSuppressedListEnter(() => {
      templateError = null;
      templateErrorFading = false;
      editingRoutineTemplateNameId = null;
      routineTemplateNameEditOriginal = null;
      refreshRoutinesPreload();
      const newAssignments: Record<number, string | null> = {};
      for (const s of schedule) {
        const tid = s.template_id ?? null;
        if (tid) {
          const tpl = templates.find((t) => t.id === tid);
          newAssignments[s.day_of_week] = isTemplateAssignable(tpl) ? tid : null;
        } else {
          newAssignments[s.day_of_week] = null;
        }
      }
      builderAssignments = newAssignments;
      builderEditingDay = selectedWeekday;
      builderCycleError = null;
      if (activeRoutineMeta?.schedule_mode === 'cycle') {
        seedBuilderCycleState(false);
        builderEditingDay = Math.min(builderCycleTodayIndex(), builderCycleLength - 1);
      } else {
        builderScheduleMode = 'weekly';
      }
      // Seed stable keys for existing templates so first paint doesn't animate them all
      let keys = { ...templateListKeyById };
      for (const t of templates) keys = rememberListKey(keys, t.id);
      templateListKeyById = keys;
      currentView = 'swap_template';
    });
  }
  let isSyncing = $state(false);
  let hasInitialLoad = $state(false);
  let newcomerBootstrapPending = $state(false);

  /** Empty app shell for new sign-ups — skips boot overlay, shows START YOUR ROUTINE immediately. */
  function bootstrapNewcomerAppState() {
    schedule = [];
    templates = [];
    exerciseLibrary = [];
    deletedLibraryExerciseIds = new Set();
    todayLog = null;
    viewedLog = null;
    weekLogs = {};
    workoutState = 'idle';
    justFinishedStatus = null;
    clearSession();
    currentView = 'track';
    hasInitialLoad = true;
    isLoading = false;
    isAuthLoading = false;
    newcomerBootstrapPending = false;
    bootOverlayVisible = false;
    bootOverlayExiting = false;
    stageRevealActive = true;

  }

  let weekCalendarCollapsed = $state(false);
  let weekCalendarClosing = $state(false);
  const WEEK_CALENDAR_MS = 260;

  function collapseWeekCalendar() {
    if (weekCalendarCollapsed) {
      weekCalendarClosing = false;
      return;
    }
    weekCalendarClosing = true;
    weekCalendarCollapsed = true;
    setTimeout(() => {
      weekCalendarClosing = false;
    }, WEEK_CALENDAR_MS);
  }

  function toggleWeekCalendar() {
    if (workoutState === 'active') return;
    if (weekCalendarCollapsed) {
      weekCalendarClosing = false;
      weekCalendarCollapsed = false;
      return;
    }
    collapseWeekCalendar();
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
  let bootOverlayVisible = $state(true);
  let bootOverlayExiting = $state(false);
  let stageRevealActive = $state(true);

  function onBootOverlayTransitionEnd(e: TransitionEvent) {
    // Complete once on opacity (primary exit); avoid double-fire from transform/filter.
    if (e.propertyName !== 'opacity' || !bootOverlayExiting) return;
    bootOverlayVisible = false;
    bootOverlayExiting = false;
  }

  $effect(() => {
    if (showBootScreen) {
      bootOverlayVisible = true;
      bootOverlayExiting = false;
      // Keep main UI hidden under boot so reveal can animate on exit.
      stageRevealActive = false;
      return;
    }
    let cancelled = false;
    let revealHoldTimer: ReturnType<typeof setTimeout> | undefined;
    let exitFallbackTimer: ReturnType<typeof setTimeout> | undefined;

    if (!currentUser) {
      bootOverlayVisible = false;
      bootOverlayExiting = false;
      void tick().then(() => {
        if (cancelled) return;
        stageRevealActive = true;
      });
      return () => {
        cancelled = true;
      };
    }

    void (async () => {
      await tick();
      if (cancelled) return;

      revealHoldTimer = setTimeout(() => {
        if (cancelled) return;
        bootOverlayExiting = true;
        // Start main menu entrance in the same frame as overlay exit.
        void tick().then(() => {
          if (cancelled) return;
          stageRevealActive = true;
        });
        exitFallbackTimer = setTimeout(() => {
          if (cancelled || !bootOverlayExiting) return;
          bootOverlayVisible = false;
          bootOverlayExiting = false;
        }, 250);
      }, 0);
    })();

    return () => {
      cancelled = true;
      if (revealHoldTimer) clearTimeout(revealHoldTimer);
      if (exitFallbackTimer) clearTimeout(exitFallbackTimer);
    };
  });

  /** One-time startup update checks (Android native only). Non-blocking.
   *  ONLY after the user is logged in (currentUser) AND all their data has finished loading (hasInitialLoad)
   *  AND the main menu is fully visible (post boot, post reveal).
   */
  let didRunStartupUpdateCheck = false;
  $effect(() => {
    if (didRunStartupUpdateCheck) return;
    if (!isNativeApp()) return;

    // Strict guard: must be logged in + data loaded + main UI ready
    if (!currentUser || !hasInitialLoad || !stageRevealActive || isLoading || bootOverlayVisible || showBootScreen) return;

    // Extra safety: double-check we are past the entire boot sequence for this user
    if (showBootScreen || bootOverlayVisible) return;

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
  let authFeedbackExiting = $state(false);
  let authFeedbackEntering = $state(false);
  let authFeedbackExitTimer: ReturnType<typeof setTimeout> | null = null;
  const AUTH_FEEDBACK_CROSSFADE_MS = 240;

  let authFeedbackVisible = $derived(!!(authError));
  let authCrossfadeShowFeedback = $derived(authFeedbackVisible || authFeedbackExiting);
  let authSubmitBtnLit = $derived(
    !authFeedbackVisible || authFeedbackExiting || authFeedbackEntering,
  );
  let authFeedbackLit = $derived(
    authFeedbackVisible && !authFeedbackExiting && !authFeedbackEntering,
  );
  let authSubmitReady = $derived.by(() => {
    if (!authPassword) return false;
    if (!authUsername.trim()) {
      return false;
    }
    if (authMode === 'signup' && !authConfirmPassword) return false;
    return true;
  });

  function finishAuthFeedbackExit() {
    if (authFeedbackExitTimer) {
      clearTimeout(authFeedbackExitTimer);
      authFeedbackExitTimer = null;
    }
    authError = null;
    authFeedbackExiting = false;
    authFeedbackEntering = false;
  }

  async function setAuthError(message: string | null) {
    finishAuthFeedbackExit();
    authError = message;
    if (message) {
      authFeedbackEntering = true;
      await tick();
      authFeedbackEntering = false;
    }
  }

  async function clearAuthFeedback() {
    if (!authError) return;
    if (authFeedbackExiting) return;
    authFeedbackExiting = true;
    await tick();
    authFeedbackExitTimer = setTimeout(
      finishAuthFeedbackExit,
      AUTH_FEEDBACK_CROSSFADE_MS + 20,
    );
  }

  function onAuthCrossfadeTransitionEnd(e: TransitionEvent) {
    if (e.propertyName !== 'opacity' || !authFeedbackExiting) return;
    finishAuthFeedbackExit();
  }

  let authMode = $state<'signin' | 'signup'>('signup');
  let authUsername = $state('');
  let showPassword = $state(false);
  let authPassword = $state('');
  let authConfirmPassword = $state('');

  let accountBusy = $state(false);
  let accountError = $state<string | null>(null);
  let editingAccountName = $state(false);
  let accountNameEditValue = $state('');
  let showChangePasswordForm = $state(false);
  let changePasswordNew = $state('');
  let changePasswordConfirm = $state('');
  let changePasswordError = $state<string | null>(null);
  let changePasswordSuccess = $state<string | null>(null);
  let changePasswordFeedbackExiting = $state(false);
  let changePasswordFeedbackEntering = $state(false);
  let changePasswordFeedbackExitTimer: ReturnType<typeof setTimeout> | null = null;

  let changePasswordFeedbackVisible = $derived(!!(changePasswordError || changePasswordSuccess));
  let changePasswordCrossfadeShowFeedback = $derived(
    changePasswordFeedbackVisible || changePasswordFeedbackExiting,
  );
  let changePasswordSubmitBtnLit = $derived(
    !changePasswordFeedbackVisible ||
      changePasswordFeedbackExiting ||
      changePasswordFeedbackEntering,
  );
  let changePasswordFeedbackLit = $derived(
    changePasswordFeedbackVisible &&
      !changePasswordFeedbackExiting &&
      !changePasswordFeedbackEntering,
  );
  let changePasswordSubmitReady = $derived(
    !!changePasswordNew && !!changePasswordConfirm,
  );

  let accountDisplayName = $derived(getAuthDisplayName(currentUser));
  let accountProvider = $derived.by(() => {
    if (isUsernameAccount(currentUser)) return 'Username';
    const id = currentUser?.identities?.[0]?.provider ?? currentUser?.app_metadata?.provider;
    if (!id || id === 'email') return 'Email';
    return String(id).charAt(0).toUpperCase() + String(id).slice(1);
  });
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
  let accountInitial = $derived.by(() => {
    const name = getAuthDisplayName(currentUser);
    if (name && name !== '—') return name[0]!.toUpperCase();
    return '?';
  });
  let workoutState = $state<'idle' | 'active' | 'done' | 'skipped'>('idle');
  let weekCalendarLocked = $derived(workoutState === 'active');
  let weekCalendarDisplayCollapsed = $derived(
    weekCalendarLocked || weekCalendarCollapsed || currentView !== 'track' || !activeRoutineId,
  );

  $effect(() => {
    if (workoutState === 'active') {
      collapseWeekCalendar();
    }
  });

  $effect(() => {
    if (workoutState !== 'idle') {
      stopSkipHold();
    } else {
      stopSkipHold();
      stopEraseHold();
    }
    if (workoutState !== 'active') {
      stopCancelHold();
    }
  });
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
  let units = $derived(preferences.load_units);
  /** Another template for today only. */
  let daySwap = $state.raw<{ date: string; templateId: string } | null>(null);

  function clearSession() {
    activeWorkoutTemplate = null;
    finishingTemplate = null;
    sessionBase = null;
    sessionDetail = emptyDetail();
    openLift = null;
    sessionSheetOpen = false;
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

  function headerOutcomeCompletion(): HeaderCompletionStatus {
    return headerCompletionDisplay;
  }

  let isUntouchedDay = $derived.by(() => {
    if (isSkippedWorkoutView()) return true;
    if (!isCompletedWorkoutView()) return false;
    return headerOutcomeCompletion() === 'untouched';
  });

  let sessionStatus = $derived.by(() => {
    if (isPerfectDay) return 'green';
    if (setCounts.done > 0) return 'yellow';
    return 'neutral';
  });

  let progressBarColor = $derived.by(() => {
    const barStatus = workoutState === 'active' ? sessionStatus : headerSurfaceStatus;
    if (barStatus === 'green') return 'var(--w-green-fg)';
    if (barStatus === 'yellow') return 'var(--w-yellow-fg)';
    if (barStatus === 'skipped') return 'var(--w-skipped-fg)';
    return 'var(--app-fg-primary)';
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
  let currentVisualDot = $state(0);
  let visualMsPerDot = $state(0);
  let visualDotCount = $state(42);

  // For smooth transition of the lit cube position when crossing from normal progress to overtime/met
  let wasMet = $state(false);
  let metPhaseShift = $state(0);

  // Measured widths for dynamic cube count: the whole bar and its fixed parts (label, actions)
  // so we can compute exact available for the progress after label+buttons take their intrinsic size.
  let timerBarProgressWidth = $state(200);

  // Dynamic cube count derived from measured progress width (for square cubes + fill)
  let activeCubeCount = $derived(
    Math.max(12, Math.min(36, Math.floor((timerBarProgressWidth || 200) / 6))),
  );

  // Target for the currently active timed set (to compute met in JS for phase capture)
  let activeTimerTargetSeconds = $state(0);
  let visualRawStep = $state(0);
  let visualUpdateTimer: any = null;
  let activeTimerExerciseId = $state<string | null>(null);
  let activeTimerSetIndex = $state<number | null>(null);

  // Rest timer state (post-set rest countdown, orange themed, per exercise)
  let activeRestExerciseId = $state<string | null>(null);
  let activeRestSetIndex = $state<number | null>(null);
  let restCountdownSeconds = $state(0);
  let restCountdownRunning = $state(false);
  let restTimerStartTimestamp = $state<number | null>(null);
  let restCurrentTargetSeconds = $state(0);
  let restVisualMsPerDot = $state(0);
  let restVisualRawStep = $state(0);
  let restVisualDotCount = $state(42);
  let restCountdownTimer: any = null;
  let restVisualUpdateTimer: any = null;
  /** Native notification scheduled for the current rest; cancelled when rest stops early. */
  let restNotificationPending = false;

  // Post-log fade-to-rest state (1s visual fade to orange before rest timer UI/countdown starts)
  let restFadeExerciseId = $state<string | null>(null);
  let restFadeSetIndex = $state<number | null>(null);
  let restFadeTimer: any = null;

  // Tracking data maps
  let trackedReps = $state<Record<string, number>>({});
  let completedTimers = $state<Record<string, { result: string; met: boolean; target?: number }>>({});
  let editingSetKey = $state<string | null>(null);
  let repSetHoldTimer: ReturnType<typeof setInterval> | null = null;
  let repSetHoldKey = $state<string | null>(null);
  let repSetHoldFired = false;
  let repSetHoldProgress = $state(0);

  // Skip button hold progress
  let skipHoldTimer: any = null;
  let skipProgress = $state(0);
  let skipTapPulseActive = $state(false);

  // Hold-to-confirm for cancel and deletes (like skip)
  let cancelHoldTimer: any = null;
  let cancelProgress = $state(0);
  let cancelTapPulseActive = $state(false);

  // Template delete: single press opens a floating confirm popup (hold timer
  // fought the row drag/reorder gestures on mobile).
  let templateDeleteConfirmOpen = $state(false);
  /** Id of the template pending delete confirmation. */
  let templateDeleteConfirmId = $state<string | null>(null);
  let templateDeleteConfirmAnchorEl = $state<HTMLElement | null>(null);
  let deleteAllExHoldTimer: any = null;
  let deleteAllExProgress = $state(0);
  let deleteAllExHolding = $state(false);
  let eraseHoldTimer: any = null;
  let eraseProgress = $state(0);
  let eraseTapPulseActive = $state(false);
  let signOutHoldTimer: ReturnType<typeof setInterval> | null = null;
  let signOutProgress = $state(0);
  let signOutTapPulseActive = $state(false);
  let deleteAccountHoldTimer: ReturnType<typeof setInterval> | null = null;
  let deleteAccountProgress = $state(0);
  let deleteAccountTapPulseActive = $state(false);

  let holdCautionDisplayKind = $state<'signout' | 'delete' | null>(null);
  let holdCautionMorphFade = $state(true);

  let holdCautionKind = $derived.by((): 'signout' | 'delete' | null => {
    if (deleteAccountProgress > 0) return 'delete';
    if (signOutProgress > 0) return 'signout';
    return null;
  });
  let holdCautionMessage = $derived(
    holdCautionDisplayKind === 'delete'
      ? 'Permanently deletes your account and all workout data.'
      : holdCautionDisplayKind === 'signout'
        ? 'Ends your session on this device.'
        : '',
  );
  /** Skip / cancel / erase / account destructive holds */
  const HOLD_CONFIRM_MS = 1000;
  /** Template delete (and matching routine deletes elsewhere) */
  const HOLD_DELETE_MS = 800;

  const REP_SET_HOLD_MS = 500;
  const REST_START_DELAY_MS = 350;
  let restFadeEndsAt = 0;

  const HEADER_TIMER_FADE_MS = 450;
  let workoutProgressSaveInFlight = false;
  let workoutProgressSavePending = false;
  /** Bumped on finish/cancel/start so late autosaves cannot overwrite the completed log. */
  let workoutProgressSaveGen = 0;
  /** Keep showing in-memory sets until submitWorkoutSession + loadData finish. */
  let skipSyncPending = $state(false);
  let finishSyncPending = $state(false);
  const SIGN_OUT_HOLD_MS = 2000;
  const DELETE_ACCOUNT_HOLD_MS = 4000;
  const START_CTA_SOURCE = 'START WORKOUT';
  const START_CTA_TARGET = 'FINISH WORKOUT';
  const SKIP_CTA_SOURCE = 'SKIP';
  const SKIP_CTA_TARGET = 'CANCEL';
  const COMPLETE_CTA_SOURCE = 'WORKOUT COMPLETE';
  const SKIPPED_CTA_SOURCE = 'WORKOUT SKIPPED';
  const REST_CTA_SOURCE = 'REST DAY';
  const ERASE_CTA_SOURCE = 'ERASE';
  const workoutCenterBtnClass =
    'workout-cta-center font-sans col-span-3 rounded-xl flex items-center justify-center text-center border-2 hover:brightness-110 group relative';
  const workoutSideBtnClass =
    'workout-cta-side font-sans col-span-1 rounded-xl flex items-center justify-center text-center relative overflow-hidden hover:brightness-110 group';
  const workoutCtaEmptyClass =
    'workout-cta-empty bg-app-surface-0 pointer-events-none';
  const workoutCenterLabelClass =
    'workout-cta-label transition-[letter-spacing] group-hover:tracking-[0.2em]';
  const workoutSideLabelClass =
    'workout-cta-label workout-cta-label-side relative z-10 transition-[letter-spacing] group-hover:tracking-[0.2em]';
  const CENTER_CTA_MAX_CH = 16;
  const SIDE_CTA_MAX_CH = 6;
  function ctaChStyle(text: string, maxCh: number): string {
    const ch = Math.min(Math.max(text.length, 1), maxCh);
    return `--cta-ch:${ch};--cta-ch-side-max:${maxCh}`;
  }

  type HeaderSurfaceStatus = 'green' | 'yellow' | 'skipped' | 'neutral';
  type HeaderCompletionStatus = 'green' | 'yellow' | 'untouched' | 'neutral' | 'skipped';
  let headerTimerInDom = $state(false);
  let headerTimerOpaque = $state(false);
  let headerTimerFadeTimer: ReturnType<typeof setTimeout> | null = null;
  /** Duration captured at finish — keeps header timer stable until todayLog reloads. */
  let finishedHeaderDuration = $state(0);

  // Form fields for creation/editing
  let newTemplateName = $state('');
  let templateError = $state<string | null>(null);
  let templateErrorClearTimer: number | null = null;
  let templateErrorFading = $state(false);
  let isCreatingTemplate = $state(false);

  // Stable empty refs for gated $deriveds (avoid new []/Map each run).
  const EMPTY_EXERCISE_LIST: Exercise[] = [];
  const EMPTY_LIBRARY_POOL = new Map<string, Exercise>();

  // Draft state for template editing (local until commit on finish)
  let draftExercises = $state<any[]>([]);
  /** Preserves reps/time fields across type toggles (DB nulls inactive type columns). */
  let exerciseTypeFieldStash = $state<Record<string, ExerciseTypeFieldStash>>({});
  let draftTemplateName = $state('');
  let draftTemplateColor = $state(DEFAULT_TEMPLATE_COLOR); // 0-255 quantized HSV spectrum (#FFBF00 default)
  let draftTemplateIcon = $state(DEFAULT_TEMPLATE_ICON);
  let showTemplateColorPicker = $state(false);
  let showTemplateIconPicker = $state(false);
  let templateIconBtnEl = $state<HTMLButtonElement | undefined>();
  let showStatColorPicker = $state(false);
  let showStatIconPicker = $state(false);
  let statColorBtnEl = $state<HTMLButtonElement | undefined>();
  let statIconBtnEl = $state<HTMLButtonElement | undefined>();
  let templateColorBtnEl = $state<HTMLButtonElement | undefined>();
  let selectedExerciseId = $state<string | null>(null);
  let editingExerciseNameId = $state<string | null>(null);
  let showExerciseLibraryPicker = $state(false);
  let libraryPickerClosing = $state(false);
  const LIBRARY_PICKER_MS = 220;
  let selectedLibraryExerciseId = $state<string | null>(null);
  let deletedLibraryExerciseIds = $state(new Set<string>());
  let librarySearchQuery = $state('');
  let showExerciseCatalog = $state(false);
  /** Lazily loaded so the inline muscle SVGs stay out of the initial bundle. */
  let CatalogView = $state<typeof ExerciseCatalog | null>(null);
  let catalogLoadPromise: Promise<void> | null = null;

  /** Catalog ids already present in the template draft (disables duplicate adds). */
  let draftCatalogIds = $derived.by(() => {
    const ids = new Set<number>();
    for (const ex of draftExercises) {
      if (typeof ex.catalog_exercise_id === 'number') ids.add(ex.catalog_exercise_id);
      // Built-in movements have no server id, so the name identifies them.
      const movement = findMovement(ex.name ?? '');
      if (movement?.name.toLowerCase() === ex.name?.trim().toLowerCase()) ids.add(movement!.id);
    }
    return ids;
  });

  /** Exercise ids in this template carrying a per-day override (values differ from base). */
  let draftOverrideIds = $state<Set<string>>(new Set());
  /** Exercise ids whose following exercise is performed back-to-back (superset). */
  let draftSupersetIds = $state<Set<string>>(new Set());
  /** Base (non-overridden) values captured when an override is enabled. */
  let overrideBaseById = $state<Record<string, ExerciseOverride>>({});

  function exerciseValueSnapshot(row: any): ExerciseOverride {
    return {
      target_sets: Number(row.target_sets) || 0,
      target_reps: Number(row.target_reps) || 0,
      // 0 means a single rep target, so a day can also drop the range.
      target_reps_max: Number(row.target_reps_max) || 0,
      target_minutes: Number(row.target_minutes) || 0,
      target_seconds: Number(row.target_seconds) || 0,
      rest_minutes: Number(row.rest_minutes) || 0,
      rest_seconds: Number(row.rest_seconds) || 0,
      increment: Number(row.increment) || 0,
      current_weight:
        row.current_weight === null || row.current_weight === undefined
          ? null
          : Number(row.current_weight) || 0,
    };
  }

  function baseSnapshotForExercise(row: any): ExerciseOverride {
    const base =
      exerciseLibrary.find((e) => e.id === row.id) ??
      librarySourcePool.get(row.id);
    return base ? exerciseValueSnapshot(base) : exerciseValueSnapshot(row);
  }

  function toggleExerciseDayOverride(exerciseId: string) {
    if (activeRoutineIsReadonly) return;
    const row = draftExercises.find((e: any) => e.id === exerciseId);
    if (!row) return;
    const enabled = draftOverrideIds.has(exerciseId);
    if (enabled) {
      const base = overrideBaseById[exerciseId];
      draftExercises = draftExercises.map((e: any) => {
        if (e.id !== exerciseId) return e;
        const next = { ...e };
        if (base) {
          for (const key of Object.keys(base) as Array<keyof ExerciseOverride>) {
            (next as any)[key] = base[key];
          }
        }
        return next;
      });
      const nextOverrides = new Set(draftOverrideIds);
      nextOverrides.delete(exerciseId);
      draftOverrideIds = nextOverrides;
      const nextBase = { ...overrideBaseById };
      delete nextBase[exerciseId];
      overrideBaseById = nextBase;
    } else {
      overrideBaseById = {
        ...overrideBaseById,
        [exerciseId]: baseSnapshotForExercise(row),
      };
      draftOverrideIds = new Set([...draftOverrideIds, exerciseId]);
    }
    void persistTemplateExercisesNow();
    void hapticLight();
  }

  function toggleExerciseSuperset(exerciseId: string) {
    if (activeRoutineIsReadonly) return;
    const idx = draftExercises.findIndex((e: any) => e.id === exerciseId);
    if (idx < 0 || idx >= draftExercises.length - 1) return;
    const next = new Set(draftSupersetIds);
    if (next.has(exerciseId)) next.delete(exerciseId);
    else next.add(exerciseId);
    draftSupersetIds = next;
    void persistTemplateExercisesNow();
    void hapticLight();
  }


  function isLibraryExerciseId(id: string | null | undefined): boolean {
    return !!id && !id.startsWith('temp-');
  }

  /** All persisted exercises the user owns (library row + any linked on templates).
   * Only computed in template editor — avoids scanning every template on unrelated views. */
  let librarySourcePool = $derived.by(() => {
    if (currentView !== 'edit_template') return EMPTY_LIBRARY_POOL;
    const byId = new Map<string, Exercise>();
    for (const ex of exerciseLibrary) {
      if (isLibraryExerciseId(ex.id)) byId.set(ex.id, ex);
    }
    for (const tpl of templates) {
      for (const ex of tpl.exercises) {
        if (isLibraryExerciseId(ex.id) && !byId.has(ex.id)) byId.set(ex.id, ex);
      }
    }
    return byId;
  });

  let libraryExercisesAvailable = $derived.by(() => {
    if (currentView !== 'edit_template') return EMPTY_EXERCISE_LIST;
    const inDraft = new Set(
      draftExercises.map((e) => e.id).filter((id) => isLibraryExerciseId(id)),
    );
    return [...librarySourcePool.values()].filter((ex) => !inDraft.has(ex.id));
  });

  let showLibraryButton = $derived(
    currentView === 'edit_template' && libraryExercisesAvailable.length > 0,
  );

  // Filtered version for the library panel that excludes ones we just optimistically deleted (for instant UI)
  let availableLibraryForPicker = $derived.by(() => {
    if (currentView !== 'edit_template') return EMPTY_EXERCISE_LIST;
    return libraryExercisesAvailable.filter((ex) => !deletedLibraryExerciseIds.has(ex.id));
  });

  let filteredLibraryForPicker = $derived.by(() => {
    if (currentView !== 'edit_template') return EMPTY_EXERCISE_LIST;
    const q = librarySearchQuery.trim().toLowerCase();
    if (!q) return availableLibraryForPicker;
    return availableLibraryForPicker.filter((ex) => {
      const name = (ex.name ?? '').toLowerCase();
      const type = (ex.exercise_type ?? '').toLowerCase();
      return name.includes(q) || type.includes(q);
    });
  });

  function closeLibraryPicker() {
    if (!showExerciseLibraryPicker || libraryPickerClosing) return;
    libraryPickerClosing = true;
    selectedLibraryExerciseId = null;
    deletedLibraryExerciseIds = new Set();
    librarySearchQuery = '';
    setTimeout(() => {
      showExerciseLibraryPicker = false;
      libraryPickerClosing = false;
    }, LIBRARY_PICKER_MS);
  }

  // Close the library picker when nothing is available to pick or the button hides.
  $effect(() => {
    if (showExerciseLibraryPicker && (!showLibraryButton || availableLibraryForPicker.length === 0)) {
      closeLibraryPicker();
    }
  });

  function selectLibraryExercise(id: string | null) {
    if (selectedLibraryExerciseId === id) {
      selectedLibraryExerciseId = null;
    } else {
      selectedLibraryExerciseId = id;
    }
  }

  function moveLibraryExerciseToTemplate(exercise: Exercise) {
    if (!editingTemplateId) return;
    if (draftExercises.some((e) => e.id === exercise.id)) return;
    const copy = { ...exercise };
    normalizeDraftExercise(copy);
    copy.display_order = draftExercises.length;
    exerciseListKeyById = rememberListKey(exerciseListKeyById, exercise.id);
    draftExercises = [...draftExercises, copy];
    selectExercise(exercise.id);
    selectedLibraryExerciseId = null;
    void persistTemplateExercisesNow();
  }

  function deleteAllLibraryExercises() {
    if (exerciseLibrary.length === 0) return;
    const ids = new Set(exerciseLibrary.map((ex) => ex.id));

    deletedLibraryExerciseIds = new Set([...deletedLibraryExerciseIds, ...ids]);
    selectedLibraryExerciseId = null;

    draftExercises = draftExercises.filter((e: any) => !ids.has(e.id));
    if (selectedExerciseId && ids.has(selectedExerciseId)) {
      selectedExerciseId = draftExercises.length > 0 ? draftExercises[draftExercises.length - 1].id : null;
    }

    templates = templates.map((t) => ({
      ...t,
      exercises: t.exercises.filter((ex) => !ids.has(ex.id)),
    }));
    exerciseLibrary = [];

    for (const id of ids) {
      void db.deleteExercise(id).catch((err) => {
        console.error('Failed to delete exercise from library', err);
        const reverted = new Set(deletedLibraryExerciseIds);
        reverted.delete(id);
        deletedLibraryExerciseIds = reverted;
        void loadData({ preserveSession: true }).catch(() => {});
      });
    }
  }

  function deleteLibraryExercise(exercise: Exercise) {
    if (!editingTemplateId) return;
    const id = exercise.id;

    deletedLibraryExerciseIds = new Set([...deletedLibraryExerciseIds, id]);
    selectedLibraryExerciseId = null;

    draftExercises = draftExercises.filter((e: any) => e.id !== id);
    if (selectedExerciseId === id) {
      selectedExerciseId = draftExercises.length > 0 ? draftExercises[draftExercises.length - 1].id : null;
    }

    templates = templates.map((t) => ({
      ...t,
      exercises: t.exercises.filter((ex) => ex.id !== id),
    }));
    exerciseLibrary = exerciseLibrary.filter((ex) => ex.id !== id);

    void db.deleteExercise(id).catch((err) => {
      console.error('Failed to delete exercise from library', err);
      const reverted = new Set(deletedLibraryExerciseIds);
      reverted.delete(id);
      deletedLibraryExerciseIds = reverted;
      void loadData({ preserveSession: true }).catch(() => {});
    });
  }

  let editingTemplateId = $state('');
  let templateSaveError = $state<string | null>(null);
  let templateDraftSavePromise: Promise<void> | null = null;
  let templateDraftSavePending = false;
  let templateNamePersistTimer: ReturnType<typeof setTimeout> | null = null;
  let templateNamePersistId: string | null = null;
  let editorExitSaving = $state(false);
  /** Bumped whenever a template editor opens; late async work from an older editor checks this. */
  let templateEditorSession = 0;
  let editingTemplate = $derived(
    editingTemplateId ? templates.find((t) => t.id === editingTemplateId) ?? null : null,
  );

  // Svelte 5 Derived State
  let selectedDateStr = $derived(toDateStr(selectedDate));
  let selectedWeekday = $derived(selectedDate.getDay());
  let currentDaySchedule = $derived(schedule.find(s => s.day_of_week === selectedWeekday));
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
  /** Past day with a logged workout (done or skipped) — enables erase button for previous logs. */
  let isViewingPastDoneLog = $derived(
    !isViewingToday &&
      viewedLog != null &&
      !viewedLog.workout_snapshot?.is_rest &&
      !logIsSkipped(viewedLog)
  );
  let isViewingPastSkippedLog = $derived(
    !isViewingToday && viewedLog != null && logIsSkipped(viewedLog)
  );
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
  let isPastUnloggedView = $derived(isPastUnloggedWorkoutDay);
  /** Rest / unlogged days: dotted side slots + go-to-today when not on today. */
  let isNoWorkoutCtaMode = $derived(isRestDayView || isPastUnloggedView);
  /** Use rest/unlogged CTA layout even if today's session state is non-idle while viewing a rest day. */
  let useNoWorkoutCtaLayout = $derived(
    isNoWorkoutCtaMode && (workoutState === 'idle' || !isViewingToday || isRestDayView),
  );
  /** Stats CTA on today's rest-day layout (including during an active session). */
  let statsCtaEnabled = $derived(isViewingToday && isScheduledRestDay);
  let ctaBarEditorDisabled = $derived(
    currentView === 'swap_template' ||
      currentView === 'edit_template' ||
      currentView === 'edit_stats' ||
      currentView === 'routines_menu' ||
      (currentView === 'stats' && workoutState !== 'active'),
  );
  let ctaBarVisible = $derived(
    // Track: keep the trio visible for the full session lifecycle (idle/active/done/skipped)
    // and for rest/unlogged/past logs. Do not require activeWorkoutTemplate — finish clears it.
    (currentView === 'track'
      ? !!(
          activeTemplate ||
          activeWorkoutTemplate ||
          isNoWorkoutCtaMode ||
          workoutState === 'active' ||
          workoutState === 'done' ||
          workoutState === 'skipped' ||
          (isViewingToday && todayLog) ||
          isViewingPastDoneLog ||
          isViewingPastSkippedLog
        )
      : true) &&
      (currentView === 'track' ||
        currentView === 'swap_template' ||
        currentView === 'edit_template' ||
        currentView === 'stats' ||
        currentView === 'edit_stats' ||
        currentView === 'routines_menu') &&
      (isViewingToday ||
        viewedLog ||
        selectedDateStr > REAL_TODAY_STR ||
        isNoWorkoutCtaMode ||
        workoutState === 'active' ||
        workoutState === 'done' ||
        workoutState === 'skipped' ||
        currentView !== 'track'),
  );
  /** Reps/times/weight inputs — only while a live session is running. */
  let workoutExercisesEditable = $derived(
    isViewingToday && workoutState === 'active' && !isFuture,
  );
  let showHeaderEditActions = $derived.by(() => {
    if (selectedDateStr < REAL_TODAY_STR) return false;
    if (workoutState === 'skipped' || workoutState === 'done') return false;
    if (finishSyncPending) return false;
    return workoutState === 'idle' || selectedDateStr > REAL_TODAY_STR;
  });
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
  let weekPlan = $derived.by(() =>
    currentWeekDates.map((dayInfo) => {
      const tid = effectiveAssignmentTemplateId(
        templateIdForDate(dayInfo.key, dayInfo.weekday),
      );
      const tpl = tid ? templates.find((t) => t.id === tid) : null;
      const color = tpl ? getTemplateColor(tpl.color ?? 0) : null;
      return {
        day: dayInfo.letter,
        hasTemplate: !!tid,
        color,
        icon: clampItemIcon(tpl?.icon ?? DEFAULT_TEMPLATE_ICON),
      };
    }),
  );
  let selectedDayLabel = $derived.by(() => {
    if (isViewingToday) return 'TODAY';
    const realTomorrow = new Date(REAL_TODAY);
    realTomorrow.setDate(REAL_TODAY.getDate() + 1);
    if (selectedDateStr === toDateStr(realTomorrow)) return 'TOMORROW';
    const realYesterday = new Date(REAL_TODAY);
    realYesterday.setDate(REAL_TODAY.getDate() - 1);
    if (selectedDateStr === toDateStr(realYesterday)) return 'YESTERDAY';
    if (isFuture) return selectedDateDisplay.nice;
    return DAY_NAMES[selectedWeekday].toUpperCase();
  });
  let workoutLabel = $derived(`${selectedDayLabel}'S WORKOUT`);

  /** Past-tense label for logged rest days in the rest day hero (avoids "LOGGED FOR" or "NO TEMPLATE ASSIGNED" for historical logged rests). */
  let pastRestSubLabel = $derived.by(() => {
    const realYesterday = new Date(REAL_TODAY);
    realYesterday.setDate(REAL_TODAY.getDate() - 1);
    if (selectedDateStr === toDateStr(realYesterday)) return 'YESTERDAY WAS A REST DAY';
    return `${selectedDateDisplay.nice} WAS A REST DAY`;
  });
  let unloggedHeroLine = $derived.by(() => {
    const realYesterday = new Date(REAL_TODAY);
    realYesterday.setDate(REAL_TODAY.getDate() - 1);
    if (selectedDateStr === toDateStr(realYesterday)) {
      return 'NO WORKOUT WAS LOGGED YESTERDAY';
    }
    return `NO WORKOUT WAS LOGGED ON ${selectedDateDisplay.nice}`;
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

  function completionToHeaderSurface(completion: HeaderCompletionStatus): HeaderSurfaceStatus {
    if (completion === 'untouched' || completion === 'skipped') return 'skipped';
    if (completion === 'green') return 'green';
    if (completion === 'yellow') return 'yellow';
    return 'neutral';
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

  $effect(() => {
    const kind = holdCautionKind;
    if (kind) {
      holdCautionMorphFade = false;
      holdCautionDisplayKind = kind;
    } else if (holdCautionDisplayKind) {
      holdCautionMorphFade = true;
      holdCautionDisplayKind = null;
    }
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
      weekLogs = { ...weekLogs, [key]: log };
      if (selectedDateStr === key) viewedLog = log;
    } catch (err) {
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
      db.getLogsForDates(stillMissing)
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
    finishedHeaderDuration = 0;
  }

  function clearHeaderTimerFadeTimer() {
    if (headerTimerFadeTimer) clearTimeout(headerTimerFadeTimer);
    headerTimerFadeTimer = null;
  }

  function resetHeaderTimerDisplay() {
    clearHeaderTimerFadeTimer();
    headerTimerInDom = false;
    headerTimerOpaque = false;
  }

  function beginHeaderTimerFadeIn() {
    clearHeaderTimerFadeTimer();
    headerTimerInDom = true;
    headerTimerOpaque = false;
    void tick().then(() => {
      requestAnimationFrame(() => {
        headerTimerOpaque = true;
      });
    });
  }

  function beginHeaderTimerFadeOut() {
    clearHeaderTimerFadeTimer();
    headerTimerOpaque = false;
    headerTimerFadeTimer = setTimeout(() => {
      headerTimerFadeTimer = null;
      headerTimerInDom = false;
    }, HEADER_TIMER_FADE_MS);
  }

  function captureHeaderTimerSeconds(): number {
    if (workoutState === 'active' || finishSyncPending) return workoutDuration;
    if (isViewingToday && workoutState === 'done') {
      const fromLog = durationSecondsFromLog(todayLog);
      return fromLog > 0 ? fromLog : workoutDuration;
    }
    return durationSecondsFromLog(viewedLog);
  }

  let headerTimerSeconds = $derived.by(() => {
    if (workoutState === 'active' || finishSyncPending) return workoutDuration;
    if (isViewingToday) {
      if (workoutState === 'done') {
        const fromLog = durationSecondsFromLog(todayLog);
        if (fromLog > 0) return fromLog;
        if (finishedHeaderDuration > 0) return finishedHeaderDuration;
        return workoutDuration;
      }
      return 0;
    }
    return durationSecondsFromLog(viewedLog);
  });

  let headerTimerMinutes = $derived(
    Math.floor(headerTimerSeconds / 60)
      .toString()
      .padStart(2, '0'),
  );

  let headerTimerSecondsPart = $derived((headerTimerSeconds % 60).toString().padStart(2, '0'));

  let headerTimerVisible = $derived.by(() => {
    if (workoutState === 'active' || finishSyncPending) return true;
    if (isViewingToday && workoutState === 'done') {
      return headerTimerSeconds > 0 || finishedHeaderDuration > 0;
    }
    if (!isViewingToday && viewedLog && !viewedLog.workout_snapshot?.is_rest && !logIsSkipped(viewedLog)) {
      return headerTimerSeconds > 0;
    }
    return false;
  });

  let headerTimerShown = $derived(
    headerTimerVisible &&
      (headerTimerOpaque ||
        finishSyncPending ||
        workoutState === 'active' ||
        (workoutState === 'done' && finishedHeaderDuration > 0)),
  );

  /** Keep header timer mounted and visible through finish + DB sync. */
  $effect(() => {
    if (headerTimerFadeTimer) return;

    const keepTimer =
      workoutState === 'active' ||
      finishSyncPending ||
      headerTimerVisible ||
      (workoutState === 'done' && finishedHeaderDuration > 0);

    if (keepTimer) {
      headerTimerInDom = true;
      headerTimerOpaque = true;
    } else if (workoutState === 'idle' && headerTimerInDom) {
      resetHeaderTimerDisplay();
    }
  });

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

  /** Finished workout (today done or past logged day) — not active, skipped, or rest. */
  function isCompletedWorkoutView(): boolean {
    if (isViewingToday) {
      if (workoutState === 'skipped') return false;
      return workoutState === 'done';
    }
    const log = viewedLog;
    if (!log || logIsSkipped(log) || log.workout_snapshot?.is_rest || isWorkoutInProgress(log)) {
      return false;
    }
    return !!(log.workout_snapshot?.exercises?.length);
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

  function shownProgress(exercise: Exercise) {
    const sets = Array.from({ length: exercise.target_sets || 0 }, (_, i) => shownSet(exercise, i));
    return { done: sets.filter((set) => set.done).length, allMet: sets.length > 0 && sets.every((set) => set.met) };
  }

  function exerciseIsUntouched(exercise: Exercise): boolean {
    return isCompletedWorkoutView() && shownProgress(exercise).done === 0;
  }

  function showUntouchedBadge(exercise: Exercise): boolean {
    if (isSkippedWorkoutView()) return true;
    return exerciseIsUntouched(exercise);
  }

  /** Completed or skipped workout: unlogged sets show ✕ instead of S# / dash. */
  function setShowsUnrecordedCross(bubbleStatus: SetBubbleStatus): boolean {
    if (isSkippedWorkoutView()) return true;
    return isCompletedWorkoutView() && bubbleStatus === 'empty';
  }

  function showWorkoutHeaderOutcomeIcon(): boolean {
    if (isViewingToday) {
      return (
        workoutState === 'done' ||
        workoutState === 'skipped' ||
        (!!todayLog && logIsSkipped(todayLog))
      );
    }
    const log = viewedLog;
    return !!log && !log.workout_snapshot?.is_rest;
  }

  function showWorkoutHeaderCross(): boolean {
    if (!showWorkoutHeaderOutcomeIcon()) return false;
    const status = headerOutcomeCompletion();
    return status === 'untouched' || status === 'skipped';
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
  const isWaiting = (date: string) => waitingFinishes.some((item) => item.date === date);

  /** Best and latest earlier results for each exercise on screen, from the whole history. */
  let shownLifts = $derived((shownTemplate?.exercises ?? []).map((ex) => ex.id + '|' + ex.name).join('\n'));
  let pastResults = $derived.by(() => {
    const logs = training.logs, day = selectedDateStr;
    return new Map(shownLifts.split('\n').filter(Boolean).map((line) => {
      const id = line.slice(0, line.indexOf('|'));
      const sessions = exerciseHistory(logs, { id, name: line.slice(id.length + 1) }).filter((s) => s.date < day);
      return [id, sessions.length ? { best: records(sessions), last: sessions[sessions.length - 1] } : null] as const;
    }));
  });

  /** A set that beats everything before this day. A first session sets a baseline, not a record. */
  function showPrBadge(exercise: Exercise, loggedEx: WorkoutSnapshotExercise | null): boolean {
    const live = isViewingToday && useLiveSessionTracking();
    if (headerSurfaceStatus === 'skipped' || (!live && !loggedEx)) return false;
    const best = pastResults.get(exercise.id)?.best;
    if (!best) return !training.ready && !live && !!loggedEx?.prs?.length;
    if (!live) return (loggedEx!.sets ?? []).some((set) => set.type !== 'warmup' && setRecords(best,
      { kg: set.weight ?? loggedEx!.weight_before ?? 0, reps: set.reps_completed, seconds: set.seconds_completed }).length > 0);
    for (let i = 0; i < setTotal(sessionDetail, exercise); i++) {
      const key = setKey(exercise.id, i);
      if (sessionDetail.sets[key]?.type === 'warmup') continue;
      const set = exercise.exercise_type === 'time' ? { kg: 0, seconds: parseSecondsFromTimeResult(completedTimers[key]?.result) }
        : { kg: setLoad(sessionDetail, exercise, i) ?? 0, reps: trackedReps[key] };
      if (setRecords(best, set).length) return true;
    }
    return false;
  }

  /** "60 kg × 8, 8, 7" from the last time this was trained. */
  function lastTimeLine(exercise: Exercise): string {
    const last = pastResults.get(exercise.id)?.last;
    if (!last) return '';
    return describeSets(last, (kg) => formatLoad(kg, units), formatTime);
  }

  function exerciseActiveTimerOvertime(exercise: Exercise): boolean {
    if (activeTimerExerciseId !== exercise.id || activeTimerSetIndex === null) return false;
    if (exercise.exercise_type !== 'time') return false;
    const targetSeconds = (exercise.target_minutes || 0) * 60 + (exercise.target_seconds || 0);
    return targetSeconds > 0 && countdownSeconds >= targetSeconds;
  }

  function getExerciseStatus(exercise: Exercise): 'green' | 'yellow' | 'neutral' | 'skipped' {
    if (isSkippedWorkoutView() || exerciseIsUntouched(exercise)) return 'skipped';
    if (isViewingToday && useLiveSessionTracking() && exerciseActiveTimerOvertime(exercise)) return 'green';
    const { done, allMet } = shownProgress(exercise);
    return allMet ? 'green' : done ? 'yellow' : 'neutral';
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

  function getHistoricalReps(log: any, exId: string, s: number): number | undefined {
    const ex = getLoggedEx(log, exId);
    if (!ex) return undefined;
    if (ex.sets && Array.isArray(ex.sets)) {
      const raw = ex.sets[s]?.reps_completed;
      if (raw === null || raw === undefined || raw === 0) return undefined;
      return raw;
    }
    const legacy = ex.performed_sets?.[s];
    if (legacy === null || legacy === undefined || legacy === 0) return undefined;
    return legacy;
  }

  function getHistoricalTime(
    log: any,
    exId: string,
    s: number,
    targetSecs?: number,
  ): { result: string; met: boolean } | undefined {
    const ex = getLoggedEx(log, exId);
    if (!ex) return undefined;
    let secs: number | null = null;
    if (ex.sets && Array.isArray(ex.sets)) {
      secs = ex.sets[s]?.seconds_completed ?? null;
    } else {
      const str = ex.performed_times?.[s];
      if (str) {
        secs = parseSecondsFromTimeResult(String(str));
      }
    }
    if (secs == null) return undefined;
    // Prefer target frozen in this log's snapshot for the exercise (stable yellow/green even if template edited later)
    let effectiveTarget = targetSecs;
    if (ex && ex.exercise_type === 'time') {
      const snapTarget = ((ex.target_minutes || 0) * 60 + (ex.target_seconds || 0));
      if (snapTarget != null) {
        // Always prefer the snapshotted target for this historical log (even 0); only fall back if snap gave nothing useful and caller provided one
        if (snapTarget > 0 || effectiveTarget == null) effectiveTarget = snapTarget;
      }
    }
    const met =
      effectiveTarget != null && effectiveTarget > 0 ? secs >= effectiveTarget : secs > 0;
    return { result: formatTime(secs), met };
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
  function sessionWeights(template: Template | null | undefined): Record<string, number> {
    return Object.fromEntries((template?.exercises ?? []).flatMap(ex =>
      ex.exercise_type === 'reps' && ex.current_weight != null ? [[ex.id, ex.current_weight]] : []));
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
    activeWorkoutTemplate = applySession(sessionBase, exerciseLibrary, sessionDetail, backup.weights);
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
    headerTimerInDom = true;
    headerTimerOpaque = true;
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
        restVisualMsPerDot = restCurrentTargetSeconds > 0 ? (restCurrentTargetSeconds * 1000) / restVisualDotCount : 0;
        const elapsedMs = Date.now() - r.startTimestamp;
        restVisualRawStep = restVisualMsPerDot > 0 ? Math.floor(elapsedMs / restVisualMsPerDot) : 0;
        startRestCountdownInterval();
        startRestVisualInterval();
        writeActiveSessionBackup();
      } else {
        // Rest finished while away — clear cleanly
        stopRestTimer();
      }
    } else if (restCountdownSeconds > 0) {
      // Paused rest (no startTimestamp): keep frozen remaining time visible
      restCountdownRunning = false;
      restVisualMsPerDot = 0;
      restVisualRawStep = restVisualDotCount;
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
    activeWorkoutTemplate = applySession(sessionBase, exerciseLibrary, sessionDetail, log.performance_snapshot?.weights);
    const { reps, times } = hydrateTrackingFromLog(log, template);
    trackedReps = reps;
    completedTimers = times;
    workoutState = 'active';
    restoreWorkoutTimerFromLog(log);
    headerTimerInDom = true;
    headerTimerOpaque = true;
    return true;
  }

  function applyWorkoutLogLocally(log: WorkoutHistory | null, dateKey: string) {
    weekLogs = { ...weekLogs, [dateKey]: log };
    if (dateKey === selectedDateStr) viewedLog = log;
    if (dateKey === REAL_TODAY_STR) todayLog = log;
  }

  // The session owns its working loads. Only a successful finish advances the library.
  function setWorkingWeight(exerciseId: string, kg: number) {
    if (!activeWorkoutTemplate || !workoutExercisesEditable || !(kg >= 0)) return;
    activeWorkoutTemplate = { ...activeWorkoutTemplate, exercises: activeWorkoutTemplate.exercises.map((ex) =>
      ex.id === exerciseId && ex.exercise_type === 'reps' ? { ...ex, current_weight: Math.min(500, kg) } : ex) };
    scheduleWorkoutProgressSave();
  }

  // ---- Changes made to this session only -------------------------------------

  type Lift = { id: string; name: string };
  /** Exercise whose sheet is open. */
  let openLift = $state.raw<Lift | null>(null);
  let sessionSheetOpen = $state(false);
  let dayPickerOpen = $state(false);
  let sheetBusy = $state(false);
  let sheetError = $state<string | null>(null);
  /** A finished workout on show; `fresh` right after finishing it. */
  let openLog = $state.raw<{ log: WorkoutHistory; fresh: boolean } | null>(null);

  let liveLift = $derived(openLift && workoutExercisesEditable
    ? activeWorkoutTemplate?.exercises.find((ex) => ex.id === openLift?.id) ?? null : null);
  let shownLift = $derived.by((): Exercise | null => {
    if (!openLift) return null;
    const { id, name } = openLift;
    return liveLift ?? shownTemplate?.exercises.find((ex) => ex.id === id) ?? exerciseLibrary.find((ex) => ex.id === id)
      ?? liftFromLogs(id, name);
  });

  /** A lift that is no longer in the library still has a history worth reading. */
  function liftFromLogs(id: string, name: string): Exercise {
    const last = exerciseHistory(training.logs, { id, name }).at(-1);
    return {
      id, name, user_id: currentUser?.id ?? '', exercise_type: last?.timed ? 'time' : 'reps', target_sets: last?.targetSets ?? 0,
      target_reps: last?.targetReps ?? 0, target_minutes: 0, target_seconds: 0, rest_minutes: 0, rest_seconds: 0,
      increment: 0, current_weight: last?.workingKg ?? null,
    } as Exercise;
  }

  function openLiftSheet(lift: Lift) {
    if (editingSetKey) return;
    sheetError = null;
    openLift = { id: lift.id, name: lift.name };
    void hapticLight();
  }

  /** Re-applies today's changes to the plan and saves the draft. */
  function changeSession(next: SessionDetail) {
    if (workoutState !== 'active') return;
    sessionDetail = next;
    if (sessionBase) activeWorkoutTemplate = applySession(sessionBase, exerciseLibrary, next, sessionWeights(activeWorkoutTemplate));
    scheduleWorkoutProgressSave();
  }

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
  async function ownExercise(choice: Exercise | Movement): Promise<Exercise> {
    if ('exercise_type' in choice) return choice;
    const mine = exerciseLibrary.find((ex) => ex.name.trim().toLowerCase() === choice.name.toLowerCase());
    if (mine) return mine;
    const [made] = await db.createExercises([exerciseFrom(choice)]);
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

  const swapLift = (exercise: Exercise, to: Exercise | Movement | null) => changeLifts(async () => {
    const own = to && await ownExercise(to);
    if (workoutState !== 'active' || !activeWorkoutTemplate) return;
    if (own && (activeWorkoutTemplate.exercises.some((ex) => ex.id === own.id) || sessionBase?.exercises.some((ex) => ex.id === own.id && ex.id !== plannedIdFor(sessionDetail, exercise.id))))
      throw new Error(`${own.name} is already part of this workout.`);
    const next = vacate(exercise.id);
    if (next.added.includes(exercise.id)) {
      next.added = next.added.flatMap((id) => id !== exercise.id ? [id] : own ? [own.id] : []);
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

  const addLift = (choice: Exercise | Movement) => changeLifts(async () => {
    const own = await ownExercise(choice);
    if (workoutState !== 'active' || !activeWorkoutTemplate) return;
    if (activeWorkoutTemplate.exercises.some((ex) => ex.id === own.id) || sessionBase?.exercises.some((ex) => ex.id === own.id))
      throw new Error(`${own.name} is already in today's plan. Restore it from the list above, or swap it back.`);
    changeSession({ ...sessionDetail, added: [...sessionDetail.added, own.id] });
    void hapticSuccess();
  });

  /** The plan with swaps and additions but nothing cut, keyed the way it is shown. */
  let untrimmedSession = $derived(sessionBase
    ? applySession(sessionBase, exerciseLibrary, { ...sessionDetail, trim: {} }, sessionWeights(activeWorkoutTemplate)) : null);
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
      saved = await db.amendWorkoutLog(target.workout_date, exercises, notes);
    } catch (err) {
      throw new Error(isRetryable(err) ? 'You need a connection to change a saved workout.' : formatDbError(err));
    }
    if (owner !== currentUser?.id) return;
    applyWorkoutLogLocally(saved, saved.workout_date);
    training.put(saved.workout_date, saved);
    historyEntries = historyEntries.map((row) => (row.workout_date === saved.workout_date ? saved : row));
    if (openLog) openLog = { log: saved, fresh: false };
    // Later sessions may gain or lose a record because of this change.
    void training.sync(true);
  }

  // ---- A different workout for today ------------------------------------------

  const daySwapKey = (owner: string) => 'lift-tracker:day-swap:' + owner;

  function loadDaySwap(owner: string) {
    try {
      const saved = JSON.parse(localStorage.getItem(daySwapKey(owner)) ?? 'null');
      daySwap = saved?.date === REAL_TODAY_STR && typeof saved.templateId === 'string' ? saved : null;
    } catch { daySwap = null; }
  }

  let trainableTemplates = $derived(templates.filter((t) => isTemplateAssignable(t)));

  function setDaySwap(templateId: string) {
    if (!currentUser) return;
    daySwap = templateId === plannedTemplateId(REAL_TODAY_STR, TODAY_WEEKDAY) ? null : { date: REAL_TODAY_STR, templateId };
    try {
      if (daySwap) localStorage.setItem(daySwapKey(currentUser.id), JSON.stringify(daySwap));
      else localStorage.removeItem(daySwapKey(currentUser.id));
    } catch { /* It still applies until the app closes. */ }
    dayPickerOpen = false;
    void hapticLight();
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
    writeActiveSessionBackup();
    void persistWorkoutProgressNow();
  }

  async function persistWorkoutProgressNow() {
    if (workoutState !== 'active' || finishSyncPending) return;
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
      const sessionDate = REAL_TODAY_STR;
      await cancellations?.flush();
      if (saveGen !== workoutProgressSaveGen || finishSyncPending) return;
      const refreshed = await db.saveWorkoutProgress(
        template,
        perf,
        workoutElapsedSeconds(),
        startedAt,
        sessionDate,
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

  const estimateSessionDuration = (exercises: Exercise[]): number =>
    exercises.reduce((sum, ex) => sum + (ex.target_sets ? estimateSeconds(ex) : 0), 0);

  function formatDurationHrsMins(totalSeconds: number): string {
    if (!totalSeconds || totalSeconds <= 0) return '';
    const totalMins = Math.round(totalSeconds / 60);
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    if (h > 0) {
      return m > 0 ? `${h}h ${m}m` : `${h}h`;
    }
    return `${m}m`;
  }

  function openSettingsPanel() {
    accountError = null;
    editingAccountName = false;
    accountNameEditValue = '';
    stopSignOutHold();
    stopDeleteAccountHold();
    showSettingsPanel = true;
  }

  function openRoutinesMenu() {
    currentView = 'routines_menu';
    // Do not kick off a parallel getUserRoutineList here — it races create/delete
    // optimistics in RoutinesMenu and can flash deleted/old rows via parent state.
    // Menu owns the list while open and calls onListChange; soft-refresh community only.
    if (!currentUser) return;
    db.getAllUsersAndRoutines().then((r) => {
      if (currentView !== 'routines_menu') return;
      preloadedAllRoutines = r;
    }).catch(() => {});
  }

  function refreshRoutinesPreload() {
    if (!currentUser) return;
    // Skip overwriting the live menu list while the routines menu is open
    db.getUserRoutineList().then((r) => {
      if (currentView === 'routines_menu') return;
      preloadedRoutineList = r;
    }).catch(() => {});
    db.getAllUsersAndRoutines().then((r) => {
      if (currentView === 'routines_menu') return;
      preloadedAllRoutines = r;
    }).catch(() => {});
    db.getUserBookmarks().then((r) => {
      if (currentView === 'routines_menu') return;
      preloadedBookmarkIds = r.map((b) => b.routine_id);
    }).catch(() => {});
  }

  function handleRoutineListChange(list: UserRoutineListItem[], activeId: string | null) {
    // Always accept menu-local truth (includes optimistics)
    preloadedRoutineList = list;
    preloadedBookmarkIds = list.filter((r) => r.source === 'bookmarked').map((r) => r.id);
    if (activeId !== undefined) activeRoutineId = activeId;
  }

  function emptyWeekAssignments(): Record<number, string | null> {
    const a: Record<number, string | null> = {};
    for (let dow = 0; dow < 7; dow++) a[dow] = null;
    return a;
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

  function syncBuilderAssignmentsFromSchedule(
    sched: Array<{ day_of_week: number; template_id: string | null }>,
  ) {
    const byDay = new Map<number, string | null>();
    for (const s of sched) byDay.set(s.day_of_week, s.template_id);
    const newAssignments: Record<number, string | null> = {};
    for (let dow = 0; dow < 7; dow++) {
      const tid = byDay.has(dow) ? byDay.get(dow)! : null;
      if (tid) {
        const tpl = templates.find((t) => t.id === tid);
        // Only mark day assigned when template has exercises; keep id for list via schedule
        newAssignments[dow] = isTemplateAssignable(tpl) ? tid : null;
      } else {
        newAssignments[dow] = null;
      }
    }
    builderAssignments = newAssignments;
  }

  function syncBuilderModeFromActiveRoutine() {
    if (activeRoutineMeta?.schedule_mode === 'cycle') {
      seedBuilderCycleState(false);
      builderEditingDay = Math.min(builderCycleTodayIndex(), builderCycleLength - 1);
    } else {
      builderScheduleMode = 'weekly';
      builderCycleError = null;
    }
  }

  /** Navigate back immediately; refresh schedule in the background (no await on click). */
  function closeRoutinesMenu() {
    templateError = null;
    templateErrorFading = false;
    builderEditingDay = selectedWeekday;
    syncBuilderAssignmentsFromSchedule(schedule);
    syncBuilderModeFromActiveRoutine();
    currentView = 'swap_template';

    if (!currentUser?.id) return;
    const uid = currentUser.id;
    void (async () => {
      try {
        const app = await db.getAppData(uid);
        // Only apply if still in routine editor flow
        if (currentView !== 'swap_template' && currentView !== 'edit_template') return;
        schedule = app.schedule;
        templates = app.templates;
        exerciseLibrary = app.exerciseLibrary ?? [];
        const active = await db.getActiveRoutineId();
        if (active != null) activeRoutineId = active;
        syncBuilderAssignmentsFromSchedule(schedule);
        syncBuilderModeFromActiveRoutine();
      } catch (e) {
        console.error('closeRoutinesMenu background refresh failed', e);
      }
    })();
  }

  async function onRoutineActivate(routineId: string) {
    activeRoutineId = routineId;
    // Never carry previous routine's editor-only templates into the next one
    routineEditorExtraTemplateIds = new Set();

    const uid = currentUser?.id ?? '';
    const preview = preloadedRoutineList.find((r) => r.id === routineId);
    const looksEmpty = !preview || (preview.template_count ?? 0) === 0;
    if (looksEmpty) {
      // Instant empty UI — do not wait on network with the previous routine's list
      schedule = emptyWeekSchedule(uid);
      builderAssignments = emptyWeekAssignments();
    }

    try {
      // Light path first: only this routine's week plan (scopes template list correctly)
      const plan = await db.getRoutineSchedule(routineId);
      const byDay = new Map<number, string | null>();
      for (const s of plan) byDay.set(s.day_of_week, s.template_id);
      const now = new Date().toISOString();
      schedule = Array.from({ length: 7 }, (_, dow) => ({
        user_id: uid,
        day_of_week: dow,
        template_id: byDay.has(dow) ? byDay.get(dow)! : null,
        updated_at: now,
      }));
      syncBuilderAssignmentsFromSchedule(schedule);

      // Full reload only when we need template bodies we don't have (e.g. bookmarked / foreign)
      const neededIds = [
        ...new Set(
          schedule.map((s) => s.template_id).filter((id): id is string => !!id),
        ),
      ];
      const missing = neededIds.filter((id) => !templates.some((t) => t.id === id));
      if (missing.length > 0 && currentUser?.id) {
        const app = await db.getAppData(currentUser.id);
        schedule = app.schedule;
        templates = app.templates;
        exerciseLibrary = app.exerciseLibrary ?? [];
        syncBuilderAssignmentsFromSchedule(schedule);
      }
      syncBuilderModeFromActiveRoutine();
    } catch (e) {
      console.error('Failed to update editor after routine activation', e);
    }
  }

  function handleEditRoutineFromMenu(routineId: string) {
    activeRoutineId = routineId;
    currentView = 'swap_template';
    void onRoutineActivate(routineId);
  }

  function handleViewRoutineFromMenu(routineId: string) {
    activeRoutineId = routineId;
    currentView = 'swap_template';
    void onRoutineActivate(routineId);
  }

  function closeSettingsPanel() {
    if (accountBusy) return;
    resetSettingsPanelUi();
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
    const id = selectedStatsViewStatId;
    if (!currentUser || !id || currentView !== 'stats' || statsTab !== 'tracked') return;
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

  let statChartData = $derived.by(() => {
    if (!selectedStatsViewStatId) return [];
    const logs = { ...fullStatHistory[selectedStatsViewStatId], ...statLogs[selectedStatsViewStatId] };
    if (!logs) return [];
    return Object.entries(logs)
      .map(([date, value]) => ({ date, value }))
      .sort((a, b) => a.date.localeCompare(b.date));
  });

  let chartData = $derived.by(() => {
    if (statRangeMode === 'all') return statChartData;
    const cutoff = statRangeMode === '3weeks'
      ? toDateStr(new Date(REAL_TODAY.getTime() - 21 * 24 * 60 * 60 * 1000))
      : statRangeMode === '3m'
        ? toDateStr(new Date(REAL_TODAY.getFullYear(), REAL_TODAY.getMonth() - 3, REAL_TODAY.getDate()))
        : statRangeMode === '6m'
          ? toDateStr(new Date(REAL_TODAY.getFullYear(), REAL_TODAY.getMonth() - 6, REAL_TODAY.getDate()))
          : toDateStr(new Date(REAL_TODAY.getFullYear(), 0, 1));
    return statChartData.filter(d => d.date >= cutoff);
  });

  let prevSelectedStatId: string | null = null;
  $effect(() => {
    const sid = selectedStatsViewStatId;
    if (sid !== prevSelectedStatId) {
      prevSelectedStatId = sid;
      statEditEntry = REAL_TODAY_STR;
    }
  });

  let starterBusy = $state(false);
  async function startWithExample() {
    if (starterBusy || !currentUser || activeRoutineId) return;
    starterBusy = true;
    templateError = null;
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
      if (owner === currentUser?.id) templateError = formatDbError(err);
    } finally {
      starterBusy = false;
    }
  }

  const desktop = new MediaQuery('(min-width: 1024px)');
  let reviewingDay = $state(false);
  const showOverview = $derived(!isNativeApp() && desktop.current && !reviewingDay && currentView === 'track'
    && !!activeRoutineId && workoutState !== 'active' && !finishSyncPending);
  const upcomingDays = $derived(Array.from({length: 7}, (_, index) => {
    const date = new Date(REAL_TODAY);
    date.setDate(date.getDate() + index);
    const id = templateIdForDate(toDateStr(date), date.getDay());
    return { date, template: templates.find(template => template.id === id) };
  }));

  function reviewDay(date: Date) {
    reviewingDay = true;
    selectDate(date);
  }

  function navigateDesk(label: string) {
    if (label === 'Program lab') { programLabOpen = true; return; }
    if (label === 'Settings') return openSettingsPanel();
    reviewingDay = false;
    if (label === 'Overview') return selectDate(REAL_TODAY);
    if (label === 'Schedule') return enterRoutineBuilder({ fromWeeklyPlan: true });
    if (label === 'Routines') return openRoutinesMenu();
    enterStatsView();
    selectStatsTab(label === 'History' ? 'history' : label === 'Body' ? 'body' : label === 'Metrics' ? 'tracked' : 'insights');
  }

  function enterStatsView() {
    currentView = 'stats';
  }

  function exitStatsView() {
    currentView = 'track';
  }

  const HISTORY_PAGE_SIZE = 30;

  let historyGeneration = 0;
  async function loadWorkoutHistory(reset = false) {
    const generation = reset ? ++historyGeneration : historyGeneration;
    const owner = currentUser?.id;
    if (reset) {
      historyLoading = true;
      historyError = null;
    } else {
      if (!historyHasMore || historyLoadingMore || historyLoading) return;
      historyLoadingMore = true;
    }
    try {
      const before = reset ? null : (historyEntries[historyEntries.length - 1]?.workout_date ?? null);
      const page = await db.getHistoryPage(before, HISTORY_PAGE_SIZE);
      if (generation !== historyGeneration || owner !== currentUser?.id) return;
      historyEntries = reset ? page : [...historyEntries, ...page];
      historyHasMore = page.length >= HISTORY_PAGE_SIZE;
    } catch (err) {
      if (generation !== historyGeneration || owner !== currentUser?.id) return;
      console.error('load workout history failed', err);
      historyError = formatDbError(err);
    } finally {
      if (generation === historyGeneration) {
        historyLoading = false;
        historyLoadingMore = false;
      }
    }
  }

  function selectStatsTab(tab: StatsTab) {
    if (statsTab === tab) return;
    statsTab = tab;
    void hapticLight();
    if (tab === 'history') {
      historyExpandedDate = null;
      void loadWorkoutHistory(true);
    }
    if (tab === 'body') void refreshBodyReadings();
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
      if (previous === bodyReadings) bodyReadings = readings;
      if (previousProfile === bodyProfile) bodyProfile = profile;
      bodySaveError = null;
    } catch (err) {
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

  function openMeasureSheet(options: { manual?: boolean; editing?: BodyReading | null } = {}) {
    measureManual = options.manual ?? false;
    measureEditing = options.editing ?? null;
    bodySaveError = null;
    measureSheetOpen = true;
    void hapticLight();
  }

  /** Throws so the sheet can show the reason next to its own SAVE button. */
  async function persistBodyReading(input: BodyReadingInput) {
    const saved = await db.saveBodyReading(input);
    bodyReadings = mergeBodyReading(bodyReadings, saved);
  }

  async function removeBodyReading(reading: BodyReading) {
    try {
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

  function openHistoryDate(dateStr: string) {
    reviewingDay = true;
    currentView = 'track';
    selectDate(new Date(dateStr + 'T00:00:00'));
  }

  function historyEntryDuration(entry: WorkoutHistory): number {
    const perf = entry.performance_snapshot ?? {};
    const snap = entry.workout_snapshot ?? {};
    return entry.duration_seconds ?? perf.duration_seconds ?? snap.duration_seconds ?? 0;
  }

  function draftStatById(id: string) {
    return draftStats.find((s) => s.id === id) ?? null;
  }

  function openStatsEditor() {
    withSuppressedListEnter(() => {
      draftStats = trackedStats.map((s, i) => ({ ...toTrackedStat(s, i) }));
      let keys: Record<string, string> = {};
      for (const s of draftStats) keys = rememberListKey(keys, s.id);
      statListKeyById = keys;
      selectedDraftStatId = draftStats.length > 0 ? draftStats[0].id : null;
      editingStatNameId = null;
      statSaveError = null;
      currentView = 'edit_stats';
    });
  }

  function exitStatsEditor() {
    if (editorExitSaving) return;
    editorExitSaving = true;
    trackedStats = draftStats.map((s) => ({ ...s }));
    currentView = 'stats';
    void runDbActivityBatch(persistTrackedStatsNow).finally(() => {
      editorExitSaving = false;
    });
  }

  function selectDraftStat(id: string | null) {
    if (id !== editingStatNameId) editingStatNameId = null;
    selectedDraftStatId = id;
  }

  function beginStatNameEdit(id: string) {
    selectDraftStat(id);
    editingStatNameId = id;
  }

  function endStatNameEdit() {
    editingStatNameId = null;
    void persistTrackedStatsNow();
  }

  function patchDraftStat(id: string, patch: Partial<TrackedStat>) {
    draftStats = draftStats.map((s) => (s.id === id ? { ...s, ...patch } : s));
  }

  function addNewStat() {
    if (draftStats.length >= MAX_STATS) {
      statSaveError = `You can track at most ${MAX_STATS} stats.`;
      return;
    }
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    statListKeyById = rememberListKey(statListKeyById, tempId, tempId);
    draftStats = [
      ...draftStats,
      {
        id: tempId,
        user_id: currentUser?.id ?? '',
        name: 'NEW STAT',
        unit: '',
        display_order: draftStats.length,
        start_value: 0,
        has_target: false,
        target_value: null,
        icon: DEFAULT_ITEM_ICON,
        color: DEFAULT_TEMPLATE_COLOR,
      },
    ];
    selectDraftStat(tempId);
    void persistTrackedStatsNow();
    void hapticSuccess();
  }

  function deleteSelectedStat() {
    if (!selectedDraftStatId) return;
    const id = selectedDraftStatId;
    const prevSelected = selectedDraftStatId;
    const prevStats = draftStats.map((s) => ({ ...s }));
    const prevKeys = { ...statListKeyById };
    const deletedName = draftStats.find((s) => s.id === id)?.name?.trim() || 'stat';

    statListKeyById = forgetListKey(statListKeyById, id);
    draftStats = draftStats.filter((s) => s.id !== id);
    selectedDraftStatId = draftStats.length > 0 ? draftStats[draftStats.length - 1].id : null;
    editingStatNameId = null;
    void persistTrackedStatsNow();

    void hapticMedium();
    showUndoToast({
      label: `Deleted "${deletedName}"`,
      onUndo: () => {
        // Restore local state; persistTrackedStatsNow re-saves the whole list
        // (upsert), which re-creates the DB row.
        const restore = { ...prevKeys };
        for (const s of prevStats) restore[s.id] = restore[s.id] ?? s.id;
        statListKeyById = restore;
        draftStats = prevStats;
        trackedStats = prevStats.map((s) => ({ ...s }));
        selectedDraftStatId = prevSelected;
        editingStatNameId = null;
        void persistTrackedStatsNow();
      },
    });
  }

  function persistTrackedStatsNow(): Promise<void> {
    if (statDraftSavePromise) {
      // Coalesce: the running loop re-snapshots the latest drafts before exiting.
      statDraftSavePending = true;
      return statDraftSavePromise;
    }

    const run = async () => {
      while (true) {
        statDraftSavePending = false;

        const snapStats = draftStats.map((s, i) => {
          const copy = { ...s };
          normalizeDraftStat(copy);
          copy.display_order = i;
          return copy;
        });
        const validationErr = validateDraftStats(snapStats);
        if (validationErr) {
          statSaveError = validationErr;
          return;
        }

        try {
          const saved = await db.saveTrackedStats(snapStats);
          // The response reflects an older snapshot. Trust it only for temp→real
          // id swaps; applying its values/order would drop rows added, resurrect
          // rows deleted, and undo drag reorders that landed during the round-trip.
          const promotions = promotionsFromSave(snapStats, saved);
          const prevSelected = selectedDraftStatId;
          withSuppressedListEnter(() => {
            if (promotions.size > 0) {
              let nextStatKeys = statListKeyById;
              for (const [fromId, toId] of promotions) {
                nextStatKeys = promoteListKey(nextStatKeys, fromId, toId);
              }
              statListKeyById = nextStatKeys;
              draftStats = draftStats.map((s) => {
                const nextId = promotions.get(s.id);
                return nextId ? { ...s, id: nextId } : s;
              });
              selectedDraftStatId = prevSelected ? promoteId(prevSelected, promotions) : null;
            }
            trackedStats = draftStats.map((s) => ({ ...s }));
          });
          statSaveError = null;
        } catch (err) {
          console.error('stat save failed', err);
          statSaveError =
            err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
              ? err.message
              : 'Could not save stats. Try again.';
          return;
        }

        if (!statDraftSavePending) return;
      }
    };

    const promise = run();
    statDraftSavePromise = promise.finally(() => {
      statDraftSavePromise = null;
      if (statDraftSavePending) {
        statDraftSavePending = false;
        if (!statSaveError) void persistTrackedStatsNow();
      }
    });
    return statDraftSavePromise;
  }

  function handleStatDragStart(e: DragEvent, index: number) {
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('button, input, a, [data-no-drag], .touch-reorder--engaged')) {
      e.preventDefault();
      return;
    }
    statDraggedIndex = index;
    statDragOverIndex = index;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', index.toString());
    }
  }

  function handleStatDragOver(e: DragEvent) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    if (!statListBody) return;
    const idx = computeRowIndex(e, statListBody, draftStats.length - 1);
    if (statDragOverIndex !== idx) statDragOverIndex = idx;
  }

  /** Shared commit for desktop drop + touch long-press reorder. */
  function commitStatReorder(from: number, targetIndex: number) {
    if (from < 0 || from >= draftStats.length || targetIndex < 0 || targetIndex >= draftStats.length) return;
    const next = reorderByIndex(draftStats, from, targetIndex);
    if (!next) {
      void hapticLight();
      return;
    }
    draftStats = next;
    void persistTrackedStatsNow();
    void hapticPlace();
  }

  function handleStatDrop(e: DragEvent) {
    e.preventDefault();
    statDragOverIndex = null;
    if (statDraggedIndex === null || !statListBody) {
      statDraggedIndex = null;
      return;
    }
    const from = statDraggedIndex;
    statDraggedIndex = null;
    const targetIndex = computeRowIndex(e, statListBody, draftStats.length - 1);
    commitStatReorder(from, targetIndex);
  }

  function handleStatDragEnd() {
    const wasDragging = statDraggedIndex !== null;
    statDraggedIndex = null;
    statDragOverIndex = null;
    if (wasDragging) {
      statRowDragged = true;
      setTimeout(() => {
        statRowDragged = false;
      }, 100);
    }
  }

  function getStatTodayInputValue(statId: string): number {
    return statLogs[statId]?.[REAL_TODAY_STR] ?? 0;
  }

  function getStatLatestEntry(statId: string): { date: string; value: number } | null {
    const logs = statLogs[statId];
    if (!logs) return null;
    const dates = Object.keys(logs).sort();
    if (dates.length === 0) return null;
    const date = dates[dates.length - 1];
    return { date, value: logs[date] };
  }

  function rangeModeLabel(mode: RangeMode): string {
    if (mode === '3weeks') return '3W';
    if (mode === '3m') return '3M';
    if (mode === '6m') return '6M';
    if (mode === 'ytd') return 'YTD';
    return 'ALL';
  }

  /** Whether a logged value is on the success side of the goal (UNDER ≤ / OVER ≥). */
  function statValueMeetsTarget(
    value: number,
    target: number,
    prefersLower: boolean,
  ): boolean {
    return prefersLower ? value <= target : value >= target;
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
    const prev = statLogs[statId] ?? {};
    const prevSnap = statLogSnapshots.find(
      (r) => r.stat_id === statId && r.log_date === logDate,
    );
    const prevValue = prevSnap?.value ?? fullStatHistory[statId]?.[logDate];
    const meta = statSnapshotMeta(statId);

    if (value == null) {
      if (prevValue === undefined) return;
      const next = { ...prev };
      delete next[logDate];
      statLogs = { ...statLogs, [statId]: next };
      removeLocalStatLogSnapshot(statId, logDate);
      void db.deleteStatLog(statId, logDate).catch((e) => {
        console.error(e);
        const rollback = { ...(statLogs[statId] ?? {}) };
        if (prevValue !== undefined) rollback[logDate] = prevValue;
        statLogs = { ...statLogs, [statId]: rollback };
        if (prevSnap) {
          upsertLocalStatLogSnapshot(
            statId,
            logDate,
            prevSnap.value,
            prevSnap.name,
            prevSnap.unit,
          );
        }
      });
      return;
    }

    statLogs = {
      ...statLogs,
      [statId]: { ...prev, [logDate]: value },
    };
    upsertLocalStatLogSnapshot(statId, logDate, value, meta.name, meta.unit);
    void db.saveStatLog(statId, logDate, value).catch((e) => {
      console.error(e);
      const rollback = { ...(statLogs[statId] ?? {}) };
      if (prevValue === undefined) delete rollback[logDate];
      else rollback[logDate] = prevValue;
      statLogs = { ...statLogs, [statId]: rollback };
      if (prevSnap) {
        upsertLocalStatLogSnapshot(
          statId,
          logDate,
          prevSnap.value,
          prevSnap.name,
          prevSnap.unit,
        );
      } else {
        removeLocalStatLogSnapshot(statId, logDate);
      }
    });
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
    if (!showSettingsPanel || !currentUser || offlineMode) return;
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
      if (version < DETAIL_SCHEMA || before >= DETAIL_SCHEMA) return;
      // First contact with an upgraded server: replace the old "targets met" flags with real records.
      await db.refreshRecords();
      await training.sync(true);
    }).catch((err) => console.warn('server version check failed', err));
  }

  function applyBootstrap(boot: SessionBootstrap, opts: { isInitial: boolean; preserveSession: boolean }) {
    schedule = boot.schedule;
    templates = boot.templates;
    exerciseLibrary = boot.exerciseLibrary ?? [];
    deletedLibraryExerciseIds = new Set(); // server state is now authoritative
    waitingFinishes = currentUser ? pendingFinishes(currentUser.id) : [];
    if (currentUser) loadDaySwap(currentUser.id);
    // Don't let a background sync clobber the in-memory log of a live session.
    if (!finishSyncPending && !(opts.preserveSession && workoutState === 'active')) {
      const log = boot.todayLog;
      todayLog = withWaiting(REAL_TODAY_STR, log && isWorkoutInProgress(log) && cancellations?.has(REAL_TODAY_STR, log.performance_snapshot?.started_at ?? 0)
        ? null : log ?? null);
    }
    trackedStats = boot.trackedStats ?? [];
    statLogSnapshots = boot.statLogSnapshots ?? [];
    statLogs = statLogsFromSnapshots(statLogSnapshots);
    activeRoutineId = boot.activeRoutineId;
    activeRoutinePlan = boot.activeRoutinePlan ?? null;
    if (!preferenceDirty) preferences = readPreferences(boot.preferences);
    preloadedRoutineList = boot.routineList ?? [];
    bodyProfile = boot.bodyProfile;
    bodyReadings = boot.bodyReadings ?? [];

    if (opts.isInitial) {
      bootMessage = 'Almost ready…';
    }
    if (!opts.preserveSession && !finishSyncPending) resolveSessionAfterLoad();
    // sync today + week cache + viewed on (re)load
    weekLogs = { ...weekLogs, ...Object.fromEntries((boot.recentLogs ?? []).map(row => [row.workout_date, row])), [REAL_TODAY_STR]: todayLog };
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

  /** Room for every digit of a load in the segment font, so 102.5 is never cut off. */
  const loadWidth = (value: string | number) => `${Math.max(2, String(value).replace(/\D/g, '').length) * 0.83 + 0.3}em`;

  /** True from opening on saved data until the server's first answer. */
  let openedEarly = false;

  /** Open from the last good copy; today's log only if it is still today. */
  function openFromCache(userId: string, preserveSession: boolean): boolean {
    const cached = loadBootCache<SessionBootstrap>(userId);
    if (!cached) return false;
    applyBootstrap({ ...cached.data, todayLog: cached.todayStr === REAL_TODAY_STR ? cached.data.todayLog : null }, { isInitial: true, preserveSession });
    offlineMode = true;
    void training.open(userId);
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
      bootMessage = 'Syncing schedule and templates…';

      const todayStr = REAL_TODAY_STR;
      // One coordinated bootstrap (parallel queries + single activity-light flash)
      await cancellations?.flush().catch(() => {});
      await flushFinishes();
      if (userId !== currentUser?.id) return;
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
      if (todayStr !== REAL_TODAY_STR || generation !== workoutProgressSaveGen) {
        scheduleLoadRetry();
        return;
      }
      clearTimeout(slow);
      // Nothing was started meanwhile, so a session from another device can still be picked up.
      if (openedEarly && workoutState !== 'active') preserveSession = false;
      if (editedBeforeLoad || preferenceRevision !== prefsAtStart) boot.preferences = $state.snapshot(preferences);
      applyBootstrap(boot, { isInitial, preserveSession });

      if (userId) saveBootCache(userId, todayStr, boot);
      offlineMode = false;
      lastSyncAt = Date.now();
      cancelLoadRetry();
      if (waitingFinishes.some((item) => !item.refused)) scheduleLoadRetry();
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
    // Load the persisted auth preference (signup for first install, signin thereafter)
    loadPreferredAuthMode();

    refreshTodayIfNeeded();
    todayCheckTimer = setInterval(refreshTodayIfNeeded, 30_000);

    const unsubDbActivity = subscribeDbActivity(flashDbIoIndicator);
    const unsubDbActivitySnapshot = subscribeDbActivitySnapshot(() => {
      dbActivitySnapshot = getDbActivitySnapshot();
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      void (async () => {
        // Never await another auth network call inside onAuthStateChange — Supabase
        // holds the auth lock and getUser() can deadlock the callback.
        const previousOwner = currentUser?.id;
        // No session at start can also mean the token could not be renewed without a connection.
        currentUser = session?.user ?? (event === 'INITIAL_SESSION' ? storedSession()?.user : null) ?? null;
        if (previousOwner !== currentUser?.id) {
          diagnostics.clear();
          programLabOpen = false;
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
          showPassword = false;
          progressDirty = false;
          workoutProgressSaveGen++;
          cancelProgressRetry();
          stopRestTimer();
          cancelRepSetHold();
          resetHeaderWorkoutTimer();
          clearInterval(countdownTimer);
          clearInterval(visualUpdateTimer);
          activeTimerExerciseId = null;
          activeTimerSetIndex = null;
          countdownRunning = false;
          profileSheetOpen = false;
          measureSheetOpen = false;
          finishSyncPending = false;
          clearSession();
          trackedReps = {};
          completedTimers = {};
          historyEntries = [];
          historyExpandedDate = null;
          statsTab = 'insights';
          bodyProfile = { sex:null, date_of_birth:null, height_cm:null, activity:null };
          bodyReadings = [];
          trackedStats = [];
          statLogSnapshots = [];
          statLogs = {};
          fullStatHistory = {};
          reviewingDay = false;
          selectedStatsViewStatId = null;
          preferences = { ...DEFAULT_PREFERENCES };
          activeRoutineId = null;
          activeRoutinePlan = null;
          preloadedRoutineList = [];
          preloadedAllRoutines = [];
          schedule = [];
          templates = [];
          exerciseLibrary = [];
          deletedLibraryExerciseIds = new Set();
          todayLog = null;
          viewedLog = null;
          weekLogs = {};
          workoutState = 'idle';
          justFinishedStatus = null;
          waitingFinishes = [];
          daySwap = null;
          openLog = null;
          dayPickerOpen = false;
          currentView = 'track';
          hasInitialLoad = false;
          isLoading = false;
          newcomerBootstrapPending = false;
          bootMessage = 'Checking session…';
          // Don't leak in-progress sets across accounts on this device.
          if (event === 'SIGNED_OUT') {
            clearActiveSessionBackup();
            clearBootCache();
            void training.forget();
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

        if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') {
          resetSettingsPanelUi();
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
      void flushPreferences();
      if (workoutState !== 'active') return;
      writeActiveSessionBackup();
      flushWorkoutProgressSave();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        cancelRepSetHold();
        stopCancelHold();
        stopEraseHold();
        stopSkipHold();
        stopDeleteAccountHold();
        stopSignOutHold();
        persistOnBackground();
      } else if (document.visibilityState === 'visible') {
        if (canShowLive && workoutState === 'active') noticeRefresh++;
        refreshTodayIfNeeded();
        resyncActiveSessionFromWallClock();
        if (currentUser && hasInitialLoad && Date.now() - lastSyncAt > RESUME_SYNC_AFTER_MS) {
          void loadData({ preserveSession: true });
        }
      }
    };
    const onOnline = () => {
      void cancellations?.flush().catch(() => {});
      void flushPreferences();
      if (!currentUser) return;
      if (loadRetryTimer || offlineMode || waitingFinishes.length) {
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
    window.addEventListener('online', onOnline);

    return () => {
      unsubDbActivity();
      unsubDbActivitySnapshot();
      if (dbIoFlashTimer) clearTimeout(dbIoFlashTimer);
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
      window.removeEventListener('online', onOnline);
      cancelLoadRetry();
      cancelProgressRetry();
      // Last chance while the component tears down.
      writeActiveSessionBackup();
      stopActiveSessionHeartbeat();
    };
  });
  onDestroy(() => {
    finishAuthFeedbackExit();
    void flushTemplateNamePersist();
    if (templateNamePersistTimer) {
      clearTimeout(templateNamePersistTimer);
      templateNamePersistTimer = null;
    }
    void persistTemplateExercisesNow();
    writeActiveSessionBackup();
    flushWorkoutProgressSave();
    stopActiveSessionHeartbeat();
    if (dbIoFlashTimer) clearTimeout(dbIoFlashTimer);
    clearInterval(workoutTimer);
    clearInterval(countdownTimer);
    clearInterval(visualUpdateTimer);
    timerStartTimestamp = null;
    currentVisualDot = 0;
    visualMsPerDot = 0;
    visualRawStep = 0;
    cancelRepSetHold();
  });

  function startWorkout() {
    if (!currentUser || !isViewingToday || workoutState !== 'idle' || finishSyncPending || skipSyncPending) return;
    const template = activeTemplate;
    if (!template) {
      workoutActionError = 'No template assigned for today.';
      return;
    }
    workoutActionError = null;
    stopSkipHold();
    progressDirty = true;
    progressRevision = 1;
    noticeAck = '';
    stoppedFromNotice = undefined;
    sessionBase = $state.snapshot(template) as Template;
    sessionDetail = emptyDetail();
    activeWorkoutTemplate = sessionBase;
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
    clearInterval(visualUpdateTimer);
    activeTimerExerciseId = null;
    activeTimerSetIndex = null;
    countdownSeconds = 0;
    countdownRunning = false;
    timerStartTimestamp = null;
    currentVisualDot = 0;
    visualMsPerDot = 0;
    wasMet = false;
    metPhaseShift = 0;
    activeTimerTargetSeconds = 0;
    visualRawStep = 0;
    skipProgress = 0;
    cancelProgress = 0;
    eraseProgress = 0;
    justFinishedStatus = null;
    workoutTimer = setInterval(() => {
      if (workoutStartedAt != null) {
        workoutDuration = Math.max(0, Math.round((Date.now() - workoutStartedAt) / 1000));
      }
    }, 1000);
    beginHeaderTimerFadeIn();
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
    const date = REAL_TODAY_STR;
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
      void cancellations?.cancel(date, started).catch(err => {
        if (owner === currentUser?.id && generation === workoutProgressSaveGen) workoutActionError = formatDbError(err);
      });
    }
    resetHeaderWorkoutTimer();
    finishedHeaderDuration = 0;
    clearInterval(countdownTimer);
    clearInterval(visualUpdateTimer);
    countdownSeconds = 0;
    countdownRunning = false;
    activeTimerExerciseId = null;
    activeTimerSetIndex = null;
    timerStartTimestamp = null;
    currentVisualDot = 0;
    visualMsPerDot = 0;
    visualRawStep = 0;
    wasMet = false;
    metPhaseShift = 0;
    activeTimerTargetSeconds = 0;
    skipProgress = 0;
    cancelProgress = 0;
    eraseProgress = 0;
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
      workoutActionError = 'Log a set first, or hold Cancel to discard this session.';
      return;
    }
    skipProgress = 0;
    cancelProgress = 0;
    eraseProgress = 0;

    stoppedAt ??= stoppedFromNotice;
    const elapsed = stoppedAt && workoutStartedAt
      ? Math.max(1,Math.round((stoppedAt-workoutStartedAt)/1000)) : workoutElapsedSeconds();
    const sessionStartedAt = workoutStartedAt;
    workoutDuration = elapsed;
    finishedHeaderDuration = elapsed;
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
    stopRestTimer();
    finishingTemplate = template;
    activeWorkoutTemplate = null;
    openLift = null;
    sessionSheetOpen = false;
    workoutState = 'done';

    void syncWorkoutFinish(item, rollbackBackup, kept);
  }

  async function syncWorkoutFinish(item: PendingFinish, rollbackBackup: ActiveSessionBackup, kept: boolean) {
    const { template, date: sessionDate, owner } = item;
    const opGen = workoutProgressSaveGen;
    let succeeded = false;
    try {
      await cancellations?.flush();
      if (owner !== currentUser?.id || opGen !== workoutProgressSaveGen) return;
      const result = await sendFinish(item);
      if (owner !== currentUser?.id || opGen !== workoutProgressSaveGen) return;
      dropFinish(owner, sessionDate);
      applyWorkoutLogLocally(result.workout, sessionDate);
      training.put(sessionDate, result.workout);
      const overrideIds = new Set(
        (template.exercises || []).filter((ex) => !!ex.override).map((ex) => ex.id),
      );
      patchExerciseWeights(result.updatedExercises, overrideIds, template.id);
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
        // Safe on this device. It goes out with the next successful load.
        const log = pendingLog(item);
        applyWorkoutLogLocally(log, sessionDate);
        training.put(sessionDate, log);
        waitingFinishes = pendingFinishes(owner);
        scheduleLoadRetry();
        succeeded = true;
        void hapticSuccess();
        playWorkoutComplete();
        showLog(log, true);
        return;
      }
      dropFinish(owner, sessionDate);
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
        headerTimerInDom = true;
        headerTimerOpaque = true;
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
        finishedHeaderDuration = 0;
        clearActiveSessionBackup();
      }
    }
  }

  const sendFinish = (item: PendingFinish) => db.submitWorkoutSession(item.template,
    { reps: item.reps, times: item.times, detail: item.detail, started_at: item.startedAt, revision: item.revision }, item.duration, item.date);

  /** Send what finished without a connection. Stops at the first lost connection and keeps the rest. */
  async function flushFinishes() {
    const owner = currentUser?.id;
    if (!owner || finishSyncPending) return;
    for (const item of pendingFinishes(owner)) {
      if (item.refused) continue;
      try {
        const { workout } = await sendFinish(item);
        if (owner !== currentUser?.id) return;
        dropFinish(owner, item.date);
        applyWorkoutLogLocally(workout, item.date);
        training.put(item.date, workout);
        if (openLog?.log.workout_date === item.date) openLog = { ...openLog, log: workout };
      } catch (err) {
        if (owner !== currentUser?.id) return;
        if (isRetryable(err)) break;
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
    dropFinish(item.owner, item.date);
    waitingFinishes = pendingFinishes(item.owner);
    applyWorkoutLogLocally(null, item.date);
    training.put(item.date, null);
    if (item.date === REAL_TODAY_STR && workoutState === 'done') workoutState = 'idle';
    // The autosaved draft may still be on the server.
    void cancellations?.cancel(item.date, item.startedAt).catch(() => {});
    void loadData({ preserveSession: true });
  }

  function cancelRepSetHold() {
    if (repSetHoldTimer) clearInterval(repSetHoldTimer);
    repSetHoldTimer = null;
    repSetHoldKey = null;
    repSetHoldFired = false;
    repSetHoldProgress = 0;
  }

  function beginRepSetEdit(exerciseId: string, setIndex: number) {
    const blockingRestId = activeRestExerciseId ?? restFadeExerciseId;
    if (blockingRestId != null && blockingRestId !== exerciseId) return;
    if (!isSetUnlockedForLogging(exerciseId, setIndex, false)) return;
    stopRestTimer();
    if (workoutState !== 'active') return;
    const key = `${exerciseId}-${setIndex}`;
    editingSetKey = key;
    tick().then(() => {
      const inputEl = document.getElementById(`input-${key}`) as HTMLInputElement;
      if (inputEl) {
        inputEl.focus();
        inputEl.select();
      }
    });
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
      if (showSettingsPanel) closeSettingsPanel();
      if (currentView === 'stats') exitStatsView();
    });
    return ()=>{
      clearTimeout(confirmationTimeout);
      void control.then(handle=>handle.remove());
      void subscription.then(handle=>handle.remove());
    };
  });

  const upcoming = $derived(workoutExercisesEditable && activeWorkoutTemplate
    ? nextSet(activeWorkoutTemplate.exercises, activeWorkoutTemplate.superset_with_next ?? [], trackedReps, completedTimers)
    : null);
  let lastQuickTap = -Infinity;

  function quickLog() {
    if (!upcoming || !workoutExercisesEditable || editingSetKey || activeRestExerciseId ||
        restFadeExerciseId || activeTimerExerciseId || performance.now() - lastQuickTap < 500) return;
    const { exercise, index } = upcoming;
    lastQuickTap = performance.now();
    cancelRepSetHold();
    if (exercise.exercise_type === 'time') {
      activateOrSwitchTimeSet(exercise.id, index);
    } else if (setLoad(sessionDetail, exercise, index) === null) {
      document.getElementById('baseline-' + exercise.id)?.focus();
      return;
    } else {
      logTarget(exercise.id, index, exercise.target_reps);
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

  function startRepSetHold(
    e: Event,
    exerciseId: string,
    setIndex: number,
    targetReps: number,
  ) {
    // Keyboard Space/Enter should not scroll the page. Pointer defaults stay
    // available so touch-action: pan-y can hand a vertical swipe to scrolling.
    if (e.type === 'keydown' && e.cancelable) e.preventDefault();
    if (e instanceof PointerEvent && (!e.isPrimary || e.button !== 0)) return;
    if (workoutState !== 'active' || !isViewingToday) return;
    const blockingRestId = activeRestExerciseId ?? restFadeExerciseId;
    if (blockingRestId != null && blockingRestId !== exerciseId) return;
    if (!isSetUnlockedForLogging(exerciseId, setIndex, false)) return;
    stopRestTimer();
    cancelRepSetHold();
    const key = `${exerciseId}-${setIndex}`;
    repSetHoldKey = key;
    repSetHoldFired = false;
    repSetHoldProgress = 0;
    const startTime = Date.now();
    repSetHoldTimer = setInterval(() => {
      const elapsed = Date.now() - startTime;
      repSetHoldProgress = Math.min((elapsed / REP_SET_HOLD_MS) * 100, 100);
      if (elapsed >= REP_SET_HOLD_MS) {
        if (repSetHoldTimer) clearInterval(repSetHoldTimer);
        repSetHoldTimer = null;
        repSetHoldFired = true;
        repSetHoldProgress = 0;
        repSetHoldKey = null;
        logTarget(exerciseId, setIndex, targetReps);
      }
    }, 20);
  }

  function stopRepSetHold(exerciseId: string, setIndex: number) {
    const key = `${exerciseId}-${setIndex}`;
    if (repSetHoldKey !== key) return;
    if (repSetHoldTimer) clearInterval(repSetHoldTimer);
    repSetHoldTimer = null;
    repSetHoldKey = null;
    repSetHoldProgress = 0;
    if (!repSetHoldFired) beginRepSetEdit(exerciseId, setIndex);
    repSetHoldFired = false;
  }

  function saveManualRepEdit(exerciseId: string, setIndex: number) {
    const blockingRestId = activeRestExerciseId ?? restFadeExerciseId;
    if (blockingRestId != null && blockingRestId !== exerciseId) return;
    if (!isSetUnlockedForLogging(exerciseId, setIndex, false)) return;
    const key = `${exerciseId}-${setIndex}`;
    if (editingSetKey !== key || !workoutExercisesEditable) return;
    const wasLogged = !!trackedReps[key];
    const inputEl = document.getElementById(`input-${key}`) as HTMLInputElement;
    if (inputEl) {
      const { value, display } = clampTrackedRepsFieldInput(inputEl.value);
      syncClampedInput(inputEl, display);
      if (inputEl.value.trim() !== '' && value > 0) {
        trackedReps = { ...trackedReps, [key]: value };
        playSetLogged();
      } else {
        const next = { ...trackedReps };
        delete next[key];
        trackedReps = next;
      }
      scheduleWorkoutProgressSave();
      if (value > 0 && !wasLogged) restAfterSet(exerciseId, setIndex);
    }
    editingSetKey = null;
  }

  function startExerciseCountdownInterval() {
    clearInterval(countdownTimer);
    countdownTimer = setInterval(() => {
      if (timerStartTimestamp != null) {
        countdownSeconds = Math.max(0, Math.floor((Date.now() - timerStartTimestamp) / 1000));
      }
    }, 1000);
  }

  function startExerciseVisualInterval() {
    clearInterval(visualUpdateTimer);
    visualUpdateTimer = setInterval(() => {
      if (timerStartTimestamp !== null && countdownRunning && visualMsPerDot > 0) {
        const elapsed = Date.now() - timerStartTimestamp;
        const newStep = Math.floor(elapsed / visualMsPerDot);
        if (newStep !== visualRawStep) {
          visualRawStep = newStep;
        }
        // Capture phase shift on entering met/overtime so the bouncing lit cube starts from the end
        // without jumping from the linear progress head position (N-1).
        const isMetNow = activeTimerTargetSeconds > 0 && countdownSeconds >= activeTimerTargetSeconds;
        if (isMetNow && !wasMet) {
          const N = activeCubeCount;
          const cycle = N * 2;
          let p = visualRawStep % cycle;
          if (p >= N) p = cycle - p;
          const desiredP = N - 1;
          metPhaseShift = (desiredP - p + cycle) % cycle;
          wasMet = true;
          playRestEnd();
          void hapticSuccess();
        }
        if (!isMetNow) {
          wasMet = false;
          metPhaseShift = 0;
        }
      }
    }, Math.max(32, Math.min(200, visualMsPerDot)));
  }

  function configureExerciseVisualTimer(exerciseId: string) {
    const template = activeWorkoutTemplate ?? activeTemplate;
    const ex = template?.exercises?.find((e) => e.id === exerciseId);
    const target = ex ? (ex.target_minutes || 0) * 60 + (ex.target_seconds || 0) : 0;
    visualMsPerDot = target > 0 ? (target * 1000) / visualDotCount : 0;
  }

  function restoreOngoingExerciseTimer(
    timer: OngoingTimerBackup,
    template: Template | null,
  ) {
    const ex = template?.exercises?.find((e) => e.id === timer.exerciseId);
    if (!ex || ex.exercise_type !== 'time') return;

    clearInterval(countdownTimer);
    clearInterval(visualUpdateTimer);

    activeTimerExerciseId = timer.exerciseId;
    activeTimerSetIndex = timer.setIndex;
    countdownRunning = timer.countdownRunning;
    configureExerciseVisualTimer(timer.exerciseId);
    activeTimerTargetSeconds =
      timer.targetSeconds != null && timer.targetSeconds > 0
        ? timer.targetSeconds
        : (ex.target_minutes || 0) * 60 + (ex.target_seconds || 0);

    if (timer.countdownRunning && timer.timerStartTimestamp != null) {
      timerStartTimestamp = timer.timerStartTimestamp;
      const elapsedMs = Date.now() - timerStartTimestamp;
      countdownSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
      visualRawStep =
        visualMsPerDot > 0 ? Math.floor(elapsedMs / visualMsPerDot) : 0;
      currentVisualDot = visualRawStep;
      startExerciseCountdownInterval();
      startExerciseVisualInterval();
    } else {
      // Paused: freeze at last known elapsed; resume anchors to this value.
      timerStartTimestamp = null;
      countdownSeconds = Math.max(0, timer.countdownSeconds);
      visualRawStep =
        visualMsPerDot > 0
          ? Math.floor((countdownSeconds * 1000) / visualMsPerDot)
          : 0;
      currentVisualDot = visualRawStep;
    }
    wasMet = activeTimerTargetSeconds > 0 && countdownSeconds >= activeTimerTargetSeconds;
    metPhaseShift = 0;
  }

  function startTimedSet(exerciseId: string, setIndex: number) {
    stopRestTimer();
    clearInterval(countdownTimer);
    clearInterval(visualUpdateTimer);
    activeTimerExerciseId = exerciseId;
    activeTimerSetIndex = setIndex;
    countdownSeconds = 0;
    countdownRunning = true;
    timerStartTimestamp = Date.now();
    configureExerciseVisualTimer(exerciseId);
    const template = activeWorkoutTemplate ?? activeTemplate;
    const ex = template?.exercises?.find((e) => e.id === exerciseId);
    activeTimerTargetSeconds = ex ? (ex.target_minutes || 0) * 60 + (ex.target_seconds || 0) : 0;
    visualRawStep = 0;
    currentVisualDot = 0;
    wasMet = false;
    metPhaseShift = 0;
    startExerciseCountdownInterval();
    startExerciseVisualInterval();
    writeActiveSessionBackup();
  }

  function toggleExerciseTimer() {
    if (countdownRunning) {
      if (timerStartTimestamp != null) {
        countdownSeconds = Math.max(0, Math.floor((Date.now() - timerStartTimestamp) / 1000));
      }
      clearInterval(countdownTimer);
      clearInterval(visualUpdateTimer);
      countdownRunning = false;
      // Freeze the elapsed clock: paused time must not count toward this set.
      timerStartTimestamp = null;
    } else {
      countdownRunning = true;
      // Anchor to the frozen elapsed time so the pause gap is excluded.
      timerStartTimestamp = Date.now() - countdownSeconds * 1000;
      startExerciseCountdownInterval();
      startExerciseVisualInterval();
    }
    writeActiveSessionBackup();
  }

  function stopAndSaveTimedSet(exerciseId: string, setIndex: number, targetSeconds: number) {
    clearInterval(countdownTimer);
    clearInterval(visualUpdateTimer);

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
    currentVisualDot = 0;
    visualMsPerDot = 0;
    visualRawStep = 0;
    wasMet = false;
    metPhaseShift = 0;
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
    clearInterval(visualUpdateTimer);
    countdownRunning = false;
    activeTimerExerciseId = null;
    activeTimerSetIndex = null;
    countdownSeconds = 0;
    timerStartTimestamp = null;
    currentVisualDot = 0;
    visualMsPerDot = 0;
    visualRawStep = 0;
    wasMet = false;
    metPhaseShift = 0;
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

  // Rest timer functions (orange, same cube layout as timed)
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
    restVisualMsPerDot = totalSeconds > 0 ? (totalSeconds * 1000) / restVisualDotCount : 0;
    restVisualRawStep = 0;
    startRestCountdownInterval();
    startRestVisualInterval();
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
    restVisualMsPerDot = (restCurrentTargetSeconds * 1000) / restVisualDotCount;
    restVisualRawStep = Math.floor((Date.now() - restTimerStartTimestamp) / restVisualMsPerDot);
    startRestVisualInterval();
    writeActiveSessionBackup();
    if (preferences.rest_notifications !== false) {
      restNotificationPending = true;
      void scheduleRestEndNotification(left);
    }
  }

  function stopRestTimer() {
    if (restCountdownTimer) clearInterval(restCountdownTimer);
    if (restVisualUpdateTimer) clearInterval(restVisualUpdateTimer);
    restCountdownTimer = null;
    restVisualUpdateTimer = null;
    restCountdownRunning = false;
    activeRestExerciseId = null;
    activeRestSetIndex = null;
    restCountdownSeconds = 0;
    restTimerStartTimestamp = null;
    restCurrentTargetSeconds = 0;
    restVisualRawStep = 0;
    restVisualMsPerDot = 0;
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
        if (restVisualUpdateTimer) clearInterval(restVisualUpdateTimer);
        restVisualUpdateTimer = null;
        restVisualMsPerDot = 0;
        // Set rawStep to a value that maps to the last cube in the met bounce logic (using the internal visual count 42)
        restVisualRawStep = restVisualDotCount;
        restCountdownRunning = false;
        restNotificationPending = false;
        playRestEnd();
        void hapticSuccess();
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

  function startRestVisualInterval() {
    if (restVisualUpdateTimer) clearInterval(restVisualUpdateTimer);
    restVisualUpdateTimer = setInterval(() => {
      if (restTimerStartTimestamp !== null && restCountdownRunning && restVisualMsPerDot > 0) {
        const elapsed = Date.now() - restTimerStartTimestamp;
        const newStep = Math.floor(elapsed / restVisualMsPerDot);
        if (newStep !== restVisualRawStep) {
          restVisualRawStep = newStep;
        }
      }
    }, Math.max(32, Math.min(200, restVisualMsPerDot)));
  }

  async function syncSkipWorkout(previous?: {
    todayLog: any;
    viewedLog: any;
    weekLogHasKey: boolean;
    weekLog: any;
  }) {
    const opGen = workoutProgressSaveGen;
    const skipDate = REAL_TODAY_STR;
    skipSyncPending = true;
    try {
      workoutActionError = null;
      const log = await db.skipWorkout(activeTemplate?.id || null, activeTemplate?.name || null, skipDate);
      if (opGen !== workoutProgressSaveGen) return;
      applyWorkoutLogLocally(log, skipDate);
      training.put(skipDate, log);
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
    stopSkipHold();
    justFinishedStatus = null;
    resetHeaderTimerDisplay();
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
    stopCancelHold();
    resetHeaderTimerDisplay();
    applyCancelWorkoutState();
  }

  function applyEraseLocalReset() {
    workoutProgressSavePending = false;
    workoutProgressSaveGen++;
    cancelProgressRetry();
    finishSyncPending = false;
    justFinishedStatus = null;
    finishedHeaderDuration = 0;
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
    stopEraseHold();
    if (isViewingToday) resetHeaderTimerDisplay();
    const dateKey = selectedDateStr;
    const waiting = waitingFinishes.find((item) => item.date === dateKey);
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

  function handleStartWorkoutTap(e: Event) {
    e.preventDefault();
    if (workoutState !== 'idle' || !isViewingToday) return;
    startWorkout();
  }

  function handleFinishWorkoutTap(e: Event) {
    e.preventDefault();
    if (workoutState !== 'active' || !isViewingToday) return;
    finishWorkout();
  }

  function pulseSkipTapFlash() {
    skipTapPulseActive = false;
    requestAnimationFrame(() => {
      skipTapPulseActive = true;
    });
  }

  function pulseCancelTapFlash() {
    cancelTapPulseActive = false;
    requestAnimationFrame(() => {
      cancelTapPulseActive = true;
    });
  }

  function pulseEraseTapFlash() {
    eraseTapPulseActive = false;
    requestAnimationFrame(() => {
      eraseTapPulseActive = true;
    });
  }

  function onSkipTapPulseEnd(e: AnimationEvent) {
    if (e.animationName === 'hold-skip-tap-pulse') skipTapPulseActive = false;
  }

  function onCancelTapPulseEnd(e: AnimationEvent) {
    if (e.animationName === 'hold-cancel-tap-pulse') cancelTapPulseActive = false;
  }

  function onEraseTapPulseEnd(e: AnimationEvent) {
    if (e.animationName === 'hold-cancel-tap-pulse') eraseTapPulseActive = false;
  }

  function startSkipHold(e: Event) {
    if (e.cancelable) e.preventDefault();
    if (workoutState !== 'idle' || !isViewingToday) return;
    pulseSkipTapFlash();
    let startTime = Date.now();
    skipHoldTimer = setInterval(() => {
      skipProgress = Math.min(((Date.now() - startTime) / HOLD_CONFIRM_MS) * 100, 100);
      if (skipProgress >= 100) {
        clearInterval(skipHoldTimer);
        skipHoldTimer = null;
        skipProgress = 0;
        void hapticMedium();
        beginSkipRevert();
      }
    }, 20);
  }

  function stopSkipHold() {
    clearInterval(skipHoldTimer);
    skipHoldTimer = null;
    skipProgress = 0;
    skipTapPulseActive = false;
  }

  function startCancelHold(e: Event) {
    if (e.cancelable) e.preventDefault();
    if (workoutState !== 'active' || !isViewingToday) return;
    pulseCancelTapFlash();
    let startTime = Date.now();
    cancelHoldTimer = setInterval(() => {
      cancelProgress = Math.min(((Date.now() - startTime) / HOLD_CONFIRM_MS) * 100, 100);
      if (cancelProgress >= 100) {
        clearInterval(cancelHoldTimer);
        cancelHoldTimer = null;
        cancelProgress = 0;
        void hapticMedium();
        beginCancelRevert();
      }
    }, 20);
  }
  function stopCancelHold() {
    clearInterval(cancelHoldTimer);
    cancelHoldTimer = null;
    cancelProgress = 0;
    cancelTapPulseActive = false;
  }

  function openTemplateDeleteConfirm(e: Event, templateId: string) {
    e.preventDefault();
    e.stopPropagation();
    if (activeRoutineIsReadonly) return;
    templateDeleteConfirmAnchorEl = e.currentTarget as HTMLElement | null;
    templateDeleteConfirmId = templateId;
    templateDeleteConfirmOpen = true;
  }

  /** Confirmed from popup — same flow the old hold-to-delete committed. */
  function confirmTemplateDelete(close: () => void) {
    close();
    const deletedId = templateDeleteConfirmId;
    templateDeleteConfirmId = null;
    if (!deletedId) return;

    const tpl = templates.find((t) => t.id === deletedId);
    if (tpl) {
      void deleteTemplateInBuilder(tpl);
      return;
    }
    // Fallback for rows not in the current list (e.g. pending create swapped out)
    forgetTemplateListKey(deletedId);
    templates = templates.filter((t) => t.id !== deletedId);
  }

  function startDeleteAllExercisesHold(e: Event) {
    if (e.cancelable) e.preventDefault();
    (e as Event & { stopPropagation?: () => void }).stopPropagation?.();
    if (exerciseLibrary.length === 0) return;
    clearInterval(deleteAllExHoldTimer);
    deleteAllExHolding = true;
    const startTime = Date.now();
    deleteAllExHoldTimer = setInterval(() => {
      deleteAllExProgress = Math.min(((Date.now() - startTime) / HOLD_DELETE_MS) * 100, 100);
      if (deleteAllExProgress >= 100) {
        clearInterval(deleteAllExHoldTimer);
        deleteAllExHoldTimer = null;
        deleteAllExProgress = 0;
        deleteAllExHolding = false;
        void hapticWarning();
        deleteAllLibraryExercises();
      }
    }, 16);
  }
  function stopDeleteAllExercisesHold(e?: Event) {
    e?.stopPropagation?.();
    clearInterval(deleteAllExHoldTimer);
    deleteAllExHoldTimer = null;
    deleteAllExProgress = 0;
    deleteAllExHolding = false;
  }

  function startEraseHold(e: Event) {
    if (e.cancelable) e.preventDefault();
    // Support erase for previous logs: allow if today is done/skipped or we are viewing a past log.
    const canErase = isViewingToday
      ? (workoutState === 'done' || workoutState === 'skipped')
      : !!viewedLog;
    if (!canErase) {
      return;
    }
    pulseEraseTapFlash();
    let startTime = Date.now();
    eraseHoldTimer = setInterval(() => {
      eraseProgress = Math.min(((Date.now() - startTime) / HOLD_CONFIRM_MS) * 100, 100);
      if (eraseProgress >= 100) {
        clearInterval(eraseHoldTimer);
        eraseHoldTimer = null;
        eraseProgress = 0;
        void hapticMedium();
        beginEraseRevert();
      }
    }, 20);
  }
  function stopEraseHold() {
    clearInterval(eraseHoldTimer);
    eraseHoldTimer = null;
    eraseProgress = 0;
    eraseTapPulseActive = false;
  }

  function pulseSignOutTapFlash() {
    signOutTapPulseActive = false;
    requestAnimationFrame(() => {
      signOutTapPulseActive = true;
    });
  }

  function pulseDeleteAccountTapFlash() {
    deleteAccountTapPulseActive = false;
    requestAnimationFrame(() => {
      deleteAccountTapPulseActive = true;
    });
  }

  function onSignOutTapPulseEnd(e: AnimationEvent) {
    if (e.animationName === 'hold-skip-tap-pulse') signOutTapPulseActive = false;
  }

  function onDeleteAccountTapPulseEnd(e: AnimationEvent) {
    if (e.animationName === 'hold-cancel-tap-pulse') deleteAccountTapPulseActive = false;
  }

  function startSignOutHold(e: Event) {
    if (e.cancelable) e.preventDefault();
    if (accountBusy) return;
    pulseSignOutTapFlash();
    const startTime = Date.now();
    signOutHoldTimer = setInterval(() => {
      signOutProgress = Math.min(((Date.now() - startTime) / SIGN_OUT_HOLD_MS) * 100, 100);
      if (signOutProgress >= 100) {
        clearInterval(signOutHoldTimer!);
        signOutHoldTimer = null;
        signOutProgress = 0;
        void hapticMedium();
        void handleSignOut();
      }
    }, 20);
  }

  function stopSignOutHold() {
    if (signOutHoldTimer) clearInterval(signOutHoldTimer);
    signOutHoldTimer = null;
    signOutProgress = 0;
    signOutTapPulseActive = false;
  }

  function startDeleteAccountHold(e: Event) {
    if (e.cancelable) e.preventDefault();
    if (accountBusy) return;
    pulseDeleteAccountTapFlash();
    const startTime = Date.now();
    deleteAccountHoldTimer = setInterval(() => {
      deleteAccountProgress = Math.min(((Date.now() - startTime) / DELETE_ACCOUNT_HOLD_MS) * 100, 100);
      if (deleteAccountProgress >= 100) {
        clearInterval(deleteAccountHoldTimer!);
        deleteAccountHoldTimer = null;
        deleteAccountProgress = 0;
        void hapticWarning();
        void handleDeleteAccount();
      }
    }, 20);
  }

  function stopDeleteAccountHold() {
    if (deleteAccountHoldTimer) clearInterval(deleteAccountHoldTimer);
    deleteAccountHoldTimer = null;
    deleteAccountProgress = 0;
    deleteAccountTapPulseActive = false;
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
    stopEraseHold();
    stopSkipHold();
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
    try {
      workoutActionError = null;
      await db.deleteWorkoutLog(dateKey);
      training.put(dateKey, null);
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

  async function clearTemplateFromAllDays(templateId: string) {
    if (activeRoutineIsReadonly) return;
    const affected = schedule.filter((s) => s.template_id === templateId);
    if (!affected.length) return;
    const patches = affected.map((s) => ({ dayOfWeek: s.day_of_week, templateId: null as string | null }));
    for (const row of affected) {
      applyLocalScheduleAssignment(row.day_of_week, null);
    }
    const nextAssignments = { ...builderAssignments };
    for (let i = 0; i < 7; i++) {
      if (nextAssignments[i] === templateId) nextAssignments[i] = null;
    }
    builderAssignments = nextAssignments;
    try {
      // assign_schedule_days dual-writes owned active routine_schedules
      await db.assignTemplatesToDays(patches);
    } catch (e) {
      console.error('clear template from schedule failed', e);
      void loadData({ preserveSession: true });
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

  async function saveRoutineEditorDraft(cycleSnapshot?: {
    length: number;
    anchor: string;
    slots: Array<string | null>;
  }) {
    if (activeRoutineIsReadonly) {
      // Bookmarked routines are live links — never write back to source
      return;
    }
    if (editingRoutineTemplateNameId) {
      const pending = templates.find((t) => t.id === editingRoutineTemplateNameId);
      if (pending) {
        const trimmed = sanitizeTemplateName((pending.name ?? '').trim()) || 'NEW TEMPLATE';
        pending.name = trimmed;
        await persistTemplateNameById(pending.id, trimmed);
      }
      editingRoutineTemplateNameId = null;
      routineTemplateNameEditOriginal = null;
    }
    await flushTemplateNamePersist();
    if (activeRoutineId) {
      if (builderScheduleMode === 'cycle') {
        if (builderCycleSaveTimer) {
          clearTimeout(builderCycleSaveTimer);
          builderCycleSaveTimer = null;
        }
        await persistBuilderCyclePlan(cycleSnapshot);
        return;
      }
      try {
        const id = activeRoutineId;
        const days = schedule.map(s => ({ day_of_week: s.day_of_week, template_id: s.template_id }));
        await queuePlanWrite(async () => { await db.saveRoutineSchedule(id, days); });
      } catch (e) {
        console.error('Failed to sync routine schedule on editor exit', e);
      }
    }
  }

  function exitRoutineEditor() {
    if (editorExitSaving) return;
    editorExitSaving = true;
    // Snapshot the cycle plan before tearing down editor state — the save below
    // runs asynchronously and must not read cleared assignments.
    const cycleSnapshot =
      builderScheduleMode === 'cycle'
        ? {
            length: builderCycleLength,
            anchor: builderCycleAnchor,
            slots: builderCycleSlots(),
          }
        : undefined;
    if (builderCycleSaveTimer) {
      clearTimeout(builderCycleSaveTimer);
      builderCycleSaveTimer = null;
    }
    currentView = 'track';
    builderAssignments = {};
    builderEditingDay = 0;
    editingRoutineTemplateNameId = null;
    routineTemplateNameEditOriginal = null;
    if (templateErrorClearTimer) {
      clearTimeout(templateErrorClearTimer);
      templateErrorClearTimer = null;
    }
    templateErrorFading = false;
    templateError = null;
    void runDbActivityBatch(() => saveRoutineEditorDraft(cycleSnapshot)).finally(() => {
      editorExitSaving = false;
    });
  }

  async function persistBuilderDayAssignment(templateId: string | null) {
    const dayOfWeek = builderEditingDay;
    let resolvedId = templateId;
    if (templateId?.startsWith('temp-')) {
      const pending = routineEditorPendingCreates.get(dayOfWeek);
      if (pending) {
        try {
          resolvedId = await pending;
        } catch {
          return;
        }
      } else {
        return;
      }
    }
    const effectiveId = effectiveAssignmentTemplateId(resolvedId);
    const priorRow = schedule.find((s) => s.day_of_week === dayOfWeek);
    const priorEffective = effectiveAssignmentTemplateId(priorRow?.template_id ?? null);

    if (builderScheduleMode === 'cycle') {
      if (activeRoutineIsReadonly) {
        templateError = 'Bookmarked routines are read-only. Copy to edit.';
        templateErrorFading = false;
        return;
      }
      queueBuilderCycleSave();
      return;
    }
    if (effectiveId === priorEffective) return;

    if (activeRoutineIsReadonly) {
      templateError = 'Bookmarked routines are read-only. Copy to edit.';
      templateErrorFading = false;
      return;
    }
    applyLocalScheduleAssignment(dayOfWeek, effectiveId);
    // assign_schedule_days dual-writes to owned active routine_schedules
    const routineId = activeRoutineId;
    void queuePlanWrite(async () => {
      if (routineId === activeRoutineId) await db.assignTemplatesToDays([{ dayOfWeek, templateId: effectiveId }]);
    }).catch((e) => {
      if (routineId !== activeRoutineId || scheduleByDay.get(dayOfWeek)?.template_id !== effectiveId) return;
      console.error('Day assignment save failed', e);
      templateError = formatDbError(e);
      templateErrorFading = false;
      applyLocalScheduleAssignment(dayOfWeek, priorEffective);
    });
  }

  /** In-flight routine creation shared between onboarding CTA and lazy template creates. */
  let pendingRoutineCreate: Promise<string | null> | null = null;

  /**
   * Resolve a real owned-routine id before hitting RPCs that take a uuid.
   * A fresh account has no active routine (null), and the onboarding flow may
   * still hold a `temp-routine-*` placeholder — either passed to create_template
   * fails with "invalid input syntax for type uuid", so create the routine here.
   */
  function ensureActiveRoutineId(): Promise<string | null> {
    const cur = activeRoutineId;
    if (cur && !cur.startsWith('temp-')) return Promise.resolve(cur);
    if (!pendingRoutineCreate) {
      pendingRoutineCreate = db
        .createRoutine('NEW ROUTINE')
        .then((r) => {
          if (!r?.id) return null;
          activeRoutineId = r.id;
          refreshRoutinesPreload();
          return r.id as string | null;
        })
        .catch((e) => {
          console.error('Create routine failed', e);
          templateError = formatDbError(e);
          templateErrorFading = false;
          return null;
        })
        .finally(() => {
          pendingRoutineCreate = null;
        });
    }
    return pendingRoutineCreate;
  }

  async function handleCreateTemplate(defaultName?: string, openAfterCreate = true) {
    let name = sanitizeTemplateName((defaultName ?? newTemplateName).trim());
    if (!name) {
      name = 'NEW TEMPLATE';
    }

    const wd =
      (currentView === 'swap_template' ? builderEditingDay : selectedWeekday) ?? 0;

    if (currentView === 'swap_template') {
      if (!currentUser) {
        templateError = 'Not signed in';
        templateErrorFading = false;
        return;
      }
      const uid = currentUser.id;

      // Must have a real routine id — never '' or temp-* or the RPC throws uuid cast errors
      const routineId = await ensureActiveRoutineId();
      if (!routineId) return;
      templateError = null;
      templateErrorFading = false;

      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const nextOrder = templates.length;
      const optimistic: Template = {
        id: tempId,
        routine_id: routineId,
        name,
        color: DEFAULT_TEMPLATE_COLOR,
        icon: DEFAULT_TEMPLATE_ICON,
        display_order: nextOrder,
        exercises: [],
      };
      rememberTemplateListKey(tempId, tempId);
      templates = [...templates, optimistic];
      // Scope new templates to this routine so the list is not empty after create
      routineEditorExtraTemplateIds = new Set([...routineEditorExtraTemplateIds, tempId]);
      newTemplateName = '';
      if (openAfterCreate) {
        openTemplateEditor(tempId);
      }

      const createPromise = (async (): Promise<string | null> => {
        try {
          const template = await db.createTemplate(routineId, name);
          if (!template) throw new Error('Could not create template');
          const stillPending = templates.some((t) => t.id === tempId);
          if (!stillPending) {
            await db.deleteTemplate(template.id).catch((err) =>
              console.error('orphan template cleanup failed', err),
            );
            return null;
          }
          promoteTemplateListKey(tempId, template.id);
          templates = templates.map((t) => (t.id === tempId ? template : t));
          // Swap temp id → real id in routine-scoped set
          const extras = new Set(routineEditorExtraTemplateIds);
          extras.delete(tempId);
          extras.add(template.id);
          routineEditorExtraTemplateIds = extras;

          // Update any builder assignments that were pointing to the old temp ID
          // so selection/assignment "sticks" immediately after optimistic creation
          let assignmentsUpdated = false;
          const newAssignments = { ...builderAssignments };
          for (const [dayStr, tid] of Object.entries(builderAssignments)) {
            if (tid === tempId) {
              newAssignments[Number(dayStr)] = template.id;
              assignmentsUpdated = true;
            }
          }
          if (assignmentsUpdated) {
            builderAssignments = newAssignments;
          }

          if (openAfterCreate && editingTemplateId === tempId) {
            editingTemplateId = template.id;
            if (draftExercises.length > 0) {
              void persistTemplateExercisesNow();
            }
          }
          return template.id;
        } catch (e) {
          console.error('Create template failed', e);
          forgetTemplateListKey(tempId);
          templates = templates.filter((t) => t.id !== tempId);

          // clean up assignments pointing to the failed temp
          const cleaned = { ...builderAssignments };
          let changed = false;
          for (const day in cleaned) {
            if (cleaned[day] === tempId) {
              cleaned[Number(day)] = null;
              changed = true;
            }
          }
          if (changed) builderAssignments = cleaned;

          if (openAfterCreate && editingTemplateId === tempId) {
            currentView = 'swap_template';
            editingTemplateId = '';
            draftExercises = [];
          }
          templateError = formatDbError(e);
          templateErrorFading = false;
          return null;
        } finally {
          routineEditorPendingCreates.delete(wd);
        }
      })();
      routineEditorPendingCreates.set(wd, createPromise);
      void createPromise;
      return;
    }

    if (isCreatingTemplate) return;

    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();
    if (userErr || !user) {
      currentUser = null;
      templateError = formatDbError(userErr ?? new Error('Not signed in'));
      templateErrorFading = false;
      return;
    }
    currentUser = user;

    templateError = null;
    templateErrorFading = false;
    isCreatingTemplate = true;
    try {
      // Must have a real routine id — never '' or the RPC throws uuid cast errors
      const routineId = await ensureActiveRoutineId();
      if (!routineId) return;
      const template = await db.createTemplate(routineId, name);
      if (!template) {
        templateError = 'Could not create template.';
        templateErrorFading = false;
        return;
      }

      templates = [...templates, template];

      newTemplateName = '';

      const rep = new Date(REAL_TODAY);
      rep.setDate(rep.getDate() - rep.getDay() + wd);
      selectedDate = rep;
      if (openAfterCreate) {
        openTemplateEditor(template.id);
      }
    } catch (e) {
      console.error('Create template failed', e);
      templateError = formatDbError(e);
      templateErrorFading = false;
    } finally {
      isCreatingTemplate = false;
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

  function setAuthMode(mode: 'signin' | 'signup') {
    showPassword = false;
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
    try {
      const { Preferences } = await import('@capacitor/preferences');
      const { value } = await Preferences.get({ key: 'preferredAuthMode' });
      if (value === 'signin' || value === 'signup') {
        authMode = value;
      } else {
        // First time on this device/install → default to signup
        authMode = 'signup';
      }
    } catch {
      authMode = 'signup';
    }
  }

  // Load will be called in onMount (client only)

  function finishChangePasswordFeedbackExit() {
    if (changePasswordFeedbackExitTimer) {
      clearTimeout(changePasswordFeedbackExitTimer);
      changePasswordFeedbackExitTimer = null;
    }
    changePasswordError = null;
    changePasswordSuccess = null;
    changePasswordFeedbackExiting = false;
    changePasswordFeedbackEntering = false;
  }

  async function setChangePasswordError(message: string | null) {
    finishChangePasswordFeedbackExit();
    changePasswordError = message;
    if (message) {
      changePasswordSuccess = null;
      changePasswordFeedbackEntering = true;
      await tick();
      changePasswordFeedbackEntering = false;
    }
  }

  async function setChangePasswordSuccess(message: string | null) {
    finishChangePasswordFeedbackExit();
    changePasswordSuccess = message;
    if (message) {
      changePasswordError = null;
      changePasswordFeedbackEntering = true;
      await tick();
      changePasswordFeedbackEntering = false;
    }
  }

  async function clearChangePasswordFeedback() {
    if (!changePasswordError && !changePasswordSuccess) return;
    if (changePasswordFeedbackExiting) return;
    changePasswordFeedbackExiting = true;
    await tick();
    changePasswordFeedbackExitTimer = setTimeout(
      finishChangePasswordFeedbackExit,
      AUTH_FEEDBACK_CROSSFADE_MS + 20,
    );
  }

  function onChangePasswordCrossfadeTransitionEnd(e: TransitionEvent) {
    if (e.propertyName !== 'opacity' || !changePasswordFeedbackExiting) return;
    finishChangePasswordFeedbackExit();
  }

  function resetChangePasswordForm() {
    showChangePasswordForm = false;
    changePasswordNew = '';
    changePasswordConfirm = '';
    finishChangePasswordFeedbackExit();
  }

  function toggleChangePasswordForm() {
    if (accountBusy) return;
    if (showChangePasswordForm) {
      resetChangePasswordForm();
      return;
    }
    finishChangePasswordFeedbackExit();
    showChangePasswordForm = true;
  }

  /** Closes panel and resets hold UI; safe to call during sign-out / auth changes. */
  function resetSettingsPanelUi() {
    showSettingsPanel = false;
    editingAccountName = false;
    accountNameEditValue = '';
    stopSignOutHold();
    stopDeleteAccountHold();
    holdCautionDisplayKind = null;
    holdCautionMorphFade = true;
    resetChangePasswordForm();
    accountError = null;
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

  function resetUpdateUi() {
    showUpdatePrompt = false;
    updateInfo = null;
    updateDownloadProgress = 0;
    updateInstalling = false;
    updateError = null;
    downloadedApkPath = null;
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

  // Handle Android hardware back button (and iOS swipe-back in some cases) to mimic the on-screen back arrows.
  // This ensures closing editors/menus triggers the same save logic as clicking the ArrowLeft buttons.
  if (isNativeApp()) {
    const w = (typeof window !== 'undefined' ? (window as any) : {}) as any;
    if (!w.__LIFT_BACK_BUTTON_LISTENER) {
      w.__LIFT_BACK_BUTTON_LISTENER = true;
      App.addListener('backButton', () => {
        const sheets = document.querySelectorAll<HTMLDialogElement>('dialog[data-sheet][open]');
        if (sheets.length) {
          sheets[sheets.length - 1].dispatchEvent(new Event('cancel', { cancelable: true }));
          return;
        }
        if (programLabOpen) {
          document.querySelector<HTMLDialogElement>('dialog[aria-label="Program lab"]')?.dispatchEvent(new Event('cancel', {cancelable:true}));
          return;
        }
        // Prioritize deepest "modal" first so saves happen exactly as arrow buttons do.
        if (currentView === 'edit_template') {
          void exitEditTemplate();
          return;
        }
        if (currentView === 'routines_menu') {
          closeRoutinesMenu();
          return;
        }
        if (currentView === 'swap_template') {
          void exitRoutineEditor();
          return;
        }
        if (currentView === 'edit_stats') {
          void exitStatsEditor();
          return;
        }
        if (currentView === 'stats') {
          exitStatsView();
          return;
        }
        if (showSettingsPanel) {
          closeSettingsPanel();
          return;
        }
        // Nothing to close in our "navigation stack" — let the system handle (usually minimizes or no-op at root).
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

  function beginAccountNameEdit() {
    if (!isUsernameAccount(currentUser) || accountBusy || editingAccountName) return;
    accountError = null;
    accountNameEditValue = getAuthDisplayName(currentUser);
    editingAccountName = true;
  }

  function cancelAccountNameEdit() {
    editingAccountName = false;
    accountNameEditValue = '';
  }

  async function commitAccountNameEdit() {
    if (!editingAccountName) return;
    const next = sanitizeUsernameInput(accountNameEditValue);
    const current = sanitizeUsernameInput(getAuthDisplayName(currentUser));
    if (!next || next === current) {
      cancelAccountNameEdit();
      return;
    }

    const validationErr = validateUsername(next);
    if (validationErr) {
      accountError = validationErr;
      cancelAccountNameEdit();
      return;
    }

    accountBusy = true;
    accountError = null;
    try {
      const user = await db.renameUsername(next);
      currentUser = user;
      cancelAccountNameEdit();
    } catch (e) {
      console.error('Rename username failed', e);
      accountError = formatAccountError(e);
      cancelAccountNameEdit();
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
      changePasswordFeedbackLit ||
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
    finishChangePasswordFeedbackExit();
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
    stopSignOutHold();
    try {
      await db.signOut();
      resetSettingsPanelUi();
    } catch (e) {
      console.error('Sign out failed', e);
      accountError = formatAuthError(e);
      // Keep the settings panel open so the failure is visible.
      showSettingsPanel = true;
    } finally {
      accountBusy = false;
    }
  }

  async function handleDeleteAccount() {
    if (accountBusy || !currentUser) return;
    accountBusy = true;
    accountError = null;
    stopDeleteAccountHold();
    try {
      await db.deleteAccount();
      currentUser = null;
      resetSettingsPanelUi();
      schedule = [];
      templates = [];
      exerciseLibrary = [];
      todayLog = null;
      viewedLog = null;
      weekLogs = {};
      workoutState = 'idle';
      justFinishedStatus = null;
      currentView = 'track';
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

  function createTemplateFromRoutineBuilder() {
    if (activeRoutineIsReadonly) {
      templateError = 'Bookmarked routines are read-only. Copy to edit.';
      templateErrorFading = false;
      return;
    }
    void handleCreateTemplate('New Template', false);
  }

  function assignTemplateToBuilderDay(templateId: string | null) {
    if (activeRoutineIsReadonly) {
      templateError = 'Bookmarked routines are read-only. Copy to edit.';
      templateErrorFading = false;
      return;
    }
    const priorEffective = effectiveAssignmentTemplateId(
      builderAssignments[builderEditingDay] ?? null,
    );
    const targetIsEmpty = templateId !== null && !isTemplateAssignable(templates.find((t) => t.id === templateId));
    if (targetIsEmpty) {
      const msg = 'Add exercises to template before assigning.';
      if (templateErrorClearTimer) clearTimeout(templateErrorClearTimer);
      templateError = msg;
      templateErrorFading = false;
      templateErrorClearTimer = window.setTimeout(() => {
        templateErrorFading = true;
        setTimeout(() => {
          if (templateError === msg) {
            templateError = null;
            templateErrorFading = false;
          }
          templateErrorClearTimer = null;
        }, 200);
      }, 2000);
    } else {
      if (templateErrorClearTimer) {
        clearTimeout(templateErrorClearTimer);
        templateErrorClearTimer = null;
      }
      templateErrorFading = false;
    }
    if (editingRoutineTemplateNameId && editingRoutineTemplateNameId !== templateId) {
      const prev = templates.find((t) => t.id === editingRoutineTemplateNameId);
      if (prev) void commitRoutineTemplateNameEdit(prev);
    }
    if (!targetIsEmpty) {
      templateError = null;
    }
    builderAssignments = { ...builderAssignments, [builderEditingDay]: templateId };

    const shouldPersist =
      templateId === null ||
      isTemplateAssignable(templates.find((t) => t.id === templateId));
    if (!shouldPersist) return;

    const newEffective = effectiveAssignmentTemplateId(templateId);
    if (newEffective !== priorEffective) {
      void persistBuilderDayAssignment(newEffective);
    }
  }

  function beginRoutineTemplateNameEdit(templateId: string) {
    if (activeRoutineIsReadonly) return;
    // Focus/select this row in the list (for edit/delete buttons) even if empty
    builderAssignments = { ...builderAssignments, [builderEditingDay]: templateId };
    const tpl = templates.find((t) => t.id === templateId);
    if (isTemplateAssignable(tpl)) assignTemplateToBuilderDay(templateId);
    editingRoutineTemplateNameId = templateId;
    routineTemplateNameEditOriginal = tpl
      ? sanitizeTemplateName((tpl.name ?? '').trim())
      : null;
  }

  async function persistTemplateNameById(templateId: string, rawName: string) {
    if (templateId.startsWith('temp-')) return;
    if (activeRoutineIsReadonly || isForeignTemplate(templateId)) return;

    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) return;

    const savedName = sanitizeTemplateName(rawName.trim()) || 'NEW TEMPLATE';
    if (savedName === tpl.name) return;

    tpl.name = savedName;
    if (editingTemplateId === templateId) draftTemplateName = savedName;
    patchTemplateInCache(templateId, savedName, tpl.exercises, tpl.color);

    try {
      await db.updateTemplateName(templateId, savedName);
      templateSaveError = null;
      templateError = null;
    } catch (e) {
      console.error('Template name save failed', e);
      const msg = 'Could not save template name.';
      if (currentView === 'edit_template') {
        templateSaveError = msg;
      } else {
        templateError = msg;
        templateErrorFading = false;
      }
      void loadData({ preserveSession: true });
    }
  }

  function scheduleTemplateNamePersist(templateId: string, rawName: string) {
    if (templateId.startsWith('temp-')) return;
    templateNamePersistId = templateId;
    if (templateNamePersistTimer) clearTimeout(templateNamePersistTimer);
    templateNamePersistTimer = setTimeout(() => {
      templateNamePersistTimer = null;
      const id = templateNamePersistId;
      templateNamePersistId = null;
      if (!id) return;
      void persistTemplateNameById(id, rawName);
    }, 200);
  }

  async function flushTemplateNamePersist() {
    if (templateNamePersistTimer) {
      clearTimeout(templateNamePersistTimer);
      templateNamePersistTimer = null;
    }
    const id = templateNamePersistId;
    templateNamePersistId = null;
    if (!id) return;
    const tpl = templates.find((t) => t.id === id);
    const rawName = id === editingTemplateId ? draftTemplateName : (tpl?.name ?? '');
    await persistTemplateNameById(id, rawName);
  }

  function commitRoutineTemplateNameEdit(template: Template) {
    const trimmed = sanitizeTemplateName((template.name ?? '').trim());
    template.name = trimmed || 'NEW TEMPLATE';
    void flushTemplateNamePersist();
    editingRoutineTemplateNameId = null;
    routineTemplateNameEditOriginal = null;
  }

  function templateIdAfterDeletedTemplate(deletedId: string): string | null {
    const idx = builderTemplates.findIndex((t) => t.id === deletedId);
    if (idx < 0) return null;
    if (idx > 0) return builderTemplates[idx - 1].id;
    if (idx < builderTemplates.length - 1) return builderTemplates[idx + 1].id;
    return null;
  }

  function applyBuilderTemplateRemoval(deletedId: string, replacementId: string | null) {
    const replacementTpl = replacementId
      ? templates.find((t) => t.id === replacementId)
      : null;
    const safeReplacement = isTemplateAssignable(replacementTpl) ? replacementId : null;
    forgetTemplateListKey(deletedId);
    templates = templates.filter((t) => t.id !== deletedId);
    const nextAssignments = { ...builderAssignments };
    for (let i = 0; i < 7; i++) {
      if (nextAssignments[i] === deletedId) {
        nextAssignments[i] = replacementId; // set raw so the previous template row becomes "selected" in the list (for highlight + edit/delete buttons), even if it is empty
        applyLocalScheduleAssignment(i, safeReplacement);
      }
    }
    builderAssignments = nextAssignments;
  }

  async function deleteTemplateInBuilder(tpl: Template) {
    if (editingRoutineTemplateNameId === tpl.id) {
      editingRoutineTemplateNameId = null;
      routineTemplateNameEditOriginal = null;
    }
    const deletedId = tpl.id;
    const replacementId = templateIdAfterDeletedTemplate(deletedId);
    const affectedDays: number[] = [];
    for (let i = 0; i < 7; i++) {
      if (builderAssignments[i] === deletedId) affectedDays.push(i);
    }

    if (deletedId.startsWith('temp-')) {
      applyBuilderTemplateRemoval(deletedId, replacementId);
      for (const wd of affectedDays) {
        routineEditorPendingCreates.delete(wd);
      }
      return;
    }

    // Capture schedule patches BEFORE applyBuilderTemplateRemoval mutates schedule
    // — clear the affected days so the deleted template is unassigned on the server.
    const schedulePatches = affectedDays.map((day) => ({
      dayOfWeek: day,
      templateId: null,
    }));
    applyBuilderTemplateRemoval(deletedId, replacementId);

    void (async () => {
      try {
        if (schedulePatches.length > 0) {
          await db.assignTemplatesToDays(schedulePatches);
        }
        await db.deleteTemplate(deletedId);
      } catch (e) {
        console.error(e);
        templateError = formatDbError(e);
        templateErrorFading = false;
        void loadData({ preserveSession: true });
      }
    })();
  }

  function resetNewExerciseForm() {
    // No-op: the exercise editor no longer uses a separate new* buffer (edits are direct on draft items).
    // Kept for any legacy call sites on view exit etc.
  }

  function isForeignTemplate(_templateId: string | null | undefined): boolean {
    // In the new schema, templates are routine-owned. Routine-level readonly check
    // (activeRoutineIsReadonly) already covers this — no per-template check needed.
    return false;
  }

  function openTemplateEditor(templateId?: string) {
    // From routine editor / list always allow when an id is passed; header pencil needs edit mode.
    if (!templateId && !showHeaderEditActions) return;
    const id = templateId ?? activeTemplate?.id;
    if (!id) return;
    const tpl =
      templates.find((t) => t.id === id) ??
      builderTemplates.find((t) => t.id === id);
    if (!tpl) {
      console.warn('openTemplateEditor: template not found', id);
      templateError = 'Template not found';
      templateErrorFading = false;
      return;
    }

    templateEditorSession += 1;

    // Precompute everything before any reactive writes so Svelte batches one paint.
    const sourceEx = Array.isArray(tpl.exercises) ? tpl.exercises : [];
    const next: any[] = new Array(sourceEx.length);
    for (let i = 0; i < sourceEx.length; i++) next[i] = { ...sourceEx[i] };
    const returnView =
      currentView === 'swap_template' || currentView === 'routines_menu'
        ? 'swap_template'
        : 'track';
    const name = sanitizeTemplateName(tpl.name);
    const color = clampTemplateColor(
      typeof tpl.color === 'number' ? tpl.color : DEFAULT_TEMPLATE_COLOR,
    );
    const icon = clampItemIcon(
      typeof tpl.icon === 'number' ? tpl.icon : DEFAULT_TEMPLATE_ICON,
    );
    const firstId = next.length > 0 ? next[0].id : null;
    const seededOverrideIds = new Set<string>();
    const seededSupersetIds = new Set<string>();
    const seededBase: Record<string, ExerciseOverride> = {};
    for (const row of next) {
      if (tpl.exercise_overrides?.[row.id]) {
        seededOverrideIds.add(row.id);
        const base = exerciseLibrary.find((e) => e.id === row.id);
        if (base) seededBase[row.id] = exerciseValueSnapshot(base);
      }
    }
    const availableIds = new Set(next.map((e) => e.id));
    for (const id of tpl.superset_with_next ?? []) {
      if (availableIds.has(id)) seededSupersetIds.add(id);
    }

    // Single batch: open shell + exercise list immediately (no empty-then-fill lag).
    // Properties panel is deferred one frame — it's the heaviest form subtree.
    withSuppressedListEnter(() => {
      templateEditorReturnView = returnView;
      editingTemplateId = id;
      exerciseTypeFieldStash = {};
      draftTemplateName = name;
      draftTemplateColor = color;
      draftTemplateIcon = icon;
      let exKeys: Record<string, string> = {};
      for (const e of next) {
        if (e?.id) exKeys = rememberListKey(exKeys, e.id);
      }
      exerciseListKeyById = exKeys;
      draftExercises = next;
      draftOverrideIds = seededOverrideIds;
      draftSupersetIds = seededSupersetIds;
      overrideBaseById = seededBase;
      selectedExerciseId = null;
      editingExerciseNameId = null;
      templateSaveError = null;
      showTemplateColorPicker = false;
      showTemplateIconPicker = false;
      showExerciseLibraryPicker = false;
      showExerciseCatalog = false;
      libraryPickerClosing = false;
      selectedLibraryExerciseId = null;
      librarySearchQuery = '';
      deletedLibraryExerciseIds = new Set();
      currentView = 'edit_template';
    });

    if (firstId) {
      const openId = id;
      requestAnimationFrame(() => {
        if (editingTemplateId !== openId || currentView !== 'edit_template') return;
        selectedExerciseId = firstId;
      });
    }
  }

  function patchTemplateInCache(
    templateId: string,
    name: string,
    exercises: Exercise[],
    color?: number,
    icon?: number,
  ) {
    const trimmed = name.trim();
    templates = templates.map((t) =>
      t.id === templateId
        ? {
            ...t,
            name: trimmed || t.name,
            exercises,
            color: typeof color === 'number' ? color : t.color ?? 0,
            icon: typeof icon === 'number' ? clampItemIcon(icon) : t.icon ?? DEFAULT_TEMPLATE_ICON,
          }
        : t,
    );
  }

  function draftToExercises(templateId: string, draft: any[]): Exercise[] {
    const uid = currentUser?.id ?? '';
    return draft.map((d, i) => {
      const copy = { ...d };
      normalizeDraftExercise(copy);
      return {
        id: copy.id,
        user_id: copy.user_id ?? uid,
        name: copy.name,
        exercise_type: copy.exercise_type,
        target_sets: copy.target_sets ?? 0,
        target_reps: copy.target_reps ?? 0,
        target_reps_max: copy.target_reps_max > (copy.target_reps ?? 0) ? copy.target_reps_max : null,
        catalog_muscle_ids: copy.catalog_muscle_ids,
        notes: copy.notes ?? null,
        target_minutes: copy.target_minutes ?? 0,
        target_seconds: copy.target_seconds ?? 0,
        rest_minutes: copy.rest_minutes ?? 0,
        rest_seconds: copy.rest_seconds ?? 0,
        increment: copy.increment ?? 0,
        current_weight: copy.current_weight ?? null,
        display_order: i,
      };
    });
  }

  function draftExercisesForSave(): any[] {
    return draftExercises.map((e) => {
      const copy = { ...e };
      normalizeDraftExercise(copy);
      return copy;
    });
  }

  function mergeSavedExercisesIntoLibrary(saved: Exercise[]) {
    const byId = new Map(exerciseLibrary.map((ex) => [ex.id, ex]));
    for (const ex of saved) {
      byId.set(ex.id, ex);
    }
    exerciseLibrary = [...byId.values()];
  }

  function applySavedTemplateExercises(
    templateId: string,
    saved: Exercise[],
    snapshot: Array<{ id?: string }>,
    overridesMap: Record<string, ExerciseOverride> = {},
  ) {
    const tpl = templates.find((t) => t.id === templateId);
    const effectiveSaved: Exercise[] = saved.map((ex) =>
      overridesMap[ex.id] ? applyExerciseOverride(ex, overridesMap[ex.id]) : ex,
    );

    // The cached template body always mirrors the server response.
    patchTemplateInCache(
      templateId,
      tpl?.name ?? draftTemplateName,
      effectiveSaved,
      tpl?.color,
      tpl?.icon,
    );
    mergeSavedExercisesIntoLibrary(saved);

    // A newer editor session owns the draft now — never replace its rows.
    if (editingTemplateId !== templateId || currentView !== 'edit_template') return;

    const promotions = promotionsFromSave(
      snapshot.filter((row): row is { id: string } => typeof row.id === 'string' && row.id.length > 0),
      saved,
    );
    if (promotions.size === 0) return;

    // Trust the response only for temp→real id swaps. Values and order stay with
    // the live draft so edits made during the round-trip are not reverted.
    withSuppressedListEnter(() => {
      let nextExKeys = exerciseListKeyById;
      for (const [fromId, toId] of promotions) {
        nextExKeys = promoteListKey(nextExKeys, fromId, toId);
      }
      exerciseListKeyById = nextExKeys;

      draftExercises = draftExercises.map((e: any) => {
        const nextId = promotions.get(e.id);
        return nextId ? { ...e, id: nextId } : e;
      });
      selectedExerciseId = selectedExerciseId ? promoteId(selectedExerciseId, promotions) : null;
      if (editingExerciseNameId) editingExerciseNameId = promoteId(editingExerciseNameId, promotions);

      draftOverrideIds = promoteIdSet(draftOverrideIds, promotions);
      draftSupersetIds = promoteIdSet(draftSupersetIds, promotions);
      overrideBaseById = promoteKeyedRecord(overrideBaseById, promotions);
      exerciseTypeFieldStash = promoteKeyedRecord(exerciseTypeFieldStash, promotions);
    });
  }

  function persistTemplateExercisesNow(): Promise<void> {
    const templateId = editingTemplateId;
    if (!templateId || templateId.startsWith('temp-')) return Promise.resolve();
    if (activeRoutineIsReadonly || isForeignTemplate(templateId)) {
      templateSaveError = 'This template is read-only (bookmarked). Copy the routine to edit.';
      return Promise.resolve();
    }

    if (templateDraftSavePromise) {
      // Coalesce: the running loop re-snapshots the latest drafts before exiting.
      templateDraftSavePending = true;
      return templateDraftSavePromise;
    }

    let stopped = false;
    const run = async () => {
      while (true) {
        templateDraftSavePending = false;

        const id = editingTemplateId;
        if (!id || id.startsWith('temp-')) {
          stopped = true;
          return;
        }
        if (activeRoutineIsReadonly || isForeignTemplate(id)) {
          templateSaveError = 'This template is read-only (bookmarked). Copy the routine to edit.';
          stopped = true;
          return;
        }

        const snapExercises = draftExercisesForSave();
        const validationErr = validateDraftExercises(snapExercises);
        if (validationErr) {
          templateSaveError = validationErr;
          stopped = true;
          return;
        }
        const snapOverrideIds = new Set(draftOverrideIds);
        const snapSupersetIds = new Set(draftSupersetIds);
        const snapBaseById = { ...overrideBaseById };

        try {
          // Overridden rows send their base values to the shared exercise rows;
          // day-specific values live on the template override blob instead.
          const basePayload = snapExercises.map((row) => {
            if (!snapOverrideIds.has(row.id)) return row;
            const base = snapBaseById[row.id];
            return base ? { ...row, ...base } : row;
          });
          const saved = await db.saveTemplateExercises(id, basePayload);

          const overrides: Record<string, ExerciseOverride> = {};
          const supersets: string[] = [];
          snapExercises.forEach((row, i) => {
            const savedEx = saved[i];
            if (!savedEx) return;
            if (snapOverrideIds.has(row.id)) {
              overrides[savedEx.id] = exerciseValueSnapshot(row);
            }
            if (snapSupersetIds.has(row.id)) supersets.push(savedEx.id);
          });
          await db.saveTemplateOverrides(id, overrides, supersets);

          applySavedTemplateExercises(id, saved, snapExercises, overrides);
          templateSaveError = null;

          if (!isTemplateAssignable({ exercises: saved })) {
            await clearTemplateFromAllDays(id);
          }
        } catch (err) {
          console.error('template exercise save failed', err);
          templateSaveError =
            err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
              ? err.message
              : 'Could not save template changes. Try again.';
          stopped = true;
          return;
        }

        if (!templateDraftSavePending) return;
      }
    };

    const promise = run();
    templateDraftSavePromise = promise.finally(() => {
      templateDraftSavePromise = null;
      if (templateDraftSavePending) {
        templateDraftSavePending = false;
        if (!stopped && !templateSaveError) void persistTemplateExercisesNow();
      }
    });
    return templateDraftSavePromise;
  }

  function persistTemplateNameNow() {
    const templateId = editingTemplateId;
    if (!templateId) return;
    scheduleTemplateNamePersist(templateId, draftTemplateName);
    void flushTemplateNamePersist();
  }

  async function persistTemplateColorValue(templateId: string, color: number, icon = draftTemplateIcon) {
    if (!templateId || templateId.startsWith('temp-')) return;
    if (activeRoutineIsReadonly || isForeignTemplate(templateId)) return;

    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) return;
    const prevColor = tpl.color ?? 0;
    if (color === prevColor) return;

    patchTemplateInCache(templateId, tpl.name, tpl.exercises, color, icon);

    try {
      await db.updateTemplateColor(templateId, color);
      if (editingTemplateId === templateId) templateSaveError = null;
    } catch (err) {
      console.error('template color save failed', err);
      if (editingTemplateId === templateId) templateSaveError = 'Could not save template color.';
      void loadData({ preserveSession: true }).catch(() => {});
    }
  }

  async function persistTemplateColorNow() {
    await persistTemplateColorValue(editingTemplateId, draftTemplateColor, draftTemplateIcon);
  }

  async function persistTemplateIconValue(templateId: string, icon: number, color = draftTemplateColor) {
    if (!templateId || templateId.startsWith('temp-')) return;
    if (activeRoutineIsReadonly || isForeignTemplate(templateId)) return;

    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) return;
    const prevIcon = clampItemIcon(tpl.icon ?? DEFAULT_TEMPLATE_ICON);
    const nextIcon = clampItemIcon(icon);
    if (nextIcon === prevIcon) return;

    patchTemplateInCache(templateId, tpl.name, tpl.exercises, color, nextIcon);

    try {
      await db.updateTemplateIcon(templateId, nextIcon);
      if (editingTemplateId === templateId) templateSaveError = null;
    } catch (err) {
      console.error('template icon save failed', err);
      if (editingTemplateId === templateId) templateSaveError = 'Could not save template icon.';
      void loadData({ preserveSession: true }).catch(() => {});
    }
  }

  async function persistTemplateIconNow() {
    await persistTemplateIconValue(editingTemplateId, draftTemplateIcon, draftTemplateColor);
  }

  async function saveTemplateEditorDraft() {
    const templateId = editingTemplateId;
    const session = templateEditorSession;
    const name = draftTemplateName;
    const color = draftTemplateColor;
    const icon = draftTemplateIcon;
    editingExerciseNameId = null;
    await flushTemplateNamePersist();
    if (!templateId || templateId.startsWith('temp-')) return;
    // Use captured values: a new editor may open while these awaits run, and it
    // must not have its name/color/icon overwritten by this outgoing session.
    await persistTemplateNameById(templateId, name);
    await persistTemplateColorValue(templateId, color, icon);
    await persistTemplateIconValue(templateId, icon, color);
    if (templateEditorSession !== session) return;
    await persistTemplateExercisesNow();
  }

  function exitEditTemplate() {
    if (editorExitSaving) return;
    editorExitSaving = true;
    const session = templateEditorSession;
    showTemplateColorPicker = false;
    showTemplateIconPicker = false;
    showExerciseCatalog = false;
    const returnView = templateEditorReturnView;
    templateEditorReturnView = 'track';
    currentView = returnView;
    void runDbActivityBatch(saveTemplateEditorDraft)
      .finally(() => {
        // A template opened while the exit save was running owns the draft now.
        if (templateEditorSession === session) {
          draftExercises = [];
          exerciseTypeFieldStash = {};
          draftTemplateName = '';
          draftTemplateColor = DEFAULT_TEMPLATE_COLOR;
          draftTemplateIcon = DEFAULT_TEMPLATE_ICON;
          selectedExerciseId = null;
          editingExerciseNameId = null;
          editingTemplateId = '';
          deletedLibraryExerciseIds = new Set();
        }
        editorExitSaving = false;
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

  function handleDeleteExercise(id: string) {
    if (currentView === 'edit_template' && draftExercises.length > 0) {
      const { [id]: _removed, ...restStash } = exerciseTypeFieldStash;
      exerciseTypeFieldStash = restStash;
      exerciseListKeyById = forgetListKey(exerciseListKeyById, id);
      draftExercises = draftExercises.filter((e: any) => e.id !== id);
      if (editingTemplateId) {
        const tpl = templates.find((t) => t.id === editingTemplateId);
        if (tpl) {
          patchTemplateInCache(
            editingTemplateId,
            tpl.name,
            tpl.exercises.filter((ex) => ex.id !== id),
            tpl.color,
          );
        }
      }
      if (selectedExerciseId === id) {
        selectedExerciseId = draftExercises.length > 0 ? draftExercises[draftExercises.length - 1].id : null;
        if (!selectedExerciseId) {
          resetNewExerciseForm();
        }
      }
      void persistTemplateExercisesNow();
      return;
    }
    void db.deleteExercise(id).then(() => loadData({ preserveSession: true }));
  }

  function selectExercise(id: string | null) {
    if (id !== editingExerciseNameId) {
      editingExerciseNameId = null;
    }
    selectedExerciseId = id;
    if (!id) {
      resetNewExerciseForm();
    }
    // No population of new* buffer anymore — the properties form reads/mutates the exercise object directly.
    // This eliminates the burst of effect runs + re-renders on select.
  }

  function beginExerciseNameEdit(id: string) {
    selectExercise(id);
    editingExerciseNameId = id;
  }

  function endExerciseNameEdit() {
    editingExerciseNameId = null;
    void persistTemplateExercisesNow();
  }

  function focusExerciseNameInput(node: HTMLInputElement) {
    node.focus();
    node.select();
  }

  function markDraftTouched() {
    draftExercises = [...draftExercises];
  }

  function switchDraftExerciseType(
    ex: {
      id?: string;
      exercise_type: 'reps' | 'time';
      target_reps?: number;
      current_weight?: number | null;
      increment?: number;
      target_minutes?: number;
      target_seconds?: number;
    },
    type: 'reps' | 'time',
  ) {
    const exId = ex.id;
    if (exId) {
      const captured = captureExerciseTypeFields(ex);
      exerciseTypeFieldStash = {
        ...exerciseTypeFieldStash,
        [exId]: mergeExerciseTypeStash(exerciseTypeFieldStash[exId], captured),
      };
    }
    applyDraftExerciseType(
      ex,
      type,
      exId ? exerciseTypeFieldStash[exId] : undefined,
    );
    draftExercises = [...draftExercises];
    void persistTemplateExercisesNow();
  }

  function addNewExercise() {
    if (!editingTemplateId) return;
    closeLibraryPicker();
    // Creates a brand new exercise row on save (temp- id → INSERT in saveTemplateExercises).
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    exerciseListKeyById = rememberListKey(exerciseListKeyById, tempId, tempId);
    const newEx: any = {
      id: tempId,
      name: 'NEW EXERCISE',
      exercise_type: 'reps',
      target_sets: 3,
      target_reps: DEFAULT_TARGET_REPS,
      target_minutes: DEFAULT_TARGET_MINUTES,
      target_seconds: DEFAULT_TARGET_SECONDS,
      rest_minutes: DEFAULT_REST_MINUTES,
      rest_seconds: DEFAULT_REST_SECONDS,
      increment: DEFAULT_INCREMENT_KG,
      current_weight: DEFAULT_BASE_KG,
      display_order: draftExercises.length,
      user_id: currentUser?.id ?? '',
    };
    draftExercises = [...draftExercises, newEx];
    selectExercise(tempId);
    void persistTemplateExercisesNow();
    void hapticSuccess();
  }

  function toggleExerciseLibraryPicker() {
    if (showExerciseLibraryPicker) {
      closeLibraryPicker();
    } else {
      libraryPickerClosing = false;
      showExerciseLibraryPicker = true;
    }
  }

  async function openExerciseCatalog() {
    closeLibraryPicker();
    if (!CatalogView) {
      catalogLoadPromise ??= import('$lib/components/ExerciseCatalog.svelte')
        .then((mod) => {
          CatalogView = mod.default;
        })
        .catch((err) => {
          console.error('Failed to load exercise catalog', err);
          catalogLoadPromise = null;
        });
      await catalogLoadPromise;
    }
    if (!CatalogView) return;
    showExerciseCatalog = true;
    void hapticLight();
  }

  /** Adds a catalog movement to the current template draft.
   * Reuses an existing library row with the same catalog id so progression
   * history stays on one exercise row across templates. */
  function addCatalogExercise(detail: CatalogExerciseDetail) {
    if (!editingTemplateId) return;
    if (draftCatalogIds.has(detail.id)) return;

    const existing = exerciseLibrary.find(
      (ex) => detail.id > 0 ? ex.catalog_exercise_id === detail.id
        : ex.name.trim().toLowerCase() === detail.name.toLowerCase(),
    );
    if (existing) {
      moveLibraryExerciseToTemplate(existing);
      return;
    }

    const builtIn = LIBRARY.find((movement) => movement.id === detail.id);
    const isTimed = detail.category_name === 'Cardio' || !!builtIn?.timed;
    const isHold = isTimed && detail.category_name !== 'Cardio' && detail.category_name !== 'Conditioning';
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    exerciseListKeyById = rememberListKey(exerciseListKeyById, tempId, tempId);
    const muscleIds = [
      ...new Set(
        [...detail.primary_muscles, ...detail.secondary_muscles].map((muscle) => muscle.id),
      ),
    ];
    const newEx: any = {
      id: tempId,
      name: sanitizeExerciseName(detail.name),
      exercise_type: isTimed ? 'time' : 'reps',
      target_sets: isTimed && !isHold ? 1 : 3,
      target_reps: isTimed ? 0 : DEFAULT_TARGET_REPS,
      target_minutes: isHold ? 0 : isTimed ? 10 : DEFAULT_TARGET_MINUTES,
      target_seconds: isHold ? 30 : 0,
      rest_minutes: isTimed && !isHold ? 0 : DEFAULT_REST_MINUTES,
      rest_seconds: isTimed && !isHold ? 0 : DEFAULT_REST_SECONDS,
      increment: isTimed ? 0 : DEFAULT_INCREMENT_KG,
      current_weight: isTimed ? null : builtIn && !isLoaded(builtIn) ? 0 : DEFAULT_BASE_KG,
      catalog_exercise_id: detail.id,
      catalog_muscle_ids: muscleIds,
      display_order: draftExercises.length,
      user_id: currentUser?.id ?? '',
    };
    draftExercises = [...draftExercises, newEx];
    selectExercise(tempId);
    void persistTemplateExercisesNow();
    void hapticSuccess();
  }

  function deleteSelectedExercise() {
    if (!selectedExerciseId) return;
    const id = selectedExerciseId;
    const prevSelected = selectedExerciseId;
    const prevDraft = draftExercises.map((e: any) => ({ ...e }));
    const prevTemplate = templates.find((t) => t.id === editingTemplateId);
    const deletedName = draftExercises.find((e: any) => e.id === id)?.name?.trim() || 'exercise';
    const prevKeys = { ...exerciseListKeyById };

    exerciseListKeyById = forgetListKey(exerciseListKeyById, id);
    draftExercises = draftExercises.filter((e: any) => e.id !== id);
    if (editingTemplateId) {
      const tpl = templates.find((t) => t.id === editingTemplateId);
      if (tpl) {
        patchTemplateInCache(
          editingTemplateId,
          tpl.name,
          tpl.exercises.filter((ex) => ex.id !== id),
          tpl.color,
        );
      }
    }
    if (draftExercises.length > 0) {
      selectExercise(draftExercises[draftExercises.length - 1].id);
    } else {
      selectedExerciseId = null;
      resetNewExerciseForm();
    }
    void persistTemplateExercisesNow();

    void hapticMedium();
    showUndoToast({
      label: `Removed "${deletedName}" from template`,
      onUndo: () => {
        const restore = { ...prevKeys };
        for (const e of prevDraft) restore[e.id] = restore[e.id] ?? e.id;
        exerciseListKeyById = restore;
        draftExercises = prevDraft;
        if (editingTemplateId && prevTemplate) {
          patchTemplateInCache(
            editingTemplateId,
            prevTemplate.name,
            prevTemplate.exercises.map((ex) => ({ ...ex })),
            prevTemplate.color,
            prevTemplate.icon,
          );
        }
        selectedExerciseId = prevSelected;
        void persistTemplateExercisesNow();
      },
    });
  }

  // Drag and drop reorder (replaces arrows)
  let draggedIndex = $state<number | null>(null);
  let dragOverIndex = $state<number | null>(null);
  let exerciseListBody = $state<HTMLDivElement | undefined>();

  function handleDragStart(e: DragEvent, index: number) {
    // Never start a row drag from a control, or from a finger whose long-press
    // reorder already engaged (Android can otherwise start a native drag too).
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('button, input, a, [data-no-drag], .touch-reorder--engaged')) {
      e.preventDefault();
      return;
    }
    draggedIndex = index;
    dragOverIndex = index;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', index.toString());
    }
  }

  function handleExerciseDragOver(e: DragEvent) {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
    if (!exerciseListBody) return;
    const idx = computeRowIndex(e, exerciseListBody, draftExercises.length - 1);
    if (dragOverIndex !== idx) dragOverIndex = idx;
  }

  /** Shared commit for desktop drop + touch long-press reorder. */
  function commitExerciseReorder(from: number, targetIndex: number) {
    if (from < 0 || from >= draftExercises.length || targetIndex < 0 || targetIndex >= draftExercises.length) return;
    const next = reorderByIndex(draftExercises, from, targetIndex);
    if (!next) {
      void hapticLight();
      return;
    }
    draftExercises = next;
    void persistTemplateExercisesNow();
    void hapticPlace();
  }

  function handleExerciseDrop(e: DragEvent) {
    e.preventDefault();
    dragOverIndex = null;
    if (draggedIndex === null || !exerciseListBody) {
      draggedIndex = null;
      return;
    }
    const from = draggedIndex;
    draggedIndex = null;
    const targetIndex = computeRowIndex(e, exerciseListBody, draftExercises.length - 1);
    commitExerciseReorder(from, targetIndex);
  }

  let exerciseRowDragged = false;

  function handleDragEnd() {
    const wasDragging = draggedIndex !== null;
    draggedIndex = null;
    dragOverIndex = null;
    if (wasDragging) {
      exerciseRowDragged = true;
      setTimeout(() => {
        exerciseRowDragged = false;
      }, 100);
    }
  }

  // Drag and drop reorder for the templates list in the routine builder
  let templateDraggedIndex = $state<number | null>(null);
  let templateDragOverIndex = $state<number | null>(null);
  let templateRowDragged = $state(false);
  let templateListBody = $state<HTMLDivElement | undefined>();

  function handleTemplateDragStart(e: DragEvent, index: number) {
    // Don't start row-drag when interacting with edit/delete controls
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('button, input, a, [data-no-drag], .touch-reorder--engaged')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    templateDraggedIndex = index;
    templateDragOverIndex = index;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', index.toString());
    }
  }

  function handleTemplateDragOver(e: DragEvent) {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
    if (!templateListBody) return;
    // Index must match builderTemplates (what the list actually renders), not full templates[]
    const idx = computeRowIndex(e, templateListBody, Math.max(0, builderTemplates.length - 1));
    if (templateDragOverIndex !== idx) templateDragOverIndex = idx;
  }

  /** Shared commit for desktop drop + touch long-press reorder. */
  function commitTemplateReorder(from: number, targetIndex: number) {
    const visible = builderTemplates;
    if (from < 0 || from >= visible.length || targetIndex < 0 || targetIndex >= visible.length) return;
    const reorderedVisible = reorderByIndex(visible, from, targetIndex);
    if (!reorderedVisible) {
      void hapticLight();
      return;
    }

    // Renumber ONLY the active routine's templates. Other routines keep their
    // existing display_order — renumbering the whole library makes one reorder
    // silently rewrite unrelated routines and shift another routine's list.
    const nextOrders = new Map(reorderedVisible.map((t, i) => [t.id, i]));
    templates = templates.map((t) =>
      nextOrders.has(t.id) ? { ...t, display_order: nextOrders.get(t.id)! } : t,
    );
    void hapticPlace();

    const orders = [...nextOrders]
      .filter(([id]) => !id.startsWith('temp-'))
      .map(([id, display_order]) => ({ id, display_order }));
    if (orders.length === 0) return;
    void db.updateTemplateDisplayOrders(orders).catch((err) => {
      console.error('Failed to persist template reorder', err);
      loadData({ preserveSession: true });
    });
  }

  function handleTemplateDrop(e: DragEvent) {
    e.preventDefault();
    templateDragOverIndex = null;
    if (templateDraggedIndex === null || !templateListBody) {
      templateDraggedIndex = null;
      return;
    }
    const from = templateDraggedIndex;
    templateDraggedIndex = null;
    const targetIndex = computeRowIndex(e, templateListBody, Math.max(0, builderTemplates.length - 1));
    commitTemplateReorder(from, targetIndex);
  }

  function handleTemplateDragEnd() {
    const wasDragging = templateDraggedIndex !== null;
    templateDraggedIndex = null;
    templateDragOverIndex = null;
    if (wasDragging) {
      templateRowDragged = true;
      setTimeout(() => {
        templateRowDragged = false;
      }, 100);
    }
  }
</script>

<div class="app w-full h-dvh max-h-dvh overflow-hidden select-none text-app-fg-primary bg-app-canvas flex flex-col font-sans">

  {#snippet ctaEmptySlot()}
    <div class="{workoutSideBtnClass} {workoutCtaEmptyClass}" aria-hidden="true">
      <X class="workout-cta-empty-icon app-icon-small shrink-0" strokeWidth={2.25} />
    </div>
  {/snippet}

  {#snippet ctaBar(editorDisabled = false)}
    <div class={editorDisabled ? 'opacity-40 pointer-events-none' : ''}>
      {#if workoutActionError}
        <p class="text-app-micro text-red-300 leading-snug mb-2">{workoutActionError}</p>
      {/if}
      {#if workoutState === 'idle' || workoutState === 'active' || workoutState === 'done' || workoutState === 'skipped'}
        <div class="app-cta-grid">
          {#if useNoWorkoutCtaLayout}
            {#if statsCtaEnabled}
              <button
                type="button"
                class="{workoutSideBtnClass} border bg-app-surface-0 border-app-outline-subtle text-app-fg-primary hover:border-white/40"
                onclick={enterStatsView}
              >
                <span class="workout-cta-side-content">
                  <Dna class="workout-cta-side-icon" strokeWidth={2.25} aria-hidden="true" />
                  <span class={workoutSideLabelClass} style={ctaChStyle('STATS', SIDE_CTA_MAX_CH)}>STATS</span>
                </span>
              </button>
            {:else}
              {@render ctaEmptySlot()}
            {/if}

            {#if isViewingToday && isRestDayView}
              <button
                type="button"
                class="{workoutCenterBtnClass} cursor-default border-app-outline-subtle bg-app-surface-1 text-app-fg-muted"
                disabled
                tabindex={-1}
              >
                <span
                  class={workoutCenterLabelClass}
                  style={ctaChStyle(REST_CTA_SOURCE, CENTER_CTA_MAX_CH)}
                >{REST_CTA_SOURCE}</span>
              </button>
            {:else if !isViewingToday}
              <button
                type="button"
                class="{workoutCenterBtnClass} go-to-today-btn border-transparent bg-white text-black"
                onclick={goToToday}
              >
                <span class="{workoutCenterLabelClass}">GO TO TODAY</span>
              </button>
            {/if}

            {@render ctaEmptySlot()}
          {:else}
          {#if !isViewingToday && !isViewingPastDoneLog && !isViewingPastSkippedLog}
              {@render ctaEmptySlot()}
              <button
                type="button"
                class="{workoutCenterBtnClass} go-to-today-btn border-transparent bg-white text-black"
                onclick={goToToday}
              >
                <span class="{workoutCenterLabelClass}">GO TO TODAY</span>
              </button>
              {@render ctaEmptySlot()}
          {:else}
          <!-- STATS (left, narrow) — opens stats menu. Shown for today and for past logged workouts (so erase is available alongside). -->
          <button
            type="button"
            class="{workoutSideBtnClass} border bg-app-surface-0 border-app-outline-subtle text-app-fg-primary hover:border-white/40"
            onclick={enterStatsView}
          >
            <span class="workout-cta-side-content">
              <Dna class="workout-cta-side-icon" strokeWidth={2.25} aria-hidden="true" />
              <span class={workoutSideLabelClass} style={ctaChStyle('STATS', SIDE_CTA_MAX_CH)}>STATS</span>
            </span>
          </button>

          {#if !isViewingToday}
              <!-- Never show Start Workout for past/future days — jump home instead -->
              <button
                type="button"
                class="{workoutCenterBtnClass} go-to-today-btn border-transparent bg-white text-black"
                onclick={goToToday}
              >
                <span class={workoutCenterLabelClass}>GO TO TODAY</span>
              </button>
              {#if isViewingPastDoneLog || isViewingPastSkippedLog}
                <button
                  type="button"
                  class="{workoutSideBtnClass} group border bg-app-surface-0 transition-all duration-150 {eraseTapPulseActive ? 'hold-cancel-tap-pulse' : eraseProgress > 0 ? 'border-red-500 text-fg-secondary' : 'border-app-outline-subtle text-app-fg-primary hover:border-white/40'}"
                  onmousedown={startEraseHold}
                  onmouseup={stopEraseHold}
                  onmouseleave={stopEraseHold}
                  ontouchstart={startEraseHold}
                  ontouchend={stopEraseHold}
                  ontouchcancel={stopEraseHold}
                  onanimationend={onEraseTapPulseEnd}
                >
                  <div class="absolute inset-0 z-0 bg-red-900/40 transition-all duration-[20ms]" style="width: {eraseProgress}%;"></div>
                  <span class="workout-cta-side-content">
                    <Trash2 class="workout-cta-side-icon" strokeWidth={2.25} aria-hidden="true" />
                    <span class={workoutSideLabelClass} style={ctaChStyle(ERASE_CTA_SOURCE, SIDE_CTA_MAX_CH)}>{ERASE_CTA_SOURCE}</span>
                  </span>
                </button>
              {:else}
                {@render ctaEmptySlot()}
              {/if}
          {:else if workoutState === 'idle'}
              <button
                type="button"
                class="{workoutCenterBtnClass} start-workout-glow border-transparent bg-white text-black"
                onclick={handleStartWorkoutTap}
              >
                <span
                  class={workoutCenterLabelClass}
                  style={ctaChStyle(START_CTA_SOURCE, CENTER_CTA_MAX_CH)}
                >
                  {START_CTA_SOURCE}
                </span>
              </button>
              <button
                type="button"
                class="{workoutSideBtnClass} group border bg-app-surface-0 transition-all duration-150 {skipTapPulseActive ? 'hold-skip-tap-pulse' : skipProgress > 0 ? 'border-amber-500 text-fg-secondary' : 'border-app-outline-subtle text-app-fg-primary hover:border-white/40'}"
                onmousedown={startSkipHold}
                onmouseup={stopSkipHold}
                onmouseleave={stopSkipHold}
                ontouchstart={startSkipHold}
                ontouchend={stopSkipHold}
                ontouchcancel={stopSkipHold}
                onanimationend={onSkipTapPulseEnd}
              >
                <div class="absolute inset-0 z-0 bg-amber-900/40 transition-all duration-[20ms]" style="width: {skipProgress}%;"></div>
                <span class="workout-cta-side-content">
                  <SkipForward class="workout-cta-side-icon" strokeWidth={2.25} aria-hidden="true" />
                  <span
                    class={workoutSideLabelClass}
                    style={ctaChStyle(SKIP_CTA_SOURCE, SIDE_CTA_MAX_CH)}
                  >
                    {SKIP_CTA_SOURCE}
                  </span>
                </span>
              </button>
          {:else if workoutState === 'active'}
              <button
                type="button"
                class="{workoutCenterBtnClass} {isPerfectDay ? 'w-cta-complete-green' : 'w-cta-finish'}"
                onclick={handleFinishWorkoutTap}
              >
                <span
                  class={workoutCenterLabelClass}
                  style={ctaChStyle(START_CTA_TARGET, CENTER_CTA_MAX_CH)}
                >{START_CTA_TARGET}</span>
              </button>
              <button
                class="{workoutSideBtnClass} group border bg-app-surface-0 transition-all duration-150 {cancelTapPulseActive ? 'hold-cancel-tap-pulse' : cancelProgress > 0 ? 'border-red-500 text-fg-secondary' : 'border-app-outline-subtle text-app-fg-primary hover:border-white/40'}"
                onmousedown={startCancelHold}
                onmouseup={stopCancelHold}
                onmouseleave={stopCancelHold}
                ontouchstart={startCancelHold}
                ontouchend={stopCancelHold}
                ontouchcancel={stopCancelHold}
                onanimationend={onCancelTapPulseEnd}
              >
                <div class="absolute inset-0 z-0 bg-red-900/40 transition-all duration-[20ms]" style="width: {cancelProgress}%;"></div>
                <span class="workout-cta-side-content">
                  <X class="workout-cta-side-icon" strokeWidth={2.25} aria-hidden="true" />
                  <span class={workoutSideLabelClass} style={ctaChStyle(SKIP_CTA_TARGET, SIDE_CTA_MAX_CH)}>{SKIP_CTA_TARGET}</span>
                </span>
              </button>
          {:else if workoutState === 'done'}
            {@const effectiveStatus = justFinishedStatus ?? todayCompletionStatus}
            {@const isUntouchedComplete = effectiveStatus === 'untouched'}
            {@const isYellowComplete = !isUntouchedComplete && (effectiveStatus === 'yellow' || effectiveStatus === 'neutral')}
              <button
                class="{workoutCenterBtnClass} cursor-default {isUntouchedComplete ? 'w-cta-skipped' : isYellowComplete ? 'w-cta-complete-yellow' : 'w-cta-complete-green'}"
              >
                <span
                  class={workoutCenterLabelClass}
                  style={ctaChStyle(COMPLETE_CTA_SOURCE, CENTER_CTA_MAX_CH)}
                >{COMPLETE_CTA_SOURCE}</span>
              </button>
              <button
                type="button"
                class="{workoutSideBtnClass} group border bg-app-surface-0 transition-all duration-150 {eraseTapPulseActive ? 'hold-cancel-tap-pulse' : eraseProgress > 0 ? 'border-red-500 text-fg-secondary' : 'border-app-outline-subtle text-app-fg-primary hover:border-white/40'}"
                onmousedown={startEraseHold}
                onmouseup={stopEraseHold}
                onmouseleave={stopEraseHold}
                ontouchstart={startEraseHold}
                ontouchend={stopEraseHold}
                ontouchcancel={stopEraseHold}
                onanimationend={onEraseTapPulseEnd}
              >
                <div class="absolute inset-0 z-0 bg-red-900/40 transition-all duration-[20ms]" style="width: {eraseProgress}%;"></div>
                <span class="workout-cta-side-content">
                  <Trash2 class="workout-cta-side-icon" strokeWidth={2.25} aria-hidden="true" />
                  <span class={workoutSideLabelClass} style={ctaChStyle(ERASE_CTA_SOURCE, SIDE_CTA_MAX_CH)}>{ERASE_CTA_SOURCE}</span>
                </span>
              </button>
          {:else if workoutState === 'skipped'}
              <button
                class="{workoutCenterBtnClass} w-cta-skipped cursor-default"
              >
                <span
                  class={workoutCenterLabelClass}
                  style={ctaChStyle(SKIPPED_CTA_SOURCE, CENTER_CTA_MAX_CH)}
                >{SKIPPED_CTA_SOURCE}</span>
              </button>
              <button
                type="button"
                class="{workoutSideBtnClass} group border bg-app-surface-0 transition-all duration-150 {eraseTapPulseActive ? 'hold-cancel-tap-pulse' : eraseProgress > 0 ? 'border-red-500 text-fg-secondary' : 'border-app-outline-subtle text-app-fg-primary hover:border-white/40'}"
                onmousedown={startEraseHold}
                onmouseup={stopEraseHold}
                onmouseleave={stopEraseHold}
                ontouchstart={startEraseHold}
                ontouchend={stopEraseHold}
                ontouchcancel={stopEraseHold}
                onanimationend={onEraseTapPulseEnd}
              >
                <div class="absolute inset-0 z-0 bg-red-900/40 transition-all duration-[20ms]" style="width: {eraseProgress}%;"></div>
                <span class="workout-cta-side-content">
                  <Trash2 class="workout-cta-side-icon" strokeWidth={2.25} aria-hidden="true" />
                  <span class={workoutSideLabelClass} style={ctaChStyle(ERASE_CTA_SOURCE, SIDE_CTA_MAX_CH)}>{ERASE_CTA_SOURCE}</span>
                </span>
              </button>
          {/if}
          {/if}
          {/if}
        </div>
      {/if}
    </div>
  {/snippet}

  {#if programLabOpen}
    {#key currentUser?.id}
      <ProgramLab owner={currentUser?.id ?? null} active={activeRoutineId} library={exerciseLibrary}
        close={() => programLabOpen = false} saved={() => loadData({preserveSession:true})} />
    {/key}
  {/if}
  {#if showSettingsPanel}
    <div
      class="settings-panel-overlay settings-panel-overlay--user-menu"
      role="dialog"
      aria-modal="true"
      aria-label="Account and settings"
      tabindex="-1"
      in:userMenuOverlayIn
      out:userMenuOverlayOut
      onclick={(e) => { if (e.target === e.currentTarget) closeSettingsPanel(); }}
      onkeydown={(e) => { if (e.key === 'Escape') closeSettingsPanel(); }}
    >
      <div
        class="settings-panel-dialog settings-panel-dialog--user-menu rounded-xl border border-app-outline-subtle bg-app-surface-1 shadow-xl overflow-hidden text-left"
        in:userMenuIn
        out:userMenuOut
      >
        <div class="settings-panel-header">
          <div class="settings-panel-header__title">
            <h2 class="page-heading">Settings</h2>
          </div>
          <div class="flex items-center gap-2">
            <span class="sync-state">{offlineMode ? 'Offline' : connectionOk === null ? 'Checking…' : connectionOk ? 'Connected' : 'Unavailable'}</span>
            <button
              type="button"
              aria-label="Close"
              class="settings-panel-header__close"
              disabled={accountBusy}
              onclick={closeSettingsPanel}
            >
              <X class="app-icon-small" />
            </button>
          </div>
        </div>
        <div class="settings-panel-body text-app-micro leading-snug">
          {#if currentUser}
            <div class="flex justify-center py-1">
              <button
                type="button"
                onclick={shuffleAvatarSeed}
                disabled={avatarShuffleCooldown}
                class="cursor-pointer hover:opacity-90 active:scale-[0.96] transition-all focus:outline-none {avatarShuffleCooldown ? 'opacity-60 cursor-default' : ''}"
                title="Change avatar"
              >
                {#key avatarSeed}
                  <GeneratedAvatar userId={currentUser.id} seed={avatarSeed} size={58} />
                {/key}
              </button>
            </div>
          {/if}
          <div class="settings-panel-stats">
              {#if currentUser}
                <div class="settings-panel-header__identity">
                  {#if editingAccountName && isUsernameAccount(currentUser)}
                    <input
                      type="text"
                      autocomplete="username" autocapitalize="none" autocorrect="off"
                      spellcheck="false"
                      maxlength={MAX_USERNAME_LEN}
                      class="settings-panel-header__name-input"
                      use:focusExerciseNameInput
                      bind:value={accountNameEditValue}
                      oninput={(e) => {
                        accountNameEditValue = sanitizeUsernameInput((e.currentTarget as HTMLInputElement).value);
                      }}
                      onblur={() => void commitAccountNameEdit()}
                      onkeydown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          (e.currentTarget as HTMLInputElement).blur();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelAccountNameEdit();
                        }
                      }}
                      disabled={accountBusy}
                    />
                  {:else if isUsernameAccount(currentUser)}
                    <button
                      type="button"
                      class="settings-panel-header__name settings-panel-header__name--editable"
                      title="Rename username"
                      disabled={accountBusy}
                      onclick={beginAccountNameEdit}
                    >
                      @{accountDisplayName} <Pencil size={14} />
                    </button>
                  {:else}
                    <span class="settings-panel-header__name">{accountDisplayName}</span>
                  {/if}
                  <span class="text-app-micro text-app-fg-muted">Member since {accountMemberSince}</span>
                </div>
              {/if}
          </div>

          {#if currentUser && isUsernameAccount(currentUser)}
            {#key currentUser.id}
              <ProfileSharing username={accountDisplayName} userId={currentUser.id} />
            {/key}
          {/if}
          <div class="settings-prefs">
            <div class="settings-prefs__head">
              <Settings2 class="app-icon-small" aria-hidden="true" />
              <span>APP SETTINGS</span>
              <button type="button" class="p-2 text-app-fg-primary" onclick={() => { closeSettingsPanel(); programLabOpen = true; }}>Program lab ↗</button>
            </div>

            <div class="settings-prefs__theme-row">
              <span class="settings-prefs__label">
                <Moon class="app-icon-small" aria-hidden="true" />
                <span>Theme</span>
              </span>
              <div class="settings-prefs__segment" role="radiogroup" aria-label="Theme">
                {#each ['dark', 'oled'] as theme}
                  <button type="button" role="radio" aria-checked={preferences.theme === theme}
                    class="settings-prefs__segment-btn"
                    class:settings-prefs__segment-btn--on={preferences.theme === theme}
                    onclick={() => {
                      setPreference('theme', theme as Required<AppPreferences>['theme']);
                      void hapticLight();
                    }}>{theme === 'dark' ? 'DARK' : 'OLED'}</button>
                {/each}
              </div>
            </div>

            <div class="settings-prefs__theme-row">
              <span class="settings-prefs__label">
                <Dumbbell class="app-icon-small" aria-hidden="true" />
                <span>Lifting weights</span>
              </span>
              <div class="settings-prefs__segment" role="radiogroup" aria-label="Lifting weight units">
                {#each ['kg', 'lb'] as const as unit}
                  <button type="button" role="radio" aria-checked={units === unit}
                    class="settings-prefs__segment-btn"
                    class:settings-prefs__segment-btn--on={units === unit}
                    onclick={() => { setPreference('load_units', unit); void hapticLight(); }}>{unit.toUpperCase()}</button>
                {/each}
              </div>
            </div>

            <div class="settings-prefs__theme-row">
              <span class="settings-prefs__label">
                <Scale class="app-icon-small" aria-hidden="true" />
                <span>Body weight</span>
              </span>
              <div class="settings-prefs__segment" role="radiogroup" aria-label="Body weight units">
                <button
                  type="button"
                  role="radio"
                  aria-checked={preferences.body_units === 'metric'}
                  class="settings-prefs__segment-btn"
                  class:settings-prefs__segment-btn--on={preferences.body_units === 'metric'}
                  onclick={() => {
                    setPreference('body_units', 'metric');
                    void hapticLight();
                  }}
                >KG</button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={preferences.body_units === 'imperial'}
                  class="settings-prefs__segment-btn"
                  class:settings-prefs__segment-btn--on={preferences.body_units === 'imperial'}
                  onclick={() => {
                    setPreference('body_units', 'imperial');
                    void hapticLight();
                  }}
                >LB</button>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={preferences.haptics !== false}
              class="settings-prefs__row"
              onclick={() => {
                setPreference('haptics', preferences.haptics === false);
                void hapticLight();
              }}
            >
              <span class="settings-prefs__label">
                <Vibrate class="app-icon-small" aria-hidden="true" />
                <span>Haptics</span>
              </span>
              <span class="settings-prefs__switch" class:settings-prefs__switch--on={preferences.haptics !== false} aria-hidden="true">
                <span class="settings-prefs__thumb"></span>
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={preferences.sounds !== false}
              class="settings-prefs__row"
              onclick={() => {
                setPreference('sounds', preferences.sounds === false);
                void hapticLight();
              }}
            >
              <span class="settings-prefs__label">
                <Volume2 class="app-icon-small" aria-hidden="true" />
                <span>Sound effects</span>
              </span>
              <span class="settings-prefs__switch" class:settings-prefs__switch--on={preferences.sounds !== false} aria-hidden="true">
                <span class="settings-prefs__thumb"></span>
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={preferences.reduce_motion === true}
              class="settings-prefs__row"
              onclick={() => {
                setPreference('reduce_motion', preferences.reduce_motion !== true);
                void hapticLight();
              }}
            >
              <span class="settings-prefs__label">
                <ZapOff class="app-icon-small" aria-hidden="true" />
                <span>Reduce motion</span>
              </span>
              <span class="settings-prefs__switch" class:settings-prefs__switch--on={preferences.reduce_motion === true} aria-hidden="true">
                <span class="settings-prefs__thumb"></span>
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={preferences.auto_rest_timer !== false}
              class="settings-prefs__row"
              onclick={() => {
                setPreference('auto_rest_timer', preferences.auto_rest_timer === false);
                void hapticLight();
              }}
            >
              <span class="settings-prefs__label">
                <TimerReset class="app-icon-small" aria-hidden="true" />
                <span>Auto rest timer</span>
              </span>
              <span class="settings-prefs__switch" class:settings-prefs__switch--on={preferences.auto_rest_timer !== false} aria-hidden="true">
                <span class="settings-prefs__thumb"></span>
              </span>
            </button>

            {#if canShowLive}
            <button
              type="button"
              role="switch"
              aria-checked={preferences.live_workout_notification !== false}
              class="settings-prefs__row"
              onclick={() => void toggleNotificationPreference('live_workout_notification', preferences.live_workout_notification === false)}
            >
              <span class="settings-prefs__label">
                <Bell class="app-icon-small" aria-hidden="true" />
                <span>Live workout notification</span>
              </span>
              <span class="settings-prefs__switch" class:settings-prefs__switch--on={preferences.live_workout_notification !== false} aria-hidden="true">
                <span class="settings-prefs__thumb"></span>
              </span>
            </button>
            {/if}

            <button
              type="button"
              role="switch"
              aria-checked={preferences.rest_notifications !== false}
              class="settings-prefs__row"
              onclick={() => void toggleNotificationPreference('rest_notifications', preferences.rest_notifications === false)}
            >
              <span class="settings-prefs__label">
                <Bell class="app-icon-small" aria-hidden="true" />
                <span>Rest notifications</span>
              </span>
              <span class="settings-prefs__switch" class:settings-prefs__switch--on={preferences.rest_notifications !== false} aria-hidden="true">
                <span class="settings-prefs__thumb"></span>
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={preferences.workout_reminders === true}
              class="settings-prefs__row"
              onclick={() => void toggleNotificationPreference('workout_reminders', preferences.workout_reminders !== true)}
            >
              <span class="settings-prefs__label">
                <BellRing class="app-icon-small" aria-hidden="true" />
                <span>Workout reminders</span>
              </span>
              <span class="settings-prefs__switch" class:settings-prefs__switch--on={preferences.workout_reminders === true} aria-hidden="true">
                <span class="settings-prefs__thumb"></span>
              </span>
            </button>

            {#if preferences.workout_reminders === true}
              <div class="settings-prefs__schedule">
                <label class="settings-prefs__time">
                  <span class="settings-prefs__label">
                    <Clock3 class="app-icon-small" aria-hidden="true" />
                    <span>Reminder time</span>
                  </span>
                  <input
                    type="time"
                    value={preferences.reminder_time}
                    aria-label="Reminder time"
                    onchange={(e) => setPreference('reminder_time', (e.currentTarget as HTMLInputElement).value || '18:00')}
                  />
                </label>
                <div class="settings-prefs__days" role="group" aria-label="Reminder days">
                  {#each [{ value: 1, label: 'M' }, { value: 2, label: 'T' }, { value: 3, label: 'W' }, { value: 4, label: 'T' }, { value: 5, label: 'F' }, { value: 6, label: 'S' }, { value: 0, label: 'S' }] as day (day.value)}
                    <button
                      type="button"
                      class="settings-prefs__day"
                      class:settings-prefs__day--on={(preferences.reminder_days ?? []).includes(day.value)}
                      aria-pressed={(preferences.reminder_days ?? []).includes(day.value)}
                      aria-label={day.value === 0 ? 'Sunday' : day.value === 1 ? 'Monday' : day.value === 2 ? 'Tuesday' : day.value === 3 ? 'Wednesday' : day.value === 4 ? 'Thursday' : day.value === 5 ? 'Friday' : 'Saturday'}
                      onclick={() => toggleReminderDay(day.value)}
                    >{day.label}</button>
                  {/each}
                </div>
              </div>
            {/if}

            {#if notificationsAvailable()}
              {#if canShowLive && preciseAlarms !== null}
                <button class="settings-prefs__row" onclick={async()=>{preciseAlarms=await exactAlarmAccess(true);}}>
                  <span class="settings-prefs__label">Precise alarm access</span>
                  <span>{preciseAlarms ? 'Allowed' : 'Allow'} ↗</span>
                </button>
                {#if !preciseAlarms}<p class="settings-prefs__hint">Android may delay rest alerts and scheduled reminders.</p>{/if}
              {/if}
              {#each extraReminders as slot, i}
                <div class="settings-prefs__schedule">
                  <div class="flex items-center gap-2">
                    <select class="min-w-0 flex-1 h-11 bg-app-surface-1 rounded-lg px-2" aria-label={'Reminder '+(i+1)+' type'}
                      value={slot.kind} onchange={e=>changeReminder(i,{...slot,kind:e.currentTarget.value as Reminder['kind']})}>
                      {#each Object.entries(reminderTypes) as [kind,copy]}<option value={kind}>{copy[0]}</option>{/each}
                    </select>
                    <input type="time" class="min-w-0 h-11 bg-app-surface-1 rounded-lg px-1" aria-label={'Reminder '+(i+1)+' time'}
                      value={slot.time} onchange={e=>{if(e.currentTarget.value) changeReminder(i,{...slot,time:e.currentTarget.value});else e.currentTarget.value=slot.time;}} />
                    <button class="h-11 w-11" aria-label={'Remove reminder '+(i+1)} onclick={()=>changeReminder(i,null)}>×</button>
                  </div>
                  <div class="settings-prefs__days" role="group" aria-label={'Reminder '+(i+1)+' days'}>
                    {#each [1,2,3,4,5,6,0] as day}
                      <button class="settings-prefs__day" class:settings-prefs__day--on={slot.days.includes(day)}
                        aria-label={DAY_NAMES[day]} aria-pressed={slot.days.includes(day)}
                        onclick={()=>changeReminderDay(i,slot,day)}>{DAYS[day]}</button>
                    {/each}
                  </div>
                </div>
              {/each}
              {#if extraReminders.length < MAX_REMINDERS}
                <button class="settings-prefs__row" onclick={()=>changeReminder(extraReminders.length,
                  {kind:'weigh',time:'08:00',days:[1,2,3,4,5,6,0]})}>
                  <span class="settings-prefs__label">+ Add timed reminder</span>
                </button>
              {/if}
            {/if}
            {#if notificationPermissionHint}
              <p class="settings-prefs__hint">{notificationPermissionHint}
                {#if notificationsAvailable()}<button class="underline p-2" onclick={()=>{
                  notificationPermissionHint=null;
                  void syncWorkoutReminders(preferences.workout_reminders,preferences.reminder_time,preferences.reminder_days,extraReminders)
                    .then(ok=>{if(!ok)notificationPermissionHint='Check notification access in Android settings.';});
                }}>Retry reminders</button>{/if}
              </p>
            {/if}
          </div>

          {#if currentUser}
            <DataTools library={exerciseLibrary} {units} offline={offlineMode} onimported={async () => { await loadData({ preserveSession: true }); await training.sync(true); }} />
            <ApiAccess offline={offlineMode} />
            <div class="settings-panel-account">
            {#if accountError && !showChangePasswordForm}
              <p class="settings-panel-alert">
                {accountError}
              </p>
            {/if}

            {#if accountCanChangePassword}
              <div class="settings-panel-password"
                class:settings-panel-password--open={showChangePasswordForm}>
                {#if showChangePasswordForm}
                  <button
                    type="button"
                    class="settings-panel-action-btn settings-panel-action-btn--full settings-panel-action-btn--password-cancel"
                    disabled={accountBusy}
                    onclick={toggleChangePasswordForm}
                  >
                    <span class="settings-panel-action-btn__label">
                      <X class="app-icon-small shrink-0 pointer-events-none" aria-hidden="true" />
                      CANCEL
                    </span>
                  </button>
                {:else}
                  <button
                    type="button"
                    class="settings-panel-action-btn settings-panel-action-btn--full
                      {holdCautionDisplayKind === 'delete'
                        ? 'settings-panel-action-btn--hold-caution-delete'
                        : holdCautionDisplayKind === 'signout'
                          ? 'settings-panel-action-btn--hold-caution-signout'
                          : 'settings-panel-action-btn--change-password'}
                      {holdCautionMorphFade && !holdCautionDisplayKind
                        ? 'settings-panel-action-btn--morph'
                        : ''}"
                    disabled={accountBusy || holdCautionKind !== null}
                    aria-live={holdCautionDisplayKind ? 'polite' : undefined}
                    onclick={toggleChangePasswordForm}
                  >
                    {#if holdCautionDisplayKind}
                      <span class="settings-panel-action-btn__caution-msg">{holdCautionMessage}</span>
                    {:else}
                      <span class="settings-panel-action-btn__label">
                        <LockKeyhole class="app-icon-small shrink-0 pointer-events-none" aria-hidden="true" />
                        CHANGE PASSWORD
                      </span>
                    {/if}
                  </button>
                {/if}

                <div
                  class="auth-confirm-reveal"
                  class:auth-confirm-reveal--open={showChangePasswordForm}
                  aria-hidden={!showChangePasswordForm}
                >
                  <div class="auth-confirm-reveal__inner">
                    <form
                      class="settings-panel-password-form"
                      onsubmit={(e) => {
                        e.preventDefault();
                        if (
                          accountBusy ||
                          changePasswordFeedbackLit ||
                          !changePasswordSubmitReady
                        ) {
                          return;
                        }
                        void handleChangePassword();
                      }}
                    >
                      <div class="relative">
                        <Lock class="absolute left-3 top-1/2 -translate-y-1/2 app-icon-small text-app-fg-muted pointer-events-none" />
                        <input
                          type="password"
                          autocomplete="new-password"
                          maxlength={MAX_PASSWORD_LEN}
                          bind:value={changePasswordNew}
                          disabled={accountBusy}
                          placeholder="••••••••"
                          aria-label="New password"
                          class="settings-panel-password-input"
                          oninput={(e) => {
                            clearChangePasswordFeedback();
                            changePasswordNew = sanitizePasswordInput((e.currentTarget as HTMLInputElement).value);
                          }}
                        />
                      </div>
                      <div class="relative">
                        <LockKeyhole class="absolute left-3 top-1/2 -translate-y-1/2 app-icon-small text-app-fg-muted pointer-events-none z-10" />
                        <input
                          type="password"
                          autocomplete="new-password"
                          maxlength={MAX_PASSWORD_LEN}
                          bind:value={changePasswordConfirm}
                          disabled={accountBusy}
                          placeholder=""
                          aria-label="Confirm password"
                          class="settings-panel-password-input"
                          oninput={(e) => {
                            clearChangePasswordFeedback();
                            changePasswordConfirm = sanitizePasswordInput((e.currentTarget as HTMLInputElement).value);
                          }}
                        />
                        {#if !changePasswordConfirm}
                          <span
                            class="absolute left-9 top-1/2 -translate-y-1/2 text-app-caption text-app-fg-disabled pointer-events-none select-none"
                            aria-hidden="true"
                          >••••••••</span>
                        {/if}
                      </div>
                      <div class="auth-submit-crossfade settings-panel-password-save-crossfade">
                        <button
                          type="submit"
                          class="auth-submit-crossfade__layer auth-submit-btn settings-panel-password-save-btn settings-panel-password-save-btn--ready font-black flex items-center justify-center text-center leading-snug
                            {changePasswordSubmitBtnLit ? 'auth-submit-crossfade__layer--lit auth-submit-crossfade__layer--interactive' : ''}
                            {changePasswordFeedbackExiting ? 'auth-submit-crossfade__layer--top' : ''}"
                          disabled={accountBusy || changePasswordFeedbackLit || (!changePasswordSubmitReady && !changePasswordFeedbackExiting)}
                          aria-hidden={!changePasswordSubmitBtnLit}
                          aria-busy={accountBusy}
                          aria-label={accountBusy ? 'Saving password' : 'Save password'}
                          tabindex={changePasswordSubmitBtnLit ? 0 : -1}
                        >
                          {#if accountBusy}
                            <RefreshCw class="app-icon-small shrink-0 animate-spin" aria-hidden="true" />
                          {:else}
                            SAVE PASSWORD
                          {/if}
                        </button>
                        {#if changePasswordCrossfadeShowFeedback}
                          <div
                            role="status"
                            aria-live="polite"
                            class="auth-submit-crossfade__layer auth-submit-btn auth-submit-btn--feedback settings-panel-password-save-btn font-black flex items-center justify-center text-center leading-snug
                              {changePasswordError ? 'auth-submit-btn--error' : 'auth-submit-btn--success'}
                              {changePasswordFeedbackLit ? 'auth-submit-crossfade__layer--lit auth-submit-crossfade__layer--top' : ''}
                              {changePasswordError && changePasswordFeedbackLit ? 'auth-submit-btn--error-nudge' : ''}"
                            title={changePasswordError ?? changePasswordSuccess ?? undefined}
                            ontransitionend={onChangePasswordCrossfadeTransitionEnd}
                          >
                            <span class="auth-submit-btn__feedback flex items-center gap-1.5 min-w-0 max-w-full">
                              {#if changePasswordError}
                                <CircleAlert class="auth-submit-btn__icon app-icon-small shrink-0" aria-hidden="true" />
                              {:else}
                                <CircleCheck class="auth-submit-btn__icon app-icon-small shrink-0" aria-hidden="true" />
                              {/if}
                              <span class="line-clamp-2 min-w-0">{changePasswordError ?? changePasswordSuccess}</span>
                            </span>
                          </div>
                        {/if}
                      </div>
                    </form>
                  </div>
                </div>
              </div>
            {/if}

            <div
              class="settings-panel-actions-reveal"
              class:settings-panel-actions-reveal--open={!showChangePasswordForm}
              aria-hidden={showChangePasswordForm}
            >
              <div class="settings-panel-actions-reveal__inner">
                <div class="settings-panel-actions">
                  <button
                    type="button"
                    title="Hold 2s to sign out"
                    class="settings-panel-action-btn {signOutTapPulseActive ? 'hold-skip-tap-pulse' : signOutProgress > 0 ? 'settings-panel-action-btn--signout-active' : 'settings-panel-action-btn--signout'}"
                    disabled={accountBusy || showChangePasswordForm}
                    tabindex={showChangePasswordForm ? -1 : 0}
                    onmousedown={startSignOutHold}
                    onmouseup={stopSignOutHold}
                    onmouseleave={stopSignOutHold}
                    ontouchstart={startSignOutHold}
                    ontouchend={stopSignOutHold}
                    ontouchcancel={stopSignOutHold}
                    onanimationend={onSignOutTapPulseEnd}>
                    <div class="settings-panel-action-btn__fill settings-panel-action-btn__fill--signout" style="width: {signOutProgress}%;"></div>
                    <span class="settings-panel-action-btn__label">
                      <LogOut class="app-icon-small shrink-0 pointer-events-none" aria-hidden="true" />
                      {accountBusy ? '…' : 'SIGN OUT'}
                    </span>
                  </button>

                  <button
                    type="button"
                    title="Hold 4s to delete account and all data"
                    class="settings-panel-action-btn {deleteAccountTapPulseActive ? 'hold-cancel-tap-pulse' : deleteAccountProgress > 0 ? 'settings-panel-action-btn--delete-active' : 'settings-panel-action-btn--delete'}"
                    disabled={accountBusy || showChangePasswordForm}
                    tabindex={showChangePasswordForm ? -1 : 0}
                    onmousedown={startDeleteAccountHold}
                    onmouseup={stopDeleteAccountHold}
                    onmouseleave={stopDeleteAccountHold}
                    ontouchstart={startDeleteAccountHold}
                    ontouchend={stopDeleteAccountHold}
                    ontouchcancel={stopDeleteAccountHold}
                    onanimationend={onDeleteAccountTapPulseEnd}>
                    <div class="settings-panel-action-btn__fill settings-panel-action-btn__fill--delete" style="width: {deleteAccountProgress}%;"></div>
                    <span class="settings-panel-action-btn__label">
                      <Trash2 class="app-icon-small shrink-0 pointer-events-none" aria-hidden="true" />
                      {accountBusy ? '…' : 'DELETE'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
            </div>
          {/if}
        </div>
      </div>
    </div>
  {/if}

  <!-- Update available prompt (Android sideload self-update).
       Only rendered after logged in + data loaded + main menu visible.
       On website: Ctrl+click the left footer text to manually trigger the demo.
  -->
  {#if showUpdatePrompt && updateInfo && !bootOverlayVisible && (currentUser || !isNativeApp())}
    <div
      class="settings-panel-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Update available"
      tabindex="-1"
      transition:fade={{ duration: OVERLAY_MS }}
    >
      <div
        class="settings-panel-dialog rounded-xl border border-app-outline-subtle bg-app-surface-1 shadow-xl overflow-hidden text-left"
        in:menuPanelIn
        out:menuPanelOut
      >
        <div class="settings-panel-header">
          <div class="settings-panel-header__title">
            <div class="settings-panel-brand" aria-hidden="true">
              <span class="settings-panel-brand__lift">LIFT</span>
              <span class="settings-panel-brand__dash">—</span>
              <span class="settings-panel-brand__tracker">TRACKER</span>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              aria-label="Close"
              class="settings-panel-header__close"
              disabled={updateInstalling}
              onclick={closeUpdatePrompt}
            >
              <X class="app-icon-small" />
            </button>
          </div>
        </div>

        <div class="settings-panel-body text-app-micro leading-snug">
          <!-- Version comparison -->
          <div class="flex flex-col items-center text-center">
            <div class="inline-flex items-center gap-1.5 rounded-full bg-emerald-950/60 px-3 py-0.5 text-emerald-400 text-app-micro font-medium tracking-[1.5px]">
              UPDATE AVAILABLE
              {#if updateInfo.size}
                · {(updateInfo.size / 1024 / 1024).toFixed(1)} MB
              {/if}
            </div>

            <div class="mt-2 flex items-center gap-3">
              <!-- Current version -->
              <div class="flex flex-col items-center">
                <div class="font-mono text-base text-app-fg-secondary tabular-nums">v{APP_VERSION}</div>
              </div>

              <div class="text-emerald-500 text-2xl leading-none">→</div>

              <!-- New version -->
              <div class="flex flex-col items-center">
                <div class="font-mono text-base font-semibold text-emerald-400 tabular-nums">v{updateInfo.version}</div>
              </div>
            </div>
          </div>

          {#if updateInfo.notes}
            <div class="mt-3">
              <div class="mb-1 text-app-micro font-medium tracking-[1px] text-app-fg-muted">WHAT'S NEW</div>
              <div class="max-h-40 overflow-auto overscroll-contain rounded-md border border-app-outline-subtle bg-app-surface-0 p-2.5 text-app-micro leading-snug text-app-fg-secondary-strong markdown-content no-scrollbar">
                {#if updateNotesHtml}{@html updateNotesHtml}{:else}<span class="text-app-fg-muted" role="status">Preparing release notes…</span>{/if}
              </div>
            </div>
          {:else}
            <p class="mt-3 text-center text-app-fg-secondary">A new version of Lift Tracker is ready.</p>
          {/if}

          {#if updateError && !updateInstalling}
            <p class="settings-panel-alert mt-2">{updateError}</p>
          {/if}

          <div class="mt-3 min-h-[1.75rem] flex items-center">
            {#if !updateInstalling}
              <span class="block text-center text-app-micro text-app-fg-secondary">Install to receive the latest features and fixes.</span>
            {:else if updateInstalling}
              {#if !isWaitingForUpdatePermission}
                <div class="flex items-center gap-2 w-full">
                  <div class="flex-1 h-1.5 rounded-md bg-app-surface-3 overflow-hidden">
                    <div
                      class="h-1.5 bg-emerald-500 transition-[width] duration-75"
                      style="width: {updateDownloadProgress}%"
                    ></div>
                  </div>
                  <span class="text-app-micro text-app-fg-secondary tabular-nums w-8 text-right">{updateDownloadProgress}%</span>
                </div>
              {/if}
              {#if updateError}
                <p class="mt-1.5 text-app-micro text-amber-400">{updateError}</p>
              {/if}
            {/if}
          </div>

          <div class="mt-3 grid grid-cols-1 gap-2">
            <button
              type="button"
              class={updateInstalling && !updateError 
                ? "settings-panel-action-btn settings-panel-action-btn--full pointer-events-none opacity-70 border-app-outline-subtle text-app-fg-secondary"
                : "settings-panel-action-btn settings-panel-action-btn--full settings-panel-action-btn--update-primary"}
              disabled={updateInstalling && !updateError}
              onclick={startUpdateInstall}
            >
              <span class="settings-panel-action-btn__label font-bold tracking-[0.5px]">
                {!updateInstalling ? "INSTALL UPDATE" : (updateError ? "INSTALL" : "Installing…")}
              </span>
            </button>
            {#if updateInstalling && updateError}
              <button
                type="button"
                class="settings-panel-action-btn settings-panel-action-btn--full"
                onclick={openGitHubReleases}
              >
                <span class="settings-panel-action-btn__label">Download manually from GitHub</span>
              </button>
            {/if}
          </div>
        </div>
      </div>
    </div>
  {/if}

  <!-- Post-update "what's new" / changelog. Shown once on first launch after installing a new version.
       Only rendered after logged in + data loaded + main menu visible.
       On website: Ctrl+click the right footer text to manually trigger the demo.
  -->
  {#if showPostUpdate && !bootOverlayVisible && (currentUser || !isNativeApp())}
    <div
      class="settings-panel-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="App updated"
      tabindex="-1"
      transition:fade={{ duration: OVERLAY_MS }}
    >
      <div
        class="settings-panel-dialog rounded-xl border border-app-outline-subtle bg-app-surface-1 shadow-xl overflow-hidden text-left"
        in:menuPanelIn
        out:menuPanelOut
      >
        <div class="settings-panel-header">
          <div class="settings-panel-header__title">
            <div class="settings-panel-brand" aria-hidden="true">
              <span class="settings-panel-brand__lift">LIFT</span>
              <span class="settings-panel-brand__dash">—</span>
              <span class="settings-panel-brand__tracker">TRACKER</span>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              aria-label="Close"
              class="settings-panel-header__close"
              onclick={closePostUpdate}
            >
              <X class="app-icon-small" />
            </button>
          </div>
        </div>

        <div class="settings-panel-body text-app-micro leading-snug">
          <!-- Version / heading -->
          <div class="flex flex-col items-center text-center">
            <div class="inline-flex items-center gap-1.5 rounded-full bg-emerald-950/60 px-3 py-0.5 text-emerald-400 text-app-micro font-medium tracking-[1.5px]">
              UPDATED
              <Check class="app-icon-small" />
            </div>

            <div class="mt-2 flex items-center gap-3">
              <!-- Updated version -->
              <div class="flex flex-col items-center">
                <div class="font-mono text-base font-semibold text-emerald-400 tabular-nums">v{postUpdateVersion}</div>
              </div>
            </div>
          </div>

          {#if postUpdateNotes}
            <div class="mt-3">
              <div class="mb-1 text-app-micro font-medium tracking-[1px] text-app-fg-muted">WHAT'S NEW</div>
              <div class="max-h-44 overflow-auto rounded-md border border-app-outline-subtle bg-app-surface-0 p-2 text-app-micro leading-snug text-app-fg-secondary-strong markdown-content no-scrollbar">
                {#if postUpdateNotesHtml}{@html postUpdateNotesHtml}{:else}<span class="text-app-fg-muted" role="status">Preparing release notes…</span>{/if}
              </div>
              <span class="mt-2 block text-center text-app-micro text-app-fg-secondary">Thanks for staying up to date!</span>
            </div>
          {:else}
            <p class="mt-3 text-center text-app-fg-secondary">You’re now running the latest version.</p>
          {/if}

          <div class="mt-3 grid grid-cols-1 gap-2">
            <button
              type="button"
              class="settings-panel-action-btn settings-panel-action-btn--full settings-panel-action-btn--update-primary"
              onclick={closePostUpdate}
            >
              <span class="settings-panel-action-btn__label font-bold tracking-[0.5px]">GOT IT</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  {/if}

  {#snippet bootScreen()}
    <div class="launch" role="status">
      <Brand />
      <p>{bootMessage}</p>
      {#if currentUser && (bootMessage.includes('connection') || bootMessage.includes('retrying'))}
        <button class="starter-button" onclick={() => { cancelLoadRetry(); void loadData(); }}>Retry now</button>
      {/if}
    </div>
  {/snippet}

  <div class="app-stage flex-1 flex flex-col min-h-0 w-full relative overflow-hidden">
  {#if currentUser && desktop.current && !isNativeApp()}
    <div class="desk-column">
      <TrainingDesk active={showOverview ? 'Overview'
        : currentView === 'stats' ? ({ insights: 'Progress', history: 'History', body: 'Body', tracked: 'Metrics' })[statsTab]
        : currentView === 'routines_menu' ? 'Routines'
        : currentView === 'edit_stats' ? 'Metrics'
        : currentView === 'track' ? '' : 'Schedule'}
        today={REAL_TODAY_STR} logs={weekLogs} account={accountDisplayName}
        busy={starterBusy || workoutState === 'active' || finishSyncPending || !['track','stats'].includes(currentView)}
        plan={preloadedRoutineList.find(row => row.id === activeRoutineId)?.name ?? 'No routine selected'}
        navigate={navigateDesk} select={reviewDay} />
    </div>
  {/if}
  <div class="app-stage-scroll flex-1 min-h-0 flex flex-col overflow-hidden">
  <div
    class="app-stage-reveal app-stack-gap flex flex-col flex-1 min-h-0 w-full overflow-hidden"
    class:app-stage-reveal--active={stageRevealActive}
  >
  {#if currentUser && showOverview}
    <Overview plan={activeRoutineName} days={upcomingDays} logs={weekLogs} today={REAL_TODAY_STR}
      cycle={activeRoutineIsCycle ? activeRoutineMeta?.cycle_length + '-day cycle' : 'Weekly routine'}
      weight={bodyReadings.length ? formatBodyMass(bodyReadings[0].weight_kg, preferences.body_units) : ''}
      navigate={navigateDesk} select={reviewDay} offline={offlineMode} />
  {:else if currentUser}
  <div class:desk-editor={currentView !== 'track'} class="app-stage-sticky app-stack-gap shrink-0 flex flex-col">
  <!-- Week box: collapsible header + compact day strip -->
  <div
    class="week-calendar-swipe rounded-xl border border-app-outline-subtle bg-app-surface-1 overflow-hidden"
    use:horizontalSwipe={{
      onSwipeLeft: goNextDay,
      onSwipeRight: goPrevDay,
      disabled: () => weekCalendarLocked,
    }}
  >
    <div class="flex items-center gap-2 min-h-8 px-2 py-1.5 border-b border-app-outline-subtle bg-app-surface-0 text-app-micro tracking-[1px]">
      <button
        type="button"
        title="Account and settings"
        aria-label="Account and settings"
        class="avatar-control w-8 h-8 shrink-0 rounded-md bg-emerald-950/40 flex items-center justify-center hover:bg-emerald-900/40 transition"
        onclick={(e) => { e.stopPropagation(); openSettingsPanel(); }}
      >
        {#key avatarSeed}
          <GeneratedAvatar userId={currentUser.id} seed={avatarSeed} size={26} rounded={2} className="rounded" />
        {/key}
      </button>
      <div class="flex-1 flex items-center gap-2 min-w-0">
        <button
          type="button"
          class="flex-1 flex items-center gap-2 min-w-0 py-0.5 -my-0.5 px-1 rounded-md transition-colors {weekCalendarLocked ? 'text-app-fg-disabled cursor-default' : 'text-app-fg-muted hover:text-app-fg-secondary-strong hover:bg-app-surface-2'}"
          onclick={toggleWeekCalendar}
          disabled={weekCalendarLocked || !activeRoutineId}
          aria-expanded={!weekCalendarDisplayCollapsed}
          aria-disabled={weekCalendarLocked}
          title={weekCalendarLocked ? 'Week calendar locked during workout' : weekCalendarCollapsed ? 'Expand week' : 'Collapse week'}
        >
          <span class="min-w-0 flex-1 truncate text-left leading-none font-bold text-app-fg-secondary-strong pointer-events-none">{weekBarLabel}</span>
          {#if !weekCalendarLocked && activeRoutineId}
            {#if weekCalendarDisplayCollapsed}
              <ChevronDown class="app-icon-small shrink-0 text-app-fg-secondary pointer-events-none" aria-hidden="true" />
            {:else}
              <ChevronUp class="app-icon-small shrink-0 text-app-fg-secondary pointer-events-none" aria-hidden="true" />
            {/if}
          {/if}
        </button>
        <span class="header-clock-group shrink-0">
          {#if offlineMode}
            <span class="offline-chip" role="status" title="Showing saved data — changes sync when you're back online">OFFLINE</span>
          {/if}
          <HeaderClock />
          <span class="db-io-dot" class:db-io-dot--active={dbIoFlash && !offlineMode}
            class:db-io-dot--offline={offlineMode} aria-hidden="true"></span>
        </span>
      </div>
    </div>
    <div
      class="week-calendar-panel grid"
      class:week-calendar-panel--open={!weekCalendarDisplayCollapsed}
      class:week-calendar-panel--closing={weekCalendarClosing}
      style="grid-template-rows: {weekCalendarDisplayCollapsed ? '0fr' : '1fr'}"
    >
      <div class="overflow-hidden min-h-0 {weekCalendarDisplayCollapsed ? 'pointer-events-none' : ''}">
        <div class="flex items-stretch">
          <button 
            class="w-8 shrink-0 flex items-center justify-center bg-app-surface-1 border-r border-app-outline-subtle text-app-fg-secondary hover:text-app-fg-primary active:bg-app-surface-0 transition disabled:opacity-40"
            onclick={goPrevWeek}
            title="Previous week"
            disabled={workoutState === 'active'}
          >
            <ChevronLeft class="app-icon-small" />
          </button>
          <div
            class="day-strip grid grid-cols-7 gap-0.5 flex-1 min-w-0 bg-app-surface-1 p-1 {weekCalendarClosing
              ? 'week-calendar-closing'
              : !weekCalendarDisplayCollapsed
                ? 'week-calendar-open'
                : ''}"
          >
            {#each weekDayData as data (data.dayInfo.key)}
              {@const d = data.dayInfo}
              <button 
                aria-pressed={data.isSelected} aria-current={data.isRealToday ? "date" : undefined}
                class="day-btn aspect-square w-full flex flex-col items-center justify-center gap-0 rounded-md text-app-micro font-bold tracking-wide border-none bg-transparent text-app-fg-disabled hover:text-app-fg-primary relative origin-center {data.dynamicClasses}"
                onclick={() => selectDate(d.date)}
                disabled={workoutState === 'active'}
                title={DAY_NAMES[d.weekday] + ' ' + d.key}
              >
                <div class="flex flex-col items-center justify-center leading-none">
                  <span class="text-app-micro font-bold tracking-[1px] {data.isSelected ? 'opacity-100' : 'opacity-60'}">{d.letter}</span>
                  <span class="text-app-caption font-black tabular-nums leading-none">{d.num}</span>
                </div>
                {#if data.isSelected}
                  <span class="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-px bg-current rounded-full"></span>
                {/if}
                {#if data.dayHasWorkoutLog && !data.isSelected && !data.isRealToday}
                  <span class="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-0.5 h-0.5 rounded-full bg-[var(--w-yellow-fg)] opacity-60"></span>
                {/if}
              </button>
            {/each}
          </div>
          <button 
            class="w-8 shrink-0 flex items-center justify-center bg-app-surface-1 border-l border-app-outline-subtle text-app-fg-secondary hover:text-app-fg-primary active:bg-app-surface-0 transition disabled:opacity-40"
            onclick={goNextWeek}
            title="Next week"
            disabled={workoutState === 'active'}
          >
            <ChevronRight class="app-icon-small" />
          </button>
        </div>
      </div>
    </div>
  </div>

  {#if ctaBarVisible && currentView === 'track' && workoutState === 'active'}
    <div class="app-stage-cta live-actions shrink-0">
      {@render ctaBar(ctaBarEditorDisabled)}
    </div>
  {/if}
  </div>

  <div class="app-stage-body flex-1 min-h-0 flex flex-col overflow-hidden min-w-0">
  {#key currentView}
  <div
    class="app-view-shell flex flex-col flex-1 min-h-0 min-w-0 overflow-hidden"
    in:menuViewIn
    out:menuViewOut
  >
  {#if currentView === 'track'}
    {@const isPast = selectedDateStr < REAL_TODAY_STR && !isViewingToday}
    {@const hasLog = !!viewedLog}
    {@const isRestLog = hasLog && viewedLog.workout_snapshot?.is_rest}
    {@const isLoggedRest = !!viewedLog && viewedLog.workout_snapshot?.is_rest}
    {@const restSubText = isLoggedRest 
      ? (isPast ? pastRestSubLabel : `LOGGED FOR ${selectedDayLabel}`) 
      : `NO TEMPLATE ASSIGNED FOR ${selectedDayLabel}`}

    <div class="track-view flex flex-col flex-1 min-h-0 overflow-hidden min-w-0">
    {#each waitingFinishes as item (item.date)}
      <div class="waiting-finish" role="status">
        <p><strong>{item.template.name}, {shortDateLabel(item.date)}</strong>
          {item.refused ? `Not saved to your account: ${item.refused}` : 'Saved on this device. It syncs when you are back online.'}</p>
        <button type="button" onclick={() => retryFinish(item)}>{item.refused ? 'Try again' : 'Sync now'}</button>
        {#if item.refused}<button type="button" onclick={() => discardFinish(item)}>Discard</button>{/if}
      </div>
    {/each}
    {#if isSelectedDayLogLoading}
      <div class="flex flex-col items-center justify-center py-16 px-2 text-center text-app-fg-muted">
        <RefreshCw class="app-icon-nav animate-spin mb-3 opacity-70" aria-hidden="true" />
        <div class="text-app-micro uppercase tracking-[2px]">Loading day…</div>
      </div>
    {:else if isSelectedDayLogError}
      <div class="flex flex-col items-center justify-center py-16 px-2 text-center text-app-fg-muted gap-3">
        <CircleAlert class="app-icon-nav opacity-70" aria-hidden="true" />
        <div class="text-app-micro uppercase tracking-[2px]">Could not load this day</div>
        <button
          type="button"
          class="h-9 px-4 rounded-lg border border-app-outline text-app-micro font-black tracking-[0.12em] text-app-fg-secondary-strong hover:border-zinc-500 hover:text-app-fg-primary transition-colors"
          onclick={retrySelectedDayLog}
        >
          RETRY
        </button>
      </div>
    {:else if isPastUnloggedWorkoutDay}
      <!-- UNLOGGED: past day with no saved log (incl. every day before account existed) -->
      <div class="flex flex-col items-center justify-center py-10 px-2 gap-6">
        <!-- Hero icon -->
        <div class="w-20 h-20 rounded-2xl bg-app-surface-1 border border-app-outline-subtle flex items-center justify-center transition-all duration-200 hover:border-app-outline">
          <FileX class="size-10 text-app-fg-secondary" />
        </div>

        <div class="text-center">
          <div class="text-3xl font-semibold tracking-[-0.02em] text-app-fg-primary">UNLOGGED</div>
          <div class="text-app-micro uppercase tracking-[2px] text-app-fg-muted mt-1">{unloggedHeroLine}</div>
        </div>

        <!-- Week overview — tap to open routine editor -->
        <button
          type="button"
          class="app-hero-panel rounded-xl border border-transparent p-1 -m-1 transition-all duration-150 hover:border-app-outline hover:bg-app-surface-1/50 cursor-pointer"
          onclick={() => enterRoutineBuilder({ fromWeeklyPlan: true })}
          title="Open routine editor"
        >
          <div class="text-app-micro uppercase tracking-[1.5px] text-app-fg-muted mb-2 text-center pointer-events-none">{activeRoutineIsCycle ? 'CYCLE PLAN' : 'WEEKLY PLAN'}</div>
          <div class="grid grid-cols-7 gap-1 pointer-events-none">
            {#each weekPlan as d, i}
              {@const PlanIcon = getItemIcon(d.icon)}
              <div class="flex flex-col items-center gap-0.5 transition-all duration-150">
                <div class="text-app-micro font-medium {i === TODAY_WEEKDAY ? 'text-app-fg-primary' : 'text-app-fg-secondary'}">{d.day}</div>
                <div
                  class="w-full aspect-square rounded-lg flex items-center justify-center transition-all duration-150 {d.color ? 'border' : 'bg-app-surface-3 border border-app-outline'}"
                  style={d.color ? `background-color: color-mix(in srgb, ${d.color} 12%, #141414); border-color: ${d.color};` : ''}
                >
                  {#if d.hasTemplate}
                    <PlanIcon class="app-icon-nav" style={d.color ? `color: ${d.color}` : ''} strokeWidth={ITEM_ICON_STROKE} />
                  {:else}
                    <Bed class="app-icon-nav text-app-fg-muted" />
                  {/if}
                </div>
              </div>
            {/each}
          </div>
          <div class="text-center text-app-micro text-app-fg-muted mt-2 pointer-events-none">
            {weekPlan.filter(d => d.hasTemplate).length} training • {weekPlan.filter(d => !d.hasTemplate).length} rest
          </div>
        </button>
      </div>
    {:else if templates.length === 0 && !activeRoutineId}
      <!-- First-run guide: one clear next action with just enough context to make the builder feel familiar. -->
      <div class="first-run-onboarding">
        <Brand />
        <div class="first-run-onboarding__heading">
          <p>GETTING STARTED</p>
          <h1>Start your first week</h1>
          <span>Make your own plan or try three full-body sessions a week, starting today.</span>
        </div>
        <div class="starter-card">
          <div class="starter-card__head"><strong>Full body</strong><span>11 SETS</span></div>
          <div class="starter-days">
            {#each Array(7) as _, offset}
              <span class:training={[0,2,4].includes(offset)}>{['Su','Mo','Tu','We','Th','Fr','Sa'][(REAL_TODAY.getDay()+offset)%7]}</span>
            {/each}
          </div>
          <p>Squat · Push-up · Dumbbell row · Plank</p>
          <button type="button" disabled={starterBusy || offlineMode} class="starter-button" onclick={startWithExample}>
            {starterBusy ? 'Setting up…' : 'Use this routine'}
          </button>
        </div>
        {#if templateError}
          <p class="text-app-caption text-red-300 leading-snug" role="alert">{templateError}</p>
        {/if}
        {#if !activeRoutineId}
        <button 
          type="button"
          class="first-run-onboarding__cta app-primary-cta rounded-xl font-sans font-black text-app-caption tracking-[0.12em] bg-white text-black border-2 border-transparent transition-all duration-150 hover:brightness-110 disabled:opacity-50 flex items-center justify-center"
          disabled={!currentUser || starterBusy || offlineMode}
          onclick={() => {
            if (workoutState === 'active') return;
            const tempId = `temp-routine-${Date.now()}`;
            activeRoutineId = tempId;
            currentView = 'swap_template';
            templateError = null;
            templateErrorFading = false;
            editingRoutineTemplateNameId = null;
            routineTemplateNameEditOriginal = null;
            builderAssignments = {};
            builderEditingDay = selectedWeekday;
            refreshRoutinesPreload();
            void ensureActiveRoutineId();
          }}>
          BUILD MY OWN
        </button>
        {/if}
        <p class="first-run-onboarding__note">{offlineMode ? 'Connect to create a routine' : 'Weekly or 1–28 day cycles · editable anytime'}</p>
      </div>
    {:else if ((isRestLog || isLoggedRest) || isScheduledRestDay) && !hasViewedWorkoutLog}
      <!-- REST DAY: scheduled rest or logged rest — never when a real workout log exists -->
      <div class="flex flex-col items-center justify-center py-10 px-2 gap-6">
        <!-- Hero icon -->
        <div class="w-20 h-20 rounded-2xl bg-app-surface-1 border border-app-outline-subtle flex items-center justify-center transition-all duration-200 hover:border-app-outline {isFuture && !isRestLog ? 'opacity-80' : ''}">
          <Bed class="size-10 text-app-fg-muted" />
        </div>

        <div class="text-center {isFuture && !isRestLog ? 'opacity-80' : ''}">
          <div class="text-3xl font-semibold tracking-[-0.02em] text-app-fg-primary">REST DAY</div>
          <div class="text-app-micro uppercase tracking-[2px] text-app-fg-muted mt-1">
            {restSubText}
          </div>
        </div>

        <!-- Week overview — tap to open routine editor (shown on rest days too for schedule context) -->
        <button
          type="button"
          class="app-hero-panel rounded-xl border border-transparent p-1 -m-1 transition-all duration-150 hover:border-app-outline hover:bg-app-surface-1/50 cursor-pointer"
          onclick={() => enterRoutineBuilder({ fromWeeklyPlan: true })}
          title="Open routine editor"
        >
          <div class="text-app-micro uppercase tracking-[1.5px] text-app-fg-muted mb-2 text-center pointer-events-none">{activeRoutineIsCycle ? 'CYCLE PLAN' : 'WEEKLY PLAN'}</div>
          <div class="grid grid-cols-7 gap-1 pointer-events-none">
            {#each weekPlan as d, i}
              {@const PlanIcon = getItemIcon(d.icon)}
              <div class="flex flex-col items-center gap-0.5 transition-all duration-150">
                <div class="text-app-micro font-medium {i === TODAY_WEEKDAY ? 'text-app-fg-primary' : 'text-app-fg-secondary'}">{d.day}</div>
                <div
                  class="w-full aspect-square rounded-lg flex items-center justify-center transition-all duration-150 {d.color ? 'border' : 'bg-app-surface-3 border border-app-outline'}"
                  style={d.color ? `background-color: color-mix(in srgb, ${d.color} 12%, #141414); border-color: ${d.color};` : ''}
                >
                  {#if d.hasTemplate}
                    <PlanIcon class="app-icon-nav" style={d.color ? `color: ${d.color}` : ''} strokeWidth={ITEM_ICON_STROKE} />
                  {:else}
                    <Bed class="app-icon-nav text-app-fg-muted" />
                  {/if}
                </div>
              </div>
            {/each}
          </div>
          <div class="text-center text-app-micro text-app-fg-muted mt-2 pointer-events-none">
            {weekPlan.filter(d => d.hasTemplate).length} training • {weekPlan.filter(d => !d.hasTemplate).length} rest
          </div>
        </button>

        {#if isViewingToday && !isLoggedRest && workoutState === 'idle' && trainableTemplates.length}
          <button type="button" class="train-anyway" onclick={() => (dayPickerOpen = true)}>Train today anyway</button>
        {/if}
        {#if isLoggedRest}
          <div class="text-app-micro text-center text-app-fg-muted">This day was logged as a rest day. <button class="text-red-400 hover:text-red-500 underline" onclick={() => undoRestLog(selectedDateStr)}>undo</button></div>
        {/if}
      </div>
    {:else}
      <!-- Template box on main screen (supports historical past logged workouts even if current schedule has no template for the day, for edge cases like deleted templates) -->
      {@const useHistorical = isPast && viewedLog && !viewedLog.workout_snapshot?.is_rest && !logIsSkipped(viewedLog)}
      {@const dispTemplate = shownTemplate}
      {@const exCount = (dispTemplate?.exercises || []).length}
      {@const setCount = (dispTemplate?.exercises || []).reduce((sum: number, ex: any) => sum + (ex.target_sets || 0), 0)}
      {@const estSecs = estimateSessionDuration(dispTemplate?.exercises || [])}
      {@const estTime = formatDurationHrsMins(estSecs)}
      {@const tickStatus = headerOutcomeCompletion()}
      {@const workoutTickVisible =
        showWorkoutHeaderOutcomeIcon() && (tickStatus === 'green' || tickStatus === 'yellow')}
      {@const workoutCrossVisible = showWorkoutHeaderCross()}
      {@const headerSkipped = headerSurfaceStatus === 'skipped'}
      {@const showHeaderTimers = headerTimerInDom}
      {@const liveTplForColor = dispTemplate?.id ? templates.find((t) => t.id === dispTemplate.id) : null}
      {@const dispTplColorHex = getTemplateColor(
        typeof liveTplForColor?.color === 'number'
          ? liveTplForColor.color
          : typeof dispTemplate?.color === 'number'
            ? dispTemplate.color
            : DEFAULT_TEMPLATE_COLOR,
      )}
      <div class="track-workout-shell app-stack-gap flex flex-col flex-1 min-h-0 overflow-hidden">
      <div class="track-workout-header app-stack-gap shrink-0 flex flex-col">
      {#if templateSaveError}
        <p class="text-app-micro text-red-300 leading-snug px-2.5 py-2 rounded-lg border border-red-900/50 bg-red-950/30">{templateSaveError}</p>
      {/if}
      <div use:horizontalSwipe={{ onSwipeLeft: goNextDay, onSwipeRight: goPrevDay, disabled: () => weekCalendarLocked }}>
        <SessionHeader
          label={workoutLabel}
          name={dispTemplate?.name || 'Workout'}
          color={dispTplColorHex}
          status={headerSkipped ? 'skipped' : headerSurfaceStatus === 'green' ? 'green' : headerSurfaceStatus === 'yellow' ? 'yellow' : 'neutral'}
          outcome={workoutCrossVisible ? 'skipped' : workoutTickVisible ? 'done' : null}
          badge={!useHistorical && isUntouchedDay ? 'untouched' : !useHistorical && isPerfectDay ? 'perfect' : null}
          details={`${exCount} ${exCount === 1 ? 'exercise' : 'exercises'} • ${setCount} sets${estTime ? ` • ~${estTime}` : ''}`}
          dim={isFuture}
          timer={showHeaderTimers ? { minutes: headerTimerMinutes, seconds: headerTimerSecondsPart, shown: headerTimerShown } : null}
          progress={{ ...setCounts, color: useHistorical ? 'var(--w-green-fg)' : progressBarColor, complete: !!useHistorical }}
          editable={showHeaderEditActions}
          onRoutine={() => enterRoutineBuilder()}
          onEdit={() => openTemplateEditor()}
        />
      </div>
      </div>

      {#if workoutExercisesEditable && setCounts.done === 0}
        <p class="set-guide">Tap a set to edit. Hold to log the target. Tap a name for loads, history and swaps.</p>
      {/if}
      <!-- Exercises in one shared box separated by horizontal dividers, with list numbers on left (like editor list) -->
      <!-- Outer scroll scroller; card border lives on a non-overflow shell so radius corners aren't clipped. -->
      <div
        class="track-workout-exercises flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar"
        use:scrollEdgeFade
      >
      {#if workoutExercisesEditable || (isViewingToday && workoutState === 'idle') || shownLog}
        <div class="day-tools">
          {#if workoutExercisesEditable}
            <button type="button" onclick={() => { sheetError = null; sessionSheetOpen = true; }}>Adjust this session</button>
          {:else if shownLog}
            <button type="button" onclick={() => showLog(shownLog!)}>Summary{detailed && !isWaiting(shownLog.workout_date) ? ' and edits' : ''}</button>
          {:else}
            <button type="button" onclick={() => (dayPickerOpen = true)}>{daySwap ? 'Changed for today' : 'Change workout'}</button>
          {/if}
        </div>
      {/if}
      <div
        class="track-ex-list {isFuture ? 'opacity-80' : ''} {headerSkipped
          ? 'track-ex-list--skipped'
          : ''}"
      >
        <div class="track-ex-list__clip">
        {#each (dispTemplate?.exercises || []) as exercise, index}
          {@const status = getExerciseStatus(exercise)}
          {@const exRed = headerSkipped || status === 'skipped'}
          {@const exSurfaceClass = exRed
            ? 'status-surface--skipped'
            : status === 'green'
              ? 'status-surface--green'
              : status === 'yellow'
                ? 'status-surface--yellow'
                : 'status-surface--neutral'}
          {@const isTimeEx = exercise.exercise_type === 'time'}
          {@const hasActiveTimerThis = isViewingToday && isTimeEx && activeTimerExerciseId === exercise.id && activeTimerSetIndex !== null}
          {@const hasActiveRestThis = isViewingToday && activeRestExerciseId === exercise.id && activeRestSetIndex !== null}
          {@const isFadingToRestThis = isViewingToday && restFadeExerciseId === exercise.id && restFadeSetIndex !== null}
          {@const activeRestOrFadeId = activeRestExerciseId ?? restFadeExerciseId}
          {@const hasActiveRestElsewhere = isViewingToday && activeRestOrFadeId != null && activeRestOrFadeId !== exercise.id}
          {@const timeTotal = isTimeEx ? (exercise.target_minutes * 60 + exercise.target_seconds) : 0}
          {@const logSrc = isViewingToday ? todayLog : viewedLog}
          {@const isDoneViewed = !!logSrc?.workout_snapshot?.exercises && (isViewingToday ? (workoutState === 'done') : true)}
          {@const loggedEx = isDoneViewed ? getLoggedEx(logSrc, exercise.id) as WorkoutSnapshotExercise | null : null}
          {@const shownWeight = loggedEx?.weight_before ?? exercise.current_weight ?? null}
          {@const displayCurrentWeight = shownWeight !== null ? formatLoad(shownWeight, units, false) : null}
          {@const extraSets = workoutExercisesEditable || useLiveSessionTracking() ? sessionDetail.extra[exercise.id] ?? 0 : Math.max(0, (loggedEx?.sets?.length ?? 0) - exercise.target_sets)}
          {@const lastTime = workoutExercisesEditable ? lastTimeLine(exercise) : ''}
          {@const isSupersetWithNext =
            Array.isArray((dispTemplate as any)?.superset_with_next) &&
            ((dispTemplate as any).superset_with_next as string[]).includes(exercise.id)}
          <div
            id={"exercise-" + exercise.id}
            class:next-exercise={upcoming?.exercise.id === exercise.id}
            class="track-ex-row p-3 flex gap-1 min-w-0 status-surface status-surface--row {exSurfaceClass} {(hasActiveRestThis || isFadingToRestThis) ? '!bg-orange-900 text-orange-200' : ''} {hasActiveRestElsewhere ? 'opacity-70' : ''} {isFadingToRestThis ? 'transition-colors duration-1000' : ''} {workoutExercisesEditable ? 'hover:brightness-110' : ''} {index > 0 ? (exRed ? 'border-t border-[color:var(--w-skipped-border)]' : 'border-t border-app-outline-subtle') : ''}"
          >
            <!-- list number on left: boxed, vertically centered in strip, slightly larger -->
            <div
              class={`exercise-index w-6 flex-shrink-0 flex items-center justify-center rounded-sm text-app-micro font-medium status-surface ${exSurfaceClass} ${(hasActiveRestThis || isFadingToRestThis) ? (isFadingToRestThis ? 'transition-colors duration-1000 ' : '') + '!bg-orange-800 text-orange-400' : ''} ${exRed ? 'text-current' : 'text-app-fg-secondary'}`}
            >
              {String(index + 1).padStart(2, '0')}
            </div>
            <div class="flex-1 min-w-0 flex flex-col gap-1.5 {hasActiveRestThis ? 'text-orange-200' : ''}">
              <div class="ex-top flex justify-between gap-3 {isTimeEx ? 'ex-top--time items-center' : 'items-start'}">
              <div class="flex-1 pr-2 min-w-0">
                <div class="ex-name-row {workoutExercisesEditable ? 'hover:brightness-110' : ''}">
                  {#if exercise.exercise_type === 'reps'}
                    <Dumbbell class="app-icon-small shrink-0 transition-colors {isFadingToRestThis ? 'duration-1000' : ''} {exRed ? 'text-current' : (hasActiveRestThis || isFadingToRestThis) ? 'text-orange-500' : 'text-app-fg-muted'}" />
                  {:else}
                    <Timer class="app-icon-small shrink-0 transition-colors {isFadingToRestThis ? 'duration-1000' : ''} {exRed ? 'text-current' : (hasActiveRestThis || isFadingToRestThis) ? 'text-orange-500' : 'text-app-fg-muted'}" />
                  {/if}
                  <div class="flex items-center min-w-0 flex-1 gap-1">
                    <button type="button" class="ex-name text-sm font-medium tracking-wide truncate text-left transition-colors {isFadingToRestThis ? 'duration-1000' : ''} {exRed ? 'text-current' : (hasActiveRestThis || isFadingToRestThis) ? 'text-orange-500' : 'text-app-fg-primary'}" title={exercise.name} onclick={() => openLiftSheet(exercise)}>{exercise.name}</button>
                    {#if showUntouchedBadge(exercise)}
                      <span class="untouched-badge">NO SETS LOGGED</span>
                    {:else if showPrBadge(exercise, loggedEx)}
                      <span class="pr-badge">NEW PR</span>
                    {/if}
                    {#if isSupersetWithNext}
                      <span class="superset-badge" title="Superset — go straight into the next exercise">
                        <Link2 class="size-2.5" /> SUPERSET
                      </span>
                    {/if}
                  </div>
                </div>
                <div class="ex-meta text-xs mt-0.5 tracking-wide transition-colors {isFadingToRestThis ? 'duration-1000' : ''} {exRed ? 'w-fg-skipped-muted' : (hasActiveRestThis || isFadingToRestThis) ? 'text-orange-400' : 'text-app-fg-secondary'}">
                  {#if exercise.exercise_type === 'reps'}
                    {exercise.target_sets} × {exercise.target_reps}{exercise.target_reps_max ? `–${exercise.target_reps_max}` : ''} reps{exercise.increment ? ` · +${formatLoad(exercise.increment, units)}` : ''}
                    {#if shownWeight !== null && (loggedEx?.weight_after ?? 0) > shownWeight} · Next {formatLoad(loggedEx!.weight_after, units)}{/if}
                  {:else}
                    {exercise.target_sets}× {exercise.target_minutes}m {exercise.target_seconds.toString().padStart(2, '0')}s{exercise.increment ? ` +${exercise.increment}s` : ''}
                  {/if}
                  {#if extraSets} · {extraSets} extra {extraSets === 1 ? 'set' : 'sets'}{/if}
                </div>
                {#if lastTime}<div class="ex-last">Last {lastTime}</div>{/if}
              </div>

              {#if hasActiveRestThis}
                <div class="rest-readout font-7segment text-2xl text-orange-500">
                  <span class="ex-time-digit">{formatTime(restCountdownSeconds)}</span>
                </div>
              {:else if !isTimeEx}
                {#if displayCurrentWeight !== null && (!workoutExercisesEditable || trackedReps[exercise.id + '-0'])}
                  <div class="weight-num font-7segment text-2xl leading-none {exRed ? 'text-current' : 'text-app-fg-primary'}">{displayCurrentWeight}<span class="unit text-app-micro font-sans font-normal ml-1 tracking-[1px] {exRed ? 'w-fg-skipped-muted' : 'text-app-fg-secondary'}">{units.toUpperCase()}</span></div>
                {:else}
                  <!-- Narrow baseline input (fits ~3 digits) in the KG position, right-aligned -->
                  <div class="working-load flex items-baseline justify-end">
                    <input type="text" inputmode="decimal" autocomplete="off" id={"baseline-" + exercise.id} aria-label={`Working weight in ${units === 'lb' ? 'pounds' : 'kilograms'} for ${exercise.name}`} placeholder={displayCurrentWeight ?? "—"} class="prop-num-input font-7segment text-2xl leading-none text-app-fg-primary bg-transparent border-none outline-none text-right"
                      style:width={loadWidth(displayCurrentWeight ?? '')}
                      disabled={!workoutExercisesEditable || hasActiveRestElsewhere}
                      value={exercise.current_weight ? displayCurrentWeight : ''}
                      oninput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^\d.,]/g, '').slice(0, 6); e.currentTarget.style.width = loadWidth(e.currentTarget.value); }}
                      onfocus={(e) => e.currentTarget.select()}
                      onkeydown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                      onblur={(e) => {
                        const input = e.currentTarget;
                        const typed = Number(input.value.replace(',', '.'));
                        if (input.value.trim() !== '' && Number.isFinite(typed)) {
                          const kg = Math.min(500, fromDisplayLoad(typed, units));
                          if (toDisplayLoad(kg, units) !== toDisplayLoad(exercise.current_weight ?? -1, units)) setWorkingWeight(exercise.id, kg);
                          input.value = formatLoad(kg, units, false);
                        } else input.value = displayCurrentWeight ?? '';
                      }} />
                    <span class="unit text-app-micro text-app-fg-secondary font-normal ml-1 tracking-[1px]">{units.toUpperCase()}</span>
                  </div>
                {/if}
              {:else if isTimeEx}
                {@const elapsed = countdownSeconds}
                {@const isOvertime = hasActiveTimerThis && elapsed >= timeTotal}
                {@const displaySecs =
                  hasActiveTimerThis && timeTotal > 0
                    ? isOvertime
                      ? elapsed - timeTotal
                      : timeTotal - elapsed
                    : timeTotal}
                <div class="time-readout font-7segment text-2xl {hasActiveTimerThis && isOvertime ? 'w-fg-green' : exRed ? 'text-current' : 'text-app-fg-primary'}">
                  {#if hasActiveTimerThis && isOvertime}
                    <Plus class="time-readout-plus fill-current" strokeWidth={2.5} />
                  {/if}
                  <span class="ex-time-digit">{formatTime(displaySecs)}</span>
                </div>
              {/if}
            </div>

            {#snippet timerProgressCubes(running: boolean, met: boolean, yellow: boolean, cubeCount: number, displayDot: number, direction: number, inReverse: boolean, isRest = false)}
              <div
                class="timer-progress-cubes"
                class:timer-progress-cubes--running={running}
                class:timer-progress-cubes--met={met}
                class:timer-progress-cubes--yellow={yellow && !met}
                class:timer-progress-cubes--rest={isRest}
              >
                {#each Array(cubeCount) as _, i}
                  {@const isCurrent = i === displayDot}
                  {@const effectiveIsPast = (met && !running) ? true : (!isCurrent && (met || (
                    direction > 0
                      ? i < displayDot
                      : i > displayDot ||
                        (displayDot === cubeCount - 1 && i < displayDot)
                  )))}
                  {@const effectiveIsTrail = (met && !running) ? false : (i === displayDot - direction)}
                  {@const effectiveIsFuture = (met && !running) ? false : (!isCurrent && !effectiveIsPast && !effectiveIsTrail)}
                  {@const effectiveIsCurrent = isCurrent && !(met && !running)}
                  <div
                    class="timer-progress-cube"
                    class:timer-progress-cube--past={effectiveIsPast && !effectiveIsTrail}
                    class:timer-progress-cube--trail={effectiveIsTrail}
                    class:timer-progress-cube--future={effectiveIsFuture}
                    class:timer-progress-cube--lit={effectiveIsCurrent && !met}
                    class:timer-progress-cube--met={met && effectiveIsCurrent}
                  ></div>
                {/each}
              </div>
            {/snippet}

            <!-- sets lane: set boxes crossfade to the rest progress bar during the 1s fade-to-orange -->
            <div class="workout-set-lane relative w-full">
              {#if !workoutExercisesEditable && !hasLog && !headerSkipped && !useHistorical}
                <div class="planned-sets" aria-hidden="true">
                  {#each Array(exercise.target_sets) as _}<i></i>{/each}
                </div>
              {:else}
              <!-- Set boxes layer (crossfades out during fade/rest) -->
              <div
                class="relative transition-opacity duration-300"
                inert={hasActiveRestThis || isFadingToRestThis}
                style="opacity: {(hasActiveRestThis || isFadingToRestThis) ? '0' : '1'}; pointer-events: {(hasActiveRestThis || isFadingToRestThis) ? 'none' : 'auto'};"
              >
                {#if exercise.exercise_type === 'reps'}
                  {#if exercise.current_weight !== null}
                    <div class="set-row grid gap-1" style="--count:{exercise.target_sets}">
                      {#each Array(exercise.target_sets) as _, s}
                        {@const bubbleStatus = getSetBubbleStatus(exercise, s)}
                        {@const repsValue = isViewingToday && useLiveSessionTracking()
                          ? trackedReps[`${exercise.id}-${s}`]
                          : getHistoricalReps(isViewingToday ? todayLog : viewedLog, exercise.id, s)}
                        {@const bubbleKey = `${exercise.id}-${s}`}
                        {@const isEditingThisSet = editingSetKey === bubbleKey}
                        {@const isHoldingSet = repSetHoldKey === bubbleKey}
                        {@const setKg = isViewingToday && useLiveSessionTracking() ? setLoad(sessionDetail, exercise, s) : loggedEx?.sets?.[s]?.weight ?? shownWeight}
                        {@const ownLoad = setKg != null && shownWeight != null && setKg !== shownWeight ? formatLoad(setKg, units, false) : ''}
                        {@const setUnrecorded = setShowsUnrecordedCross(bubbleStatus)}
                        {@const setBubbleSkipped = exRed || setUnrecorded}
                        {@const isFutureLocked = isFutureSetLockedByOrder(exercise.id, s, false)}
                        {@const canLogThisSet = isSetUnlockedForLogging(exercise.id, s, false)}
                        <div
                          class:next-set={workoutExercisesEditable && upcoming?.exercise.id === exercise.id && upcoming?.index === s}
                          class="set-bubble relative h-9 rounded-md flex flex-col items-center justify-center overflow-hidden text-app-micro status-surface
                            {setBubbleSkipped
                              ? 'set-bubble--empty status-surface--skipped'
                              : bubbleStatus === 'empty'
                                ? 'set-bubble--empty status-surface--neutral'
                                : ''}
                            {!setBubbleSkipped && bubbleStatus === 'green' ? 'set-bubble--logged status-surface--green' : ''}
                            {!setBubbleSkipped && bubbleStatus === 'yellow' ? 'set-bubble--logged status-surface--yellow' : ''}
                            {isHoldingSet ? 'set-bubble--holding' : ''}
                            {hasActiveRestElsewhere || isFutureLocked ? 'opacity-60' : ''}"
                        >
                          {#if isHoldingSet && !isEditingThisSet}
                            <div
                              class="set-bubble-hold-fill"
                              style="width: {repSetHoldProgress}%"
                            ></div>
                          {/if}

                          {#if isFutureLocked}
                            <div class="relative z-10 w-full h-full flex items-center justify-center" aria-label="Locked - log previous sets first">
                              <span class="set-index">S{s + 1}</span>
                            </div>
                          {:else if hasActiveRestElsewhere}
                            <div class="relative z-10 w-full h-full flex items-center justify-center" aria-label="Locked during rest on another exercise">
                              <Lock class="app-icon-small text-app-fg-muted" />
                            </div>
                          {:else if setUnrecorded}
                            <div class="set-bubble-unrecorded relative z-10 w-full h-full flex items-center justify-center" aria-label="Set not recorded">
                              <X class="app-icon-small shrink-0 opacity-90" strokeWidth={2.5} />
                            </div>
                          {:else if isEditingThisSet}
                            <input type="text" inputmode="numeric" autocomplete="off" id="input-{exercise.id}-{s}" aria-label={`Reps for set ${s + 1}`} placeholder={exercise.target_reps.toString()}
                              class="prop-num-input absolute inset-0 z-10 w-full h-full bg-transparent border-none outline-none text-center font-sans text-app-micro font-medium text-app-fg-primary"
                              use:clampedNumericProp={{
                                kind: 'trackedReps',
                                getValue: () => repsValue ?? 0,
                                setValue: () => {},
                              }}
                              onblur={() => saveManualRepEdit(exercise.id, s)}
                              onkeydown={(e) => {
                                if (e.key === 'Enter') saveManualRepEdit(exercise.id, s);
                                if (e.key === 'Escape') editingSetKey = null;
                              }} />
                          {:else}
                            <button
                              type="button"
                              class="relative z-10 w-full h-full flex flex-col items-center justify-center bg-transparent border-none p-0 text-app-fg-secondary font-sans {hasActiveRestElsewhere || !canLogThisSet ? '' : 'hover:brightness-110'} select-none"
                              aria-label={`Set ${s + 1}: ${repsValue ?? 'not logged'} reps${ownLoad ? ` at ${ownLoad} ${units}` : ''}. Hold to log ${exercise.target_reps}; release to edit.`}
                              onpointerdown={(e) => {
                                if (e.pointerType === 'touch') {
                                  (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
                                }
                                startRepSetHold(e, exercise.id, s, exercise.target_reps);
                              }}
                              onpointerup={(e) => { if (e.isPrimary) stopRepSetHold(exercise.id, s); }}
                              onpointercancel={cancelRepSetHold}
                              onpointerleave={(e) => {
                                if (e.pointerType !== 'touch') cancelRepSetHold();
                              }}
                              onkeydown={(e) => {
                                if ((e.key !== 'Enter' && e.key !== ' ') || e.repeat) return;
                                startRepSetHold(e, exercise.id, s, exercise.target_reps);
                              }}
                              onkeyup={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') stopRepSetHold(exercise.id, s);
                              }}
                              onblur={cancelRepSetHold}
                              disabled={!workoutExercisesEditable || hasActiveRestElsewhere || !canLogThisSet}
                            >
                              <span class="sl text-app-micro tracking-wider block leading-none text-app-fg-secondary {ownLoad ? '' : 'opacity-60'}">{ownLoad || `S${s + 1}`}</span>
                              <span class="sv text-app-caption font-medium block text-current leading-none tabular-nums">{repsValue !== undefined ? repsValue : '—'}</span>
                            </button>
                          {/if}
                        </div>
                      {/each}
                    </div>
                  {/if}
                {:else}
                  <div class="time-set-lane">
                    {#if hasActiveTimerThis && activeTimerSetIndex !== null}
                      {@const s = activeTimerSetIndex}
                      {@const timerCubeCount = Math.max(12, Math.min(36, Math.floor((timerBarProgressWidth || 200) / 6)))}
                      {@const timerMet = timeTotal > 0 && countdownSeconds >= timeTotal}
                      {@const rawDot = visualRawStep}
                      {@const cycle = timerCubeCount * 2}
                      {@const adjustedRawForBounce = timerMet ? (rawDot + metPhaseShift) : rawDot}
                      {@const displayDot = timerMet
                        ? (() => {
                            let p = adjustedRawForBounce % cycle;
                            if (p >= timerCubeCount) p = cycle - p;
                            return Math.min(timerCubeCount - 1, p);
                          })()
                        : Math.min(timerCubeCount - 1, Math.floor((rawDot / visualDotCount) * timerCubeCount))}
                      {@const inReverse = timerMet && (adjustedRawForBounce % cycle >= timerCubeCount)}
                      {@const direction = inReverse ? -1 : 1}
                      <div class="time-active-bar">
                        <span class="time-active-set">S{s + 1}</span>
                        <div class="time-active-progress" bind:clientWidth={timerBarProgressWidth}>
                          {@render timerProgressCubes(countdownRunning, timerMet, status === 'yellow' && !timerMet, timerCubeCount, displayDot, direction, inReverse, false)}
                        </div>
                        <div class="time-active-actions">
                          <button
                            type="button"
                            class="timer-control-btn"
                            onclick={toggleExerciseTimer}
                            aria-label={countdownRunning ? 'Pause timer' : 'Resume timer'}
                          >
                            {#if countdownRunning}<Pause class="app-icon-control fill-current" />{:else}<Play class="app-icon-control fill-current" />{/if}
                          </button>
                          <button
                            type="button"
                            class="timer-control-btn"
                            aria-label="Stop and save set"
                            onclick={() => stopAndSaveTimedSet(exercise.id, s, timeTotal)}
                          >
                            <Square class="app-icon-control fill-current" />
                          </button>
                        </div>
                      </div>
                    {:else}
                      <div
                        class="set-row set-row--time grid gap-1 h-9"
                        style="--count:{exercise.target_sets}"
                      >
                        {#each Array(exercise.target_sets) as _, s}
                          {@const bubbleStatus = getSetBubbleStatus(exercise, s)}
                          {@const saved = isViewingToday && useLiveSessionTracking()
                            ? completedTimers[`${exercise.id}-${s}`]
                            : getHistoricalTime(
                                isViewingToday ? todayLog : viewedLog,
                                exercise.id,
                                s,
                                timeTotal,
                              )}
                          {@const setUnrecorded = setShowsUnrecordedCross(bubbleStatus)}
                          {@const setBubbleSkipped = exRed || setUnrecorded}
                          {@const isFutureLocked = isFutureSetLockedByOrder(exercise.id, s, true)}
                          {@const canLogThisSet = isSetUnlockedForLogging(exercise.id, s, true)}
                          <div
                            class:next-set={workoutExercisesEditable && upcoming?.exercise.id === exercise.id && upcoming?.index === s}
                          class="set-bubble relative h-9 rounded-md flex flex-col items-center justify-center overflow-hidden text-app-micro status-surface
                              {setBubbleSkipped
                                ? 'set-bubble--empty status-surface--skipped'
                                : bubbleStatus === 'empty'
                                  ? 'set-bubble--empty status-surface--neutral'
                                  : ''}
                              {!setBubbleSkipped && bubbleStatus === 'green' ? 'set-bubble--logged status-surface--green' : ''}
                              {!setBubbleSkipped && bubbleStatus === 'yellow' ? 'set-bubble--logged status-surface--yellow' : ''}
                              {hasActiveRestElsewhere || isFutureLocked ? 'opacity-60' : ''}"
                          >
                            {#if isFutureLocked}
                              <div class="relative z-10 w-full h-full flex items-center justify-center" aria-label="Locked - log previous sets first">
                                <span class="set-index">S{s + 1}</span>
                              </div>
                            {:else if hasActiveRestElsewhere}
                              <div class="relative z-10 w-full h-full flex items-center justify-center" aria-label="Locked during rest on another exercise">
                                <Lock class="app-icon-small text-app-fg-muted" />
                              </div>
                            {:else if setUnrecorded}
                              <div class="set-bubble-unrecorded relative z-10 w-full h-full flex items-center justify-center" aria-label="Set not recorded">
                                <X class="app-icon-small shrink-0 opacity-90" strokeWidth={2.5} />
                              </div>
                            {:else}
                              <button
                                type="button"
                                class="relative z-10 w-full h-full flex flex-col items-center justify-center bg-transparent border-none p-0 font-sans {workoutExercisesEditable && !hasActiveRestElsewhere && canLogThisSet ? 'hover:brightness-110' : ''} {exRed ? 'text-current' : 'text-app-fg-primary'}"
                                aria-label={`Start ${exercise.name}, set ${s + 1}, ${timeTotal} seconds`}
                                onclick={() => activateOrSwitchTimeSet(exercise.id, s)}
                                disabled={!workoutExercisesEditable || hasActiveRestElsewhere || !canLogThisSet}
                              >
                                <span class="sl text-app-micro tracking-wider opacity-60 block leading-none text-app-fg-secondary">S{s + 1}</span>
                                <span class="sv text-app-caption font-medium block text-current leading-none tabular-nums">{saved ? saved.result : '—'}</span>
                              </button>
                            {/if}
                          </div>
                        {/each}
                      </div>
                    {/if}
                  </div>
                {/if}
              </div>

              {/if}
              <!-- Rest progress bar layer (crossfades in) -->
              {#if hasActiveRestThis || isFadingToRestThis}
                {@const s = activeRestSetIndex ?? 0}
                {@const timerCubeCount = Math.max(12, Math.min(36, Math.floor((timerBarProgressWidth || 200) / 6)))}
                {@const timerMet = restCurrentTargetSeconds > 0 && restCountdownSeconds <= 0}
                {@const rawDot = restVisualRawStep}
                {@const cycle = timerCubeCount * 2}
                {@const effectiveRawDot = (timerMet && !restCountdownRunning) ? (timerCubeCount + 1) : rawDot}
                {@const displayDot = timerMet
                  ? (() => {
                      let p = effectiveRawDot % cycle;
                      if (p >= timerCubeCount) p = cycle - p;
                      return Math.min(timerCubeCount - 1, p);
                    })()
                  : Math.min(timerCubeCount - 1, Math.floor((rawDot / restVisualDotCount) * timerCubeCount))}
                {@const inReverse = timerMet && (effectiveRawDot % cycle >= timerCubeCount)}
                {@const direction = inReverse ? -1 : 1}
                <div
                  class="absolute inset-0"
                  transition:fade={{ duration: 180 }}
                >
                  <div class="time-set-lane">
                    <div class="time-active-bar time-active-bar--rest">
                      <span class="time-active-set">REST</span>
                      <div class="time-active-progress" bind:clientWidth={timerBarProgressWidth}>
                        {@render timerProgressCubes(restCountdownRunning, timerMet, false, timerCubeCount, displayDot, direction, inReverse, true)}
                      </div>
                      <!-- stop only for rest (no pause) -->
                      <div class="time-active-actions">
                        <button
                          type="button"
                          class="timer-control-btn"
                          aria-label="Stop rest"
                          onclick={() => stopRestTimer()}
                        >
                          <Square class="app-icon-control fill-current" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              {/if}
            </div>
            </div>
          </div>
        {/each}
        </div>
      </div>
      </div>
      </div>
    {/if}
    {#if workoutExercisesEditable && !editingSetKey}
      {#if activeRestExerciseId || restFadeExerciseId}
        <div class="set-dock resting">
          <div><small>REST</small><strong>{activeRestExerciseId ? formatTime(restCountdownSeconds) : 'Starting…'}</strong></div>
          {#if activeRestExerciseId}
            <button class="set-dock__step" aria-label="Take 15 seconds off the rest" onclick={() => adjustRest(-15)}>−15</button>
            <button class="set-dock__step" aria-label="Add 15 seconds of rest" onclick={() => adjustRest(15)}>+15</button>
          {/if}
          <button onclick={stopRestTimer}>Skip rest</button>
        </div>
      {:else if activeTimerExerciseId && activeTimerSetIndex !== null}
        <div class="set-dock">
          <div><small>{countdownRunning ? 'TIMER' : 'PAUSED'}</small><strong>{formatTime(countdownSeconds)}</strong></div>
          <button onclick={saveActiveTimerIfAny}>Save time</button>
        </div>
      {:else if upcoming}
        {@const ex = upcoming.exercise}
        {@const kg = setLoad(sessionDetail, ex, upcoming.index)}
        <div class="set-dock">
          <div><small>SET {upcoming.index+1} / {ex.target_sets}{kg && ex.exercise_type === 'reps' ? ` · ${formatLoad(kg, units).toUpperCase()}` : ''}</small><strong>{ex.name}</strong></div>
          <button onclick={quickLog} data-haptic="medium">
            {ex.exercise_type === 'time' ? 'Start ' + formatTime(ex.target_minutes * 60 + ex.target_seconds) : kg === null ? 'Set weight' : 'Log ' + ex.target_reps + ' reps'}
          </button>
        </div>
      {:else if setCounts.done > 0}
        <div class="set-dock"><div><small>ALL SETS LOGGED</small><strong>{setCounts.green} of {setCounts.total} on target</strong></div>
          <button onclick={handleFinishWorkoutTap}>Finish</button>
        </div>
      {/if}
    {/if}
    </div>

  {:else if currentView === 'swap_template'}
    <!-- Routine editor: assign templates to full SMTWTFS week -->
    <div class="editor-sheet bg-app-surface-1 border border-app-outline-subtle rounded-xl p-3 space-y-3 flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar">
      <div class="flex items-center gap-2 border-b border-app-outline-subtle pb-2 min-h-8">
        <button
          type="button"
          class="w-8 h-8 shrink-0 rounded-lg border border-app-outline-subtle bg-transparent text-app-fg-primary flex items-center justify-center"
          title="Go back"
          onclick={() => void exitRoutineEditor()}
          disabled={editorExitSaving}
        >
          <ArrowLeft class="app-icon-control" />
        </button>
        <div class="flex-1 min-w-0 flex items-center">
          <span
            class="w-full h-8 flex items-center justify-center px-2 rounded-md border border-app-outline bg-app-canvas text-xs font-medium truncate leading-none text-center text-app-fg-primary"
          >{activeRoutineName}</span>
        </div>
        <button
          type="button"
          class="h-8 shrink-0 rounded-lg border border-app-outline-subtle bg-transparent text-app-fg-secondary hover:text-app-fg-primary hover:bg-app-surface-2 flex items-center justify-center gap-1.5 px-2.5 transition-colors text-app-micro font-bold tracking-[1px]"
          title="My Routines"
          onclick={() => openRoutinesMenu()}
        >
          <List class="app-icon-small shrink-0" />
          <span class="shrink-0">Routines</span>
        </button>
      </div>
      <div
        class="flex items-center min-h-[18px] gap-2 {activeRoutineIsReadonly
          ? 'justify-between'
          : 'justify-center'}"
      >
        <span
          class="schedule-help text-app-caption text-app-fg-muted leading-snug {activeRoutineIsReadonly
            ? 'text-left'
            : 'text-center'}"
        >
          {#if activeRoutineIsReadonly}
            {builderScheduleMode === 'cycle' ? 'CYCLE OVERVIEW' : 'WEEK OVERVIEW'}
          {:else}
            Select a day, then choose a workout
          {/if}
        </span>
        {#if activeRoutineIsReadonly}
          <span class="min-w-0 max-w-[70%] truncate inline-flex items-center justify-end gap-1 text-app-micro font-normal uppercase tracking-wide leading-none px-2 py-1.5 rounded-md border border-emerald-900/50 bg-emerald-950/40 text-emerald-300/90">
            <span class="truncate">ROUTINE IS A BOOKMARK</span>
            <Bookmark class="app-icon-small shrink-0 text-emerald-400" fill="currentColor" strokeWidth={2} />
            <span class="shrink-0">(READ ONLY)</span>
            {#if activeBookmarkedOwner}
              <span class="font-normal normal-case tracking-normal text-emerald-400/75 truncate">from @{activeBookmarkedOwner}</span>
            {/if}
          </span>
        {/if}
      </div>

      {#if !activeRoutineIsReadonly}
        <div
          class="relative grid grid-cols-2 rounded-md border border-app-outline-subtle bg-app-canvas p-0.5"
          role="group"
          aria-label="Routine schedule mode"
        >
          <div
            class="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-4px)] rounded-md bg-white transition-transform duration-200 ease-out"
            style="transform: translateX({builderScheduleMode === 'cycle' ? 'calc(100% + 4px)' : '0'})"
          ></div>
          <button
            type="button"
            class="relative z-10 h-7 flex items-center justify-center gap-1 text-app-micro font-black tracking-[0.12em] transition-colors {builderScheduleMode === 'weekly' ? 'text-black' : 'text-app-fg-muted hover:text-app-fg-secondary-strong'}"
            aria-pressed={builderScheduleMode === 'weekly'}
            onclick={() => setBuilderScheduleMode('weekly')}
          >
            <CalendarDays class="app-icon-small" /> WEEKLY
          </button>
          <button
            type="button"
            class="relative z-10 h-7 flex items-center justify-center gap-1 text-app-micro font-black tracking-[0.12em] transition-colors {builderScheduleMode === 'cycle' ? 'text-black' : 'text-app-fg-muted hover:text-app-fg-secondary-strong'}"
            aria-pressed={builderScheduleMode === 'cycle'}
            onclick={() => setBuilderScheduleMode('cycle')}
          >
            <Repeat class="app-icon-small" /> CYCLE
          </button>
        </div>
      {/if}

      {#if builderScheduleMode === 'cycle'}
        <div class="space-y-1.5">
          <div class="flex gap-1 overflow-x-auto overscroll-x-contain no-scrollbar pb-0.5">
            {#each Array.from({ length: builderCycleLength }, (_, i) => i) as i}
              {@const dayAssignedId = effectiveAssignmentTemplateId(builderAssignments[i] ?? null)}
              {@const dayTpl = dayAssignedId ? templates.find((t) => t.id === dayAssignedId) : null}
              {@const dayColor = dayTpl ? getTemplateColor(dayTpl.color ?? 0) : null}
              {@const DayIcon = getItemIcon(dayTpl?.icon ?? DEFAULT_TEMPLATE_ICON)}
              {@const isDaySelected = builderEditingDay === i}
              {@const isCycleToday = i === builderCycleTodayIndex()}
              <button
                type="button"
                class="flex flex-col items-center gap-0.5 shrink-0 min-w-10 transition-all duration-150"
                aria-pressed={isDaySelected} onclick={() => { builderEditingDay = i; }}
                aria-label={`Cycle day ${i + 1}`}
              >
                <div class="text-app-micro font-medium leading-none flex items-center gap-0.5 {isDaySelected ? 'text-app-fg-primary' : isCycleToday ? 'text-emerald-400' : 'text-app-fg-muted'}">
                  D{i + 1}{#if isCycleToday}<span class="size-1 rounded-full bg-emerald-400"></span>{/if}
                </div>
                <div
                  class="day-choice w-10 aspect-square rounded-lg flex items-center justify-center transition-all duration-150 {isDaySelected ? (dayColor ? '' : 'bg-white') : (dayColor ? '' : 'border border-app-outline hover:border-app-outline-strong')} {isDaySelected ? '' : 'scale-90'}"
                  class:chosen={isDaySelected} style:--workout-color={dayColor ?? 'var(--app-outline-strong)'}
                >
                  {#if dayAssignedId}
                    <DayIcon class={isDaySelected ? 'app-icon-nav' : 'app-icon-control'} strokeWidth={ITEM_ICON_STROKE} style={isDaySelected && dayColor ? 'color: color-mix(in srgb, ' + dayColor + ' 20%, black)' : 'color: black'} />
                  {:else}
                    <Bed class={isDaySelected ? 'app-icon-nav text-black' : 'app-icon-control text-app-fg-muted'} />
                  {/if}
                </div>
              </button>
            {/each}
          </div>
          <div class="cycle-controls flex items-center justify-between gap-2">
            <div class="flex items-center gap-1">
              <span class="text-app-micro uppercase tracking-[1.5px] text-app-fg-muted">Cycle</span>
              <button
                type="button"
                class="app-icon-display rounded-md border border-app-outline text-app-fg-secondary-strong flex items-center justify-center disabled:opacity-30"
                disabled={activeRoutineIsReadonly || builderCycleLength <= 1}
                onclick={() => setBuilderCycleLength(builderCycleLength - 1)}
                aria-label="Remove cycle day"
              >
                <Minus class="app-icon-small" />
              </button>
              <span class="min-w-12 text-center text-app-micro text-app-fg-primary tabular-nums">{builderCycleLength} {builderCycleLength === 1 ? 'day' : 'days'}</span>
              <button
                type="button"
                class="app-icon-display rounded-md border border-app-outline text-app-fg-secondary-strong flex items-center justify-center disabled:opacity-30"
                disabled={activeRoutineIsReadonly || builderCycleLength >= MAX_CYCLE_LENGTH}
                onclick={() => setBuilderCycleLength(builderCycleLength + 1)}
                aria-label="Add cycle day"
              >
                <Plus class="app-icon-small" />
              </button>
            </div>
            <label class="flex items-center gap-1.5 min-w-0">
              <span class="text-app-micro uppercase tracking-[1.5px] text-app-fg-muted shrink-0">Start</span>
              <input
                type="date"
                class="h-7 min-w-0 rounded-md border border-app-outline bg-app-canvas px-1.5 text-app-micro text-app-fg-primary outline-none focus:border-zinc-500"
                value={builderCycleAnchor}
                disabled={activeRoutineIsReadonly}
                onchange={(e) => {
                  if (parseDateStr(e.currentTarget.value)) setBuilderCycleAnchor(e.currentTarget.value);
                  else e.currentTarget.value = builderCycleAnchor;
                }}
              />
            </label>
          </div>
          {#if builderCycleError}
            <p class="text-app-micro text-red-400 leading-snug">{builderCycleError}</p>
          {:else if builderCycleSaving}
            <p class="text-app-micro text-app-fg-muted leading-snug">Saving cycle…</p>
          {:else}
            <p class="text-app-micro text-app-fg-disabled leading-snug">Repeats forever from the start date; rest days included.</p>
          {/if}
        </div>
      {:else}
      <div class="grid grid-cols-7 gap-1">
        {#each DAYS as d, i}
          {@const hasTemplate = !!effectiveAssignmentTemplateId(builderAssignments[i] ?? null)}
          {@const dayAssignedId = effectiveAssignmentTemplateId(builderAssignments[i] ?? null)}
          {@const dayTpl = dayAssignedId ? templates.find((t) => t.id === dayAssignedId) : null}
          {@const dayColor = dayTpl ? getTemplateColor(dayTpl.color ?? 0) : null}
          {@const DayIcon = getItemIcon(dayTpl?.icon ?? DEFAULT_TEMPLATE_ICON)}
          {@const isDaySelected = builderEditingDay === i}
          {@const iconStyle = isDaySelected && dayColor ? `color: color-mix(in srgb, ${dayColor} 20%, black)` : 'color: black'}
          <button
            type="button"
            class="flex flex-col items-center gap-0.5 transition-all duration-150"
            aria-pressed={isDaySelected} onclick={() => { builderEditingDay = i; }}
          >
            <div class="text-app-micro font-medium leading-none {isDaySelected ? 'text-app-fg-primary' : 'text-app-fg-secondary'}">{d}</div>
            <div
              class="day-choice w-full aspect-square rounded-lg flex items-center justify-center transition-all duration-150 {isDaySelected ? (dayColor ? '' : 'bg-white') : (dayColor ? '' : 'border border-app-outline hover:border-app-outline-strong')} {isDaySelected ? '' : 'scale-90'}"
              class:chosen={isDaySelected} style:--workout-color={dayColor ?? 'var(--app-outline-strong)'}
            >
              {#if hasTemplate}
                <DayIcon class={isDaySelected ? 'app-icon-nav' : 'app-icon-control'} strokeWidth={ITEM_ICON_STROKE} style={iconStyle} />
              {:else}
                <Bed class={isDaySelected ? 'app-icon-nav text-black' : 'app-icon-control text-app-fg-muted'} />
              {/if}
            </div>
          </button>
        {/each}
      </div>
      {/if}

      <div class="space-y-1.5">
        <div class="flex items-baseline gap-1 min-h-[10px]">
          <span class="text-app-micro uppercase tracking-[2px] text-app-fg-muted leading-none">
            TEMPLATES{#if templateError}<span class="ml-2 text-red-400 normal-case tracking-normal transition-opacity duration-200 {templateErrorFading ? 'opacity-0' : 'opacity-100'}">{templateError}</span>{/if}
          </span>
        </div>
        <div class="flex flex-col gap-1 min-w-0">
          <div class="flex items-stretch gap-1 h-8">
            <div
              class="w-6 h-8 shrink-0 flex items-center justify-center border rounded-md text-app-micro font-medium leading-none transition-colors {builderAssignedTemplateId === null ? 'bg-app-surface-3 border-app-outline text-app-fg-secondary-strong' : 'bg-app-surface-1 border-app-outline-subtle text-app-fg-muted'}"
              title={builderAssignedTemplateId === null ? 'Assigned' : undefined}
              aria-label={builderAssignedTemplateId === null ? 'Assigned rest day' : 'Rest day'}
            >
              {#if builderAssignedTemplateId === null}
                <Check class="app-icon-small" strokeWidth={2.5} />
              {:else}
                0
              {/if}
            </div>
            <button
              type="button"
              class="flex-1 h-8 min-w-0 px-1.5 border rounded-md text-xs flex items-center gap-1 cursor-pointer transition-colors text-app-fg-secondary hover:border-app-outline {builderAssignedTemplateId === null ? 'bg-app-surface-3 border-app-outline hover:bg-app-surface-1' : 'bg-app-surface-0 border-app-outline-subtle hover:bg-app-surface-1'}"
              onclick={() => assignTemplateToBuilderDay(null)}
            >
              <span
                class="template-list-color-squircle shrink-0 w-4 h-4 flex items-center justify-center bg-white"
                aria-hidden="true"
              >
                <Bed class="size-2.5 text-black/80" strokeWidth={ITEM_ICON_STROKE} />
              </span>
              <span class="font-medium truncate leading-none flex-1 min-w-0 text-left">[ REST DAY ]</span>
            </button>
          </div>

          <div class="flex flex-col gap-1 overflow-x-hidden" role="list" bind:this={templateListBody} ondrop={activeRoutineIsReadonly ? undefined : handleTemplateDrop} ondragover={activeRoutineIsReadonly ? undefined : handleTemplateDragOver}>
          {#each builderTemplates as template, index (templateListKey(template.id))}
            {@const isEmpty = template.exercises.length === 0}
            {@const rawSelectedId = builderAssignments[builderEditingDay] ?? null}
            {@const isSelected = rawSelectedId === template.id}
            {@const isRealAssigned = builderAssignedTemplateId === template.id}
            {@const tColor = getTemplateColor(template.color ?? DEFAULT_TEMPLATE_COLOR)}
            {@const TplIcon = getItemIcon(template.icon ?? DEFAULT_TEMPLATE_ICON)}
            <!-- Outer shell owns enter/exit motion; inner owns drag translate so they never fight. -->
            <div
              class="list-row-shell"
              in:listRowIn
              out:listRowOut
            >
            <div
              class="flex items-stretch gap-1 h-8 {activeRoutineIsReadonly ? '' : 'cursor-grab active:cursor-grabbing'}"
              role="listitem"
              aria-roledescription="Reorderable template"
              data-list-row
              style="transform: translateY({activeRoutineIsReadonly ? 0 : dragShift(templateDraggedIndex, templateDragOverIndex, index)}px); transition: transform 150ms ease; {templateDraggedIndex === index ? 'opacity: 0.25;' : ''}"
              draggable={!activeRoutineIsReadonly}
              ondragstart={(e) => { if (!activeRoutineIsReadonly) handleTemplateDragStart(e, index); }}
              ondragend={handleTemplateDragEnd}
              use:touchReorder={{
                index,
                container: () => templateListBody,
                rowCount: () => builderTemplates.length,
                disabled: () => activeRoutineIsReadonly,
                onStart: (i) => {
                  templateDraggedIndex = i;
                  templateDragOverIndex = i;
                },
                onOver: (i) => {
                  if (templateDragOverIndex !== i) templateDragOverIndex = i;
                },
                onDrop: commitTemplateReorder,
                onCancel: () => {
                  templateDraggedIndex = null;
                  templateDragOverIndex = null;
                },
              }}
            >
              <button
                type="button"
                class="w-6 h-8 shrink-0 flex items-center justify-center border rounded-md text-app-micro font-medium leading-none transition-colors {isSelected ? '' : 'bg-app-surface-1 border-app-outline-subtle text-app-fg-secondary hover:border-app-outline hover:text-app-fg-secondary-strong'}"
                style={isSelected ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary);` : ''}
                title={isRealAssigned ? 'Assigned' : undefined}
                aria-label={isRealAssigned ? `Assigned template ${index + 1}` : `Template ${index + 1}`}
                onclick={() => {
                  if (templateRowDragged) return;
                  assignTemplateToBuilderDay(template.id);
                }}
              >
                {#if isRealAssigned}
                  <Check class="app-icon-small" strokeWidth={2.5} />
                {:else}
                  {index + 1}
                {/if}
              </button>
              <div
                class="flex-1 h-8 min-w-0 px-1.5 border rounded-md text-xs flex items-center transition-colors cursor-pointer hover:bg-app-surface-2 {isSelected ? '' : 'bg-app-surface-0 border-app-outline-subtle hover:bg-app-surface-1 hover:border-app-outline'}"
                style={isSelected ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary);` : ''}
                role="button"
                tabindex="0"
                onclick={() => assignTemplateToBuilderDay(template.id)}
                onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); assignTemplateToBuilderDay(template.id); } }}
              >
                <div class="flex items-center gap-1 min-w-0 flex-1">
                  <span
                    class="template-list-color-squircle shrink-0 w-4 h-4 flex items-center justify-center"
                    style="background-color: {tColor}"
                    title="Template color & icon"
                    aria-hidden="true"
                  >
                    <TplIcon class="size-2.5 text-black/80" strokeWidth={ITEM_ICON_STROKE} />
                  </span>
                  {#if editingRoutineTemplateNameId === template.id}
                    <span class="shrink-0" style={isSelected ? `color: var(--app-fg-primary)` : `color: var(--app-fg-secondary)`}>[</span>
                    <input
                      type="text"
                      autocomplete="off"
                      use:focusExerciseNameInput
                      use:clampedTemplateNameProp={{
                        getValue: () => template.name,
                        setValue: (v) => { template.name = v; },
                      }}
                      onclick={(e) => e.stopPropagation()}
                      oninput={() => scheduleTemplateNamePersist(template.id, template.name)}
                      onblur={() => commitRoutineTemplateNameEdit(template)}
                      onkeydown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter' || e.key === 'Escape') {
                          e.preventDefault();
                          (e.currentTarget as HTMLInputElement).blur();
                        }
                      }}
                      class="font-medium bg-transparent border-0 p-0 m-0 focus:outline-none focus:ring-0 text-xs uppercase flex-1 min-w-0 truncate leading-none"
                      style={isSelected ? `color: var(--app-fg-primary)` : `color: var(--app-fg-secondary)`}
                    />
                    <span class="shrink-0" style={isSelected ? `color: var(--app-fg-primary)` : `color: var(--app-fg-secondary)`}>]</span>
                  {:else}
                    <span
                      class="font-medium truncate leading-none flex-1 min-w-0 select-none"
                      role="button"
                      tabindex="0"
                      aria-label="Rename template {template.name}"
                      style={isSelected ? `color: var(--app-fg-primary)` : `color: var(--app-fg-secondary)`}
                      title="Tap to rename"
                      onclick={(e) => {
                        // Selected row: single tap on the name renames it
                        // (double-click still works on desktop).
                        if (isSelected) {
                          e.stopPropagation();
                          beginRoutineTemplateNameEdit(template.id);
                        }
                      }}
                      ondblclick={(e) => {
                        e.stopPropagation();
                        beginRoutineTemplateNameEdit(template.id);
                      }}
                      onkeydown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          beginRoutineTemplateNameEdit(template.id);
                        }
                      }}
                    >{template.name}</span>
                  {/if}
                  {#if !isEmpty}
                    {@const exCount = template.exercises.length}
                    <span class="text-app-micro shrink-0 px-1.5 py-0.5 rounded-md border leading-none" style={isSelected ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary);` : `background-color: var(--app-surface-3); border-color: var(--app-outline); color: #aaa;`}>{exCount} EXERCISE{exCount === 1 ? '' : 'S'}</span>
                  {:else}
                    <span class="text-app-micro shrink-0 px-1.5 py-0.5 rounded-md border leading-none" style={isSelected ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary);` : `background-color: var(--app-surface-3); border-color: var(--app-outline); color: #aaa;`}>EMPTY</span>
                  {/if}
                  {#if isSelected && !activeRoutineIsReadonly}
                    <button
                      type="button"
                      data-no-drag
                      class="w-6 h-6 shrink-0 flex items-center justify-center rounded-md border transition-colors"
                      style={`background-color: var(--app-surface-1); color: var(--app-fg-primary); border-color: var(--app-outline);`}
                      title="Edit template"
                      onmousedown={(e) => e.stopPropagation()}
                      onclick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openTemplateEditor(template.id);
                      }}
                    >
                      <Pencil class="app-icon-small pointer-events-none" />
                    </button>
                    <button
                      type="button"
                      data-no-drag
                      draggable="false"
                      class="w-8 h-8 shrink-0 flex items-center justify-center rounded-md border border-red-900/80 bg-red-950/50 text-red-400 hover:text-red-300 hover:border-red-800 transition-colors disabled:opacity-50"
                      title="Delete template"
                      aria-label="Delete template {template.name}"
                      onmousedown={(e) => e.stopPropagation()}
                      ontouchstart={(e) => e.stopPropagation()}
                      onclick={(e) => openTemplateDeleteConfirm(e, template.id)}
                    >
                      <Trash2 class="app-icon-small pointer-events-none" />
                    </button>
                  {:else if isSelected && activeRoutineIsReadonly}
                    <button
                      type="button"
                      data-no-drag
                      class="w-6 h-6 shrink-0 flex items-center justify-center rounded-md border transition-colors"
                      style={`background-color: var(--app-surface-1); color: var(--app-fg-primary); border-color: var(--app-outline);`}
                      title="View template (read-only)"
                      onmousedown={(e) => e.stopPropagation()}
                      onclick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openTemplateEditor(template.id);
                      }}
                    >
                      <Pencil class="app-icon-small pointer-events-none" />
                    </button>
                  {/if}
                </div>
              </div>
            </div>
            </div>
          {/each}
          </div>
        </div>

        {#if !activeRoutineIsReadonly}
          <button
            type="button"
            class="w-full h-9 shrink-0 mt-1.5 rounded-md border border-app-outline-subtle bg-white flex items-center justify-center text-black hover:bg-zinc-100 hover:border-app-outline transition disabled:opacity-50"
            onclick={createTemplateFromRoutineBuilder}
            disabled={!currentUser}
            title="Create template"
            aria-label="Create template"
          >
            <Plus class="app-icon-control" strokeWidth={2.5} />
          </button>
        {/if}
      </div>
    </div>

  {:else if currentView === 'stats'}
    <div class="stats-screen flex flex-col flex-1 min-h-0 overflow-hidden rounded-lg border border-app-outline-subtle bg-app-surface-1">
      <div class="stats-screen__header shrink-0 flex items-center gap-2 px-3 py-2 border-b border-app-outline-subtle">
        <button
          type="button"
          class="w-8 h-8 shrink-0 rounded-md border border-app-outline-subtle bg-transparent text-app-fg-primary flex items-center justify-center hover:bg-app-surface-2"
          title="Go back"
          onclick={() => { selectedStatsViewStatId = null; exitStatsView(); }}
        >
          <ArrowLeft class="app-icon-control" />
        </button>
        <div class="flex-1 min-w-0">
          <h1 class="page-heading">Progress</h1>
        </div>
        {#if statsTab === 'tracked'}
          <button
            type="button"
            class="h-8 px-2.5 gap-1.5 rounded-md shrink-0 flex items-center justify-center border border-app-outline-subtle bg-transparent text-app-fg-secondary hover:bg-app-surface-2 hover:text-app-fg-primary text-app-micro font-medium tracking-wide"
            onclick={openStatsEditor}
            title="Edit stats"
          >
            <Pencil class="app-icon-small shrink-0" />
            <span>Edit</span>
          </button>
        {:else if statsTab === 'body'}
          <button
            type="button"
            class="h-8 px-2.5 gap-1.5 rounded-md shrink-0 flex items-center justify-center border border-app-outline-subtle bg-transparent text-app-fg-secondary hover:bg-app-surface-2 hover:text-app-fg-primary text-app-micro font-medium tracking-wide"
            onclick={() => {
              profileSheetOnboarding = false;
              profileSheetOpen = true;
              void hapticLight();
            }}
            title="Sex, birthday and height"
          >
            <User class="app-icon-small shrink-0" />
            <span>Profile</span>
          </button>
        {/if}
      </div>

      <div class="stats-tabs" role="tablist" aria-label="Progress sections">
        <button
          type="button"
          role="tab"
          aria-selected={statsTab === 'insights'}
          class="stats-tabs__btn"
          class:stats-tabs__btn--on={statsTab === 'insights'}
          onclick={() => selectStatsTab('insights')}
        >Training</button>
        <button
          type="button"
          role="tab"
          aria-selected={statsTab === 'history'}
          class="stats-tabs__btn"
          class:stats-tabs__btn--on={statsTab === 'history'}
          onclick={() => selectStatsTab('history')}
        >History</button>
        <button
          type="button"
          role="tab"
          aria-selected={statsTab === 'tracked'}
          class="stats-tabs__btn"
          class:stats-tabs__btn--on={statsTab === 'tracked'}
          onclick={() => selectStatsTab('tracked')}
        >Metrics</button>
        <button
          type="button"
          role="tab"
          aria-selected={statsTab === 'body'}
          class="stats-tabs__btn"
          class:stats-tabs__btn--on={statsTab === 'body'}
          onclick={() => selectStatsTab('body')}
        >Body</button>
      </div>

      {#if statSaveError}
        <p class="shrink-0 mx-2.5 mt-2 text-app-micro text-red-300 leading-snug px-2.5 py-2 rounded-lg border border-red-900/50 bg-red-950/30">{statSaveError}</p>
      {:else if statsTab === 'body' && bodySaveError}
        <div class="shrink-0 mx-2.5 mt-2 flex items-center gap-2 text-app-micro text-red-300 leading-snug px-2.5 py-2 rounded-lg border border-red-900/50 bg-red-950/30">
          <span class="min-w-0 flex-1">{bodySaveError}</span>
          <button type="button" class="shrink-0 underline underline-offset-2" onclick={() => void refreshBodyReadings()}>RETRY</button>
        </div>
      {/if}

      {#if statsTab === 'insights'}
      <div class="stats-screen__body flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar p-2.5">
        <Insights logs={training.logs} today={REAL_TODAY_STR} weekStartsOn={preferences.week_starts_on} {units} goal={preferences.weekly_goal}
          stale={training.stale} ready={training.ready} muscleIds={(id) => exerciseLibrary.find((ex) => ex.id === id)?.catalog_muscle_ids}
          ongoal={(n) => setPreference('weekly_goal', n)} onlift={(id, name) => openLiftSheet({ id, name })}
          onday={openHistoryDate} onretry={() => void training.sync()} />
      </div>
      {:else if statsTab === 'tracked'}
      <div class="stats-screen__body flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar p-2.5 space-y-2">
      {#key currentUser?.id}{#if currentUser}<PhoneSteps owner={currentUser.id} />{/if}{/key}
      {#if trackedStats.length === 0}
        <div class="stats-empty flex flex-col items-center justify-center gap-3 py-12 px-4 text-center border border-dashed border-app-outline-subtle rounded-lg bg-app-surface-0">
          <h2>Track a metric</h2>
          <p>Choose a number you want to follow, like hours of sleep or daily steps.</p>
          <button
            type="button"
            class="h-8 px-3 border border-app-outline bg-app-surface-1 text-app-micro font-medium tracking-wide rounded-md text-app-fg-secondary-strong hover:border-app-outline-strong hover:text-app-fg-primary"
            onclick={openStatsEditor}
          >
            Add metric
          </button>
        </div>
      {:else}
        <div class="flex flex-col gap-2 min-w-0">
          {#each trackedStats as stat (stat.id)}
            {@const isSelected = selectedStatsViewStatId === stat.id}
            {@const IconComponent = getStatIcon(stat.icon)}
            {@const statHex = getTemplateColor(
              clampTemplateColor(
                typeof stat.color === 'number' ? stat.color : DEFAULT_TEMPLATE_COLOR,
              ),
            )}
            {@const latest = getStatLatestEntry(stat.id)}
            {@const todayVal = getStatTodayInputValue(stat.id)}
            <div
              class="stats-card rounded-lg border bg-app-surface-0 overflow-hidden transition-colors"
              class:stats-card--open={isSelected}
              style="border-color: {isSelected ? statHex : '#1e1e1e'}; --stat-accent: {statHex};"
            >
              <div
                class="stats-card__head w-full flex items-center gap-2.5 px-2.5 py-2 hover:bg-app-surface-1 transition-colors"
              >
                  <button
                    type="button"
                    class="stats-card__trigger flex-1 min-w-0 flex items-center gap-2.5 text-left"
                    aria-label="Show chart for {stat.name}"
                    aria-expanded={isSelected}
                    onclick={() => { selectedStatsViewStatId = selectedStatsViewStatId === stat.id ? null : stat.id; }}
                  >
                    <div
                      class="template-list-color-squircle shrink-0 w-8 h-8 flex items-center justify-center"
                      style="background-color: {statHex}"
                      aria-hidden="true"
                    >
                      <IconComponent class="app-icon-control text-black/80" strokeWidth={ITEM_ICON_STROKE} />
                    </div>
                    <div class="flex-1 min-w-0">
                      <div class="text-sm font-medium text-app-fg-primary truncate leading-none">{stat.name}</div>
                      <div class="mt-1 flex items-center gap-1.5 text-app-micro text-app-fg-muted leading-none tabular-nums">
                        {#if latest}
                          <span>last {shortDateLabel(latest.date)}</span>
                          <span class="text-zinc-700">·</span>
                          <span style="color: {statHex}">{latest.value}{stat.unit ? ` ${stat.unit}` : ''}</span>
                        {:else}
                          <span>no entries yet</span>
                        {/if}
                        {#if stat.has_target && stat.target_value != null}
                          <span class="text-zinc-700">·</span>
                          <span>goal {stat.target_value}{stat.unit ? ` ${stat.unit}` : ''}</span>
                        {/if}
                      </div>
                    </div>
                  </button>
                <div
                  class="stats-card__value-wrap shrink-0 flex items-stretch h-8 rounded-md border border-app-outline-subtle bg-app-canvas overflow-hidden"
                  style={todayVal > 0 ? `border-color: color-mix(in srgb, ${statHex} 55%, #1e1e1e);` : undefined}
                >
                  <input
                    type="text"
                    inputmode="decimal"
                    autocomplete="off"
                    placeholder={String(stat.start_value || 0)}
                    class="prop-num-input stats-card__value w-14 h-full bg-transparent border-0 text-center text-sm font-medium text-app-fg-primary outline-none tabular-nums"
                    use:clampedNumericProp={{
                      kind: 'statLog',
                      getValue: () => {
                        if (statEditEntry && isSelected && statLogs[stat.id]?.[statEditEntry] !== undefined) {
                          return statLogs[stat.id][statEditEntry];
                        }
                        return getStatTodayInputValue(stat.id);
                      },
                      setValue: (v) => {
                        if (statEditEntry && isSelected) {
                          const prev = statLogs[stat.id] ?? {};
                          statLogs = { ...statLogs, [stat.id]: { ...prev, [statEditEntry]: v } };
                        } else {
                          setStatTodayInputDraft(stat.id, v);
                        }
                      },
                    }}
                    onblur={() => {
                      if (statEditEntry && isSelected) {
                        persistStatLogEntry(stat.id, statEditEntry, statLogs[stat.id]?.[statEditEntry] ?? 0);
                      } else {
                        persistStatTodayLog(stat.id);
                      }
                    }}
                    onkeydown={(e) => {
                      if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
                    }}
                    onclick={(e) => e.stopPropagation()}
                    aria-label={`Today value for ${stat.name}`}
                  />
                  <span
                    class="stats-card__unit shrink-0 min-w-[1.75rem] max-w-[3.25rem] px-1 flex items-center justify-center border-l border-app-outline-subtle text-app-micro font-medium uppercase tracking-wide text-app-fg-muted leading-none truncate"
                    title={stat.unit?.trim() || 'No unit set — edit in STAT EDITOR'}
                  >{stat.unit?.trim() || '—'}</span>
                </div>
              </div>

              {#if isSelected}
                {@const sid = selectedStatsViewStatId as string}
                {@const editDate = statEditEntry ?? REAL_TODAY_STR}
                {@const containerW = 560}
                {@const containerH = 188}
                {@const padL = 36}
                {@const padR = 10}
                {@const padT = 14}
                {@const padB = 28}
                {@const plotW = containerW - padL - padR}
                {@const plotH = containerH - padT - padB}
                {@const msDay = 24 * 60 * 60 * 1000}
                {@const hasData = chartData.length > 0}
                {@const values = hasData ? chartData.map((d) => d.value) : []}
                {@const rawMin = hasData ? Math.min(...values) : 0}
                {@const rawMax = hasData ? Math.max(...values) : 0}
                {@const targetVal = stat.has_target && stat.target_value != null ? stat.target_value : null}
                {@const prefersLower = stat.target_prefers_lower ?? true}
                {@const minVal = hasData ? (targetVal !== null ? Math.min(rawMin, targetVal) : rawMin) : 0}
                {@const maxVal = hasData ? (targetVal !== null ? Math.max(rawMax, targetVal) : rawMax) : 1}
                {@const range = maxVal - minVal || 1}
                {@const rangeStartDate = statRangeMode === '3weeks'
                  ? new Date(REAL_TODAY.getTime() - 21 * msDay)
                  : statRangeMode === '3m'
                    ? new Date(REAL_TODAY.getFullYear(), REAL_TODAY.getMonth() - 3, REAL_TODAY.getDate())
                    : statRangeMode === '6m'
                      ? new Date(REAL_TODAY.getFullYear(), REAL_TODAY.getMonth() - 6, REAL_TODAY.getDate())
                      : statRangeMode === 'ytd'
                        ? new Date(REAL_TODAY.getFullYear(), 0, 1)
                        : hasData ? new Date(chartData[0].date + 'T00:00:00') : REAL_TODAY}
                {@const startDate = rangeStartDate}
                {@const endDate = REAL_TODAY}
                {@const totalDays = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / msDay) + 1)}
                {@const selectedDayIdx = statEditEntry
                  ? Math.max(0, Math.min(totalDays - 1, Math.round((new Date(`${statEditEntry}T00:00:00`).getTime() - startDate.getTime()) / msDay)))
                  : totalDays - 1}
                {@const spacingX = totalDays > 1 ? plotW / Math.max(1, totalDays - 1) : 0}
                {@const xTickCount = Math.min(5, totalDays)}
                {@const xTicks = Array.from({ length: xTickCount }, (_, i) => {
                  const dayIdx = Math.round((i / Math.max(1, xTickCount - 1)) * Math.max(0, totalDays - 1));
                  const dateStr = toDateStr(new Date(startDate.getTime() + dayIdx * msDay));
                  return { dayIdx, x: padL + dayIdx * spacingX, date: dateStr };
                })}
                {@const yTickCount = 3}
                {@const yTicks = Array.from({ length: yTickCount }, (_, i) => {
                  const val = minVal + (i / Math.max(1, yTickCount - 1)) * range;
                  return {
                    val,
                    y: padT + plotH - ((val - minVal) / range) * plotH,
                  };
                })}
                {@const targetY = targetVal !== null ? padT + plotH - ((targetVal - minVal) / range) * plotH : null}
                {@const lineColor = statHex}
                {@const rangeIdx = Math.max(0, rangeModes.indexOf(statRangeMode))}
                <div
                  class="stats-card__panel border-t border-app-outline-subtle bg-app-canvas px-2.5 pt-2.5 pb-2.5 space-y-2"
                  transition:slide={{ duration: 220, easing: cubicOut }}
                >
                  <!-- Entry editor + range -->
                  <div class="stats-toolbar flex flex-col gap-2 sm:flex-row sm:items-stretch">
                    <div class="stats-entry flex items-center gap-0 h-8 flex-1 min-w-0 rounded-md border border-app-outline-subtle bg-app-canvas overflow-hidden">
                      <div class="w-[4.25rem] shrink-0 h-full flex items-center justify-center border-r border-app-outline-subtle bg-app-surface-0">
                        <span class="text-app-micro font-mono text-app-fg-secondary tabular-nums leading-none">{shortDateLabel(editDate)}</span>
                      </div>
                      <input
                        type="text"
                        inputmode="decimal"
                        autocomplete="off"
                        class="prop-num-input flex-1 min-w-0 h-full bg-transparent border-none text-center text-sm font-medium text-app-fg-primary outline-none tabular-nums"
                        use:clampedNumericProp={{
                          kind: 'statLog',
                          getValue: () => statLogs[sid]?.[editDate] ?? 0,
                          setValue: (v) => {
                            const prev = statLogs[sid] ?? {};
                            statLogs = {
                              ...statLogs,
                              [sid]: { ...prev, [editDate]: v },
                            };
                          },
                        }}
                        onblur={() => {
                          persistStatLogEntry(sid, editDate, statLogs[sid]?.[editDate] ?? 0);
                        }}
                        onkeydown={(e) => {
                          if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
                          if (e.key === 'Escape') { statEditEntry = REAL_TODAY_STR; }
                        }}
                      />
                      <span
                        class="shrink-0 min-w-[2rem] max-w-[3.5rem] px-1.5 flex items-center justify-center border-l border-app-outline-subtle text-app-micro font-medium uppercase tracking-wide text-app-fg-muted leading-none truncate"
                        title={stat.unit?.trim() || 'No unit set'}
                      >{stat.unit?.trim() || '—'}</span>
                      <button
                        type="button"
                        class="w-8 h-full shrink-0 flex items-center justify-center border-l border-app-outline-subtle text-app-fg-muted hover:text-red-400 hover:bg-canvas transition-colors"
                        onclick={() => {
                          deleteStatLogEntry(sid, editDate);
                          if (editDate !== REAL_TODAY_STR) statEditEntry = REAL_TODAY_STR;
                        }}
                        aria-label="Delete entry"
                        title="Delete entry"
                      >
                        <Trash2 class="app-icon-small" />
                      </button>
                    </div>

                    <div
                      class="stats-range relative grid grid-cols-5 h-8 shrink-0 rounded-md border border-app-outline-subtle bg-app-canvas px-0.5"
                      style="min-width: min(100%, 13.5rem);"
                      role="group"
                      aria-label="Chart range"
                    >
                      <div
                        class="pointer-events-none absolute top-0.5 bottom-0.5 rounded-sm bg-white transition-transform duration-200 ease-out"
                        style="width: calc((100% - 4px) / 5); left: 2px; transform: translateX(calc({rangeIdx} * 100%))"
                      ></div>
                      {#each rangeModes as mode}
                        <button
                          type="button"
                          class="relative z-10 h-full flex items-center justify-center text-app-micro font-medium tracking-[0.1em] transition-colors {statRangeMode === mode ? 'text-black' : 'text-app-fg-muted hover:text-app-fg-secondary-strong'}"
                          onclick={(e) => { e.stopPropagation(); statRangeMode = mode; }}
                        >{rangeModeLabel(mode)}</button>
                      {/each}
                    </div>
                  </div>

                  <!-- Chart -->
                  <div class="stats-chart relative rounded-md border border-app-outline-subtle bg-app-canvas overflow-hidden">
                    {#if !hasData}
                      <div class="h-[188px] flex flex-col items-center justify-center gap-1 text-center px-4">
                        <div class="text-app-caption text-app-fg-muted">No data in this range</div>
                        <div class="text-app-micro text-app-fg-disabled">Log a value above, or pick another range.</div>
                      </div>
                    {:else}
                      <svg
                        viewBox="0 0 {containerW} {containerH}"
                        width="100%"
                        height="188"
                        class="block select-none"
                        role="slider"
                        aria-label="Select date for {stat.name}"
                        aria-valuemin={0}
                        aria-valuemax={totalDays - 1}
                        aria-valuenow={selectedDayIdx}
                        aria-valuetext={shortDateLabel(toDateStr(new Date(startDate.getTime() + selectedDayIdx * msDay)))}
                        tabindex="0"
                        onclick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const svgX = (e.clientX - rect.left) * (containerW / rect.width);
                          const ratio = Math.max(0, Math.min(1, (svgX - padL) / plotW));
                          const dayIdx = Math.round(ratio * Math.max(0, totalDays - 1));
                          const dateStr = toDateStr(new Date(startDate.getTime() + dayIdx * msDay));
                          statEditEntry = dateStr;
                        }}
                        onkeydown={(e) => {
                          let nextDay = selectedDayIdx;
                          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') nextDay -= 1;
                          else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') nextDay += 1;
                          else if (e.key === 'Home') nextDay = 0;
                          else if (e.key === 'End') nextDay = totalDays - 1;
                          else return;
                          e.preventDefault();
                          statEditEntry = toDateStr(new Date(startDate.getTime() + Math.max(0, Math.min(totalDays - 1, nextDay)) * msDay));
                        }}
                      >
                        <rect x="0" y="0" width={containerW} height={containerH} fill="var(--app-canvas)" />
                        <!-- plot frame -->
                        <rect x={padL} y={padT} width={plotW} height={plotH} fill="var(--app-surface-0)" stroke="var(--app-surface-1)" stroke-width="1" />

                        {#each yTicks as tick}
                          <line x1={padL} y1={tick.y} x2={padL + plotW} y2={tick.y} stroke="var(--app-surface-1)" stroke-width="1" />
                          <text x={padL - 5} y={tick.y + 3.5} text-anchor="end" fill="var(--app-surface-4)" font-size="10" font-family="ui-monospace, monospace">{tick.val % 1 === 0 ? tick.val.toFixed(0) : tick.val.toFixed(1)}</text>
                        {/each}
                        {#each xTicks as tick}
                          <line x1={tick.x} y1={padT} x2={tick.x} y2={padT + plotH} stroke="var(--app-surface-1)" stroke-width="1" />
                          <text x={tick.x} y={padT + plotH + 16} text-anchor="middle" fill="var(--app-surface-4)" font-size="10" font-family="ui-monospace, monospace">{shortDateLabel(tick.date)}</text>
                        {/each}

                        {#if targetY !== null}
                          <line x1={padL} y1={targetY} x2={padL + plotW} y2={targetY} stroke="#4ade80" stroke-width="1" stroke-dasharray="4 4" opacity="0.55" />
                          <text x={padL + plotW - 2} y={targetY - 4} text-anchor="end" fill="#4ade80" font-size="9" opacity="0.8">{prefersLower ? '≤ GOAL' : '≥ GOAL'}</text>
                        {/if}

                        {#each chartData.slice(0, -1) as _, i}
                          {@const d0 = chartData[i]}
                          {@const d1 = chartData[i + 1]}
                          {@const d0Date = new Date(d0.date + 'T00:00:00')}
                          {@const d1Date = new Date(d1.date + 'T00:00:00')}
                          {@const idx0 = Math.round((d0Date.getTime() - startDate.getTime()) / msDay)}
                          {@const idx1 = Math.round((d1Date.getTime() - startDate.getTime()) / msDay)}
                          {@const x0 = padL + idx0 * spacingX}
                          {@const y0 = padT + plotH - ((d0.value - minVal) / range) * plotH}
                          {@const x1 = padL + idx1 * spacingX}
                          {@const y1 = padT + plotH - ((d1.value - minVal) / range) * plotH}
                          {@const gapDays = idx1 - idx0}
                          {@const d0Met = targetVal === null || statValueMeetsTarget(d0.value, targetVal, prefersLower)}
                          {@const d1Met = targetVal === null || statValueMeetsTarget(d1.value, targetVal, prefersLower)}
                          {#if gapDays > 1}
                            {@const leftIdx = idx0 + 1}
                            {@const rightIdx = idx1 - 1}
                            {@const xLeft = padL + leftIdx * spacingX}
                            {@const xRight = padL + rightIdx * spacingX}
                            {@const rectX = xLeft - spacingX / 2}
                            {@const rectW = Math.max(spacingX, (rightIdx - leftIdx + 1) * spacingX)}
                            <rect x={rectX} y={padT} width={rectW} height={plotH} fill="#eab308" fill-opacity="0.05" />
                            <line x1={xLeft} y1={padT} x2={xLeft} y2={padT + plotH} stroke="#a16207" stroke-width="1" stroke-dasharray="2 3" opacity="0.7" />
                            {#if gapDays > 2}
                              <line x1={xRight} y1={padT} x2={xRight} y2={padT + plotH} stroke="#a16207" stroke-width="1" stroke-dasharray="2 3" opacity="0.7" />
                            {/if}
                          {:else if targetVal !== null && d0Met !== d1Met}
                            {@const t = Math.abs((targetVal - d0.value) / (d1.value - d0.value || 1))}
                            {@const midX = x0 + t * (x1 - x0)}
                            {@const midY = y0 + t * (y1 - y0)}
                            <line x1={x0} y1={y0} x2={midX} y2={midY} stroke={lineColor} stroke-opacity={d0Met ? 1 : 0.28} stroke-width="2" stroke-linecap="round" />
                            <line x1={midX} y1={midY} x2={x1} y2={y1} stroke={lineColor} stroke-opacity={d1Met ? 1 : 0.28} stroke-width="2" stroke-linecap="round" />
                          {:else}
                            {@const dimSeg = targetVal !== null && !(d0Met && d1Met)}
                            <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={lineColor} stroke-opacity={dimSeg ? 0.28 : 1} stroke-width="2" stroke-linecap="round" />
                          {/if}
                        {/each}

                        {#each chartData as d}
                          {@const dDate = new Date(d.date + 'T00:00:00')}
                          {@const dayIdx = Math.round((dDate.getTime() - startDate.getTime()) / msDay)}
                          {@const x = padL + dayIdx * spacingX}
                          {@const y = padT + plotH - ((d.value - minVal) / range) * plotH}
                          {@const isLatest = d.date === chartData[chartData.length - 1].date}
                          {@const isPtSelected = statEditEntry === d.date}
                          {@const met = targetVal === null || statValueMeetsTarget(d.value, targetVal, prefersLower)}
                          {#if isPtSelected}
                            <line x1={x} y1={padT} x2={x} y2={padT + plotH} stroke="#e4e4e7" stroke-width="1" stroke-dasharray="3 3" opacity="0.45" />
                          {/if}
                          <g
                            role="button"
                            tabindex="0"
                            style="cursor: pointer"
                            onclick={(e) => {
                              e.stopPropagation();
                              statEditEntry = statEditEntry === d.date ? REAL_TODAY_STR : d.date;
                            }}
                            onkeydown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                statEditEntry = statEditEntry === d.date ? REAL_TODAY_STR : d.date;
                              }
                            }}
                          >
                            <circle
                              cx={x}
                              cy={y}
                              r={isPtSelected ? 4.5 : isLatest ? 3.5 : 2.75}
                              fill={lineColor}
                              fill-opacity={met ? 1 : 0.3}
                              stroke={isPtSelected ? '#fff' : lineColor}
                              stroke-opacity={isPtSelected ? 1 : met ? 1 : 0.3}
                              stroke-width={isPtSelected ? 1.5 : 1}
                            />
                          </g>
                        {/each}
                      </svg>
                    {/if}
                  </div>

                  {#if hasData}
                    <div class="stats-meta grid grid-cols-3 gap-1.5">
                      <div class="stats-meta__cell">
                        <div class="stats-meta__label">MIN</div>
                        <div class="stats-meta__value tabular-nums">{rawMin}{stat.unit ? ` ${stat.unit}` : ''}</div>
                      </div>
                      <div class="stats-meta__cell">
                        <div class="stats-meta__label">MAX</div>
                        <div class="stats-meta__value tabular-nums">{rawMax}{stat.unit ? ` ${stat.unit}` : ''}</div>
                      </div>
                      <div class="stats-meta__cell">
                        <div class="stats-meta__label">LATEST</div>
                        <div class="stats-meta__value tabular-nums" style="color: {statHex}">
                          {chartData[chartData.length - 1].value}{stat.unit ? ` ${stat.unit}` : ''}
                        </div>
                      </div>
                    </div>
                  {/if}
                </div>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
      </div>
      {:else if statsTab === 'body'}
      <div class="stats-screen__body flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar p-2.5">
        <BodyPanel
          profile={bodyProfile}
          readings={bodyReadings}
          units={preferences.body_units}
          canMeasure={!!currentUser}
          onMeasure={() => openMeasureSheet()}
          onAddManual={() => openMeasureSheet({ manual: true })}
          onEditReading={(reading) => openMeasureSheet({ editing: reading })}
          onDeleteReading={removeBodyReading}
          onEditProfile={() => {
            profileSheetOnboarding = false;
            profileSheetOpen = true;
          }}
        />
      </div>
      {:else}
      <div class="stats-screen__body flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar p-2.5 space-y-2">
        {#if historyLoading && historyEntries.length === 0}
          <div class="history-state">
            <RefreshCw class="app-icon-control animate-spin text-app-fg-muted" aria-hidden="true" />
            <span>Loading workout history…</span>
          </div>
        {:else if historyError}
          <div class="history-state history-state--error">
            <span>{historyError}</span>
            <button type="button" onclick={() => void loadWorkoutHistory(true)}>RETRY</button>
          </div>
        {:else if historyEntries.length === 0}
          <div class="history-state">
            <h2>Workout history</h2>
            <p>Finish your first session to see your sets, loads and personal records here.</p>
            <button onclick={exitStatsView}>Back to training</button>
          </div>
        {:else}
          <div class="history-list">
            {#each historyEntries as entry (entry.workout_date)}
              {@const entryDate = new Date(entry.workout_date + 'T00:00:00')}
              {@const perf = entry.performance_snapshot ?? {}}
              {@const snap = entry.workout_snapshot ?? {}}
              {@const exercises = snap.exercises ?? []}
              {@const duration = historyEntryDuration(entry)}
              {@const isOpen = historyExpandedDate === entry.workout_date}
              {@const isSkipped = entry.is_skipped}
              <div class="history-card" class:history-card--open={isOpen} class:history-card--skipped={isSkipped}>
                <button
                  type="button"
                  class="history-card__head"
                  aria-expanded={isOpen}
                  onclick={() => { historyExpandedDate = isOpen ? null : entry.workout_date; void hapticLight(); }}
                >
                  <span class="history-card__date">
                    <span class="history-card__day">{entryDate.getDate()}</span>
                    <span class="history-card__month">{entryDate.toLocaleDateString('en-US', { month: 'short' })}</span>
                  </span>
                  <span class="history-card__main">
                    <span class="history-card__name">{entry.template_name_snapshot || snap.template_name || 'Workout'}</span>
                    <span class="history-card__meta">
                      {#if isSkipped}
                        Skipped
                      {:else}
                        {#if perf.total_sets != null}<span>{perf.total_sets} sets</span>{/if}
                        {#if perf.total_volume_kg != null && perf.total_volume_kg > 0}
                          <span>·</span><span>{formatVolume(perf.total_volume_kg, units)}</span>
                        {/if}
                        {#if detailed && perf.pr_count != null && perf.pr_count > 0}
                          <span>·</span><span class="history-card__pr">{perf.pr_count} PR{perf.pr_count === 1 ? '' : 's'}</span>
                        {/if}
                        {#if duration > 0}
                          <span>·</span><span>{formatDurationHrsMins(duration)}</span>
                        {/if}
                      {/if}
                    </span>
                  </span>
                  <span class="history-card__side">
                    {#if entry.is_perfect_day}
                      <span class="history-pill history-pill--perfect">TARGETS MET</span>
                    {:else if isSkipped}
                      <span class="history-pill history-pill--skipped">SKIPPED</span>
                    {:else}
                      <span class="history-pill">DONE</span>
                    {/if}
                    <ChevronDown class="app-icon-small history-card__chevron {isOpen ? 'history-card__chevron--open' : ''}" aria-hidden="true" />
                  </span>
                </button>

                {#if isOpen}
                  <div class="history-card__body">
                    {#if exercises.length === 0}
                      <p class="history-card__empty">No exercise details stored for this session.</p>
                    {:else}
                      {#each exercises as ex (ex.exercise_id + ':' + ex.name)}
                        {@const done = (ex.sets ?? []).filter((set) => set.reps_completed || set.seconds_completed)}
                        <div class="history-ex">
                          <div class="history-ex__head">
                            <span class="history-ex__name">{ex.name}</span>
                            <span class="history-ex__count">{done.length} set{done.length === 1 ? '' : 's'}</span>
                          </div>
                          <div class="history-ex__sets">
                            {#each done as set (set.set_number)}
                              <span class="history-set" class:history-set--pr={!!set.prs?.length} class:history-set--warm={set.type === 'warmup'}>
                                {#if ex.exercise_type === 'time'}
                                  {formatTime(set.seconds_completed ?? 0)}
                                {:else}
                                  {set.reps_completed ?? 0} × {set.weight ? formatLoad(set.weight, units) : 'bodyweight'}{set.rir != null ? ` @${set.rir}` : ''}
                                {/if}
                              </span>
                            {/each}
                          </div>
                          {#if ex.note}<p class="history-note">{ex.note}</p>{/if}
                        </div>
                      {/each}
                    {/if}
                    {#if snap.notes}<p class="history-note">{snap.notes}</p>{/if}
                    {#if isFinished(entry) && exercises.length}
                      <button type="button" class="history-card__open-day" onclick={() => showLog(entry)}>{detailed ? 'SUMMARY AND EDITS' : 'SUMMARY'} <ChevronRight class="app-icon-small" aria-hidden="true" /></button>
                    {/if}
                    <button
                      type="button"
                      class="history-card__open-day"
                      onclick={() => openHistoryDate(entry.workout_date)}
                    >OPEN THIS DAY <ChevronRight class="app-icon-small" aria-hidden="true" /></button>
                  </div>
                {/if}
              </div>
            {/each}

            {#if historyHasMore}
              <button
                type="button"
                class="history-load-more"
                disabled={historyLoadingMore}
                onclick={() => void loadWorkoutHistory(false)}
              >
                {#if historyLoadingMore}
                  <RefreshCw class="app-icon-small animate-spin" aria-hidden="true" /> LOADING…
                {:else}
                  LOAD OLDER
                {/if}
              </button>
            {:else}
              <p class="history-end">END OF HISTORY</p>
            {/if}
          </div>
        {/if}
      </div>
      {/if}
    </div>

  {:else if currentView === 'edit_stats'}
    <div class="editor-sheet bg-app-surface-1 border border-app-outline-subtle rounded-xl p-3 space-y-3 flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar">
      <div class="flex items-center gap-2 border-b border-app-outline-subtle pb-2 min-h-8">
        <button
          type="button"
          class="w-8 h-8 shrink-0 rounded-lg border border-app-outline-subtle bg-transparent text-app-fg-primary flex items-center justify-center"
          onclick={() => void exitStatsEditor()}
          disabled={editorExitSaving}
          title="Go back"
        >
          <ArrowLeft class="app-icon-control" />
        </button>
        <span class="text-xs font-bold tracking-wider text-app-fg-secondary leading-none shrink-0">STAT EDITOR</span>
        {#if selectedDraftStatId}
          {@const selectedStat = draftStatById(selectedDraftStatId)}
          {@const statIconId = clampItemIcon(selectedStat?.icon ?? DEFAULT_ITEM_ICON)}
          {@const statColorIdx = clampTemplateColor(
            typeof selectedStat?.color === 'number' ? selectedStat.color : DEFAULT_TEMPLATE_COLOR,
          )}
          {@const statColorHex = getTemplateColor(statColorIdx)}
          {@const StatIcon = getStatIcon(statIconId)}
          <div class="flex-1 min-w-0 flex items-center">
            <input
              autocomplete="off"
              class="w-full h-8 bg-app-canvas border text-xs font-medium uppercase text-center px-2 rounded-md outline-none placeholder:text-app-fg-disabled"
              style={`border-color: ${statColorHex}; color: ${statColorHex}; transition: none;`}
              placeholder="Stat name"
              value={selectedStat?.name ?? ''}
              oninput={(e) => {
                const v = (e.currentTarget as HTMLInputElement).value;
                if (selectedStat) patchDraftStat(selectedStat.id, { name: v });
                void persistTrackedStatsNow();
              }}
            />
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              bind:this={statIconBtnEl}
              class="w-8 h-8 rounded-md bg-app-canvas border flex items-center justify-center"
              style="border-color: {statColorHex}; color: {statColorHex}; transition: none;"
              onclick={() => {
                showStatIconPicker = !showStatIconPicker;
                if (showStatIconPicker) showStatColorPicker = false;
              }}
              title="Pick stat icon"
            >
              <StatIcon class="app-icon-control" strokeWidth={ITEM_ICON_STROKE} />
            </button>
            <button
              type="button"
              bind:this={statColorBtnEl}
              class="w-8 h-8 rounded-md bg-app-canvas border flex items-center justify-center relative"
              style="border-color: {statColorHex}; transition: none;"
              onclick={() => {
                showStatColorPicker = !showStatColorPicker;
                if (showStatColorPicker) showStatIconPicker = false;
              }}
              title="Pick stat color"
            >
              <div class="w-5 h-5 rounded-md" style="background-color: {statColorHex}; transition: none;"></div>
            </button>
          </div>
          <ItemIconPicker
            bind:open={showStatIconPicker}
            iconIndex={statIconId}
            accentColor={statColorHex}
            anchorEl={statIconBtnEl ?? null}
            onChange={(idx) => {
              if (selectedStat) patchDraftStat(selectedStat.id, { icon: clampItemIcon(idx) });
              void persistTrackedStatsNow();
            }}
          />
          <TemplateColorPicker
            bind:open={showStatColorPicker}
            colorIndex={statColorIdx}
            anchorEl={statColorBtnEl ?? null}
            onChange={(idx) => {
              if (selectedStat) patchDraftStat(selectedStat.id, { color: clampTemplateColor(idx) });
              void persistTrackedStatsNow();
            }}
          />
        {:else}
          <div class="flex-1 min-w-0 flex items-center">
            <input
              autocomplete="off"
              class="w-full h-8 bg-app-canvas border border-app-outline-subtle text-xs font-medium uppercase text-center px-2 rounded-md outline-none placeholder:text-app-fg-disabled"
              placeholder="Stat name"
              disabled
              value=""
            />
          </div>
        {/if}
      </div>
      {#if statSaveError}
        <p class="text-app-micro text-red-300 leading-snug">{statSaveError}</p>
      {/if}

      <div class="builder-editor-grid">
        <div class="col-start-1 row-start-1 h-5 flex items-center justify-between gap-1 min-w-0">
          <span class="text-app-micro uppercase tracking-[2px] text-app-fg-muted leading-none">STATS</span>
          <span class="text-app-micro tabular-nums text-app-fg-disabled leading-none shrink-0">{draftStats.length}/{MAX_STATS}</span>
        </div>
        <div class="col-start-2 row-start-1 h-5 flex items-center border-l border-app-outline-subtle pl-2">
          <span class="text-app-micro uppercase tracking-[2px] text-app-fg-muted leading-none">PROPERTIES</span>
        </div>

        <div class="col-start-1 row-start-2 flex flex-col min-h-0 min-w-0 self-stretch">
          <div class="flex flex-col gap-1 min-w-0 flex-1 min-h-0 overflow-x-hidden" role="list" bind:this={statListBody} ondrop={handleStatDrop} ondragover={handleStatDragOver}>
            {#if draftStats.length === 0}
              <div class="text-center py-4 border border-dashed border-app-outline-subtle rounded-lg text-app-micro text-app-fg-muted leading-snug">
                No stats yet.<br />
                Tap NEW to create one.
              </div>
            {/if}
            {#each draftStats as stat, index (listKey(statListKeyById, stat.id))}
              {@const isSelected = selectedDraftStatId === stat.id}
              {@const RowIcon = getStatIcon(stat.icon)}
              {@const rowColor = getTemplateColor(
                clampTemplateColor(
                  typeof stat.color === 'number' ? stat.color : DEFAULT_TEMPLATE_COLOR,
                ),
              )}
              <div class="list-row-shell" in:listRowIn out:listRowOutInstant>
              <div
                class="flex items-stretch gap-1 h-8 cursor-grab active:cursor-grabbing"
                role="listitem"
                aria-roledescription="Reorderable stat"
                data-list-row
                style="transform: translateY({dragShift(statDraggedIndex, statDragOverIndex, index)}px); transition: transform 150ms ease; {statDraggedIndex === index ? 'opacity: 0.25;' : ''}"
                draggable="true"
                ondragstart={(e) => handleStatDragStart(e, index)}
                ondragend={handleStatDragEnd}
                use:touchReorder={{
                  index,
                  container: () => statListBody,
                  rowCount: () => draftStats.length,
                  onStart: (i) => {
                    statDraggedIndex = i;
                    statDragOverIndex = i;
                  },
                  onOver: (i) => {
                    if (statDragOverIndex !== i) statDragOverIndex = i;
                  },
                  onDrop: commitStatReorder,
                  onCancel: () => {
                    statDraggedIndex = null;
                    statDragOverIndex = null;
                  },
                }}
              >
                <button
                  type="button"
                  class="w-6 h-8 shrink-0 flex items-center justify-center border rounded-md text-app-micro font-medium leading-none transition-colors {isSelected ? '' : 'bg-app-surface-1 border-app-outline-subtle text-app-fg-secondary hover:border-app-outline hover:text-app-fg-secondary-strong'}"
                  style={isSelected ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary)` : ''}
                  onclick={() => {
                    if (statRowDragged) return;
                    selectDraftStat(stat.id);
                  }}
                >
                  {index + 1}
                </button>
                <div
                  class="flex-1 h-8 min-w-0 px-1.5 border rounded-md text-xs flex items-center cursor-pointer transition-colors {isSelected ? '' : 'bg-app-surface-0 border-app-outline-subtle hover:bg-app-surface-1 hover:border-app-outline'}"
                  style={isSelected ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary)` : ''}
                  role="button"
                  tabindex="0"
                  aria-pressed={isSelected}
                  aria-label="Select stat {stat.name}"
                  onclick={() => selectDraftStat(stat.id)}
                  onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectDraftStat(stat.id); } }}
                >
                  <div class="flex items-center gap-1 min-w-0 flex-1">
                    <span
                      class="template-list-color-squircle shrink-0 w-4 h-4 flex items-center justify-center"
                      style="background-color: {rowColor}"
                      title="Stat color & icon"
                      aria-hidden="true"
                    >
                      <RowIcon class="size-2.5 text-black/80" strokeWidth={ITEM_ICON_STROKE} />
                    </span>
                    {#if editingStatNameId === stat.id}
                      <input
                        type="text"
                        autocomplete="off"
                        use:focusExerciseNameInput
                        use:clampedStatNameProp={{
                          getValue: () => stat.name,
                          setValue: (v) => { patchDraftStat(stat.id, { name: v }); },
                        }}
                        onclick={(e) => e.stopPropagation()}
                        onblur={endStatNameEdit}
                        onkeydown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') {
                            e.preventDefault();
                            (e.currentTarget as HTMLInputElement).blur();
                          }
                        }}
                        class="font-medium bg-transparent border-0 p-0 m-0 focus:outline-none focus:ring-0 text-xs uppercase flex-1 min-w-0 truncate leading-none {isSelected ? 'text-app-fg-primary' : 'text-app-fg-secondary'}"
                        placeholder="NAME"
                      />
                    {:else}
                      <span
                        class="font-medium text-xs flex-1 min-w-0 truncate leading-none select-none {isSelected ? 'text-app-fg-primary' : 'text-app-fg-secondary'}"
                        role="button"
                        tabindex="0"
                        aria-label="Rename stat {stat.name}"
                        title="Tap to rename"
                        onclick={(e) => {
                          if (isSelected) {
                            e.stopPropagation();
                            beginStatNameEdit(stat.id);
                          }
                        }}
                        ondblclick={(e) => {
                          e.stopPropagation();
                          beginStatNameEdit(stat.id);
                        }}
                        onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); beginStatNameEdit(stat.id); } }}
                      >{stat.name || 'Name'}</span>
                    {/if}
                    {#if isSelected}
                      <button
                        type="button"
                        class="w-8 h-8 shrink-0 flex items-center justify-center rounded-md border border-red-900/80 bg-red-950/50 text-red-400 hover:text-red-300 hover:border-red-800 transition-colors"
                        title="Delete stat"
                        onclick={(e) => { e.stopPropagation(); deleteSelectedStat(); }}
                      >
                        <Trash2 class="app-icon-control pointer-events-none" />
                      </button>
                    {/if}
                  </div>
                </div>
              </div>
              </div>
            {/each}
          </div>

          <div class="library-actions mt-1.5">
            <button
              type="button"
              class="library-action-btn library-action-btn--new"
              disabled={draftStats.length >= MAX_STATS}
              onclick={addNewStat}
              title="Create a new stat"
              aria-label="Create new stat"
            >
              <Plus class="app-icon-small" strokeWidth={3} />
              <span>NEW</span>
            </button>
          </div>
        </div>

        <div class="col-start-2 row-start-2 flex flex-col min-h-0 self-stretch border-l border-app-outline-subtle pl-2">
          <div class="flex-1 flex flex-col min-h-0 h-full">
            {#if selectedDraftStatId}
              {#key selectedDraftStatId}
                {@const statId = selectedDraftStatId}
                {@const live = draftStatById(statId)}
                {#if live}
                  {@const hasTarget = !!live.has_target}
                  {@const prefersLower = live.target_prefers_lower ?? true}
                  <!-- Fixed compact card: same height with goal on/off -->
                  <div class="rounded-lg border border-app-outline-subtle bg-app-surface-0 p-2 flex flex-col gap-1.5">
                    <div class="grid grid-cols-2 gap-1.5">
                      <label class="block min-w-0">
                        <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Start</span>
                        <input
                          type="text"
                          inputmode="decimal"
                          autocomplete="off"
                          placeholder="0"
                          class="prop-num-input w-full h-7 bg-app-canvas border border-app-outline-subtle text-center text-xs rounded-md text-app-fg-primary outline-none focus:border-app-outline"
                          use:clampedNumericProp={{
                            kind: 'statValue',
                            getValue: () => draftStatById(statId)?.start_value ?? 0,
                            setValue: (v) => { patchDraftStat(statId, { start_value: v }); },
                          }}
                          onblur={() => void persistTrackedStatsNow()}
                        />
                      </label>
                      <label class="block min-w-0">
                        <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Unit</span>
                        <input
                          type="text"
                          autocomplete="off"
                          placeholder="KG"
                          class="prop-num-input w-full h-7 bg-app-canvas border border-app-outline-subtle text-center text-xs rounded-md text-app-fg-primary outline-none uppercase focus:border-app-outline"
                          use:clampedStatUnitProp={{
                            getValue: () => draftStatById(statId)?.unit ?? '',
                            setValue: (v) => { patchDraftStat(statId, { unit: v }); },
                          }}
                          onblur={() => void persistTrackedStatsNow()}
                        />
                      </label>
                    </div>

                    <div
                      class="relative grid grid-cols-2 w-full rounded-md border border-app-outline-subtle bg-app-canvas p-0.5"
                      role="group"
                      aria-label="Target enabled"
                    >
                      <div
                        class="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-4px)] rounded-md bg-white transition-transform duration-200 ease-out"
                        style="transform: translateX({hasTarget ? 'calc(100% + 4px)' : '0'})"
                      ></div>
                      <button
                        type="button"
                        class="relative z-10 h-6 flex items-center justify-center text-app-micro font-black tracking-[0.1em] transition-colors {!hasTarget ? 'text-black' : 'text-app-fg-muted hover:text-app-fg-secondary-strong'}"
                        onclick={() => {
                          patchDraftStat(statId, { has_target: false, target_value: null });
                          void persistTrackedStatsNow();
                        }}
                      >OFF</button>
                      <button
                        type="button"
                        class="relative z-10 h-6 flex items-center justify-center text-app-micro font-black tracking-[0.1em] transition-colors {hasTarget ? 'text-black' : 'text-app-fg-muted hover:text-app-fg-secondary-strong'}"
                        onclick={() => {
                          const current = draftStatById(statId);
                          const nextTarget =
                            (current?.target_value ?? 0) > 0
                              ? current?.target_value
                              : (current?.start_value ?? 0) > 0
                                ? current?.start_value
                                : 1;
                          patchDraftStat(statId, {
                            has_target: true,
                            target_value: nextTarget ?? 1,
                          });
                          void persistTrackedStatsNow();
                        }}
                      >ON</button>
                    </div>

                    <div class="min-w-0">
                      <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Target</span>
                      <div
                        class="flex items-stretch h-7 rounded-md border overflow-hidden transition-colors {hasTarget
                          ? 'border-app-outline-subtle bg-app-canvas'
                          : 'border-[#1a1a1a] bg-app-canvas opacity-70'}"
                      >
                        <input
                          type="text"
                          inputmode="decimal"
                          autocomplete="off"
                          placeholder="—"
                          disabled={!hasTarget}
                          class="prop-num-input flex-1 min-w-0 h-full bg-transparent border-0 text-center text-xs rounded-none outline-none {hasTarget
                            ? 'text-app-fg-primary'
                            : 'text-app-fg-disabled cursor-not-allowed'}"
                          use:clampedNumericProp={{
                            kind: 'statValue',
                            getValue: () => draftStatById(statId)?.target_value ?? 0,
                            setValue: (v) => {
                              patchDraftStat(statId, { target_value: v > 0 ? v : 1 });
                            },
                          }}
                          onblur={() => void persistTrackedStatsNow()}
                        />
                        <span
                          class="shrink-0 min-w-[2.25rem] max-w-[4rem] px-1.5 flex items-center justify-center border-l text-app-micro font-medium uppercase tabular-nums truncate {hasTarget
                            ? 'border-app-outline-subtle text-app-fg-secondary'
                            : 'border-[#1a1a1a] text-app-fg-disabled'}"
                          title={live.unit?.trim() || 'Unit from above'}
                          aria-hidden="true"
                        >{live.unit?.trim() || '—'}</span>
                      </div>
                    </div>

                    <div class="space-y-1 transition-opacity {hasTarget ? 'opacity-100' : 'opacity-40'}">
                      <div
                        class="relative grid grid-cols-2 w-full rounded-md border border-app-outline-subtle bg-app-canvas p-0.5"
                        role="group"
                        aria-label="Target goal preference"
                        style="pointer-events: {hasTarget ? 'auto' : 'none'}"
                      >
                        <div
                          class="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-4px)] rounded-md bg-white transition-transform duration-200 ease-out"
                          style="transform: translateX({prefersLower ? '0' : 'calc(100% + 4px)'})"
                        ></div>
                        <button
                          type="button"
                          class="relative z-10 h-6 flex items-center justify-center gap-0.5 text-app-micro font-black tracking-[0.06em] transition-colors {prefersLower ? 'text-black' : 'text-app-fg-muted hover:text-app-fg-secondary-strong'}"
                          onclick={() => {
                            patchDraftStat(statId, { target_prefers_lower: true });
                            void persistTrackedStatsNow();
                          }}
                        >
                          <span class="opacity-70">≤</span> UNDER
                        </button>
                        <button
                          type="button"
                          class="relative z-10 h-6 flex items-center justify-center gap-0.5 text-app-micro font-black tracking-[0.06em] transition-colors {!prefersLower ? 'text-black' : 'text-app-fg-muted hover:text-app-fg-secondary-strong'}"
                          onclick={() => {
                            patchDraftStat(statId, { target_prefers_lower: false });
                            void persistTrackedStatsNow();
                          }}
                        >
                          <span class="opacity-70">≥</span> OVER
                        </button>
                      </div>
                      <p class="text-app-micro text-app-fg-disabled leading-snug">
                        {#if prefersLower}
                          Counts as success at or below the target.
                        {:else}
                          Counts as success at or above the target.
                        {/if}
                      </p>
                    </div>
                  </div>
                {/if}
              {/key}
            {:else}
              <div class="flex-1 min-h-0 flex items-center justify-center text-center px-2 py-4 text-app-micro leading-snug text-app-fg-muted border border-dashed border-app-outline-subtle rounded-lg">
                Select a stat to edit.
              </div>
            {/if}
          </div>
        </div>
      </div>
    </div>

  {:else if currentView === 'edit_template'}
    {@const templateEditorColor = getTemplateColor(draftTemplateColor)}
    {@const TemplateEditorIcon = getItemIcon(draftTemplateIcon)}
    <div class="editor-sheet bg-app-surface-1 border border-app-outline-subtle rounded-xl p-3 space-y-3 flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar">
      <div class="flex items-center gap-2 border-b border-app-outline-subtle pb-2 min-h-8">
        <button
          type="button"
          class="w-8 h-8 shrink-0 rounded-lg border border-app-outline-subtle bg-transparent text-app-fg-primary flex items-center justify-center"
          onclick={() => void exitEditTemplate()}
          disabled={editorExitSaving}
          title="Go back"
        >
          <ArrowLeft class="app-icon-control" />
        </button>
        <span class="template-editor-label text-xs font-bold tracking-wider text-app-fg-secondary leading-none shrink-0">TEMPLATE EDITOR</span>
        <div class="flex-1 min-w-0 flex items-center">
          <input
            autocomplete="off"
            class="w-full h-8 bg-app-canvas border text-xs font-medium uppercase text-center px-2 rounded-md outline-none placeholder:text-app-fg-disabled"
            style={`box-shadow: inset 4px 0 ${templateEditorColor};`}
            placeholder="Template name"
            disabled={!editingTemplate}
            use:clampedTemplateNameProp={{
              getValue: () => draftTemplateName,
              setValue: (v) => { draftTemplateName = v; },
            }}
            oninput={() => scheduleTemplateNamePersist(editingTemplateId, draftTemplateName)}
            onblur={() => persistTemplateNameNow()}
          />
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            bind:this={templateIconBtnEl}
            class="w-8 h-8 rounded-md bg-app-canvas border flex items-center justify-center"
            style="border-color: var(--app-outline); color:var(--app-fg-primary)"
            onclick={() => {
              showTemplateIconPicker = !showTemplateIconPicker;
              if (showTemplateIconPicker) showTemplateColorPicker = false;
            }}
            title="Pick template icon"
          >
            <TemplateEditorIcon class="app-icon-control" strokeWidth={ITEM_ICON_STROKE} />
          </button>
          <button
            type="button"
            bind:this={templateColorBtnEl}
            class="w-8 h-8 rounded-md bg-app-canvas border flex items-center justify-center relative"
            style="border-color: var(--app-outline)"
            onclick={() => {
              showTemplateColorPicker = !showTemplateColorPicker;
              if (showTemplateColorPicker) showTemplateIconPicker = false;
            }}
            title="Pick template color"
          >
            <div class="w-5 h-5 rounded-md" style="background-color: {templateEditorColor}; transition: none;"></div>
          </button>
        </div>
        <ItemIconPicker
          bind:open={showTemplateIconPicker}
          iconIndex={draftTemplateIcon}
          accentColor={templateEditorColor}
          anchorEl={templateIconBtnEl ?? null}
          onChange={(idx) => {
            draftTemplateIcon = clampItemIcon(idx);
            void persistTemplateIconNow();
          }}
        />
        <TemplateColorPicker
          bind:open={showTemplateColorPicker}
          colorIndex={draftTemplateColor}
          anchorEl={templateColorBtnEl ?? null}
          onChange={(idx) => {
            draftTemplateColor = clampTemplateColor(idx);
            void persistTemplateColorNow();
          }}
        />
        {#if CatalogView}
          <CatalogView
            open={showExerciseCatalog}
            onclose={() => { showExerciseCatalog = false; }}
            onadd={addCatalogExercise}
            addedCatalogIds={draftCatalogIds}
          />
        {/if}
      </div>
      {#if templateSaveError && currentView === 'edit_template'}
        <p class="text-app-micro text-red-300 leading-snug">{templateSaveError}</p>
      {/if}

      {#if !editingTemplate}
        <div class="text-center py-6">
          <p class="text-xs text-app-fg-muted mb-2">No template loaded for this weekday.</p>
          <button type="button" class="h-8 px-3 bg-app-surface-1 border border-app-outline-subtle text-xs font-bold rounded-md" onclick={() => enterRoutineBuilder()}>Assign or Create</button>
        </div>
      {:else}
        <div class="builder-editor-grid">
          <div class="col-start-1 row-start-1 h-5 flex items-center justify-between gap-1 min-w-0">
            <span class="text-app-micro uppercase tracking-[2px] text-app-fg-muted leading-none">EXERCISES</span>
            <span class="text-app-micro tabular-nums text-app-fg-disabled leading-none shrink-0">{draftExercises.length}</span>
          </div>
          <div class="col-start-2 row-start-1 h-5 flex items-center border-l border-app-outline-subtle pl-2">
            <span class="text-app-micro uppercase tracking-[2px] text-app-fg-muted leading-none">PROPERTIES</span>
          </div>

          <div class="col-start-1 row-start-2 flex flex-col min-h-0 min-w-0 self-stretch">
            <div class="flex flex-col gap-1 min-w-0 flex-1 min-h-0 overflow-x-hidden" role="list" bind:this={exerciseListBody} ondrop={handleExerciseDrop} ondragover={handleExerciseDragOver}>
              {#if draftExercises.length === 0}
                <div class="text-center py-4 border border-dashed border-app-outline-subtle rounded-lg text-app-micro text-app-fg-muted leading-snug">
                  No exercises yet.<br />
                  {#if libraryExercisesAvailable.length > 0}
                    Tap NEW to create one, LIBRARY to pick from exercises you've already made, or EXERCISE CATALOG to browse built-ins.
                  {:else}
                    Tap NEW to create a new exercise, or EXERCISE CATALOG to browse built-ins.
                  {/if}
                </div>
              {/if}

              {#each draftExercises as exercise, index (listKey(exerciseListKeyById, exercise.id))}
                {@const isSelected = selectedExerciseId === exercise.id}
                <div class="list-row-shell" in:listRowIn out:listRowOutInstant>
                <div
                  class="flex items-stretch gap-1 h-8 cursor-grab active:cursor-grabbing"
                  role="listitem"
                  aria-roledescription="Reorderable exercise"
                  data-list-row
                  style="transform: translateY({dragShift(draggedIndex, dragOverIndex, index)}px); transition: transform 150ms ease; {draggedIndex === index ? 'opacity: 0.25;' : ''}"
                  draggable="true"
                  ondragstart={(e) => handleDragStart(e, index)}
                  ondragend={handleDragEnd}
                  use:touchReorder={{
                    index,
                    container: () => exerciseListBody,
                    rowCount: () => draftExercises.length,
                    onStart: (i) => {
                      draggedIndex = i;
                      dragOverIndex = i;
                    },
                    onOver: (i) => {
                      if (dragOverIndex !== i) dragOverIndex = i;
                    },
                    onDrop: commitExerciseReorder,
                    onCancel: () => {
                      draggedIndex = null;
                      dragOverIndex = null;
                    },
                  }}
                >
                  <button
                    type="button"
                    class="w-6 h-8 shrink-0 flex items-center justify-center border rounded-md text-app-micro font-medium leading-none transition-colors {isSelected ? '' : 'bg-app-surface-1 border-app-outline-subtle text-app-fg-secondary hover:border-app-outline hover:text-app-fg-secondary-strong'}"
                    style={isSelected ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary)` : ''}
                    onclick={() => {
                      if (exerciseRowDragged) return;
                      selectExercise(exercise.id);
                    }}
                  >
                    {index + 1}
                  </button>
                  <div 
                    class="flex-1 h-8 min-w-0 px-1.5 border rounded-md text-xs flex items-center cursor-pointer transition-colors {isSelected ? '' : 'bg-app-surface-0 border-app-outline-subtle hover:bg-app-surface-1 hover:border-app-outline'}"
                    style={isSelected ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary)` : ''}
                    role="button"
                    tabindex="0"
                    aria-pressed={isSelected}
                    aria-label="Select exercise {exercise.name || index + 1}"
                    onclick={() => selectExercise(exercise.id)}
                    onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectExercise(exercise.id); } }}
                  >
                    <div class="flex items-center gap-1 min-w-0 flex-1">
                      {#if exercise.exercise_type === 'reps'}
                        <Dumbbell class="app-icon-small shrink-0" style={isSelected ? 'color: var(--app-accent)' : 'color: var(--app-fg-muted)'} />
                      {:else}
                        <Timer class="app-icon-small shrink-0" style={isSelected ? 'color: var(--app-accent)' : 'color: var(--app-fg-muted)'} />
                      {/if}
                      {#if editingExerciseNameId === exercise.id}
                        <input
                          type="text"
                          autocomplete="off"
                          use:focusExerciseNameInput
                          use:clampedExerciseNameProp={{
                            getValue: () => exercise.name,
                            setValue: (v) => { exercise.name = v; markDraftTouched(); },
                          }}
                          onclick={(e) => e.stopPropagation()}
                          onblur={endExerciseNameEdit}
                          onkeydown={(e) => {
                            if (e.key === 'Enter' || e.key === 'Escape') {
                              e.preventDefault();
                              (e.currentTarget as HTMLInputElement).blur();
                            }
                          }}
                          class="font-medium bg-transparent border-0 p-0 m-0 focus:outline-none focus:ring-0 text-xs uppercase flex-1 min-w-0 truncate leading-none {isSelected ? 'text-app-fg-primary' : 'text-app-fg-secondary'}"
                          placeholder="NAME"
                        />
                      {:else}
                        <span
                          class="font-medium text-xs flex-1 min-w-0 truncate leading-none select-none {isSelected ? 'text-app-fg-primary' : 'text-app-fg-secondary'}"
                          role="button"
                          tabindex="0"
                          aria-label="Rename exercise {exercise.name}"
                          title="Tap to rename"
                          onclick={(e) => {
                            if (isSelected) {
                              e.stopPropagation();
                              beginExerciseNameEdit(exercise.id);
                            }
                          }}
                          ondblclick={(e) => {
                            e.stopPropagation();
                            beginExerciseNameEdit(exercise.id);
                          }}
                          onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); beginExerciseNameEdit(exercise.id); } }}
                        >{exercise.name || 'Name'}</span>
                      {/if}
                      {#if isSelected}
                        <button
                          type="button"
                          class="w-8 h-8 shrink-0 flex items-center justify-center rounded-md border border-red-900/80 bg-red-950/50 text-red-400 hover:text-red-300 hover:border-red-800 transition-colors"
                          title="Remove from template"
                          onclick={(e) => { e.stopPropagation(); deleteSelectedExercise(); }}
                        >
                          <Minus class="app-icon-control pointer-events-none" />
                        </button>
                      {/if}
                    </div>
                  </div>
                </div>
                </div>
              {/each}
            </div>

            <div
              class="library-actions mt-1.5"
              class:library-actions--with-library={showLibraryButton}
            >
              <button
                type="button"
                class="library-action-btn library-action-btn--new"
                onclick={addNewExercise}
                title="Create a brand new exercise definition"
                aria-label="Create new exercise"
              >
                <Plus class="app-icon-small" strokeWidth={3} />
                <span>NEW</span>
              </button>
              <div class="library-action-slot min-w-0 overflow-hidden">
                <button
                  type="button"
                  class="library-action-btn library-action-btn--library {showExerciseLibraryPicker ? 'library-action-btn--library-active' : ''}"
                  class:library-action-btn--library-visible={showLibraryButton}
                  onclick={toggleExerciseLibraryPicker}
                  title="Pick from exercises you have already created (reuses the same exercise row for progressive overload across templates)"
                  aria-label="Add from your exercises"
                  aria-expanded={showExerciseLibraryPicker}
                  aria-hidden={!showLibraryButton}
                  tabindex={showLibraryButton ? 0 : -1}
                >
                  <List class="app-icon-small" strokeWidth={2.5} />
                  <span>LIBRARY</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              class="catalog-launch mt-1.5"
              onclick={openExerciseCatalog}
              title="Browse the built-in wger exercise catalog"
            >
              <BookOpen class="app-icon-small shrink-0" />
              <span class="catalog-launch__label">EXERCISE CATALOG</span>
              <span class="catalog-launch__meta">WGER</span>
              <ChevronRight class="app-icon-small shrink-0" />
            </button>

            <div
              class="library-picker-panel"
              class:library-picker-panel--open={showExerciseLibraryPicker && !libraryPickerClosing}
              aria-hidden={!(showExerciseLibraryPicker && !libraryPickerClosing)}
            >
              <div class="library-picker-panel__inner {(showExerciseLibraryPicker && !libraryPickerClosing) ? '' : 'pointer-events-none'}">
                <div class="mt-1.5 rounded-md border border-app-outline-subtle bg-app-surface-0 p-1.5 space-y-1.5 max-h-52 flex flex-col min-h-0">
                  <div class="flex gap-1 shrink-0">
                    <div class="relative shrink-0 flex-1">
                      <Search class="app-icon-small absolute left-2 top-1/2 -translate-y-1/2 text-app-fg-muted pointer-events-none" />
                      <input
                        type="text"
                        inputmode="search"
                        autocomplete="off"
                        spellcheck="false"
                        placeholder=""
                        enterkeyhint="search"
                        class="library-search-input w-full h-7 pl-7 pr-2 rounded-md border border-app-outline-subtle bg-app-surface-1 text-xs text-app-fg-secondary-strong outline-none focus:border-app-outline caret-zinc-200"
                        bind:value={librarySearchQuery}
                        onclick={(e) => e.stopPropagation()}
                        tabindex={showExerciseLibraryPicker && !libraryPickerClosing ? 0 : -1}
                      />
                      {#if !librarySearchQuery}
                        <span
                          class="library-search-caret absolute left-7 top-1/2 -translate-y-1/2 w-px h-3.5 bg-zinc-300 pointer-events-none"
                          aria-hidden="true"
                        ></span>
                      {/if}
                    </div>
                    {#if exerciseLibrary.length > 0}
                      <button
                        type="button"
                        class="relative overflow-hidden h-9 px-2.5 shrink-0 flex items-center gap-1 rounded-md border transition-colors {deleteAllExHolding
                          ? 'border-red-500 text-red-300'
                          : 'border-red-900/50 bg-red-950/30 text-red-400 hover:text-red-300 hover:border-red-800 hover:bg-red-950/50'}"
                        title="Hold to delete all exercises"
                        onmousedown={startDeleteAllExercisesHold}
                        onmouseup={stopDeleteAllExercisesHold}
                        onmouseleave={stopDeleteAllExercisesHold}
                        ontouchstart={startDeleteAllExercisesHold}
                        ontouchend={stopDeleteAllExercisesHold}
                        ontouchcancel={stopDeleteAllExercisesHold}
                        onclick={(e) => e.stopPropagation()}
                      >
                        {#if deleteAllExProgress > 0}
                          <div
                            class="absolute inset-0 z-0 bg-red-900/50 transition-all duration-[20ms]"
                            style="width: {deleteAllExProgress}%;"
                          ></div>
                        {/if}
                        <Trash2 class="app-icon-small pointer-events-none relative z-10" />
                        <span class="relative z-10 text-app-micro leading-none font-medium">DELETE ALL</span>
                      </button>
                    {/if}
                  </div>
                  <div class="space-y-1 max-h-40 overflow-y-auto overscroll-contain no-scrollbar min-h-0">
                    {#if availableLibraryForPicker.length === 0}
                      <p class="text-app-micro text-app-fg-muted px-0.5 py-1 leading-snug">
                        {exerciseLibrary.length === 0
                          ? 'No saved exercises yet. Create one with NEW.'
                          : 'All your exercises are already in this template.'}
                      </p>
                    {:else if filteredLibraryForPicker.length === 0}
                      <p class="text-app-micro text-app-fg-muted px-0.5 py-1 leading-snug">
                        No exercises match “{librarySearchQuery.trim()}”.
                      </p>
                    {:else}
                      {#each filteredLibraryForPicker as libraryEx, libIdx (libraryEx.id)}
                        {@const isReps = libraryEx.exercise_type === 'reps'}
                        {@const isSelectedLib = selectedLibraryExerciseId === libraryEx.id}
                        {@const summary = isReps
                          ? `${libraryEx.target_sets || 0}×${libraryEx.target_reps || 0}`
                          : `${libraryEx.target_sets || 0}× ${libraryEx.target_minutes || 0}m${String(libraryEx.target_seconds || 0).padStart(2, '0')}s`}
                        {@const weight = isReps && libraryEx.current_weight != null ? ` · ${formatLoad(libraryEx.current_weight, units)}` : ''}
                        <div
                          class="w-full h-7 min-w-0 px-1.5 rounded-md border text-xs transition flex items-center gap-1.5 cursor-pointer {isSelectedLib
                            ? 'bg-app-surface-3 border-app-outline text-app-fg-secondary-strong'
                            : 'bg-app-surface-1 border-app-outline-subtle text-app-fg-muted hover:bg-app-surface-2 hover:border-app-outline hover:text-app-fg-secondary'}"
                          role="button"
                          tabindex="0"
                          aria-pressed={isSelectedLib}
                          aria-label="Select library exercise {libraryEx.name}"
                          onclick={() => selectLibraryExercise(libraryEx.id)}
                          onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectLibraryExercise(libraryEx.id); } }}
                          title={isSelectedLib ? '' : 'Select to move or delete'}
                        >
                          <div class="flex items-center gap-1.5 flex-1 min-w-0">
                            <span class="text-app-micro text-app-fg-disabled tabular-nums w-3 text-right shrink-0">{libIdx + 1}</span>
                            {#if isReps}
                              <Dumbbell class="app-icon-small shrink-0 text-app-fg-secondary" />
                            {:else}
                              <Timer class="app-icon-small shrink-0 text-app-fg-secondary" />
                            {/if}
                            <span class="truncate leading-none text-left font-medium">{libraryEx.name}</span>
                            <span class="ml-auto text-app-micro text-app-fg-muted tabular-nums shrink-0">{summary}{weight}</span>
                          </div>
                          {#if isSelectedLib}
                            <button
                              type="button"
                              class="w-8 h-8 shrink-0 flex items-center justify-center rounded-md border border-app-outline bg-app-surface-3 text-app-fg-secondary-strong hover:text-app-fg-primary hover:border-app-outline-strong transition-colors"
                              onclick={(e) => { e.stopPropagation(); moveLibraryExerciseToTemplate(libraryEx); }}
                              title="Move into this template"
                            >
                              <ChevronUp class="app-icon-control pointer-events-none" />
                            </button>
                            <button
                              type="button"
                              class="w-8 h-8 shrink-0 flex items-center justify-center rounded-md border border-red-900/70 bg-red-950/40 text-red-400 hover:text-red-300 hover:border-red-800 transition-colors"
                              onclick={(e) => { e.stopPropagation(); deleteLibraryExercise(libraryEx); }}
                              title="Delete from library (removes from all templates)"
                            >
                              <Trash2 class="app-icon-control pointer-events-none" />
                            </button>
                          {/if}
                        </div>
                      {/each}
                    {/if}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="col-start-2 row-start-2 flex flex-col min-h-0 self-stretch border-l border-app-outline-subtle pl-2">
            <div class="flex-1 flex flex-col min-h-0 h-full">
              {#if selectedExerciseId}
                {@const ex = draftExercises.find((e: any) => e.id === selectedExerciseId)}
                {#if ex}
                  {@const isReps = ex.exercise_type === 'reps'}
                  {@const isLastExercise = draftExercises[draftExercises.length - 1]?.id === ex.id}
                  {@const hasOverride = draftOverrideIds.has(ex.id)}
                  {@const isSuperset = draftSupersetIds.has(ex.id)}
                  {@const baseValues = overrideBaseById[ex.id] ?? baseSnapshotForExercise(ex)}
                  <!-- Fixed structure both modes: type + work + load/progress + rest -->
                  <div class="rounded-lg border border-app-outline-subtle bg-app-surface-0 p-2 flex flex-col gap-2">
                    <div
                      class="relative grid grid-cols-2 w-full rounded-md border border-app-outline-subtle bg-app-canvas p-0.5"
                      role="group"
                      aria-label="Exercise type"
                    >
                      <div
                        class="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-4px)] rounded-md bg-white transition-transform duration-200 ease-out"
                        style="transform: translateX({isReps ? '0' : 'calc(100% + 4px)'})"
                      ></div>
                      <button
                        type="button"
                        class="relative z-10 h-7 flex items-center justify-center gap-1 text-app-micro font-black tracking-[0.1em] transition-colors {isReps ? 'text-black' : 'text-app-fg-muted hover:text-app-fg-secondary-strong'}"
                        aria-pressed={isReps}
                        onclick={() => switchDraftExerciseType(ex, 'reps')}
                      >
                        <Dumbbell class="app-icon-small" strokeWidth={ITEM_ICON_STROKE} />
                        REPS
                      </button>
                      <button
                        type="button"
                        class="relative z-10 h-7 flex items-center justify-center gap-1 text-app-micro font-black tracking-[0.1em] transition-colors {!isReps ? 'text-black' : 'text-app-fg-muted hover:text-app-fg-secondary-strong'}"
                        aria-pressed={!isReps}
                        onclick={() => switchDraftExerciseType(ex, 'time')}
                      >
                        <Timer class="app-icon-small" strokeWidth={ITEM_ICON_STROKE} />
                        TIME
                      </button>
                    </div>

                    {#snippet draftLoad(row: any, field: 'current_weight' | 'increment')}
                      <input
                        type="text"
                        inputmode="decimal"
                        autocomplete="off"
                        aria-label={`${field === 'increment' ? 'Progress' : 'Base'} in ${units}`}
                        class="prop-num-input flex-1 min-w-0 h-full bg-transparent border-0 text-center text-xs rounded-none text-app-fg-primary outline-none"
                        value={toDisplayLoad(row[field] ?? 0, units)}
                        oninput={(e) => {
                          const input = e.currentTarget;
                          const clamp = field === 'increment' ? clampIncrementKgFieldInput : clampBaseKgFieldInput;
                          let value: number;
                          if (units === 'kg') {
                            const typed = clamp(input.value);
                            value = typed.value;
                            if (input.value !== typed.display) input.value = typed.display;
                          } else {
                            input.value = input.value.replace(/[^\d.,]/g, '').slice(0, 6);
                            value = clamp(String(fromDisplayLoad(Number(input.value.replace(',', '.')) || 0, units))).value;
                          }
                          draftExercises = draftExercises.map((item: any) => item.id === row.id ? { ...item, [field]: value } : item);
                        }}
                        onblur={(e) => { e.currentTarget.value = String(toDisplayLoad(row[field] ?? 0, units)); void persistTemplateExercisesNow(); }}
                      />
                      <span class="shrink-0 w-7 flex items-center justify-center border-l border-app-outline-subtle text-app-micro font-medium text-app-fg-muted" aria-hidden="true">{units}</span>
                    {/snippet}
                    <!-- Work -->
                    <div class="space-y-1">
                      <div class="text-app-micro uppercase tracking-[1.5px] text-app-fg-muted font-semibold leading-none">Work</div>
                      <div class="grid gap-1.5 {isReps && detailed ? 'grid-cols-3' : 'grid-cols-2'}">
                        <label class="block min-w-0">
                          <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Sets</span>
                          <input
                            type="text"
                            inputmode="numeric"
                            autocomplete="off"
                            class="prop-num-input w-full h-7 bg-app-canvas border border-app-outline-subtle text-center text-xs rounded-md text-app-fg-primary outline-none focus:border-app-outline"
                            value={ex.target_sets > 0 ? ex.target_sets : ''}
                            oninput={(e) => {
                              const raw = (e.currentTarget as HTMLInputElement).value;
                              const { value, display } = clampSetsFieldInput(raw);
                              draftExercises = draftExercises.map((ee: any) => ee.id === ex.id ? { ...ee, target_sets: value } : ee);
                              const input = e.currentTarget as HTMLInputElement;
                              if (input.value !== display) input.value = display;
                            }}
                            onblur={() => void persistTemplateExercisesNow()}
                          />
                        </label>
                        {#if isReps}
                          <label class="block min-w-0">
                            <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Reps</span>
                            <input
                              type="text"
                              inputmode="numeric"
                              autocomplete="off"
                              class="prop-num-input w-full h-7 bg-app-canvas border border-app-outline-subtle text-center text-xs rounded-md text-app-fg-primary outline-none focus:border-app-outline"
                              value={ex.target_reps > 0 ? ex.target_reps : ''}
                              oninput={(e) => {
                                const raw = (e.currentTarget as HTMLInputElement).value;
                                const { value, display } = clampRepsFieldInput(raw);
                                draftExercises = draftExercises.map((ee: any) => ee.id === ex.id ? { ...ee, target_reps: value } : ee);
                                const input = e.currentTarget as HTMLInputElement;
                                if (input.value !== display) input.value = display;
                              }}
                              onblur={() => void persistTemplateExercisesNow()}
                            />
                          </label>
                          {#if detailed}
                            <label class="block min-w-0">
                              <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Up to</span>
                              <input
                                type="text"
                                inputmode="numeric"
                                autocomplete="off"
                                aria-label="Top of the rep range"
                                placeholder="–"
                                class="prop-num-input w-full h-7 bg-app-canvas border border-app-outline-subtle text-center text-xs rounded-md text-app-fg-primary outline-none focus:border-app-outline"
                                value={ex.target_reps_max || ''}
                                oninput={(e) => {
                                  const { value, display } = clampRepsFieldInput(e.currentTarget.value);
                                  if (e.currentTarget.value !== display) e.currentTarget.value = display;
                                  draftExercises = draftExercises.map((ee: any) => ee.id === ex.id ? { ...ee, target_reps_max: value || null } : ee);
                                }}
                                onblur={() => {
                                  // A range needs a top above its bottom.
                                  if (ex.target_reps_max && ex.target_reps_max <= ex.target_reps) draftExercises = draftExercises.map((ee: any) => ee.id === ex.id ? { ...ee, target_reps_max: null } : ee);
                                  void persistTemplateExercisesNow();
                                }}
                              />
                            </label>
                          {/if}
                        {:else}
                          <div class="min-w-0">
                            <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Min</span>
                            <div class="flex items-stretch h-7 rounded-md border border-app-outline-subtle bg-app-canvas overflow-hidden">
                              <input
                                type="text"
                                inputmode="numeric"
                                autocomplete="off"
                                class="prop-num-input flex-1 min-w-0 h-full bg-transparent border-0 text-center text-xs rounded-none text-app-fg-primary outline-none"
                                value={ex.target_minutes ?? 0}
                                oninput={(e) => {
                                  const raw = (e.currentTarget as HTMLInputElement).value;
                                  const { value, display } = clampMinsFieldInput(raw);
                                  draftExercises = draftExercises.map((ee: any) => ee.id === ex.id ? { ...ee, target_minutes: value } : ee);
                                  const input = e.currentTarget as HTMLInputElement;
                                  if (input.value !== display) input.value = display;
                                }}
                                onblur={() => void persistTemplateExercisesNow()}
                              />
                              <span class="shrink-0 w-7 flex items-center justify-center border-l border-app-outline-subtle text-app-micro font-medium text-app-fg-muted" aria-hidden="true">m</span>
                            </div>
                          </div>
                        {/if}
                      </div>
                    </div>

                    <!-- Load / duration progress — fixed 2 fields both modes -->
                    <div class="space-y-1">
                      <div class="text-app-micro uppercase tracking-[1.5px] text-app-fg-muted font-semibold leading-none">{isReps ? 'Load' : 'Duration'}</div>
                      <div class="grid grid-cols-2 gap-1.5">
                        {#if isReps}
                          <div class="min-w-0">
                            <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Base</span>
                            <div class="flex items-stretch h-7 rounded-md border border-app-outline-subtle bg-app-canvas overflow-hidden">
                              {@render draftLoad(ex, 'current_weight')}
                            </div>
                          </div>
                          <div class="min-w-0">
                            <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Progress</span>
                            <div class="flex items-stretch h-7 rounded-md border border-app-outline-subtle bg-app-canvas overflow-hidden">
                              {@render draftLoad(ex, 'increment')}
                            </div>
                          </div>
                        {:else}
                          <div class="min-w-0">
                            <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Sec</span>
                            <div class="flex items-stretch h-7 rounded-md border border-app-outline-subtle bg-app-canvas overflow-hidden">
                              <input
                                type="text"
                                inputmode="numeric"
                                autocomplete="off"
                                class="prop-num-input flex-1 min-w-0 h-full bg-transparent border-0 text-center text-xs rounded-none text-app-fg-primary outline-none"
                                value={ex.target_seconds ?? 0}
                                oninput={(e) => {
                                  const raw = (e.currentTarget as HTMLInputElement).value;
                                  const { value, display } = clampSecsFieldInput(raw);
                                  draftExercises = draftExercises.map((ee: any) => ee.id === ex.id ? { ...ee, target_seconds: value } : ee);
                                  const input = e.currentTarget as HTMLInputElement;
                                  if (input.value !== display) input.value = display;
                                }}
                                onblur={() => void persistTemplateExercisesNow()}
                              />
                              <span class="shrink-0 w-7 flex items-center justify-center border-l border-app-outline-subtle text-app-micro font-medium text-app-fg-muted" aria-hidden="true">s</span>
                            </div>
                          </div>
                          <div class="min-w-0">
                            <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Progress</span>
                            <div class="flex items-stretch h-7 rounded-md border border-app-outline-subtle bg-app-canvas overflow-hidden">
                              <input
                                type="text"
                                inputmode="numeric"
                                autocomplete="off"
                                class="prop-num-input flex-1 min-w-0 h-full bg-transparent border-0 text-center text-xs rounded-none text-app-fg-primary outline-none"
                                value={ex.increment ?? 0}
                                oninput={(e) => {
                                  const raw = (e.currentTarget as HTMLInputElement).value;
                                  const { value, display } = clampIncrementSecFieldInput(raw);
                                  draftExercises = draftExercises.map((ee: any) => ee.id === ex.id ? { ...ee, increment: value } : ee);
                                  const input = e.currentTarget as HTMLInputElement;
                                  if (input.value !== display) input.value = display;
                                }}
                                onblur={() => void persistTemplateExercisesNow()}
                              />
                              <span class="shrink-0 w-7 flex items-center justify-center border-l border-app-outline-subtle text-app-micro font-medium text-app-fg-muted" aria-hidden="true">s</span>
                            </div>
                          </div>
                        {/if}
                      </div>
                    </div>

                    <!-- Rest -->
                    <div class="space-y-1 pt-0.5 border-t border-app-outline-subtle">
                      <div class="text-app-micro uppercase tracking-[1.5px] text-app-fg-muted font-semibold leading-none">Rest</div>
                      <div class="grid grid-cols-2 gap-1.5">
                        <div class="min-w-0">
                          <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Min</span>
                          <div class="flex items-stretch h-7 rounded-md border border-app-outline-subtle bg-app-canvas overflow-hidden">
                            <input
                              type="text"
                              inputmode="numeric"
                              autocomplete="off"
                              class="prop-num-input flex-1 min-w-0 h-full bg-transparent border-0 text-center text-xs rounded-none text-app-fg-primary outline-none"
                              value={ex.rest_minutes ?? 0}
                              oninput={(e) => {
                                const raw = (e.currentTarget as HTMLInputElement).value;
                                const { value, display } = clampRestMinsFieldInput(raw);
                                draftExercises = draftExercises.map((ee: any) => ee.id === ex.id ? { ...ee, rest_minutes: value } : ee);
                                const input = e.currentTarget as HTMLInputElement;
                                if (input.value !== display) input.value = display;
                              }}
                              onblur={() => void persistTemplateExercisesNow()}
                            />
                            <span class="shrink-0 w-7 flex items-center justify-center border-l border-app-outline-subtle text-app-micro font-medium text-app-fg-muted" aria-hidden="true">m</span>
                          </div>
                        </div>
                        <div class="min-w-0">
                          <span class="text-app-micro text-app-fg-muted block mb-0.5 leading-none">Sec</span>
                          <div class="flex items-stretch h-7 rounded-md border border-app-outline-subtle bg-app-canvas overflow-hidden">
                            <input
                              type="text"
                              inputmode="numeric"
                              autocomplete="off"
                              class="prop-num-input flex-1 min-w-0 h-full bg-transparent border-0 text-center text-xs rounded-none text-app-fg-primary outline-none"
                              value={ex.rest_seconds ?? 0}
                              oninput={(e) => {
                                const raw = (e.currentTarget as HTMLInputElement).value;
                                const { value, display } = clampRestSecsFieldInput(raw);
                                draftExercises = draftExercises.map((ee: any) => ee.id === ex.id ? { ...ee, rest_seconds: value } : ee);
                                const input = e.currentTarget as HTMLInputElement;
                                if (input.value !== display) input.value = display;
                              }}
                              onblur={() => void persistTemplateExercisesNow()}
                            />
                            <span class="shrink-0 w-7 flex items-center justify-center border-l border-app-outline-subtle text-app-micro font-medium text-app-fg-muted" aria-hidden="true">s</span>
                          </div>
                        </div>
                      </div>
                      <p class="text-app-micro text-app-fg-disabled leading-snug">Between sets during the workout.</p>
                    </div>

                    <!-- Supersets & day-specific overrides -->
                    <div class="space-y-1.5 pt-1.5 border-t border-app-outline-subtle">
                      <button
                        type="button"
                        class="w-full h-8 flex items-center justify-between gap-2 rounded-md border px-2 transition-colors {isSuperset ? 'border-emerald-700/60 bg-emerald-950/30' : 'border-app-outline-subtle bg-app-canvas hover:border-app-outline'} disabled:opacity-40"
                        disabled={isLastExercise}
                        title={isLastExercise ? 'Add another exercise after this one to make a superset' : 'Run straight into the next exercise without a rest timer'}
                        onclick={() => toggleExerciseSuperset(ex.id)}
                      >
                        <span class="flex items-center gap-1.5 text-app-micro font-bold uppercase tracking-[1.2px] {isSuperset ? 'text-emerald-300' : 'text-app-fg-secondary'}">
                          <Link2 class="app-icon-small" />
                          Superset with next
                        </span>
                        <span class="relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors {isSuperset ? 'bg-emerald-500' : 'bg-app-surface-4'}">
                          <span class="absolute app-icon-small rounded-full bg-white transition-transform duration-150 {isSuperset ? 'translate-x-3.5' : 'translate-x-0.5'}"></span>
                        </span>
                      </button>
                      <button
                        type="button"
                        class="w-full h-8 flex items-center justify-between gap-2 rounded-md border px-2 transition-colors {hasOverride ? 'border-amber-700/60 bg-amber-950/30' : 'border-app-outline-subtle bg-app-canvas hover:border-app-outline'}"
                        title="Keep values for this day separate from the shared exercise"
                        onclick={() => toggleExerciseDayOverride(ex.id)}
                      >
                        <span class="flex items-center gap-1.5 text-app-micro font-bold uppercase tracking-[1.2px] {hasOverride ? 'text-amber-300' : 'text-app-fg-secondary'}">
                          <SlidersHorizontal class="app-icon-small" />
                          Override for this day
                        </span>
                        <span class="relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors {hasOverride ? 'bg-amber-500' : 'bg-app-surface-4'}">
                          <span class="absolute app-icon-small rounded-full bg-white transition-transform duration-150 {hasOverride ? 'translate-x-3.5' : 'translate-x-0.5'}"></span>
                        </span>
                      </button>
                      {#if hasOverride}
                        <p class="text-app-micro leading-snug text-amber-300/80">
                          This day only. Base stays {baseValues.target_sets ?? 0} × {isReps ? `${baseValues.target_reps ?? 0}${baseValues.target_reps_max ? `–${baseValues.target_reps_max}` : ''} reps` : `${baseValues.target_minutes ?? 0}m ${baseValues.target_seconds ?? 0}s`}{isReps ? ` @ ${formatLoad(Number(baseValues.current_weight ?? 0), units)}` : ''}.
                        </p>
                      {/if}
                    </div>
                  </div>
                {/if}
              {:else}
                <div class="flex-1 min-h-0 flex items-center justify-center text-center px-2 py-4 text-app-micro leading-snug text-app-fg-muted border border-dashed border-app-outline-subtle rounded-lg">
                  Select an exercise to edit.
                </div>
              {/if}
            </div>
          </div>
        </div>
      {/if}
    </div>
  {:else if currentView === 'routines_menu'}
    <div class="editor-sheet bg-app-surface-1 border border-app-outline-subtle rounded-xl p-3 space-y-3 flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar">
      <RoutinesMenu
        onBack={closeRoutinesMenu}
        onEditRoutine={handleEditRoutineFromMenu}
        onViewRoutine={handleViewRoutineFromMenu}
        onDownload={(id) => void exportRoutineFile(id)}
        onImported={(id) => void onRoutineImported(id)}
        onActivate={onRoutineActivate}
        onListChange={handleRoutineListChange}
        currentUserId={currentUser?.id ?? ''}
        bind:activeRoutineId
        initialList={preloadedRoutineList}
        initialAllRoutines={preloadedAllRoutines}
        initialBookmarkIds={preloadedBookmarkIds}
      />
    </div>
  {/if}
  </div>
  {/key}
  </div>
  {#if ctaBarVisible && currentView === 'track' && workoutState !== 'active'}
    <div class="app-stage-cta">{@render ctaBar(ctaBarEditorDisabled)}</div>
  {/if}
  {#if shownLift}
    {@const lift = shownLift}
    {#key lift.id}
      <ExerciseSheet exercise={lift} detail={sessionDetail} reps={trackedReps} seconds={liveSeconds} live={!!liveLift} {detailed}
        logs={training.logs} library={exerciseLibrary} today={selectedDateStr > REAL_TODAY_STR ? REAL_TODAY_STR : currentView === 'track' ? selectedDateStr : REAL_TODAY_STR}
        inSession={[...(activeWorkoutTemplate?.exercises ?? []), ...(sessionBase?.exercises ?? [])].map((ex) => ex.id)}
        {units} barKg={preferences.bar_kg} busy={sheetBusy} error={sheetError}
        swappedFrom={sessionDetail.swaps[plannedIdFor(sessionDetail, lift.id)] ? sessionBase?.exercises.find((ex) => ex.id === plannedIdFor(sessionDetail, lift.id))?.name ?? null : null}
        onset={(index, patch) => patchLiveSet(lift, index, patch)} onadd={(warmup) => addLiveSet(lift, warmup)} onremove={(index) => removeLiveSet(lift, index)}
        onnote={(text) => changeSession({ ...sessionDetail, notes: { ...sessionDetail.notes, [lift.id]: text } })}
        onload={(kg) => setWorkingWeight(lift.id, kg)} onbar={(kg) => setPreference('bar_kg', kg)}
        onswap={(to) => void swapLift(lift, to)} onskip={() => leaveOutLift(lift)} onclose={() => (openLift = null)} />
    {/key}
  {/if}
  {#if sessionSheetOpen && untrimmedSession && workoutExercisesEditable}
    <SessionSheet planned={untrimmedSession} detail={{ ...sessionDetail, trim: shownTrim }} started={startedLifts} library={exerciseLibrary} {detailed} {units}
      busy={sheetBusy} error={sheetError} ontrim={trimSession} onadd={(choice) => void addLift(choice)}
      onnote={(note) => changeSession({ ...sessionDetail, note })} onclose={() => (sessionSheetOpen = false)} />
  {/if}
  {#if openLog}
    {#key openLog.log.workout_date}
      <LogSheet log={openLog.log} logs={training.logs} {units} fresh={openLog.fresh} canEdit={detailed && !isWaiting(openLog.log.workout_date)}
        onsave={amendLog} onclose={() => (openLog = null)} />
    {/key}
  {/if}
  {#if dayPickerOpen}
    {@const planned = plannedTemplateId(REAL_TODAY_STR, TODAY_WEEKDAY)}
    <Sheet title="Train something else today" subtitle="Only today changes. Your schedule stays as it is." onclose={() => (dayPickerOpen = false)}>
      <ul class="day-picker">
        {#each trainableTemplates as template (template.id)}
          <li><button type="button" aria-pressed={activeTemplate?.id === template.id} onclick={() => setDaySwap(template.id)}>
            <i style:background={getTemplateColor(template.color ?? DEFAULT_TEMPLATE_COLOR)} aria-hidden="true"></i>
            <span><strong>{template.name}</strong><small>{template.exercises.map((ex) => ex.name).join(', ')}</small></span>
            {#if template.id === planned}<em>Planned</em>{/if}
          </button></li>
        {/each}
      </ul>
      {#if daySwap && !planned}<button type="button" class="train-anyway" onclick={() => { if (currentUser) { try { localStorage.removeItem(daySwapKey(currentUser.id)); } catch { /* blocked */ } } daySwap = null; dayPickerOpen = false; }}>Back to a rest day</button>{/if}
    </Sheet>
  {/if}
  {:else if !bootOverlayVisible}
    <div class="auth-screen">
      <section class="auth-story" aria-label="Lift Tracker overview">
        <Brand version={APP_VERSION} />
        <div class="auth-story__copy">
          <h1>Workouts and<br /><em>training history.</em></h1>
          <p>Plan a week or build a cycle. Log each set and see how your lifts change over time.</p>
        </div>
        <ul>
          <li><b>No paywall.</b> Every routine, exercise and year of history stays open.</li>
          <li><b>Works offline.</b> Sets are saved on your device first, then synced.</li>
          <li><b>Your data leaves with you.</b> Export it or read it through the API.</li>
        </ul>
        <nav>
          <button type="button" onclick={() => programLabOpen = true}>Program lab</button>
          <a href="/api" target="_blank" rel="noreferrer">Data API ↗</a>
        </nav>
      </section>
      <section class="auth-form-column" aria-label="Sign in or create an account">
      <div class="auth-form-heading">
        <h2>{authMode === 'signup' ? 'Create account' : 'Welcome back'}</h2>
        <p>{authMode === 'signup' ? 'Keep your training log in sync across devices.' : 'Pick up where you left off.'}</p>
      </div>

      <div class="auth-panel-card rounded-xl border border-app-outline-subtle bg-app-surface-1 overflow-hidden">
        <div class="p-1 border-b border-app-outline-subtle bg-app-surface-0">
          <div
            class="relative grid grid-cols-2 rounded-md border border-app-outline-subtle bg-app-canvas p-0.5"
            role="group"
            aria-label="Authentication mode"
          >
            <div
              class="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-4px)] rounded-md bg-white transition-transform duration-200 ease-out"
              style="transform: translateX({authMode === 'signup' ? '0' : 'calc(100% + 4px)'})"
            ></div>
            <button
              type="button"
              class="auth-mode-switch relative z-10 h-9 flex items-center justify-center text-app-micro font-black tracking-[0.12em] transition-colors {authMode === 'signup' ? 'text-black' : 'text-app-fg-muted hover:text-app-fg-secondary-strong'}"
              disabled={signingIn}
              aria-pressed={authMode === 'signup'}
              onclick={() => setAuthMode('signup')}
            >
              Sign up
            </button>
            <button
              type="button"
              class="auth-mode-switch relative z-10 h-9 flex items-center justify-center text-app-micro font-black tracking-[0.12em] transition-colors {authMode === 'signin' ? 'text-black' : 'text-app-fg-muted hover:text-app-fg-secondary-strong'}"
              disabled={signingIn}
              aria-pressed={authMode === 'signin'}
              onclick={() => setAuthMode('signin')}
            >
              Sign in
            </button>
          </div>
        </div>

        <div class="p-3 text-left">
          <form
            class="flex flex-col gap-2.5"
            onsubmit={(e) => {
              e.preventDefault();
              if (signingIn || authError || !authSubmitReady) return;
              void handleUsernameAuth();
            }}>
              <div class="relative">
                <User class="absolute left-3 top-1/2 -translate-y-1/2 app-icon-control text-app-fg-muted pointer-events-none" />
                <input
                  type="text"
                  autocomplete="username" autocapitalize="none" autocorrect="off"
                  spellcheck="false"
                  maxlength={MAX_USERNAME_LEN}
                  bind:value={authUsername}
                  disabled={signingIn}
                  aria-label="Username"
                  placeholder="Username"
                  class="h-11 w-full pl-10 pr-3 rounded-xl bg-app-canvas border border-app-outline-subtle text-sm text-app-fg-primary placeholder:text-app-fg-disabled outline-none focus:border-zinc-500 disabled:opacity-60"
                  oninput={(e) => {
                    clearAuthFeedback();
                    authUsername = sanitizeUsernameInput((e.currentTarget as HTMLInputElement).value);
                  }}
                />
              </div>
            <div>
              <div class="relative">
                <Lock class="absolute left-3 top-1/2 -translate-y-1/2 app-icon-control text-app-fg-muted pointer-events-none" />
                <input
                  type={showPassword ? "text" : "password"}
                  autocomplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                  maxlength={MAX_PASSWORD_LEN}
                  bind:value={authPassword}
                  disabled={signingIn}
                  placeholder={authMode === 'signup' ? 'Password · 6+ characters' : 'Password'}
                  aria-label="Password"
                  class="h-11 w-full pl-10 pr-3 rounded-xl bg-app-canvas border border-app-outline-subtle text-sm text-app-fg-primary placeholder:text-app-fg-disabled outline-none focus:border-zinc-500 disabled:opacity-60"
                  oninput={(e) => {
                    clearAuthFeedback();
                    authPassword = sanitizePasswordInput((e.currentTarget as HTMLInputElement).value);
                  }}
                />
                <button class="reveal-password" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onclick={() => showPassword = !showPassword}>{showPassword ? 'Hide' : 'Show'}</button>
              </div>
              <div
                class="auth-confirm-reveal"
                class:auth-confirm-reveal--open={authMode === 'signup'}
                aria-hidden={authMode !== 'signup'}
              >
                <div class="auth-confirm-reveal__inner">
                  <div class="relative">
                    <LockKeyhole class="absolute left-3 top-1/2 -translate-y-1/2 app-icon-control text-app-fg-muted pointer-events-none z-10" />
                    <input
                      type={showPassword ? "text" : "password"}
                      autocomplete="new-password"
                      maxlength={MAX_PASSWORD_LEN}
                      bind:value={authConfirmPassword}
                      disabled={signingIn || authMode !== 'signup'}
                      placeholder="Confirm password"
                      tabindex={authMode === 'signup' ? 0 : -1}
                      aria-label="Confirm password"
                      class="h-11 w-full pl-10 pr-3 rounded-xl bg-app-canvas border border-app-outline-subtle text-sm text-app-fg-primary outline-none focus:border-zinc-500 disabled:opacity-60"
                      oninput={(e) => {
                        clearAuthFeedback();
                        authConfirmPassword = sanitizePasswordInput((e.currentTarget as HTMLInputElement).value);
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
            <div class="auth-submit-crossfade h-11 min-h-11">
              <button
                type="submit"
                class="auth-submit-crossfade__layer auth-submit-btn auth-submit-btn--default h-11 min-h-11 rounded-xl font-black text-app-caption tracking-[0.15em] flex items-center justify-center px-3 text-center leading-snug
                  {authSubmitBtnLit ? 'auth-submit-crossfade__layer--lit auth-submit-crossfade__layer--interactive' : ''}
                  {authFeedbackExiting ? 'auth-submit-crossfade__layer--top' : ''}"
                disabled={signingIn || authFeedbackLit || (!authSubmitReady && !authFeedbackExiting)}
                aria-hidden={!authSubmitBtnLit}
                aria-busy={signingIn}
                aria-label={signingIn ? 'Checking credentials' : authMode === 'signup' ? 'Sign up' : 'Sign in'}
                tabindex={authSubmitBtnLit ? 0 : -1}
              >
                {#if signingIn}
                  <RefreshCw class="app-icon-control shrink-0 animate-spin" aria-hidden="true" />
                {:else}
                  {authMode === 'signup' ? 'Create account →' : 'Sign in →'}
                {/if}
              </button>
              {#if authCrossfadeShowFeedback}
                <div
                  role="status"
                  aria-live="polite"
                  class="auth-submit-crossfade__layer auth-submit-btn auth-submit-btn--feedback h-11 min-h-11 rounded-xl font-black text-app-caption tracking-[0.15em] flex items-center justify-center px-3 text-center leading-snug
                    auth-submit-btn--error
                    {authFeedbackLit ? 'auth-submit-crossfade__layer--lit auth-submit-crossfade__layer--top' : ''}
                    {authError && authFeedbackLit ? 'auth-submit-btn--error-nudge' : ''}"
                  title={authError ?? undefined}
                  ontransitionend={onAuthCrossfadeTransitionEnd}
                >
                  <span class="auth-submit-btn__feedback flex items-center gap-1.5 min-w-0 max-w-full">
                    <CircleAlert class="auth-submit-btn__icon app-icon-small shrink-0" aria-hidden="true" />
                    <span class="line-clamp-2 min-w-0">{authError}</span>
                  </span>
                </div>
              {/if}
            </div>
            <p class="auth-help">{authMode === 'signup' ? 'Use 3–24 letters, numbers, _ or -. Save your password somewhere safe. There’s no email recovery.' : 'Use the username you chose when you joined.'}</p>
          </form>
        </div>
      </div>
      </section>
    </div>
  {/if}
  </div>
  </div>

  {#if bootOverlayVisible}
    <div
      class="boot-overlay"
      class:boot-overlay--exit={bootOverlayExiting}
      ontransitionend={onBootOverlayTransitionEnd}
    >
      {@render bootScreen()}
    </div>
  {/if}
  </div>


</div>

<ConfirmDeletePopup
  bind:open={templateDeleteConfirmOpen}
  label={(() => {
    const tpl = templates.find((t) => t.id === templateDeleteConfirmId);
    return tpl ? `[ ${tpl.name} ]` : '';
  })()}
  message="Template and its schedule slots will be removed."
  anchorEl={templateDeleteConfirmAnchorEl}
  onConfirm={confirmTemplateDelete}
/>

<MeasureSheet
  bind:open={measureSheetOpen}
  profile={bodyProfile}
  editing={measureEditing}
  startManual={measureManual}
  units={preferences.body_units}
  onDismiss={() => {
    measureSheetOpen = false;
    measureEditing = null;
    measureManual = false;
  }}
  onSave={persistBodyReading}
  onEditProfile={() => {
    measureSheetOpen = false;
    measureEditing = null;
    profileSheetOnboarding = false;
    profileSheetOpen = true;
  }}
/>

<ProfileSheet
  bind:open={profileSheetOpen}
  profile={bodyProfile}
  units={preferences.body_units}
  onboarding={profileSheetOnboarding}
  onDismiss={() => {
    profileSheetOpen = false;
    profileSheetOnboarding = false;
  }}
  onSave={persistBodyProfile}
/>

<UndoToast />
