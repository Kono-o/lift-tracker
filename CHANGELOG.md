# Changelog

All notable changes to Lift Tracker are documented here.

## [Unreleased]

## [1.1.1] - 2027-01-02

No database change is needed.

- **New type.** Wide, light names and numbers, quiet text.
- **The light moves.** The colour on top of a page drifts like warm air while you are there, a touch or a logged set sends a ring through it, and it rests when you do. Fine film grain over every colour.
- **Every chart burns.** Lines are glowing ridges, bars are columns of heat, and they cool into a print of dots. They rise as you reach them and flow while you look.
- **Setup is new.** Every question has something to play with: an athlete that changes with your goal, the days of your week, a body to tap, and the workout that comes out of it.
- **The check-in asks one thing at a time.** Slide and the ground rises under your finger. Sore muscles are tapped on a body. You can save at any point.
- **The calendar glows.** Trained days burn, hotter the more you lifted. Tap the month to see the whole year, swipe to turn it.
- Today opens with a ring of every set you have planned. Tap a lift on it to see its load. During a workout the sets you log light up.
- Small tiles and cards show what their number has been doing.
- All charts is a gallery: every chart shows itself before you open it.
- Rate a finished workout by sliding.
- **Your picture is your own weight plate now**, cut and lit from your account. It is also on your public profile and in the picture for links.
- Sign-in opens with an athlete under a thermal camera, and links to the Android app.
- History opens with every day of the past months as embers, and lists workouts by date with what you lifted.
- Lifts opens with the lift that came furthest, and every lift shows its curve.
- The schedule is a line of days, each workout lit in its own colour. Routines are cards.
- Pages open with a single short movement: names spread out, needles run to their value, the week is dealt like cards.
- **Pages are instruments now.** Recovery, the routine check, habits and every muscle open with a burning dial. Muscles and the year in review open as a flower of petals. Body weight and the max of a lift stand on a round scale with your goal and best on it.
- Progress is a stack of colour cards on a phone.
- The week in Plan is a row of glowing cards with the first lifts of each day. Every workout keeps its own colour.
- Resting counts down on a ring.
- Your profile takes the colour of your picture, and shows your weeks in a row.
- **Much smoother.** Backgrounds and tiles no longer draw all the time, so the app does nothing while you look at it, and swipes, tabs and scrolling keep up with your finger.
- **Far less vibration.** Only for a logged set, start, finish, the end of a rest, an error and the wheels. Taps, tabs and cards are silent, and the vibrations that are left are shorter.
- **Pages stay where they are.** Today, past days and the bottom bar no longer jump while data loads, and logging a set no longer moves the page.
- The keyboard no longer squeezes the page or lifts the bottom bar.
- The offline note waits a few seconds, so it no longer blinks on every short gap.
- Opens faster with a slow connection.
- Without a routine, Today shows one clear next step.
- Lines under a finished, coming or empty day are no longer cut off by the bar.
- A finished workout counts and lists only the lifts you really did.

## [1.1.0] - 2027-01-02

No database change is needed.

- **A new design from the ground up**, on every screen, for phone and desktop. Each page opens with one field of colour that says what it is about: orange training, violet the plan, blue strength, pink body, green recovery. New type, real icons, thinner charts, far less empty space. See `docs/DESIGN.md`.
- The next step is always in one bar under your thumb: start, log, skip the rest, edit.
- Resting shows a large clock with the next set under it, and asks how many reps you had left.
- All settings are on one page with a list of its parts next to it.
- Sign-in says at once if a username is free, what a password still needs, and when Caps Lock is on.
- **Updates** can download by themselves and install while you are away from the app. Never during a workout. Release notes show afterwards.
- Progress opens with twelve weeks you can slide along, and a tile for every subject.
- **Taken?** One tap on a lift switches to its backup. The sets you did stay, the backup takes the rest with its own weight. One tap undoes it.
- **Gyms.** Enter the plates, bars, dumbbells and machine stacks of each gym. Weights, steps, warm-ups and suggestions then only use what is there. Switch gyms from the workout menu.
- Plates per side under the weight of every bar lift.
- **Cycles can wait.** Miss a day and the workout stays next until you do it.
- The screen stays on during a workout, and can flash when a rest is over.
- Import from FitNotes.
- Try the app at `/demo` without an account. Nothing is saved.
- Your weight goal as a line in the weight chart, and everything you ever lifted under Progress.
- Swapping an exercise keeps the sets, reps and rest that were planned.

## [1.0.19] - 2026-12-31

- Sign out when Supabase confirms the current account or session was deleted. Offline workouts stay available during connection outages.
- Show Android update prompts on the sign-in screen.

## [1.0.18] - 2026-12-30

Apply `20261225000000_set_detail_and_records.sql`, `20261226000000_api_access.sql`, `20261229000000_exercise_catalog.sql`, `20261230000000_training_intelligence.sql`, `20261231000000_sessions_and_discipline.sql` and `20270101000000_smart_coach.sql` to use everything below. Older databases keep working with the new parts hidden.

