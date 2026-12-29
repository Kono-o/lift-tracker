# Testing the training changes

## Program lab

Open **Program lab** from the sign-in screen for a local guest draft, from Account and settings on a phone, or from the desktop sidebar. The editor saves a new routine when you publish a draft. Guest and signed-in drafts have separate storage keys. Anyone with access to the browser profile can read local drafts.

1. Start blank or copy your active plan. Duplicate a workout, reorder movements and pair two adjacent movements. Moving a partner away breaks that link. Undo and redo restore the selected workout. History retains up to 40 edits while the editor is open.
2. On Schedule, choose a weekly plan or a 1–28 day cycle. Assign workouts, leave rest days, rotate the cycle or repeat it. Switching back to weekly keeps seven dates. Undo before closing to restore a longer cycle.
3. Preview counts sets, estimated minutes and external load volume. It assumes three seconds per rep and counts programmed holds and between-set rests. It excludes transitions, equipment setup and body mass.
4. Download JSON or sign in to save a new routine. A saved copy follows existing community visibility. Avoid personal details in names or exercise notes. Switch to the new plan separately in Routines. Retrying an unchanged draft reuses its ID. An edit starts a new request.
5. Open Health and refresh after a few saves. Check success counts, failures, timeouts and cancellations separately.

## Operational targets

| Operation | Target p95 to response headers |
| --- | ---: |
| Read or draft autosave | 1.5 s |
| Other write | 2 s |
| Finish or API export | 3 s |
| Program import | 5 s |

These are provisional budgets. Each operation retains the most recent 100 attempts in memory. The percentile uses successful responses only. A dash means no successful sample yet. The client measures requests through the tracked fetch wrapper. External API consumers can inspect Server-Timing for verification and query costs. The Health view cannot see requests from another device or a standalone API script. Counters reset on reload or account change. They contain no credentials or workout payloads.

The request deadline covers response headers, 15 seconds on the client and 8 seconds for server data calls. Body streaming, retries in upstream libraries and UI rendering can add time. Autosave retries back off from 3 to 60 seconds. A database conflict stops automated retries. Review the other device before continuing. A finish the server refuses restores the active session. Retrying the same completed submission should never apply progression twice.

## Interrupted sessions

When cancelling offline, the app records the date and start time for that account. It retries on reconnect, on launch and before saving another session. The server ignores late saves for cancelled drafts. Local storage must be available for the cancellation queue to survive a restart. The browser regression test interrupts the cancellation request and reloads before starting another workout.

A draft belongs to the date it started. A second device can finish it, but a different completed log for that day cannot be silently overwritten. There is still one log per calendar day. If two devices make incompatible edits, the app reports a conflict. It does not merge those edits automatically.

## No connection

A finished workout is written to the device before it is sent. A card above the workout shows what is waiting and offers Sync now. It is also retried on launch and on reconnect. The server recognises the start time and revision, so sending it twice is safe. If the server refuses it, the card says why and lets you keep trying or discard it.

On launch the app waits 1.5 seconds for the server, or not at all when the device reports no connection, then opens the copy saved after the last successful load. The OFFLINE label stays until the server answers. Creating routines, changing plans and API keys wait for a connection.

An access token lasts an hour. Without a connection it cannot be renewed, and the auth client reports that nobody is signed in. The app reads the stored session instead and blocks data requests until there is a valid token. Otherwise they would go out as an anonymous visitor and return empty lists.

The website registers a service worker that stores the app's own files. A new version is used once the old tabs are closed, or on the next load while online. It never stores API answers or public profiles. Development and Android do not use it. To check it, run `npm run build`, then `npm run preview`, load the page twice and turn off the network in the browser's developer tools.

## Regression checks

Run npm test, npm run test:scale, npm run test:db, npm run check, npm run test:e2e and npm run build. Use CHROME_PATH to select an installed Chrome binary. Browser tests use a local Supabase fixture. Database tests use disposable PostgreSQL in PGlite. Never run supabase/setup.sql against an existing project.

