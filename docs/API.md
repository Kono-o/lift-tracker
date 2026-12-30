# Lift Tracker API

One key reads and logs your training from anywhere: scripts, spreadsheets, calendars, home automation, AI assistants. The hosted app serves the same guide at `/api`, with examples you can run. The machine-readable description is at `/api/v2/openapi.json`.

## Start

1. In the app open You, then API keys, and create a key. It is shown once.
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
- **Lists** take `limit` (1 to 500, or `all`), `order=asc|desc` and `after`. Follow `next` as returned. Weigh-ins and activity sessions use both the timestamp and ID to handle ties. A timestamp alone still skips the entire matching instant. Lists are live, so edits to sort fields during pagination can move a row between pages.
- **Weights** are kilograms unless you add `units=lb`, which covers both directions. `"135 lb"` works as a value anywhere, and `weight_kg` or `weight_lb` as a field.
- **Sets** can be `"3x8@60"`, `"10@40 warmup, 8@60 rir 2"`, `"3x45s"`, `[10, 9]` or `[{"reps": 8, "weight": 60, "rir": 2}]`.
- **One of several workouts** is `2026-12-01.2`, the second of that day. A date alone means the first. Every workout carries this as `id`.
- **Times of day** are `HH:MM`, 24 hours, in the time zone of the key.
- **Dates** can be `2026-12-01`, `today`, `yesterday`, `latest` (in a path), `-30d`, `-12w`, `-6m`, `-1y`. Today follows the time zone the key was made in. Override it with `tz=Europe/Berlin`.
- **Formats**: add `.csv` or `.ndjson` to a list’s address, or send `Accept`. Both return every row.
- **Several workouts a day.** A workout with another name on the same day becomes the next session. One with the same name answers 409, unless you add `on_conflict=append`, `on_conflict=replace` or `"another": true`. Logging an identical one again changes nothing.
- **Retries**. Send a unique `Idempotency-Key` with each single workout or set write (POST or PUT). Retry with the same body, units, operation and explicit date. The API checks keys across sessions on that date and keeps the latest 32 write receipts per workout. A matching retry returns the current workout. Reusing a key with changed data returns 409. Without a key, repeated `POST /sets` calls log separate sets.
- **Corrections**. Moving and editing a workout in one PATCH is atomic. A list of workouts saves one at a time. If an entry fails, earlier entries stay saved.
- **Timestamps**. Include a UTC offset or Z for workouts, activity sessions and weigh-ins. For example, `2026-12-01T07:30:00+05:30`.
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
| GET | `/agenda` | Every session of a day or a span: when it should start, when it did, and how late that was |
| GET | `/plans` | Start times, extra sessions and changes to single days |
| POST | `/plans` | Plan one more session, set a target start time, or change a single day |
| PATCH | `/plans/{id}` | Change a planned session |
| DELETE | `/plans/{id}` | Take a planned session out |
| GET | `/discipline` | How well you stick to your plan, from 0 to 100 |
| GET | `/sleep` | Nights, sleep debt, regularity and when to go to bed |
| GET | `/audit` | What is missing or going wrong, found in your own data |
| GET | `/drivers` | What goes together with your strong and weak days |
| GET | `/exercises/{exercise}/profile` | Everything about one lift: records, your own rep curve, best rest and time of day |
| GET | `/muscles/{muscle}/response` | How many weekly sets of a muscle have worked best for you |
| GET | `/compare` | Two spans of time side by side |
| GET | `/years/{year}` | A year in review |
| GET | `/habits` | When, how often and how long you train |
| GET | `/standing` | Squat, bench and deadlift next to people of your sex, age and size who compete |
| GET | `/evidence` | The studies behind the rules, and what each one is used for |
| GET | `/settings` | Every rule of the coach you can change, with its range and default |
| PATCH | `/settings` | Change how the coach judges you |
| GET | `/settings/presets` | Ready-made sets of settings |
| GET | `/next` | The one thing to do now |
| GET | `/questions` | The few answers that would help the coach most right now |
| GET | `/brief` | What to know before a workout: loads, warm-ups, last time, bests in reach and what to watch |
| GET | `/workouts/{date}/debrief` | What a workout was worth, and what to change next time |
| POST | `/exercises/{exercise}/next-set` | The next set, from the ones you just did |
| GET | `/exercises/{exercise}/start` | A first load for a lift you have not done |
| POST | `/routines/design` | A routine made for you, to look at or to save |
| GET | `/body/change` | Trends in weight, measurements and strength |
| GET | `/body/report` | Six weeks of weigh-in coverage, trend and capture quality |
| GET | `/marks` | Small daily numbers a check-in can hold, such as caffeine or motivation |
| GET | `/coach` | Everything worth knowing today, in one request |
| GET | `/readiness` | Whether to push, hold or back off today |
| GET | `/insights` | What stands out in your training, most useful first |
| GET | `/review` | One week in numbers |
| GET | `/charts/{chart}` | Data for one chart, ready to draw |
| GET | `/exercises/{exercise}/forecast` | Where a lift is heading, and why it is stuck if it is |
| GET | `/total` | Squat, bench and deadlift added up, with DOTS points |
| GET | `/goals` | What you train for |
| PATCH | `/goals` | Set your goal, level, focus, joints to protect, targets and notifications |
| GET | `/notifications` | What the app plans to remind you of in the next two weeks |
| GET | `/routines/{routine}/analysis` | Score a routine against your goal and say what to improve |
| POST | `/routines/{routine}/improve` | Work out a better version of a routine, and apply it if you want |
| POST | `/routines/{routine}/adapt` | The same routine with other equipment, for travel, home or a sore joint |
| GET | `/blocks` | Your training blocks, the active one first |
| POST | `/blocks` | Plan weeks of training that build up, back off and peak |
| GET | `/blocks/{block}` | One training block |
| GET | `/blocks/{block}/days` | Every session of a block with its loads, reps and effort |
| PATCH | `/blocks/{block}` | Bend a block when life or fatigue disagrees |
| DELETE | `/blocks/{block}` | Delete a block |
| GET | `/activity` | Steps, movement, sleep and pulse per day, newest first |
| POST | `/activity` | Log steps, sleep and the like, for one day or up to 400 |
| DELETE | `/activity/{date}` | Delete a day of activity |
| GET | `/activity/summary` | Today against your goal, trends, streak and sleep |
| GET | `/activity/sessions` | Walks, runs and workouts from other apps |
| POST | `/activity/sessions` | Log a walk, run, ride or match |
| DELETE | `/activity/sessions/{id}` | Delete one of them |
| GET | `/activity/phones` | Phones that send activity in the background |
| DELETE | `/activity/phones/{id}` | Stop a phone from sending activity |
| GET | `/check-ins` | How you slept and felt, newest first |
| POST | `/check-ins` | Say how you slept and feel |
| DELETE | `/check-ins/{date}` | Delete a check-in |
| GET | `/tools/warmup` | Warm-up sets for a working weight |
| GET | `/tools/load` | The load for some reps with some left in reserve |
| GET | `/tools/attempts` | Three attempts for a meet |
| GET | `/tools/next-set` | Keep, raise or lower the load after a set |
| GET | `/events` | Everything that changed, in order |
| GET | `/webhooks` | Your webhooks and how their last delivery went |
| POST | `/webhooks` | Get a request whenever something happens |
| PATCH | `/webhooks/{id}` | Pause a webhook, turn it back on or change its events |
| POST | `/webhooks/{id}/test` | Send a test event |
| DELETE | `/webhooks/{id}` | Stop a webhook |
| GET | `/me` | Who this key belongs to and what it may do |
| PATCH | `/me` | Change your weekly goal, units, week start or body profile |
| GET | `/export` | Account report in JSON, including units, profile and measurement snapshots |
| GET | `/calendar.ics` | A calendar to subscribe to |
| POST | `/mcp` | The same actions as tools for AI assistants |
| GET | `/openapi.json` | This list for machines |

