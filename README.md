# Lift Tracker

Workout logging app with day templates, rep and timed exercises, live timers, stats, and cloud sync via Supabase.

**[Live demo](https://lift-tracker-self.vercel.app)** · **[Android releases](https://github.com/Kono-o/lift-tracker/releases)**

[Account setup](docs/screenshots/account.png) · [Live workout](docs/screenshots/workout.png) · [Desktop dashboard](docs/screenshots/dashboard.png) · [Progress](docs/screenshots/progress.png) · [API guide](docs/screenshots/api.png)

## Features

- **Workout templates** — build routines with drag-and-drop ordering and a shared exercise library
- **Weekly or cycle routines** — classic weekday schedules, or a repeating day sequence (e.g. Upper / Rest / Lower / Rest) with a 1–28 slot cycle
- **Per-day overrides & supersets** — override sets, reps, load, or rest for the same exercise on a specific day; chain exercises into supersets
- **Rep & timed exercises** — weight/rep tracking plus countdown timers with a visual progress bar
- **Live workout mode** — session timers, set logging, PR badges, auto rest timer, and overtime tracking
- **Every set its own way** — a load, reps left in reserve and a type (warm-up, drop, to failure) for each set, extra sets, and notes. Warm-ups never count toward records or load increases
- **Change today, keep the plan** — swap a movement for one that trains the same muscles, fit the session into 20 to 60 minutes, add an exercise, or do another day’s workout
- **Works without signal** — the app opens on saved data, logs, and finishes a workout offline. Finished workouts wait on the device and sync once
- **Progressive overload** — meet every target set to advance the next load or timed target. Set the increment to zero to keep it fixed
- **Built-in exercise catalog** — 900+ movements from [wger](https://wger.de) with search, category/equipment/muscle filters, instructions, and an interactive muscle diagram
- **Progress** — weekly sets, volume and time, sets per muscle against a target range, estimated 1RM and records for each lift, and a plate calculator
- **History you can correct** — edit or delete a saved workout and its records and load increases follow. Import from Strong or Hevy with a preview, export CSV or JSON
- **Settings** — Dark and OLED themes, haptics, sound effects, reduced motion, rest notifications, and weekly workout reminders
- **Accounts** — username and password through Supabase Auth
- **PWA & Android** — installable web app and sideloadable APK via Capacitor with in-app updates
- **Personal dashboard** — review your next seven days, 21-day activity, recent sessions and latest weigh-in on desktop
- **Body metrics** — enter weight manually or sync a supported Bluetooth scale. See [scale notes](#scale-notes).
- **API** — one key from settings connects scripts, Google Sheets, calendars, Home Assistant, Discord and AI assistants. Log a workout with `{"exercise": "Bench press", "sets": "3x8@60"}`. See [the guide](docs/API.md) or `/api` on your deployment
- **Public profile** — publish or unpublish a training summary in account settings

## First workout

Choose the three-day starter routine or build your own schedule. For an exercise with no weight, tap the kg field before your first set. Enter 0 for bodyweight. Use the bottom button to log the target, tap a tile to enter your actual reps, or hold it to accept the target. Tap a completed tile to correct it. A timed exercise starts its own clock. Save it to log the elapsed time.

Your session belongs to the local day it started. The app stores a recovery snapshot on the device while you train. Without a connection a finished workout is kept on the device and sent when you are back online. Tap an exercise name for its sets, history, warm-up plan and alternatives. Signing out removes the local recovery copy. There is one workout record per day.

Swipe the workout card to review adjacent days before starting. During a session, the bar under the workout name tracks completed sets. On desktop, use Overview to review the next week or open Schedule to edit your routine.

## Scale notes

Android uses Capacitor Bluetooth LE. Compatible browsers use Web Bluetooth over HTTPS. The app supports the protocol implemented in [the scale module](src/lib/scale/protocol.ts). It cannot read every Bluetooth scale. Use manual entry if yours is unsupported. Composition estimates depend on the profile and on which measurements the scale actually sends.

## Tech stack

| Layer | |
|---|---|
| UI | [SvelteKit](https://kit.svelte.dev/) 3, [Svelte](https://svelte.dev/) 5, [Tailwind CSS](https://tailwindcss.com/) 4 |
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

The client checks the schema version. On a database without `20261225000000_set_detail_and_records.sql` it hides per-set details and editing, and without `20261226000000_api_access.sql` it hides API keys. Without `20261227000000_api_editing.sql` the API answers `not_ready` to weigh-ins, metric values and edits of routines, metrics, webhooks and the profile. Nothing else changes, so the web app can be deployed before the migrations. `20261226000000_api_access.sql` enables `pg_net` and `pg_cron` for webhooks where the project allows it.

Or run individual files with `psql "$SUPABASE_DB_URL" -f supabase/migrations/<file>.sql`.

### Exercise catalog (wger)

The exercise catalog is backed by public, read-only tables (`wger_categories`, `wger_equipment`, `wger_muscles`, `wger_exercises`, `wger_exercise_equipment`, `wger_exercise_muscles`). RLS allows `SELECT` for everyone; there are no client-side writes. The schema and RPCs live in [`supabase/migrations/20261024000000_training_overhaul_and_exercise_catalog.sql`](supabase/migrations/20261024000000_training_overhaul_and_exercise_catalog.sql) (also included in `setup.sql`).

Populate it once (or refresh) with the English wger catalog:

```sh
npm run import:wger            # incremental upsert, cached under .cache/wger
npm run import:wger -- --refresh
```

The script pages through `https://wger.de/api/v2/exerciseinfo/?language=2`, throttles requests, caches raw responses, strips HTML from descriptions, and upserts using `SUPABASE_SERVICE_ROLE_KEY` from `.env`. Run it from a trusted machine only; the service-role key is never exposed to the app.

Rebuild the inline muscle diagrams used by the catalog detail view:

```sh
npm run build:svgs
```

This downloads the wger body silhouettes + per-muscle overlay SVGs, verifies they share one coordinate space, then writes `static/svg/front.svg` and `static/svg/back.svg` with one `<g id="muscle-{id}">` per muscle and no hardcoded fill/stroke colors (CSS controls them).

**Attribution:** exercise data and muscle images come from [wger](https://wger.de). Each catalog exercise displays its license and author (`license` / `license_author` fields). Exercise content is generally CC-BY-SA 4.0; wger itself is AGPL-licensed. Keep the in-app attribution if you redistribute the catalog.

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
| `npm run import:wger` | Import/refresh the wger exercise catalog |
| `npm run build:svgs` | Rebuild `static/svg/front.svg` + `back.svg` from wger |

### Automated checks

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

**For the complete, safe release process (including how to avoid ever rotating the signing key, the exact commands used for v1.0.0 + v1.0.1, faux test releases, GitHub CLI usage, verification, and all the gotchas), read `RELEASE.md`.**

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
│   └── lib/             # DB layer, components, utilities
├── static/              # PWA manifest, icons, inline muscle SVGs
│   └── svg/             # front.svg / back.svg generated by build:svgs
├── supabase/
│   ├── setup.sql        # Full database bootstrap
│   ├── migrations/      # Incremental schema changes
│   └── seed.sql         # Optional seed data
├── scripts/
│   ├── dev-phone.fish           # Phone-friendly dev server
│   ├── setup-db.fish            # Supabase maintenance
│   ├── import.ts                # wger catalog importer
│   ├── build-svgs.ts            # wger muscle SVG builder
│   ├── build-release-apk.fish   # Signed APK build
│   └── android-signing/         # Release keystore config (secrets gitignored)
├── capacitor.config.ts
└── vite.config.ts
```

The Android project is tracked. Local SDK paths, release keys, build output and generated plugin files stay on your machine.

## Deploy (web)

The app uses `@sveltejs/adapter-vercel` for web deploys. Set `PUBLIC_SUPABASE_*` in your host's environment and deploy like any SvelteKit app (e.g. Vercel). Use `CAPACITOR=1` / `npm run build:capacitor` only for native builds.