### New
- A redesigned workout logger with a set counter and one-tap shortcuts to log another lift next.
- Redesigned Today, Plan, Progress and You screens with an AMOLED palette, blue accents, clearer typography and layouts for phone and desktop.
- Questions after sign-up lead to a first routine and start times. All of them can be skipped.
- Screens for everything the coach does: briefing, debrief, questions, check-ins, readiness, sleep, blocks, goals, targets, discipline, forecasts, charts and its rules.
- A calendar for any month and year, and a history you can search.
- See which muscles are short of sets on a body map.
- A coach at your side. Before a workout: loads, warm-ups, last time and bests within reach. Between sets: the next load, how long to rest and when to stop. After: what each lift was worth and the next step. The advice line of an exercise already uses it.
- One next step at any time, from a first goal to lights out, and at most three questions, the ones whose answers help most.
- A first routine made from your goal, level, days, time, equipment and sore joints, and a careful first load for lifts you have never done.
- Estimated strength follows every set, with a range. Bad days, mistyped loads and sets without a rating no longer throw it off.
- Pull-ups, dips and push-ups count your body weight, so they have a real max, forecasts and planned loads.
- Muscle recovery in hours, with runs and other sports, unfamiliar work and your own pace counted in. Readiness learns which signals mean something for you.
- Records the time of every set, and so your rest. Also what hurt, how much you enjoyed a workout, and eleven daily marks such as caffeine, motivation and protein. Each is compared with your strong days.
- Weight, waist, body fat and strength read together: gaining muscle, gaining fat or losing it.
- Early signs of too much training, taken from several signals at once.
- Nine more API endpoints: `/next`, `/questions`, `/brief`, a debrief, the next set, a starting load, a routine designer, `/body/change` and `/marks`. `PATCH /me` takes your gym's equipment.
- Several sessions a day, up to nine. A planned second workout comes up after the first. Runs and walks the phone notices count for planned ones.
- Target start times, for every workout, a weekday or one date. Each session knows how late it was, with reminders before and when you are running late.
- Discipline score from 0 to 100: showing up, starting on time, finishing the plan and daily habits, with what lowered it.
- Sleep from phone use, for nights nothing measured. Off until you allow usage access. Sleep debt, regularity and a bedtime counted back from your alarm.
- Readiness uses sleep debt, takes a week of heart rate variability instead of one morning, and says how much a short night usually costs.
- Your own rep curve per lift, how well you judge reps in reserve, the weekly sets that worked best for you, and what goes with strong days.
- A check of your own data: what is missing, stuck or left out, with the fix.
- Lift profiles, habits, comparing two spans of time, a year in review, and percentiles among competitive lifters.
- 55 coach settings with ranges, explanations and five presets.
- The rules follow current research, listed with sources in docs/SCIENCE.md.
- Goals: what you train for, your level, muscles to focus on, joints to protect, target lifts and dates.
- Routine check: a score against your goal, what to improve and why, and a better version you can apply. Rewrite a routine for a hotel gym or a sore joint.
- Training blocks: weeks that build up, back off and peak, with sets, reps, loads and effort for every session. Repeat a week, deload early or skip a deload.
- Readiness, muscle recovery, forecasts, reasons a lift is stuck, insights, a weekly review and data for more than 20 charts.
- Steps, distance, floors, sleep and pulse from Android with the app closed, sent to your account.
- Notifications for missed workouts, streaks, deloads, goals and the weekly review, at most one a day by default. Step goal notifications come on top of that.
- Finished workouts can be written to Health Connect.
- More than 60 API endpoints for all of this.
- A new exercise catalog: 413 exercises and 2,943 variations with standard names. Machine and bench preacher curl are now one exercise with a choice, and each choice keeps its own weights and records.
- Search by any common name, muscle, sport or equipment. Tell it your equipment and it hides what you cannot do. Star exercises to keep them close.
- Every exercise shows what it trains from 0 to 10, stress on each joint, steps, the common mistake, easier and harder steps, and swaps with the reason.
- 27 muscles in place of 15. A set counts toward each muscle by its score, so weekly sets per muscle will differ from before.
- Timed sets can hold a weight and a distance, with records for both.
- Assisted pull-ups, chin-ups and dips count the right way round: less help is the record and the next step.
- Label a setup, such as a hotel gym, to keep its weights apart.
- API: `/movements` filters by muscle, equipment and sport, and exercises carry `catalog_key`, `setup` and `distance`.
- Log a load, reps in reserve and a type for each set. Add sets, notes and rep ranges.
- Swap a movement, shorten a session or add an exercise for today only.
- Progress by week, muscle and lift, with estimated 1RM, separate records for weight, reps and volume, and a plate calculator.
- Edit or delete a saved workout. Records and load increases follow.
- Import from Strong or Hevy, export CSV.
- API v2 with personal keys: workouts by exercise name, CSV and calendar links, webhooks, a change feed, an endpoint for AI assistants, and a guide at `/api` that runs requests.