## Exercises and variations

`GET /movements` searches the built-in catalog. Filter with `q`, `muscle`, `equipment` and `sport`. Each result has a `key`, its options, muscle scores from 0 to 10 and other names.

Send a plain name and the variation is worked out: "DB RDL" is a Romanian deadlift with dumbbells. To be exact, send `catalog_key`, adding options as `|name=value`. Each variation keeps its own records. `setup` is your own label, and a labelled setup keeps its records apart too.

```sh
curl -X POST https://YOUR-SITE/api/v2/exercises -H "Authorization: Bearer lt_…" -H "Content-Type: application/json" \
  -d '{"name": "Machine preacher curl", "catalog_key": "preacher-curl|equipment=machine", "setup": "Hotel gym"}'
```

`assisted` is true when the weight is help from a machine or band. Then `top_weight` is the least help, `increment` is taken off after a good session, and there is no volume or estimated max. In `/movements`, `weight_counts` says what to enter: the total, the weight in each hand, what you add to bodyweight, or the help.

A timed set can carry a `weight` in kg and a `distance` in metres: `{"exercise": "Farmer carry", "sets": [{"seconds": 40, "weight": 32, "distance": 50}]}`.

## Sessions, start times and discipline

A day can hold up to nine sessions: a run in the morning, lifting in the evening, a walk at night. Plan them once and they repeat.

