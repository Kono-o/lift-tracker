# Lift Tracker API

One key reads and logs your training from anywhere: scripts, spreadsheets, calendars, home automation, AI assistants. The hosted app serves the same guide at `/api`, with examples you can run. The machine-readable description is at `/api/v2/openapi.json`.

## Start

1. In the app open Settings, then API access, and create a key. It is shown once.
2. Call it.

```sh
curl https://YOUR-SITE/api/v2/today -H "Authorization: Bearer lt_…"

curl https://YOUR-SITE/api/v2/workouts -H "Authorization: Bearer lt_…" -H "Content-Type: application/json" \
  -d '{"exercises": [{"exercise": "Bench press", "sets": "3x8@60"}]}'
```

There is no SDK to install, no OAuth and no refresh token. Exercises go by name, and a name you have never used is added to your library.

## Keys

| | Read only | Read and write |
| --- | --- | --- |
| `Authorization: Bearer lt_…` | yes | yes |
| `X-API-Key: lt_…` | yes | yes |
| Basic auth, key as username or password | yes | yes |
| `?key=lt_…` in the address | yes | refused |

Addresses end up in logs and shared spreadsheets, so a key that can change data never works there. Only a hash of each key is stored. Delete a key in the app and it stops at once. An account holds up to 20 keys.

## Conventions

- **Answers** are `{"data": …, "units": "kg"}`. Lists add `next`, the full address of the next page or null.
- **Lists** take `limit` (1 to 500, or `all`), `order=asc|desc` and `after`. Following `next` never skips or repeats a row while you are logging.
- **Weights** are kilograms unless you add `units=lb`, which covers both directions. `"135 lb"` works as a value anywhere, and `weight_kg` or `weight_lb` as a field.
- **Sets** can be `"3x8@60"`, `"10@40 warmup, 8@60 rir 2"`, `"3x45s"`, `[10, 9]` or `[{"reps": 8, "weight": 60, "rir": 2}]`.
- **Dates** can be `2026-12-01`, `today`, `yesterday`, `latest` (in a path), `-30d`, `-12w`, `-6m`, `-1y`. Today follows the time zone the key was made in. Override it with `tz=Europe/Berlin`.
- **Formats**: add `.csv` or `.ndjson` to a list’s address, or send `Accept`. Both return every row.
- **One workout a day.** Logging an identical one again changes nothing. For a different one add `on_conflict=append` or `replace`, otherwise the answer is 409.
- **Retries**: send `Idempotency-Key` with `POST /sets`. Other writes are safe to repeat.
- **Caching**: answers carry an `ETag`. Send it back as `If-None-Match` and an unchanged answer is an empty 304.
- **Browsers** may call the API from any site.

## Endpoints

All under `/api/v2`. A bare `GET /api/v2` lists them too.