### Reliability
- Creating or importing a routine again after a lost connection no longer makes a second copy.
- When the coach cannot load, the screen says why and offers to try again.
- Opening the app reads your history in about a seventh of the size, then only what changed. Old detail is tidied every night, and unused indexes are gone.
- Finishing a workout works without a connection. It is stored first and sent once.
- With a workout running, the app opens after 1.5 seconds on a slow connection and at once with none. It used to wait for every retry.
- An expired sign-in no longer shows the sign-in screen when there is no connection.
- Requests that lost their token are stopped, so an account can no longer look empty.
- The website opens offline after the first visit.
- A drawing error shows a recovery screen instead of a blank page.
- Deleting an account that owns routines works directly in the database too.

### Changed
- Light or dark follows your device.
- Dates follow your device's language.
- Everything lives in your account. Copies on the device are gone, except for a workout that is running or not sent yet. Without one, opening the app needs a connection.
- API: a workout with another name on the same day becomes the next session instead of answering 409.
- Exercise names keep the capitals you type.

### Removed
- Program lab, including the draft without an account. **Plan** does the same work.
- The OLED theme, animations, and holding or swiping to log and erase. Everything has a visible button.
- The paper and dot-matrix redesign.

## [0.0.1] - 2026-12-19

- Restarted public release numbering. This signed APK uses Android build 10018 and installs over the previous signed release.
- Added flexible workout programs, reliable session drafts, phone step counts and Android workout controls that work after closing the app.
- Added scheduled reminders, personal data exports and opt-in public profiles.
- GitHub updates verify the expected download size, app identity, signature and Android build number before opening the Android installer.
- Install this release manually once from the previous v1.0.x series. The previous updater compares release tags and won't offer v0.0.1.

## [1.0.17] - 2026-11-02

**Body composition & scale discovery** — same **stable signing key** (fingerprint 37:04:C3:...) so in-app updates install cleanly.

### New features
- **Body composition estimate** — whole-body impedance now drives fat, muscle, bone, water, visceral, and metabolic-age estimates using the vendor (openScale) foot-to-foot algorithms, with a compensation engine anchored to known anchors. Estimates are labelled and only shown for rows captured with the provenance gate.
- **Scale discovery** — a ranked, de-duplicated device list folding OS bonded pairs, scan results, and Web Bluetooth reconnects into one stable order so a row never jumps out from under a finger.
- **Activity level** — profiles gain an optional activity level that feeds TDEE; it is never defaulted, so no daily-calorie target is invented.
- **Impedance & pulse capture** — staged capture stores impedance in ohms with its source byte-map and a `captured_version` provenance gate; legacy rows keep their stored values but are distrusted by the estimate UI.

### Fixes & hardening
- Stabilization now publishes the median of an agreeing cluster instead of N consecutive equal frames, so a single dropout, flicker, or corrupt frame no longer strands the user on "hold still".
- Schema: added `profiles.activity`, `body_readings.impedance_ohms/impedance_source/captured_version` with range/length checks; `save_profile` and `save_body_reading` RPCs take the new fields (`20261102010000_activity_and_impedance.sql`).
- Expanded `npm run test:scale` to **42** checks (discovery ordering, stabilization, estimate anchors, schema contract, legacy provenance).

## [1.0.16] - 2026-11-02

**Body metrics & Bluetooth scale sync** — same **stable signing key** (fingerprint 37:04:C3:...) so in-app updates install cleanly.

### New features
- **Body metrics panel** — private body profile (sex, height, birth year, activity) and a timestamped weigh-in history, with BMI/trend readouts and a profile snapshot stored per reading.
- **Bluetooth scale sync** — pair a Cult `0xCF` scale over Web Bluetooth or the native transport, watch a live preview, then save once three identical stable frames are confirmed.

### Fixes & hardening
- BLE session hardening: fixed start/cancel races, disconnect-before-completion, invalid status handling, a 60-second no-reading timeout, retry cleanup, and a case where the live preview weight could reach Save before stable completion.
- Scale protocol now reports weight/status only; undocumented HR/impedance bytes are ignored and legacy rows normalized so stray bytes never appear as measurements.
- Body-table writes are RPC-only: dropped direct insert/update policies and table grants; authenticated users get SELECT/DELETE only (`20261102000000_restrict_body_table_writes.sql`).
- Added `npm run test:scale` — 14 parser/stable-frame/timeout/retry/Web Bluetooth lifecycle checks.

## [1.0.15] - 2026-10-24

**The overhaul release** — same **stable signing key** (fingerprint 37:04:C3:...) so in-app updates install cleanly.

