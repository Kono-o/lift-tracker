# Personal data API v1

The hosted SvelteKit app serves the API and a deployment-specific Node.js example at `/api`. The routes are server-side and are unavailable in the static Android bundle. Supply the access token from a signed-in Supabase session for the same project. The example at `/api` obtains a session with the username and password provider. Legacy usernames may use an older internal domain.

```sh
curl --fail-with-body --get "$LIFT_ORIGIN/api/v1/workouts" \
  --header "Authorization: Bearer $LIFT_ACCESS_TOKEN" \
  --data-urlencode 'limit=50' --data-urlencode 'offset=0'
```

Use HTTPS and protect the token as a full session credential. The API is read-only, but the underlying session can modify your account via Supabase. For personal scripts only. Never send the service role key, put credentials in a URL, or log the Authorization header.

## Resources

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

## Incremental reads

Use `GET /api/v1/workouts?from=2026-12-01&to=2026-12-14&status=0` for completed workouts in a two-week window. Both `workouts` and `logs` support inclusive `from` and `to` calendar dates in YYYY-MM-DD format. Either bound may be omitted. Only workouts accept `status`. Keep filters unchanged while following nextOffset. Backdated edits can change older pages, so periodically reconcile the full range.

Unknown, duplicate, unsupported or malformed parameters and reversed ranges return 400. Successful responses include separate auth and read durations in the Server-Timing header in milliseconds. On 503, wait at least the Retry-After interval (five seconds) and increase the delay on successive failures.