```sh
# Every workout of the routine should start at 18:00.
curl -X POST https://YOUR-SITE/api/v2/plans -H "Authorization: Bearer lt_…" -H "Content-Type: application/json" \
  -d '{"main": true, "time": "18:00"}'

# And a run on Tuesday and Friday mornings.
curl -X POST https://YOUR-SITE/api/v2/plans -H "Authorization: Bearer lt_…" -H "Content-Type: application/json" \
  -d '{"activity": "run", "days": ["tuesday", "friday"], "time": "06:30", "minutes": 30}'
```

- `GET /agenda` shows each session with its target start, when it began and `late_minutes`. Below zero is early. During the day `state` moves from `ahead` to `due` to `late`.
- Runs, walks and rides the phone noticed fulfil a planned one by themselves.
- To change one day, add `date`: `{"main": true, "date": "tomorrow", "time": "20:00"}`, or `"off": true`, or `"workout": "Legs"`.
- `GET /discipline` gives 0 to 100 from showing up, starting on time, finishing the plan and daily habits. Each part says what lowered it. Illness, travel and breaks are left out. Without a target time you are never late.
- A workout takes `start_time` and `effort` from 1 to 10. Send `effort` alone with `PATCH` to rate a finished one.

## The coach at your side

```sh
# Before: loads, warm-ups, last time, bests in reach.
curl https://YOUR-SITE/api/v2/brief -H "Authorization: Bearer lt_…"

# Between sets: what to load next and how long to rest.
curl -X POST "https://YOUR-SITE/api/v2/exercises/Bench press/next-set" -H "Authorization: Bearer lt_…" -H "Content-Type: application/json" \
  -d '{"sets": "8@60 rir 3, 8@60 rir 1", "planned_sets": 4}'

# After: what it was worth and what to change.
curl https://YOUR-SITE/api/v2/workouts/latest/debrief -H "Authorization: Bearer lt_…"
```

- `GET /next` is the one thing to do now, from a first goal to lights out. `GET /questions` lists the few answers worth giving, each with the request that takes it.
- `POST /routines/design` builds a routine from your goal, level, days, time, equipment and joints to protect. It only shows it, unless you send `{"save": true}`, and `"activate": true` to follow it.
- Log sets one by one with `POST /sets` and the time of each is kept, so rest between sets is known. In a list, `at` is the second of the workout a set was done.
- An exercise takes `pain`: 1 to 5, or `{"level": 3, "joint": "Knee"}`. A workout takes `effort` from 1 to 10 and `enjoyment` from 1 to 5, together or alone with `PATCH`.
- Maxes of pull-ups, dips and push-ups include the part of your body they move, shown as `body_weight_included`. They need a weigh-in.
- Metrics named after a body site, such as Waist in cm or Body fat in %, feed `GET /body/change`.

## Making the coach yours

`GET /settings` lists every rule you can change, with its range, default and what it does. `PATCH /settings` takes them by key, for example `{"grace": 15, "w_time": 30, "sleep_from": "22:00"}`. `{"preset": "relaxed"}` sets many at once and `{"reset": true}` goes back.

`GET /audit` looks through your data for holes and problems. `GET /drivers` shows what goes together with your strong days. `GET /evidence` lists the studies behind the rules, also in [SCIENCE.md](SCIENCE.md).

## Goals, routine checks and blocks

Set a goal first. Everything the coach says is judged against it.

```sh
curl -X PATCH https://YOUR-SITE/api/v2/goals -H "Authorization: Bearer lt_…" -H "Content-Type: application/json" \
  -d '{"goal": "strength", "days_per_week": 4, "protect": ["Shoulder"], "targets": [{"exercise": "Back squat", "weight": 140, "by": "2027-06-01"}]}'
```

- `GET /routines/active/analysis` scores the routine and lists what to improve, most useful first. `POST /routines/active/improve` shows a better version. Add `{"apply": true}` to save it.
- `POST /blocks?preview=true` shows a block without saving it. Drop `preview` to start it. `/today` and the app then use its sets, reps, loads and effort. The routine itself does not change.
- `PATCH /blocks/active` with `{"adjust": "deload_now"}`, `"repeat_week"` or `"skip_deload"` bends the plan when life gets in the way.
- `GET /coach` puts readiness, insights, the block and activity in one answer. Every statement carries its reason, and nothing is generated by AI.