### New features
- **Routine cycles** — routines can run on any 1–28 day loop anchored to a date (e.g. Upper / Rest / Lower / Rest repeating, or a multi-week periodization) instead of being tied to weekdays. Weekly schedules stay the default and you can switch modes at any time.
- **Supersets** — chain exercises back-to-back. The tracker shows a SUPERSET badge, keeps the superseded exercise locked until you finish the current set, and unlocks the pair correctly between rounds.
- **Per-day exercise overrides** — the same exercise can prescribe different sets, reps, weight, rest, and increment in each template/day without touching the shared exercise base. Override weights progress independently from the base exercise.
- **wger exercise catalog** — 932 built-in English exercises with search plus category / equipment / muscle filters, a full detail view with instructions, license attribution, and inline front/back muscle diagrams (primary and secondary highlighting). No custom exercise required anymore.
- **App settings** — Dark / OLED themes, haptics, sound effects, reduce motion, auto rest timer, rest-finished notifications, and weekly workout reminders with configurable time and days.
- **Stats & history** — tracked stats editor, volume / PR / duration history, and access to every past workout directly from the calendar.

### Core workout
- Hold-to-log set bubbles (500 ms) with a short-press manual rep editor; rest timer with orange rest state, countdown, and one-tap stop.
- PR / NEW PR and daily target-completion feedback, instant finish with undo toast, and full history writes.
- Rest state no longer gets stuck after backgrounding, and switching days clears any stale rest/fade state.
- Completing all target sets advances weight; per-day overrides advance their own stored weight, not the shared base.

### Visual & mobile polish
- Mobile-first responsive layout: editors stack vertically on phones and keep the two-column desktop layout on wide screens; bigger touch targets, safe-area padding, and no iOS focus zoom.
- Sci-fi functional styling: 7-segment numerals, animated template underline, breathing start CTA, hold-to-confirm morphs, status surfaces, and OLED-friendly contrast.
- Fixed the EDIT button showing on the history tab, stale header counts, and the OLED change-password button visibility.

### Fixes & hardening
- Leaving the routine editor no longer wipes cycle-day assignments (snapshot is captured before teardown).
- Audit remediation across the stack: RLS/RPC authorization, cross-user data leaks, autosave races, local/UTC date drift, optimistic rollback gaps, import/export atomicity, auth edge cases, and 24 TypeScript errors. The audit notes remain in Git history.

## [1.0.14] - 2026-08-24

**Mobile UX overhaul + new-account fix** — same **stable signing key** (fingerprint 37:04:C3:...) so in-app updates install cleanly.

### Fixes
- Fixed "invalid input syntax for type uuid" crash when creating a template on a brand-new account (routine is now auto-created on demand)
- Hold-to-confirm buttons no longer stuck when touch is cancelled mid-hold (`touchcancel` handling)

### Touch UX
- Long-press and drag to reorder routines, templates, stats, and exercise lists
- Single tap on a selected row's name now renames it (double-click still works with a mouse)
- Deletes for routines/templates use a single-tap confirm popup instead of long-press
- Bigger touch targets: set bubbles, week chevrons, DB status dot hit area, popup buttons
- No more iOS input focus zoom; tap highlight removed
- Overlays respect notch/safe-area insets; settings dialog scrolls internally; auth screen scrolls on short screens
- Update/post-update demos reachable via plain tap on touch devices

## [1.0.13] - 2026-07-18

**Cleanup + fixes** — same **stable signing key** (fingerprint 37:04:C3:...) so in-app updates install cleanly.

### Routines UX
- Routines list starts blank (no auto-created default routine)
- "CREATE ROUTINE" button only shows when no routine is selected
- Empty routine (selected but no templates) shows rest day view instead of onboarding
- New routines start with empty schedule (no pre-seeded template)

### Account deletion
- Fixed `delete_own_account` RPC — was referencing dropped `templates.user_id` column, causing deletion to fail
- Fixed `get_own_data_usage` RPC — same stale reference
- Fixed API fallback route and client-side `deleteAllUserData` for new schema
- Full migration applied to production database

### Internal
- DELETE ALL button (exercise library) font size reduced
- Removed stale `templates_user_id_idx` from base schema

## [1.0.12] - 2026-07-18

**Schema overhaul + routine editor fixes** — same **stable signing key** (fingerprint 37:04:C3:...) so in-app updates install cleanly.

### Database restructuring
- Templates are now **routine-owned** (each template belongs to exactly one routine)
- `template_exercises` junction table eliminated — replaced by `exercise_ids uuid[]` array on each template row
- Exercises remain user-global and reusable across templates
- Full data migration: backfilled `routine_id` + `exercise_ids` from existing data; no user data lost

### Routine editor fixes
- Template list now correctly shows only templates belonging to the active routine
- Switching templates no longer causes other templates to disappear from the list
- Deleting the last template in a routine no longer shows templates from other routines
- Schedule assignments correctly cleared on template deletion (no cross-routine contamination)