| | Path | |
| --- | --- | --- |
| GET | `/today` | What to train today, and what is already done |
| GET | `/summary` | The numbers for a widget or a dashboard tile |
| POST | `/sets` | Log sets as you do them |
| GET | `/workouts` | Workouts with every exercise and set, newest first |
| GET | `/workouts/{date}` | One workout |
| POST | `/workouts` | Log a finished workout, or up to 50 at once |
| PUT | `/workouts/{date}` | Set a day’s workout, whatever was there |
| PATCH | `/workouts/{date}` | Correct a workout, or move it to another day |
| POST | `/workouts/{date}/skip` | Mark a day’s planned workout as skipped |
| DELETE | `/workouts/{date}` | Delete a workout |
| GET | `/sets` | One flat row per set |
| GET | `/stats` | Totals by day, week, month, year, exercise or muscle |
| GET | `/records` | Personal records for every exercise |
| GET | `/exercises/{exercise}/history` | Every session of one exercise, oldest first |
| GET | `/exercises` | Your exercises with current loads and targets |
| GET | `/exercises/{exercise}` | One exercise: targets, last session, records and what to do next |
| POST | `/exercises` | Add an exercise |
| PATCH | `/exercises/{exercise}` | Change an exercise’s load, targets, rest, name or note |
| DELETE | `/exercises/{exercise}` | Remove an exercise from your library |
| GET | `/movements` | Search the built-in movement library |
| GET | `/schedule` | What is planned on each day |
| GET | `/routines` | Your routines with their workouts and days |
| GET | `/routines/{routine}` | One routine |
| POST | `/routines` | Create a routine in one request |
| PATCH | `/routines/{routine}` | Change a routine in place |
| POST | `/routines/{routine}/activate` | Follow this routine |
| DELETE | `/routines/{routine}` | Delete a routine you own |
| GET | `/body` | Weigh-ins, newest first |
| POST | `/body` | Log your weight, or up to 500 weigh-ins at once |
| PATCH | `/body/{id}` | Correct a weigh-in |
| DELETE | `/body/{id}` | Delete a weigh-in |
| GET | `/metrics` | Your own metrics with their latest value |
| POST | `/metrics` | Add a metric with a unit and a target |
| PATCH | `/metrics/{metric}` | Rename a metric, or change its unit or target |
| DELETE | `/metrics/{metric}` | Stop tracking a metric |
| GET | `/metrics/{metric}/entries` | Values of one metric, newest first |
| POST | `/metrics/{metric}/entries` | Log a value for a metric, or up to 500 at once |
| DELETE | `/metrics/{metric}/entries/{date}` | Delete one value |
| GET | `/events` | Everything that changed, in order |
| GET | `/webhooks` | Your webhooks and how their last delivery went |
| POST | `/webhooks` | Get a request whenever something happens |
| PATCH | `/webhooks/{id}` | Pause a webhook, turn it back on or change its events |
| POST | `/webhooks/{id}/test` | Send a test event |
| DELETE | `/webhooks/{id}` | Stop a webhook |
| GET | `/me` | Who this key belongs to and what it may do |
| PATCH | `/me` | Change your weekly goal, units, week start or body profile |
| GET | `/export` | Everything in one JSON file |
| GET | `/calendar.ics` | A calendar to subscribe to |
| POST | `/mcp` | The same actions as tools for AI assistants |
| GET | `/openapi.json` | This list for machines |

## Editing

`PATCH` changes what you send and leaves the rest. Names work wherever an id does.

```sh
# Swap the days, add a set to the row, keep bench press exactly as it is.
curl -X PATCH https://YOUR-SITE/api/v2/routines/active -H "Authorization: Bearer lt_…" -H "Content-Type: application/json" \
  -d '{"workouts": [{"name": "Upper", "days": ["monday", "friday"], "exercises": ["Bench press", {"name": "Barbell row", "sets": 4}]}]}'
```

- A **routine** edit matches workouts by name. A listed one gets the new `exercises`, `days` or `new_name`, a name that is not there yet is added, and `"remove": true` takes one out. Workouts you do not list are not touched. An exercise list replaces the old one in the order you send it: a plain name keeps that exercise as it is, an object changes only its fields. Loads and history stay. The whole edit is saved or none of it.
- A **workout** edit works the same way for its exercises. `new_date` moves it to a free day.
- **Lists** of up to 500 go to `/body` and `/metrics/{metric}/entries` in one request, which suits importing from a scale or a watch. Sending a list again updates the same rows.

## Errors

```json
{"error": {"code": "workout_exists", "message": "…", "hint": "Add ?on_conflict=append to add to it, or ?on_conflict=replace to overwrite it.", "param": null}}
```

| Status | Meaning |
| --- | --- |
| 400 | An unknown or malformed parameter. Misspelled ones are named, never ignored. |
| 401 | The key is missing, wrong, expired or deleted. |
| 403 | The key can only read, a write key was put in an address, or you follow a routine without owning it. |
| 404 | Nothing there. Close matches are suggested. |
| 409 | It conflicts with what is stored. |
| 422 | A value in the body is wrong. `param` says which. |
| 429 | Over the limit. Wait for `Retry-After`. |
| 503 | Temporarily unavailable. Wait for `Retry-After`. |

The limit is 300 database calls a minute per key. A read usually costs one or two, a write two to four.

## Webhooks and syncing