How it works is in [COACH.md](COACH.md).

## Steps, sleep and check-ins

`GET /activity/sessions` returns each stored session, including overlapping device records, so changing page size never changes the history. Coaching filters overlapping records before calculating training load.

`POST /activity` takes days from any tracker or script: `[{"date": "2026-12-01", "steps": 9120, "sleep_minutes": 445}]`. Several sources for one day are compared, never added up, so nothing counts twice. Walks and runs go to `/activity/sessions`. `/check-ins` takes sleep, energy, stress, soreness per muscle and pain per joint, each from 1 to 5, and feeds readiness. `marks` holds small numbers such as `{"caffeine_mg": 95, "motivation": 4}`; `GET /marks` lists them, and each is compared with your strong and weak days. Both take `bed` and `wake` as times, and `GET /sleep` turns nights into debt, regularity and a bedtime. Tags such as `ill` or `travel` on a check-in excuse a missed session.

## Editing

`PATCH` changes what you send and leaves the rest. Names work wherever an id does.

```sh
# Swap the days, add a set to the row, keep bench press exactly as it is.
curl -X PATCH https://YOUR-SITE/api/v2/routines/active -H "Authorization: Bearer lt_…" -H "Content-Type: application/json" \
  -d '{"workouts": [{"name": "Upper", "days": ["monday", "friday"], "exercises": ["Bench press", {"name": "Barbell row", "sets": 4}]}]}'
```

- A **routine** edit matches workouts by name. A listed one gets the new `exercises`, `days` or `new_name`, a name that is not there yet is added, and `"remove": true` takes one out. Workouts you do not list are not touched. An exercise list replaces the old one in the order you send it: a plain name keeps that exercise as it is, an object changes only its fields. Loads and history stay. The whole edit is saved or none of it.
- A **workout** edit works the same way for its exercises. `new_date` moves it to another day, next to what is already there.
- **Lists** of up to 500 go to `/body` and `/metrics/{metric}/entries` in one request, which suits importing from a scale or a watch. Sending a list again updates the same rows.

## Errors

```json
{"error": {"code": "workout_exists", "message": "…", "hint": "Add ?on_conflict=append to add to it, ?on_conflict=replace to overwrite it, or \"another\": true to log one more on the same day.", "param": null}}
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
| 503 | Temporarily unavailable. Wait for `Retry-After`. With `not_ready`, the database needs its latest migration. |

The limit is 300 database calls a minute per key. A read usually costs one or two, a write two to four, and an answer from the coach about ten.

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
| workouts | Workouts with workout_snapshot and performance_snapshot. A day can have several, told apart by session_no | workout_date, created_at |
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

### Design around available weekdays

Send `POST /routines/design` with `{"weekdays":["Tuesday","Thursday","Sunday"],"minutes":30}` to preview three workouts on those days. Use one to six unique full weekday names, case insensitive. If supplied, `days` must equal the number of weekdays. The designer can exchange workouts between the selected days. It preserves the selected days and trims sets to fit the estimated session time, including planned rests. Actual time depends on pace and equipment availability. Conflicting constraints return 422. Add `"save":true` to create the routine and `"activate":true` with it to follow the plan.


## Scale and measurement reports

`GET /api/v2/body` exposes recorded weight, timestamp, optional pulse, resistance in ohms, decoding method, protocol version and capture details. A new staged capture can include `frames`, `ended` and `raw` (device units corresponding to the stabilized resistance). Missing values are null. A scale pulse is taken standing and is never treated as resting heart rate.

For weigh-ins, send `measured_at` as an ISO timestamp with a zone, such as `2026-12-01T07:00:00+05:30`. A single new reading defaults to the current time. Bulk uploads require a timestamp on each row. Impossible dates and timestamps without a zone are rejected.

`GET /api/v2/body/report` describes the last 42 local calendar days. Its explicitly labelled mass fields always use kilograms. `days_observed` counts accepted daily medians. `readings` counts individual records. `review_dates` flags potential mistakes without deleting history. The possible states are `missing`, `stale`, `sparse` and `ready`. After a confirmed baseline change or a gap longer than 28 days, smoothing restarts and `span_days` covers only the new series. Coverage counts still include all accepted days. Only a ready report returns a weekly slope and residual scatter. Scatter is the median absolute residual scaled by 1.48, not a prediction interval. The latest eligible reading's estimates use its saved profile. `estimate_method` distinguishes resistance-based estimates from profile estimates.

`GET /api/v2/export` is a version 2 analysis report. Use [account backups](DATA.md) to transfer an account between installations.
