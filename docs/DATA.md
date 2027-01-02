# Moving your data

| Goal | Format | Where to use it |
|---|---|---|
| Move an account to a fresh installation | Lift Tracker v3 `.backup.json` | You → Import, export and backup → Back up account, then Import CSV or restore backup |
| Move one routine | Routine v2 `.lift.json` | Routine import and download |
| Bring in sets and workout history | Strong or Hevy CSV | You → Import, export and backup. Check the units and preview first. |
| Analyze workouts in a spreadsheet | Workout CSV | You → Import, export and backup → Export CSV |
| Analyze profile, measurements, coaching and history | API v2 JSON | `GET /api/v2/export` |
| Add or correct measurements and sessions in a populated account | [API requests](API.md) | `/body`, `/metrics/{metric}/entries`, `/workouts`, `/exercises`, `/routines`, `/me` |

## Account backup

Apply migrations through `20270103000000_measurements_archive.sql` and reconnect. Finish open workouts and sync first. A backup contains only server-confirmed data. It is **unencrypted** and contains personal health data. Keep it private.

The signed-in app calls `account_archive()` to read a consistent snapshot. The document has `app = lift-tracker`, `version = 3`, `units = kg`, an ISO `exported_at`, `account` and `sections`. The account object contains the username for identification, avatar seed, preferences and active owned routine. Each section is an array even when empty.

- `profiles` includes coaching preferences and goals.
- `exercises`, `routines`, `templates`, `routine_schedules` and `schedule` preserve loads, overrides and weekly or rotating plans.
- `planned_sessions`, `training_blocks` and `workout_history` preserve planning, numbered daily sessions and set snapshots.
- `tracked_stats`, `stat_logs`, `body_readings`, `activity_days`, `activity_sessions` and `check_ins` preserve measurement times, units, historical profiles, scale capture details where available and recovery data.

Select a backup on an empty account, check the account name and counts, then choose Restore. The database assigns new IDs, rewrites links, applies the recipient's ownership and rebuilds records. A rejected restore rolls back the transaction. Existing data is never merged by this operation. Restoring uses the destination login and applies the saved preferences. It excludes passwords, access keys, third-party routine ownership, bookmarks, public shares, API subscriptions, drafts in the editor, unsynced device queues, and gyms, exercise backups and waiting cycles.

The app accepts backup files up to 16 MiB. A host may enforce a smaller request limit. For large accounts use the paginated API for analysis. Older app JSON files and API exports are analysis files and cannot be restored through this importer. Signing into the same database on a new phone needs no import.

## Importing Strong, Hevy and FitNotes history

The CSV reader accepts comma or semicolon separators and files up to 12 MiB. Use the original export so quoted notes and decimal values survive. If an exercise has both rep-based and timed sets under one name, the importer adds a separate timed exercise with a suffix such as `(time)`. This preserves both logging modes.

The date and start time follow the local clock written in the file. When both timestamps include UTC offsets, elapsed time accounts for offset changes. Missing workout duration stays unknown. Explicit weight units take precedence over the fallback chosen during preview. A blank weight is valid for unloaded work. Check the skipped count for invalid numbers, dates, unsupported units and sets beyond the app's limits of 24 per exercise and nine sessions per day.

For large histories, apply `20270104000000_stable_paging.sql` before exporting through the API. The migration keeps readings and activity sessions with identical timestamps together across page boundaries.