### Routines UX
- "CREATE ROUTINE" button does optimistic creation (instant UI, background DB call)
- New routines auto-create a default template so users never see an empty routine
- Routine count chip on user menu (settings panel) and boot screen (loading menu)

### Internal
- Copy, export/import, save, and delete flows rewritten for new schema
- `getSessionBootstrap` simplified (no more junction table queries)
- Data usage RPC updated for routine-owned templates
- Dropped stale `create_template` overload that referenced removed `user_id` column
- `assign_schedule_days` RPC fixed for new ownership model

## [1.0.11] - 2026-07-13

**UI polish + reliability** — same **stable signing key** (fingerprint 37:04:C3:...) so in-app updates install cleanly.

### Workout tracking
- Hardened active-session restore via localStorage (survive kill/background; fix local-only restore when no DB log yet)
- CTA bar stays visible after finish/skip (STATS · WORKOUT COMPLETE · ERASE)
- Soft breathing glow on **Start Workout**
- Timer strip polish; dashed empty set bubbles; green/yellow exercise row outlines
- Exercise list corner borders no longer clipped

### Stats
- Redesigned stats list + graph panel (range pills, min/max/latest chips)
- Unit always shown next to values
- Graph dimming respects OVER / UNDER goal preference

### Editors & motion
- List enter/exit motion (templates/exercises/stats/routines); stable row keys
- Color picker HSV sliders stay smooth while dragging (quantize only on save)
- Boot → app stage reveal crossfade

## [1.0.10] - 2026-07-13

**Feature polish** — template colors, list UI, and routines editor entry. Same **stable signing key** (fingerprint 37:04:C3:...) so in-app updates install cleanly.

### Template colors
- Each template has a color (palette index 0–255 → quantized HSV spectrum)
- Default new-template color is amber gold `#FFBF00`
- HSV color picker (hue / saturation / value sliders + hue squircles)
- **Editable hex field** — type or paste `#RGB` / `#RRGGBB`; snaps to nearest palette entry
- Copy hex button retained
- Color swatches on template lists; rest day uses a white squircle
- Template name underline: six glowing segments in the chosen color

### Routines UX
- Pencil on a routine in the list opens the **routine editor** (not only activate)
- Hold-to-delete for templates (safer accidental delete)
- Faster session bootstrap (batched fetches)

### Database
- Template color range 0–255; default index for new templates maps to `#FFBF00`
- No user data deleted by migrations

## [1.0.9] - 2026-07-13

**Polish release** on multi-routines. Same **stable signing key** (fingerprint 37:04:C3:...) so in-app updates install cleanly.

### Routines UX
- Bookmark icon before the name (selected and unselected)
- Copy bookmark replaces that row (no extra COPYING row); bookmark removed after copy
- Faster batched copy (no N+1); fixed stuck COPYING (busy flag blocked activate)
- COPYING… soft breathe animation
- Rename owned routines via pencil / double-click
- Import button always full label; export → import order; icons swapped per UX
- Routine editor header: name + MY ROUTINES only (no title)
- Bookmark chip: `ROUTINE IS A BOOKMARK (READ ONLY) from @user` — right-aligned; WEEK OVERVIEW left when needed

## [1.0.8] - 2026-07-13

**Feature release** — multi-routines, bookmarks, discovery, import/export. Built and signed with the **exact same long-lived release key** (fingerprint 37:04:C3:...) as all prior 1.0.x releases so in-app updates continue to install cleanly.

### Multi-routines
- Multiple routines per account; assign one as active
- Routines schedule templates across the week; templates hold exercises
- Create, rename, reorder, delete owned routines (keep at least one owned)
- Empty routines show an empty template list (no leftover from the previous assignment)

### Bookmarks & discovery
- Browse other users’ routines; **bookmark** (live read-only link) or **copy** (full editable duplicate)
- Bookmarked routines appear in Your list as `NAME - USERNAME` with a green bookmark badge
- Bookmarked = read-only in the editor; compact chip: `ROUTINE IS A BOOKMARK (READ ONLY) from @user`
- Copy from a bookmark (or community list) to get your own editable routine
- Bookmarked items are hidden from the community tree (they already live under Your routines)
- All Users list is a username tree (one avatar per person, routines nested)

### Import / export
- Export the selected routine as CSV (metadata + week plan + templates/exercises)
- Filename includes the routine name; import button loads exported CSVs as a new owned routine

### Database
- Hardening migration: `set_active_routine`, bookmark/unbookmark RPCs, safe delete, live resync for bookmarked active plans — no user data deleted

## [1.0.5] - 2026-06-10

**Feature release** — new branding, reliable exercise editing, zero-increment support for timed work, and automatic workout duration estimates. Built and signed with the **exact same long-lived release key** (fingerprint 37:04:C3:...) as all prior 1.0.x releases so in-app updates continue to install cleanly.

