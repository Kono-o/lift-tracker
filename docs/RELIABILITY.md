# Testing the training changes

## Editing routines

1. Open **Plan → New routine**. Start from a design by the coach, a ready one, an empty one or a file. Retrying after a failed request sends the same request ID, so one routine never becomes two.
2. Open a workout. Changes stay on the page until you save. Leaving with unsaved changes asks first, and waits for a save that is still running.
3. Open **Plan → Schedule** and the schedule editor to choose a weekly plan or a cycle of 1 to 28 days.
4. Open **You → About → Connection** after a few saves. It shows how many requests failed or were slow since the app was opened.

## Operational targets

| Operation | Target p95 to response headers |
| --- | ---: |
| Read or draft autosave | 1.5 s |
| Other write | 2 s |
| Finish or API export | 3 s |
| Program import | 5 s |

These are provisional budgets. Each operation retains the most recent 100 attempts in memory. The percentile uses successful responses only. A dash means no successful sample yet. The client measures requests through the tracked fetch wrapper. External API consumers can inspect Server-Timing for verification and query costs. **You → About → Connection** shows them. It cannot see requests from another device or a standalone API script. Counters reset on reload or account change. They contain no credentials or workout payloads.

The request deadline covers response headers, 15 seconds on the client and 8 seconds for server data calls. Body streaming, retries in upstream libraries and UI rendering can add time. Autosave retries back off from 3 to 60 seconds. A database conflict stops automated retries. Review the other device before continuing. A finish the server refuses restores the active session. Retrying the same completed submission should never apply progression twice.

## Interrupted sessions

When cancelling offline, the app records the date and start time for that account. It retries on reconnect, on launch and before saving another session. The server ignores late saves for cancelled drafts. Local storage must be available for the cancellation queue to survive a restart. The browser regression test interrupts the cancellation request and reloads before starting another workout.

A draft belongs to the date it started. A second device can finish it, but a different completed log for that day cannot be silently overwritten. A day can hold several logs, told apart by a session number. If two devices make incompatible edits, the app reports a conflict. It does not merge those edits automatically.

## No connection

A finished workout is written to the device before it is sent. A card above the workout shows what is waiting and offers Sync now. It is also retried on launch and on reconnect. The server recognises the start time and revision, so sending it twice is safe. If the server refuses it, the card says why and lets you keep trying or discard it.

After the first successful sign-in and load, the device keeps the last routine, recent measurements, preferences, workout history and coaching inputs for that account. A launch waits up to 1.5 seconds before using the saved routine, or opens it immediately when the device reports no connection. The OFFLINE label stays until the server answers. A cached routine can be stale. New sign-ins, routine and plan changes, account management and edits to past workouts require a connection.

Finished workouts and new weigh-ins can sync while the app is closed. Apply `20270102000000_offline_delivery.sql` after the previous migrations and open the updated app online once. Android uses a persisted JobScheduler job that requires a network. The production website uses one-shot Background Sync when available. The OS or browser decides when to run it. Force Stop, power restrictions, revoked credentials and browsers without Background Sync can delay delivery until the next open. The device keeps the original entry until the signed-in app confirms it, so a waiting card can briefly remain after background delivery.

The worker receives a separate random credential that allows the two write operations and returns only a confirmation. The database stores its hash, allows up to 16 registrations per account and expires each after 30 days. The app renews it on connected loads after a week. Signing out clears device uploads and cached views and attempts server revocation. Pending entries remain scoped to their original account for the next sign-in. Clearing app or site storage removes unsent changes. Use a trusted device.

Active drafts, cancellations, daily metric edits and preference changes retry in the signed-in app. Repeated edits to one metric on one date replace the earlier pending value. Sync before editing or deleting a pending weigh-in. Deleted weigh-ins leave only an account and receipt ID to block late retries. Deleted workouts use the same cancellation record as discarded drafts.

Run `npm run build` followed by `node scripts/test-offline.mjs` for an isolated production-shell test with a local mock endpoint. This needs full Chrome or a compatible Chromium executable in `CHROME_PATH`. The test goes offline, reloads, queues a synthetic upload and closes every tab before restoring the connection.

For a closed-app check, start online, disconnect, log a set, finish and add a weigh-in. Close the app, reconnect and check from another device before reopening. Verify one workout and one reading, then reopen the first device and check again. Repeat after a reboot and with the server rejecting a conflicting finish.

An access token lasts an hour. Without a connection it cannot be renewed, and the auth client reports that nobody is signed in. The app reads the stored session instead and blocks data requests until there is a valid token. Otherwise they would go out as an anonymous visitor and return empty lists.

The website registers a service worker that stores the app's own files. A new version is used once the old tabs are closed, or on the next load while online. It never stores API answers or public profiles. Development and Android do not use it. To check it, run `npm run build`, then `npm run preview`, load the page twice and turn off the network in the browser's developer tools.

## Staying within the free plan

Supabase's free plan has 500 MB of database and 5 GB of traffic a month, and pauses a project after a week without use.

- **History travels packed.** `training_log` sends names and targets once and each set as a short word such as `8x60@2+95`. 500 workouts went from 1,736 KB to 236 KB, or from 90 KB to 37 KB compressed. The API reads the same form.
- **Only changes afterwards.** The app asks for what changed since its last answer. A count of all rows shows when something was deleted.
- **Fewer writes.** Nine indexes that nothing needed are gone. Pages leave room, so an autosave rewrites a row in place. A phone that sends the same day again changes nothing.
- **Events only for readers.** The change feed is written only for accounts with an API key or a webhook.
- **A nightly tidy.** `tidy_database` runs at 03:17 through pg_cron. After 120 days it drops the readings of single sources behind a day's totals, after 400 days the hourly steps. Totals, workouts and check-ins are never touched.