`POST /webhooks` with a public https address and you get a request when something happens. Discord and Slack webhook addresses get a readable message instead of JSON. Deliveries follow [Standard Webhooks](https://www.standardwebhooks.com): verify `webhook-signature` with the `secret` returned once at creation, using one of its libraries or the short function at `/api`. Failed deliveries are retried after 1 minute, 5 minutes, 30 minutes, 2 hours and 8 hours. Answer 410 to unsubscribe. Imported history older than a week sends nothing.

No public address? Poll `GET /events?after=ID` and remember the last id. Corrections and deletions are listed too. Events are kept for 90 days.

Webhooks need the `pg_net` extension and retries need `pg_cron`. The migration turns both on where the project allows it.

## Assistants

`/api/v2/mcp` is a Model Context Protocol server over HTTP with the same key.

```sh
claude mcp add --transport http lift-tracker https://YOUR-SITE/api/v2/mcp --header "Authorization: Bearer lt_…"
```

With a read-only key the assistant can look but not log. If a client only asks for an address, use `/api/v2/mcp?key=lt_…` with a read-only key.

## For contributors

`src/lib/server/api/routes.ts` is the only list of endpoints. The router, the OpenAPI file, the assistant tools and the `/api` page all come from it. Update the table above when you add a route, and `api.test.ts` fails if one is missing. Every call goes through one database function, `public.api`, which checks the key and never takes a user id. The static Android bundle has no server, so its links point at the hosted site.

## Version 1

`/api/v1` still answers and will not change. It takes the access token of a signed-in Supabase session instead of a key and returns raw database rows. Use version 2 for anything new.

Supply the access token from a signed-in Supabase session for the same project.

```sh
curl --fail-with-body --get "$LIFT_ORIGIN/api/v1/workouts" \
  --header "Authorization: Bearer $LIFT_ACCESS_TOKEN" \
  --data-urlencode 'limit=50' --data-urlencode 'offset=0'
```

Use HTTPS and protect the token as a full session credential. The API is read-only, but the underlying session can modify your account via Supabase. For personal scripts only. Never send the service role key, put credentials in a URL, or log the Authorization header.

### Resources

| GET path under /api/v1 | Contents | Descending sort |
| --- | --- | --- |
| workouts | Per-day sessions with workout_snapshot and performance_snapshot | workout_date |
| routines | Owned weekly and cycle plans | id |
| templates | Workouts belonging to owned routines, ordered exercise IDs and overrides | id |
| exercises | Your library, loads, increments and targets | id |
| schedule | Active weekday assignments, Sunday = 0 | day_of_week |
| bests | Personal bests | exercise_id |
| stats | Metric definitions and targets | id |
| logs | Logged metric values with name and unit snapshots | log_date, stat_id |
| profile | Private body profile | user_id |
| readings | Scale and manual measurements with profile snapshots | measured_at, id |

Responses contain database rows and a nullable nextOffset. For example, an account without workouts returns `{"data":[],"nextOffset":null}`. A page with more results returns the offset of the next page. Pass that value as offset until null. The default limit is 50 and the maximum is 100. Paging is not transactional. For a consistent export, avoid editing while reading and deduplicate by the listed sort keys if retrying.

Workout status values are 0 completed, 1 skipped, 2 rest and 3 draft. Calendar dates are local. Measurement timestamps carry a time zone. Loads use kg, height uses cm and durations use seconds. Missing readings can be null. A timed exercise snapshot records the target used for that workout and may include next_seconds for its next session.

| Status | Action |
| --- | --- |
| 400 | Supply decimal integers for limit (1–100) and offset (0–2147483500). |
| 401 | Sign in or refresh the expired session. |
| 404 | Check the resource path. |
| 503 | Retry later with backoff. |

Errors from the handler use `{"error":"message"}`. All responses request private, no-store caching. The endpoint derives identity from the verified session, applies an owner filter and uses the caller's Supabase permissions. There is no user ID parameter. For a shareable aggregate, enable the public profile in settings and share `/u/username` instead. Anyone can view a published username and lifetime totals. Unpublishing prevents new fetches, but social networks can retain cached previews.

### Incremental reads

Use `GET /api/v1/workouts?from=2026-12-01&to=2026-12-14&status=0` for completed workouts in a two-week window. Both `workouts` and `logs` support inclusive `from` and `to` calendar dates in YYYY-MM-DD format. Either bound may be omitted. Only workouts accept `status`. Keep filters unchanged while following nextOffset. Backdated edits can change older pages, so periodically reconcile the full range.

Unknown, duplicate, unsupported or malformed parameters and reversed ranges return 400. Successful responses include separate auth and read durations in the Server-Timing header in milliseconds. On 503, wait at least the Retry-After interval (five seconds) and increase the delay on successive failures.