### New Features & Improvements
- **New app icon / logo**: Replaced the simple dumbbell with a proper gym barbell design across the entire product.
  - Web/PWA: updated `static/icon.svg`, `manifest.webmanifest`, `src/lib/assets/favicon.svg`, and `<link rel="apple-touch-icon">`.
  - Android: regenerated all launcher icons (ldpi through xxxhdpi + round), adaptive icon foreground/background, and the source `assets/icon.png`.
- **Full exercise property editor**: All target fields now work reliably in the routine editor (sets, reps, current weight, +kg, minutes, seconds, +s). Previously only the new rest times were updating/saving correctly; switched the remaining fields to the same controlled + immutable `draftExercises = map(...)` pattern.
- **Timed exercise +s (increment) defaults to 0 and is fully settable to 0**: Client-side clamps, normalize, validation, and display updated. Most importantly, the server-side `save_template_exercises` RPC was fixed (in both `setup.sql` and the rest-time migration) — it no longer forces `greatest(1, ..., 5)` for time exercises. The change was applied live to the DB without any data loss.
- **Automatic session time estimator on the template box**: The header line that used to say only "X EXERCISES • Y SETS" now also shows an estimated total workout duration.
  - Reps sets: 1 minute of work each (as specified).
  - Timed sets: exact target time (`target_minutes * 60 + target_seconds`).
  - Rests: one rest after every set for both types (N sets = N rests per exercise, per feedback).
  - Shown as `• ~45m` or `• ~1h 20m` right next to the exercise/set counts. Works for scheduled templates, active sessions, and historical logs.

All changes preserve the existing stable signing key, auto-update flow, and no-breaking-changes promise.

See v1.0.0 notes for the full original feature list and sideloading story.

## [1.0.4] - 2026-06-09

**Feature release** — focused on better workflow enforcement, phone-native UX, auth onboarding, and polish for the update experience. Built and signed with the **exact same long-lived release key** (fingerprint 37:04:C3:...) as all prior 1.0.x releases so in-app updates continue to install cleanly.

### New Features & Improvements
- **Strict per-exercise set ordering**: You can only log sets in sequence. 
  - Only the "next" unlogged set for an exercise is unlocked and interactive (hold-to-log, manual edit, or timer activate).
  - Future sets are locked: Lock icon centered, dimmed (opacity-60), disabled interactions, plus runtime guards in all start/edit/activate functions.
  - Already-logged previous sets show their values/colors but are closed to new actions.
  - Applies live on "today"; historical views unaffected.
- **Phone back button support**: Hardware back (and iOS swipe in some cases) now closes open editors/menus exactly like the on-screen back arrows:
  - Template editor (`exitEditTemplate` — saves + cleans).
  - Routine editor (`exitRoutineEditor` — saves draft + cleans).
  - Account/settings panel (`closeSettingsPanel`).
  - Stats view/editor (`exitStatsView` / `exitStatsEditor` — saves tracked stats).
  - Guards ensure saves happen the same way.
- **Update and post-update modals**: Touching/clicking outside the dialog no longer closes them (prevents accidental dismiss). Only the X (close) button or "GOT IT" button works. (Update prompt remains unclosable during install.)
- **Auth first-use UX**: 
  - Brand new install on a device defaults to **Sign Up** tab first.
  - After any successful authentication (sign up or sign in), subsequent launches default to **Sign In** tab first.
  - Preference persisted via Capacitor Preferences (survives restarts, but automatically resets on app uninstall/reinstall so fresh installs always start with Sign Up).
  - Social preview icons hidden (code kept for future implementation when OAuth is wired).
- **Remove menu fade-in on reload**: Main app content (`app-stage-reveal`) now reveals immediately (`stageRevealActive` set true right away in boot flow) instead of fading in after a hold. Boot overlay and account reveal timing preserved for loading experience.
- **Faster update experience**: Settle delay before showing the update prompt or post-update "UPDATED" screen reduced from 600ms to **250ms** (after main menu is ready and boot overlay gone). Comment updated to cover both.
- **Markdown support in changelog boxes**: Both the update prompt ("Update available") and post-update ("UPDATED") "WHAT'S NEW" sections now render GitHub release notes as proper markdown (lists, **bold**, *italic*, links, etc.) instead of raw pre-wrapped text. Uses `marked` + `DOMPurify` for safe HTML rendering. Basic styles added for readability in the small dark boxes.
- **Button styling consistency**: The ERASE (past logs) and CANCEL (active workout) side buttons now use bright white text + hover (like STATS and SKIP) instead of dim `text-zinc-500`. Progress/hold states (red) unchanged.
- **Future workouts**: Routine editor and "Edit Exercises" (template) buttons now appear in the header when viewing a future scheduled day (relaxed `showHeaderEditActions`; still no live logging on future).

All changes preserve the existing stable signing key, auto-update flow, and no-breaking-changes promise.