Without pg_cron, run `select public.tidy_database();` in the SQL editor now and then.

## Regression checks

Run npm test, npm run test:scale, npm run test:db, npm run check, npm run test:e2e and npm run build. Use CHROME_PATH to select an installed Chrome binary. Browser tests use a local Supabase fixture. Database tests use disposable PostgreSQL in PGlite. Never run supabase/setup.sql against an existing project.

On physical hardware, check background timers across midnight, system process eviction, reconnecting after a cancelled workout, Bluetooth permissions and a stable reading on a paired scale. Simulated tests cannot verify those device behaviors.

## Android phone steps

In the Android app open **You → Phone data** and turn on steps. On Android 14 or later with SDK extension 20 or newer, [Health Connect can count phone steps](https://developer.android.com/health-and-fitness/health-connect/features/steps) while Lift Tracker is closed. On older extensions a separate connected source must supply the readings. The app uses Android 14 framework APIs. A system job looks about every 30 minutes, see [COACH.md](COACH.md#activity-on-android).

The app reads aggregated calendar days across Health Connect sources. A watch or another app can contribute to the result. The Nothing widget may use a different source. No previous steps can be recovered if no source recorded them.

Health Connect permissions apply to the Android profile, so another person using it could connect the same steps. **Stop using this phone** ends the counting. Use **Android permissions** to revoke access. Daily totals go to the signed-in account. They are not added to manual metrics.

For a physical test, grant access, note today's total, swipe Lift Tracker away, walk with the phone, wait for Health Connect to update and open Phone data again. Compare against Health Connect's daily total. Revoke the permission and confirm it shows as off when you return.

## Live Android workout notification

Start a session in the installed Android app and allow notifications. **You → Notifications → Workout in the notification bar** controls the live notification separately from rest alerts and weekly reminders. The Android channel is named **Live workout**. The notification is silent by default. Android lock-screen privacy settings determine what is visible while locked.

The collapsed view shows elapsed time, workout name and set progress. Expand it to check the next movement, target, current timed set or rest end time. Tap to reopen the app. Set changes update the same notification. Android runs the clock while the screen is off. There is no polling service. Finishing, cancelling, signing out or disabling the switch clears the notice. A failed finish restores it with the draft. Swipe it away to hide it for the current session. The notification expires after 90 minutes without an update.

For device testing, lock the phone after starting a workout. After a minute, compare the notification clock to the in-app timer. Verify the collapsed and expanded views at large font sizes, exercise a superset, edit a weight, then cancel and check the shade. Also test with Android notification permission denied. Logging must still work.

### Notification controls

Expand the Android notification to log the displayed rep target at the current working weight. Enter a missing weight in the app first. For a timed exercise, start the timer, pause or resume, then log the elapsed time. During rest, Skip rest cancels the pending alert. Stop workout changes the buttons for 20 seconds. Choose Finish & save or Keep going. Only an empty session without an active timer offers End empty session. A failed finish restores the draft.

The receiver is private to the app. Each notification update replaces its action token. Duplicate or stale commands cannot log a second set, and commands delayed more than eight seconds are ignored. Android 12 and later require unlocking before an action. Swiping the app out of Recents or process eviction leaves the actions available. They save changes on the device and reconcile them with the same draft when you reopen the app. A conflicting draft on another device requires review. Force Stop in Android settings disables actions until you relaunch. No persistent service is needed.

### Timed reminders

In **You → Notifications**, add up to six reminders in addition to the original weekly training reminder. Choose training, walking, a weigh-in, mobility or a review, then set a local time and weekdays. A new reminder starts as a weigh-in on Mondays at 08:00. Turning off the original workout reminder leaves the extra schedules active. Matching type, time and weekday combinations produce only one alert.

Android schedules the reminders independently. Precise alarm access is optional. Without it Android can batch or delay alerts. Changes to the schedule replace the previous requests. Sign-out cancels them. For a device test, schedule a walk two minutes ahead for today, close the app and verify the alert. Repeat with a changed time and confirm the old time no longer triggers.

## Production availability

The production check calls the deployed SvelteKit function and reads the database schema version through PostgREST with the public Supabase key. It never signs in, writes a heartbeat row, or reads an athlete's data. The service role is unnecessary.

1. Apply the pending migrations through `20270105000000_workout_retries.sql` before deploying. Update the minimum version in `src/lib/schemaVersion.ts` when a future release requires a newer schema.
2. Generate a dedicated random secret of at least 32 bytes. Set the same value as `CRON_SECRET` in Vercel production and in GitHub Actions repository secrets. Keep it separate from database credentials. Redeploy after rotation.
3. Set the Actions variable `PRODUCTION_ORIGIN` to the canonical HTTPS origin with no path or trailing slash. The workflow deliberately rejects redirects. The production domain must allow the request to reach the endpoint.
4. Deploy the production app and merge the workflow onto the default branch. Run **Production availability** manually once. Verify the next scheduled invocation in Vercel logs and enable GitHub notifications for failed runs.

Vercel invokes GET /api/health once daily during the 03 UTC hour. GitHub Actions independently requests it at 11:37 and 19:37 UTC with retries for transient failures. A successful check returns an empty 204. A 401 means the token is missing or wrong. A 503 means the server secret is unset, the database did not respond correctly within eight seconds, or its schema is too old. Check Vercel configuration and logs, then Supabase project status and migrations. Restore an already paused project from the Supabase dashboard.

[Supabase Free](https://supabase.com/docs/guides/platform/free-project-pausing) can pause projects with low activity over seven days. These checks generate a few real database requests per day but provide no uptime guarantee. [GitHub schedules](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) may be delayed or disabled after 60 days of public repository inactivity. [Vercel Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs) operates independently. Neither schedule prevents serverless cold starts.
