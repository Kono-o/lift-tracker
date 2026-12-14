# Lift Tracker review · 14 December 2026

This pass covers phone logging, planning, account access, sharing and data export. The [previous review](docs/AUDIT-2026-12-06.md) is historical. Its deployment notes do not describe this branch.

## Findings and changes

| Area | Observed risk | Change |
| --- | --- | --- |
| In-session logging | Long set rows overflow compact screens. Double taps can log the next set. | Wrapping targets, a thumb-reachable next action, duplicate-tap protection and manual corrections. |
| Timers and recovery | A late timer tick can lose seconds. A failed finish can discard the local copy. | Use elapsed wall time and keep a recoverable draft until completion is acknowledged. Retry finish after reconnecting. |
| Progression | Short timed sets could count as successful. Template loads could change the underlying exercise. | Assess each target and update loads and overrides in the completion transaction. Track personal records separately from meeting targets. |
| Planning | Delayed saves could cross a schedule switch. New accounts had to build a library first. | Serialize saves, align cycles to the selected day and offer an editable three-day starter. |
| Desktop | A stretched gym view left high-value planning actions buried. | Add a desktop dashboard and navigation for editing, review and body measurements. |
| Access | Multiple login paths made the username contract inconsistent. | Keep username and password in the client and enforce the internal account format for new registrations. |
| Visual consistency | Account controls, workout tiles and editors used different shapes. Fixed colors lost contrast in light mode. | Use a shared 10 px corner radius, inset segments, theme-aware labels and separate Paper, Dark and OLED treatments. |
| Settings | A slow connection delayed account controls. | Render identity immediately and check connectivity only while settings are visible. |
| Sharing | Profile data and exports need separate access rules. | Publish totals only by explicit opt-in. Require a verified session and owner filters for exports. |

## Verification

Reproduce the checks using the [project guide](README.md). Browser tests use Chrome and a local Supabase fixture. They cover 320, 360, 412 and 448 CSS-pixel widths, a short viewport with reduced motion, reload recovery, interrupted completion, timed sets, desktop navigation, scheduling, share metadata, PNG output, API paging, theme switching, account controls during a service outage and the exercise editor. Database tests use disposable PostgreSQL via PGlite with a minimal Auth schema. They exercise setup, incremental migration, access across accounts, revoked sharing, late writes and progression. Scale checks use recorded or simulated inputs.

### Results on this branch

- Svelte checks passed with zero errors and warnings. All 21 unit tests, 42 scale checks, five browser scenarios and the database checks passed.
- The hosted build includes the Linux x64 share-image renderer. The adapter warns about optional binaries for other platforms. Capacitor generates the single-page fallback over the prerendered index.
- A clean export passed npm ci, type checks, the Capacitor build, plugin sync and Android debug assembly without release credentials. A release dry run correctly refused to proceed without signing configuration. The main debug APK passed signature verification.
- npm audit reported zero known vulnerabilities after upgrading the toolchain, Android bridge and sanitizer. The npm overrides select patched glob and tar versions for build tools. Review these overrides when upgrading Capacitor and the Vercel adapter.

## Release gates

- The linked Supabase CLI login timed out. Verify pending migrations on staging, convert legacy accounts with proof of ownership and follow the [Auth setup](README.md) before releasing. Test a real sign-up, sign-in, password change and completed workout against that deployment.
- Verify notification permission denial, scheduled delivery after a reboot, haptic strength, hardware back, keyboard insets, background timers and BLE pairing on a physical Nothing phone with a supported scale. No Android device was attached during this pass.
- Check API access and share previews on the hosted origin. Preview caches can outlive publication. The existing signed-in community library still exposes shared planning data independently of public profiles.
- History retains one workout per local date. Local recovery requires the original device and its stored data. There is no multi-device conflict resolution for simultaneous edits.
- Choose a distribution license before advertising an open-source release. This pass does not change ownership or licensing.