See v1.0.0 notes for the full original feature list and sideloading story.

## [1.0.3] - 2026-06-09

**Feature release** — major quality-of-life and polish additions on top of the stable 1.0.x baseline. Built and signed with the **exact same long-lived release key** (fingerprint 37:04:C3:...) as v1.0.0/v1.0.1/v1.0.2 so in-app updates continue to install cleanly with no uninstall or data loss for existing users.

### New Features & Improvements
- **CSV routine export**: One-click export of your entire routine (all templates + full SMTWTFS schedule) from the routine editor. Produces a clean, human-readable CSV with idiomatic formatting such as "4 × 8 @ 82.5kg (+2.5)". Works great on phone (writes to Android Documents / app-specific storage). Sensible separators and quoting.
- **Per-exercise rest times**: Every exercise (reps-based or timed) now has independent `rest_minutes` + `rest_seconds`. Full input sanitization, clamping (MIN=0), defaults to 0 (displayed as "0"), same patterns as timed targets. Changes live on the exercises table (not the template), with a new DB migration, updated RPCs (`save_template_exercises`, `complete_workout_session`), explicit column selects, immutable client maps, and complete save/fetch/display roundtrips. Rest times are honored by the new rest timer.
- **Doubled rep-set hold duration**: `REP_SET_HOLD_MS` increased to 500 ms for more deliberate "fill to log" interactions.
- **Full post-set rest timer** (the big one):
  - Automatically begins after *any* set is logged (hold-to-log, manual numeric entry, or finishing a timed set).
  - Uses the exercise's own rest time; completely skipped when 0m0s.
  - Re-uses the exact same progress-bar visual/layout as timed exercises (works identically for reps exercises and time exercises during their rest phase).
  - Distinct orange theme (`#f97316` orangey accent) applied to the whole exercise card (background, icon, name, meta, progress cubes) while preserving the normal yellow/green `status-surface` borders.
  - "REST" label written on the left of the rest progress bar, styled identically to the "S1"/"S2" set labels.
  - No stop/pause button (rest is non-interactive by design).
  - 1-second delay + fade: the card gently transitions to orange during the delay; the set bubbles cross-fade (opacity + pointer-events) out while the rest bar cross-fades in.
  - Cross-exercise locking: while rest is active on one exercise, all sets on every *other* exercise are locked (centered Lock icon, reduced opacity, disabled interactions, early-return guards in hold/start/edit/activate paths).
  - Survives refresh: full rest state (exercise, set index, remaining/target seconds, start timestamp) is persisted to `sessionStorage` alongside ongoing timers. On reload the countdown resumes with intervals restarted and visuals restored.
  - Never-offscreen layout: `h-7` relative container + absolutely positioned layers + `min-w-0` everywhere + progress region taking the remaining space after the fixed "REST" label + actions.
  - Precise 00:00 behavior: the bar reaches true 100% fill at exactly zero, the animation freezes, a static full bar is shown briefly (≈250 ms), then the rest UI cleanly ends (bar disappears, sets reappear).
  - Landed together with a large batch of timer-bar hardening that fixed the previous "so many bugs": correct normalization (scaled fraction × dynamic cube count from measured width), phase-shift + adjusted-raw bounce so normal→overtime never jumps or desyncs, `isPast`/`effective` forces + met capture so the bar truly hits 100% when time reaches 0 and stays frozen, snippet deduplication, direct `bind:clientWidth` for cube count, etc.
  - Yellow→green flip on refresh for timed sets also fixed (hydrate now prefers the frozen `target_*` values captured in the workout log's snapshot at the moment the set was originally logged).
- **Strict in-order set logging per exercise**: You can only interact with the "next" unlogged set for an exercise. 
  - At any moment exactly one set (the first unlogged one) is unlocked and fully interactive.
  - All later sets are locked: they display a Lock icon, are dimmed, and have disabled hold/click/activate/edit actions (plus runtime guards in `startRepSetHold`, `beginRepSetEdit`, `activateOrSwitchTimeSet`, etc.).
  - Once the current set is logged the following one automatically unlocks.
  - Already-logged previous sets remain visible with their values and colors but are closed to further logging actions.
  - Only applies during a live active workout on "today"; historical/past/completed views are unaffected and show the full recorded data.
- **Badge placement fix**: "UNTOUCHED" and "NEW PR" badges now sit right next to the exercise name (tight `gap-1` flex subgroup containing the name span + badge, with the name's truncation still working). Removed a layout-breaking `truncate` on the outer name wrapper that was interfering with flex positioning. Badges remain properly aligned/visible even on long names or when the right-hand weight/timer column is present.

All of the above was developed, tested, and landed on top of the v1.0.2 baseline while preserving the existing stable signing key and auto-update guarantees.

See the v1.0.0 release notes for the complete original feature list, sideloading instructions, and philosophy. Everything there still applies; this release is a pure additive polish layer.

## [1.0.2] - 2026-06-09

**Faux test release** (for chained auto-update verification).

This release is primarily intended to let users who installed v1.0.0 or v1.0.1 exercise the full in-app update pipeline one more time in a controlled way (v1.0.1 → v1.0.2). It uses the **exact same stable release signing key** as all prior 1.0.x releases, so the update will install cleanly over existing installs without any "package conflict" or uninstall requirement.

### Purpose of This Faux Release
- Validate end-to-end auto-update on real devices for the second link in the chain.
- Confirm that "last seen version" tracking correctly suppresses re-prompting after a successful update.
- Ensure the native downloader, progress reporting, verification (size + magic bytes), permission flow, and post-update "UPDATED + confetti" screen all continue to work after the v1.0.1 baseline.
- The in-app updater will pull this release via `/repos/Kono-o/lift-tracker/releases/latest` and offer the `lift-tracker-v1.0.2.apk` asset.

### What's Included
- All the solid foundation from v1.0.0 + v1.0.1 (templates, live workouts, rep + timed exercises, custom stats, Supabase sync, beautiful centered update UX).
- Small incremental polish that landed since v1.0.1 (improved identicon/avatar rendering and persistence of custom seeds).
- No breaking changes. The APK is built with the locked-down `scripts/build-release-apk.fish` process and the documented long-lived keystore (see `SIGNING.md` and `RELEASE.md`).

After you update, the first cold start should show the friendly "UPDATED" modal with these notes and confetti. Future real feature releases will follow the same safe signing + distribution rules.

See the v1.0.0 release notes for the complete feature list and sideloading instructions. All of that still applies.

**Thank you for testing the update machinery.** This is what makes a sideloaded Android app feel production-grade.

## [1.0.0] - 2026-06-09

**Lift Tracker v1.0.0** is the first stable release of a focused workout logging app.

This is the complete, holistic foundation: everything you need for serious training in one clean, reliable package — on web as a PWA and as a proper sideloadable Android APK.

### Core Training Experience
- Create and reuse workout templates with any combination of exercises
- Log rep-based sets (weight × reps) and timed exercises (with live timer and auto-stop)
- Fluid live workout screen with easy editing, reordering, and instant feedback
- Full history of every workout with beautiful, fast review

### Stats & Body Tracking
- Fully customizable tracked stats: choose start value, optional target, and a short unit (up to 6 characters)
- Daily stat logging with complete history and quick entry
- Smart archiving: delete a stat and its past logs still keep the original name and unit
- Account menu shows a clear breakdown of your data usage (number of tracked stats, stat logs, templates, exercises, workout logs)

### Sync & Account
- Supabase-powered real-time sync: sign in once and your templates, workouts, stats, and logs are available everywhere
- Private by default with secure auth
- Data usage transparency so you always know how much you're storing

### Android & Distribution (Sideload-first)
- Clean, production-quality signed release APK built with a stable, long-lived release signing key
- **Built-in auto-update system**: on app launch (after sign-in + your data has fully loaded), the app checks GitHub Releases for a newer version
- Beautiful centered update prompt with blur background (matches the style of the account/settings menus)
- "Install" downloads the APK (with real-time progress), verifies it, then hands off to the standard Android package installer
- Handles "install from unknown sources" permission gracefully before downloading
- Post-update: on the first launch after installing a new version you get a nice "UPDATED" changelog popup with confetti
- Website has a demo mode (click the footer) so you can test the entire update UI without a real device

### UI & Polish Highlights in the Stable Release
- Consistent, modern design language across menus, the workout screen, stats, and the update flows
- Loading/boot experience that exactly matches the dimensions and layout of the user menu (no jarring shifts)
- Progress bars, buttons, and "WHAT'S NEW" boxes that feel native and delightful
- Careful attention to small details: no growing dialogs during install, fake delays for satisfying feedback, plain text for identity fields, properly abbreviated data usage chips ("wrk logs", "sts", "sts logs"), etc.

### Technical Foundations
- Svelte 5 + Tailwind + Capacitor for a high-quality native-feeling web + Android experience
- Robust native downloader on Android (HttpURLConnection streaming + size + magic-byte verification) so large APKs download reliably even on flaky connections
- Same signing key is used for every release, guaranteeing that in-app updates install cleanly over previous versions without requiring uninstall

This 1.0.0 release is the solid, complete, and delightful base that everything else will build on. It is ready for daily use on both web and Android.

## [1.0.1] - 2026-06-09

**Faux test release** (for auto-update verification only).

- Small bump used exclusively to test that the in-app update flow (download → progress → system install prompt → post-update changelog) works end-to-end from a clean 1.0.0 install.
- No user-facing changes.

## [0.0.1] - initial (historical)

- Early prototype of the workout logging app (templates, exercises, Supabase sync, PWA + Android builds)
