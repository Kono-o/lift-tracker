# Lift Tracker

Workout logging app with day templates, rep and timed exercises, live timers, stats, and cloud sync via Supabase.

**[Live demo](https://lift-tracker-self.vercel.app)** · **[Android releases](https://github.com/Kono-o/lift-tracker/releases)**

[Account setup](docs/screenshots/account.png) · [Today](docs/screenshots/today.png) · [Live workout](docs/screenshots/workout.png) · [Exercise catalog](docs/screenshots/catalog.png) · [Desktop](docs/screenshots/dashboard.png) · [Progress](docs/screenshots/progress.png) · [API guide](docs/screenshots/api.png)

Swipe between workouts on Today. Tap to log the target reps, or slide across the log button to change the count. Tap an exercise in the list to log it next. Each row shows how many sets you’ve completed.

## Features

- **Your own routines** — write one from scratch, let the coach design it, copy someone else’s or import a file
- **Weekly or cycle routines** — classic weekday schedules, or a repeating day sequence (e.g. Upper / Rest / Lower / Rest) with a 1–28 slot cycle
- **Per-day overrides & supersets** — override sets, reps, load, or rest for the same exercise on a specific day; chain exercises into supersets
- **Rep & timed exercises** — weight/rep tracking plus countdown timers with a visual progress bar. Timed sets can carry a weight and a distance, for carries, sleds, planks and cardio
- **Live workout mode** — session timers, set logging, PR badges, auto rest timer, and overtime tracking
- **Every set its own way** — a load, reps left in reserve and a type (warm-up, drop, to failure) for each set, extra sets, and notes. Warm-ups never count toward records or load increases
- **Change today, keep the plan** — swap a movement for one that trains the same muscles, fit the session into 20 to 60 minutes, add an exercise, or do another day’s workout
- **Everything in your account** — sign in on a new phone and it is all there, and the API reads the same data. After the first online load you can open the cached routine and log workouts without signal. See [offline storage and background sync](docs/RELIABILITY.md#no-connection)
- **Several sessions a day** — a run in the morning, lifting in the evening, a walk at night. Each can have a target start time, and the app knows when you are late
- **Discipline score** — showing up, starting on time, finishing the plan and daily habits, 0 to 100. Illness, travel and breaks do not count against you
- **Progressive overload** — meet every target set to advance the next load or timed target. Set the increment to zero to keep it fixed
- **Built-in exercise catalog** — 413 exercises and nearly 3,000 variations, from first workout to competition lifts. Pick the machine, grip or style and each keeps its own records. Search by any name, muscle, sport or equipment, limit it to what your gym has, and see what a lift trains, how to do it and what to do instead. Works offline
- **Progress** — weekly sets, volume and time, sets per muscle against a target range, estimated 1RM and records for each lift, and a plate calculator
- **A coach at your side** — a briefing before each workout, the next load and rest between sets, a debrief after it, and always one clear next step. It learns your strength, recovery, rest and rep curve from what you log, and asks only what it needs to know
- **Coach without AI** — builds a first routine, scores your routine against your goal and says what to fix, plans blocks with deloads and peaks, estimates readiness, forecasts lifts and explains plateaus. Fixed rules on your own data. See [how it works](docs/COACH.md)
- **Steps and sleep with the app closed** — Android counts through Health Connect and the phone’s step sensor. No watch or band needed. Nights come from Health Connect or, if you allow it, from when the phone was last and first used. Daily totals go to your account
- **History you can correct** — edit or delete a saved workout and its records and load increases follow. Import from Strong or Hevy with a preview, export CSV or [back up your account](docs/DATA.md)
- **Settings** — units, first day of the week, sounds, vibration, gyms and their equipment, rest alerts and reminders
- **Accounts** — username and password through Supabase Auth
- **PWA & Android** — installable web app and sideloadable APK via Capacitor with in-app updates
- **Phone and desktop** — the same four places, Today, Plan, Progress and You. Tabs at the bottom on a phone, a sidebar and columns on a desktop
- **Body metrics** — enter weight manually or sync a supported Bluetooth scale. See [scale notes](#scale-notes).
- **API** — one key from settings connects scripts, Google Sheets, calendars, Home Assistant, Discord and AI assistants. Log a workout with `{"exercise": "Bench press", "sets": "3x8@60"}`. See [the guide](docs/API.md) or `/api` on your deployment
- **Public profile** — publish or unpublish a training summary in account settings

## First workout

Try it at `/demo` on the website without an account, or create an account with a username and a password. A few questions about your goal, days and equipment lead to a first routine, or skip them and build your own under **Plan**.

**Today** shows the workout of the day. Press **START WORKOUT**. Tap a set to log it as planned. Tap it again to change the reps, the weight, the reps you had left or the type. For an exercise without a weight, enter one first, 0 for body weight. The bar at the bottom always offers the next set, runs the rest timer and finishes the workout. A timed set starts its own clock.

Tap an exercise name for its history, warm-up, plates and alternatives. **Adjust this session** adds, swaps, shortens or leaves out for today only. **Finish** shows what the workout was worth.

The strip of days at the top moves through the week. The calendar button next to it goes to any month and year, and **Progress → History** searches every workout.

Your session belongs to the local day it started. The app stores a recovery snapshot on the device while you train. Without a connection a finished workout is kept on the device and sent when you are back online. Signing out removes the local recovery copy. A day can hold up to nine sessions.

## Scale notes

Android uses Capacitor Bluetooth LE. Compatible browsers use Web Bluetooth over HTTPS. The app supports the protocol implemented in [the scale module](src/lib/scale/protocol.ts). It cannot read every Bluetooth scale. Use manual entry if yours is unsupported. Composition estimates depend on the profile and on which measurements the scale actually sends.

## Tech stack

| Layer | |
|---|---|
| UI | [SvelteKit](https://kit.svelte.dev/) 3, [Svelte](https://svelte.dev/) 5, plain CSS |
| Backend | [Supabase](https://supabase.com/) (Postgres, Auth, RLS) |
| Mobile | [Capacitor](https://capacitorjs.com/) 8 (Android) |

## Quick start (web)

Use Node.js 24 and npm. Only variables prefixed with `PUBLIC_` or `VITE_` belong in client builds. Keep secrets outside those prefixes.

```sh
git clone https://github.com/Kono-o/lift-tracker.git
cd lift-tracker
npm install
cp .env.example .env   # fill in Supabase keys
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `PUBLIC_SUPABASE_URL` | `.env` | Supabase project URL |
| `PUBLIC_SUPABASE_ANON_KEY` | `.env` | Public anon key (safe in frontend) |
| `SUPABASE_SERVICE_ROLE_KEY` | `.env` / deploy | Account deletion API and the wger import script — **never expose to the client or commit it** |
| `SUPABASE_DB_URL` | shell | `scripts/setup-db.fish` / `npm run db:migrate` only (direct Postgres connection) |

See [`.env.example`](.env.example) for native dev-server options.

### Account setup and upgrades

Enable Supabase’s password provider and disable **Confirm email**. Disable phone, anonymous and third-party providers. The client maps a normalized username to an internal reserved address. The new-user trigger requires the matching username, internal address and password. No inbox exists for password resets. The client still recognizes both older internal username formats.

**Before upgrading an existing installation**, arrange verified account conversion for any email-only or OAuth-only members. Their existing records are preserved, but these login paths have been removed. Do not automatically convert people by matching email prefixes. The new trigger also rejects ordinary dashboard invitations. Apply pending migrations before distributing the updated client. Earlier clients cannot advance timed targets and may still write old overrides.

### Database setup

**Option A — SQL Editor** (first-time setup):

1. Open Supabase Dashboard → SQL Editor
2. Paste and run [`supabase/setup.sql`](supabase/setup.sql)

**Option B — CLI script** (full reset or user wipe; requires `psql`):

```sh
set -Ux SUPABASE_DB_URL 'postgresql://postgres:PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres'
./scripts/setup-db.fish --yes              # full schema reset
./scripts/setup-db.fish --users-only --yes # wipe users + data, keep schema
```

Incremental schema changes live in [`supabase/migrations/`](supabase/migrations/). For an **existing** database that was bootstrapped with an older `setup.sql`, apply pending migrations in filename order:

```sh
set -Ux SUPABASE_DB_URL 'postgresql://postgres:PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres'
npm run db:migrate
```

The client checks the schema version. On a database without `20261225000000_set_detail_and_records.sql` it hides per-set details and editing, and without `20261226000000_api_access.sql` it hides API keys. Without `20261227000000_api_editing.sql` the API answers `not_ready` to weigh-ins, metric values and edits of routines, metrics, webhooks and the profile. The web app can be deployed before those migrations. `20261229000000_exercise_catalog.sql` should come first, because without it the API accepts a setup label or a distance but does not store it. `20261230000000_training_intelligence.sql` adds goals, training blocks, check-ins and activity, which stay off without it. `20261231000000_sessions_and_discipline.sql` adds several sessions a day, start times, nights and drafts kept in the account. Without it the app keeps to one workout a day. `20270101000000_smart_coach.sql` adds daily marks, enjoyment, set times and pain, and sends history in a compact form. Without it the app loads history the older, larger way. `20261226000000_api_access.sql` enables `pg_net` and `pg_cron` for webhooks where the project allows it.

Or run individual files with `psql "$SUPABASE_DB_URL" -f supabase/migrations/<file>.sql`.

### Exercise catalog

The catalog ships inside the app and needs no database tables. Edit the text files in `catalog/` and run `npm run catalog`, which checks them and writes the files the app loads. The format, the scores and the naming rules are in [docs/EXERCISE-DB.md](docs/EXERCISE-DB.md).

`20261229000000_exercise_catalog.sql` lets saved exercises hold their catalog key, your own setup label, and weight or distance on timed sets. The app hides these on a database without it.

The `wger_*` tables and `npm run import:wger` serve phones that still run an older version. New installs can skip the import.

**Attribution:** the muscle diagram comes from [wger](https://wger.de), which is AGPL-licensed. `npm run build:svgs` downloads it again into `static/svg/`. The exercises, scores and instructions are written for this project. wger's exercise list was used as a checklist, and old entries map to the new ones in `catalog/wger.txt`.

## Development

| Command | Description |
|---|---|
| `npm run dev` | Local dev server |
| `npm run dev:phone` | Dev server with LAN URLs for phone testing |
| `npm run dev:tunnel` | Dev server + localtunnel (AP isolation workaround) |
| `npm run build` | Production web build |
| `npm run preview` | Preview production build |
| `npm run check` | Type-check with svelte-check |
| `npm run db:migrate` | Apply pending SQL migrations (needs `SUPABASE_DB_URL`) |
| `npm run catalog` | Check `catalog/` and rebuild the exercise catalog |
| `npm run import:wger` | Refresh the old wger tables, only for older app versions |
| `npm run build:svgs` | Rebuild `static/svg/front.svg` + `back.svg` from wger |

### Automated checks

Production health checks require migrations through `20270105000000_workout_retries.sql`. See [offline delivery and availability](docs/RELIABILITY.md) and [account backups](docs/DATA.md).

Run `npm test`, `npm run test:db`, `npm run test:scale`, and `npm run test:e2e`. Browser tests need `npx playwright install chromium` or `CHROME_PATH` pointing to a local Chrome executable. They start an isolated fixture on loopback ports 5198 and 5199. Database tests run in disposable PGlite with a minimal Auth schema. No live credentials or account writes are needed for the tests.

### Phone testing

```sh
npm run dev:phone
```

Use the printed `http://<your-lan-ip>:5173` URL on your phone (same Wi‑Fi). If device-to-device traffic is blocked, try `npm run dev:tunnel`.

## Android

For a debug build, use JDK 21 and Android SDK 36. Set `ANDROID_HOME` and configure the public Supabase variables first. The repository includes the Android shell and icons. Capacitor sync generates plugin wiring. No release key is required for debug.

```sh
npm run build:capacitor
npx cap sync android
(cd android && ./gradlew :app:assembleDebug)
```

Pre-built APKs are on the [Releases](https://github.com/Kono-o/lift-tracker/releases) page.

See [the Android release guide](RELEASE.md) for signing, versioning and publishing.

Quick build command (after the first-time setup):

```sh
npm run build:apk:release
```

Output: `android/app/build/outputs/apk/release/lift-tracker-v<version>.apk`

The build script automatically calls the hardened setup script (which reuses the stable key if the files are present) and injects the version from `package.json`.

The native build links to the hosted website for public profiles. Self-hosters can set `VITE_PUBLIC_SITE_URL` to their HTTPS origin before building.

> **Never lose or rotate the signing key.** See `SIGNING.md` and `RELEASE.md`. The two files in `scripts/android-signing/` (gitignored) plus the master copy in `~/lift-tracker-stable-signing/` are what make in-app updates work for existing users.

## Project structure

```
lift-tracker/
├── src/
│   ├── routes/          # SvelteKit pages and API routes
│   └── lib/
│       ├── app/         # App state, navigation, wording
│       ├── screens/     # Today, Plan, Progress, You, sign-in, onboarding
│       ├── ui/          # Small set of shared parts
│       ├── coach/       # Rules behind the advice
│       └── server/      # The API
├── static/              # PWA manifest, icons, inline muscle SVGs
│   └── svg/             # front.svg / back.svg generated by build:svgs
├── supabase/
│   ├── setup.sql        # Full database bootstrap
│   ├── migrations/      # Incremental schema changes
│   └── seed.sql         # Optional seed data
├── catalog/             # Exercise catalog source, see docs/EXERCISE-DB.md
├── scripts/
│   ├── build-catalog.ts         # Checks and builds the exercise catalog
│   ├── dev-phone.fish           # Phone-friendly dev server
│   ├── setup-db.fish            # Supabase maintenance
│   ├── import.ts                # wger importer for older app versions
│   ├── build-svgs.ts            # wger muscle SVG builder
│   ├── build-release-apk.fish   # Signed APK build
│   └── android-signing/         # Release keystore config (secrets gitignored)
├── capacitor.config.ts
└── vite.config.ts
```

The Android project is tracked. Local SDK paths, release keys, build output and generated plugin files stay on your machine.

## Deploy (web)

The app uses `@sveltejs/adapter-vercel` for web deploys. Set `PUBLIC_SUPABASE_*` in your host's environment and deploy like any SvelteKit app (e.g. Vercel). Use `CAPACITOR=1` / `npm run build:capacitor` only for native builds.