On physical hardware, check background timers across midnight, system process eviction, reconnecting after a cancelled workout, Bluetooth permissions and a stable reading on a paired scale. Simulated tests cannot verify those device behaviors.

## Android phone steps

In the Android app open **Stats → Metrics → Connect steps** and allow read access. On Android 14 or later with SDK extension 20 or newer, [Health Connect can count phone steps](https://developer.android.com/health-and-fitness/health-connect/features/steps) while Lift Tracker is closed. On older extensions a separate connected source must supply the readings. The app uses Android 14 framework APIs. No background service, scheduled polling job, activity recognition permission or write permission is needed.

The panel reads aggregated calendar days across Health Connect sources. A watch or another app can contribute to the result. The Nothing widget may use a different source. Missing days show a dash. No previous steps can be recovered if no source recorded them. The panel refreshes on opening, on foregrounding and every minute while visible.

Only the panel preference is saved per Lift Tracker account. Health Connect permissions apply to the Android profile. Other people using that profile could enable the panel and see the same steps. Hide steps removes the panel preference. Use Permissions to revoke Android access. Counts are never sent to Supabase or added to manual metrics.

For a physical test, grant access, note today's total, swipe Lift Tracker away, walk with the phone, wait for Health Connect to update and reopen Metrics. Compare against Health Connect's daily total. Revoke the permission and confirm readings disappear when returning to the panel.

## Live Android workout notification

Start a session in the installed Android app and allow notifications. **Account and settings → Live workout notification** controls the live notification separately from rest alerts and weekly reminders. The Android channel is named **Live workout**. The notification is silent by default. Android lock-screen privacy settings determine what is visible while locked.

The collapsed view shows elapsed time, workout name and set progress. Expand it to check the next movement, target, current timed set or rest end time. Tap to reopen the app. Set changes update the same notification. Android runs the clock while the screen is off. There is no polling service. Finishing, cancelling, signing out or disabling the switch clears the notice. A failed finish restores it with the draft. Swipe it away to hide it for the current session. The notification expires after 90 minutes without an update.

For device testing, lock the phone after starting a workout. After a minute, compare the notification clock to the in-app timer. Verify the collapsed and expanded views at large font sizes, exercise a superset, edit a weight, then cancel and check the shade. Also test with Android notification permission denied. Logging must still work.

### Notification controls

Expand the Android notification to log the displayed rep target at the current working weight. Enter a missing weight in the app first. For a timed exercise, start the timer, pause or resume, then log the elapsed time. During rest, Skip rest cancels the pending alert. Stop workout changes the buttons for 20 seconds. Choose Finish & save or Keep going. Only an empty session without an active timer offers End empty session. A failed finish restores the draft.

The receiver is private to the app. Each notification update replaces its action token. Duplicate or stale commands cannot log a second set, and commands delayed more than eight seconds are ignored. Android 12 and later require unlocking before an action. Swiping the app out of Recents or process eviction leaves the actions available. They save changes on the device and reconcile them with the same draft when you reopen the app. A conflicting draft on another device requires review. Force Stop in Android settings disables actions until you relaunch. No persistent service is needed.

### Timed reminders

In Account and settings, use Add timed reminder for up to six schedules in addition to the original weekly training reminder. Choose training, walking, a weigh-in, mobility or a review, then set a local time and weekdays. New reminders start at 08:00 daily. The × removes a schedule. Turning off the original workout reminder leaves the extra schedules active. Matching type, time and weekday combinations produce only one alert.

Android schedules the reminders independently. Precise alarm access is optional. Without it Android can batch or delay alerts. Changes to the schedule replace the previous requests. Sign-out cancels them. For a device test, schedule a walk two minutes ahead for today, close the app and verify the alert. Repeat with a changed time and confirm the old time no longer triggers.
