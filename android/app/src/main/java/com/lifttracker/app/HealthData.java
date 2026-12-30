package com.lifttracker.app;

import android.content.Context;
import android.content.pm.PackageManager;
import android.health.connect.*;
import android.health.connect.datatypes.*;
import android.health.connect.datatypes.units.Length;
import android.os.OutcomeReceiver;
import androidx.annotation.RequiresApi;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

/** Reads Health Connect into the ledger. Android 14 and later. Call it off the main thread. */
@RequiresApi(34)
final class HealthData {
    private static final String P = "android.permission.health.";
    /** Threads for answers only. Waiting happens on the caller's thread. */
    private static final Executor ANSWERS = Executors.newCachedThreadPool();
    private final Context context;
    private final HealthConnectManager manager;

    HealthData(Context context) {
        this.context = context;
        manager = context.getSystemService(HealthConnectManager.class);
    }
    static boolean available(Context context) { return context.getSystemService(HealthConnectManager.class) != null; }
    static boolean may(Context context, String permission) { return context.checkSelfPermission(P + permission) == PackageManager.PERMISSION_GRANTED; }
    private boolean may(String permission) { return may(context, permission); }

    private static final class Answer<T> extends CompletableFuture<T> implements OutcomeReceiver<T, HealthConnectException> {
        @Override public void onResult(T value) { complete(value); }
        @Override public void onError(HealthConnectException error) { completeExceptionally(error); }
        T await() throws Exception { return get(15, TimeUnit.SECONDS); }
    }
    private <T extends android.health.connect.datatypes.Record> List<T> read(Class<T> type, TimeRangeFilter range) throws Exception {
        List<T> out = new ArrayList<>();
        each(type, range, out::add);
        return out;
    }
    /** Keep only one provider page of raw records. Never treat a partial read as a complete day. */
    private <T extends android.health.connect.datatypes.Record> void each(Class<T> type, TimeRangeFilter range, java.util.function.Consumer<T> accept) throws Exception {
        long page = -1;
        Set<Long> visited = new HashSet<>();
        do {
            if (!visited.add(page) || visited.size() > 128) throw new IllegalStateException("Incomplete Health Connect result");
            ReadRecordsRequestUsingFilters.Builder<T> request = new ReadRecordsRequestUsingFilters.Builder<>(type).setTimeRangeFilter(range).setPageSize(2000);
            if (page == -1) request.setAscending(true); else request.setPageToken(page);
            Answer<ReadRecordsResponse<T>> answer = new Answer<>();
            manager.readRecords(request.build(), ANSWERS, answer);
            ReadRecordsResponse<T> found = answer.await();
            found.getRecords().forEach(accept);
            page = found.getNextPageToken();
        } while (page != -1);
    }
    private static LocalDate dayOf(Instant at, ZoneId zone) { return at.atZone(zone).toLocalDate(); }

    /**
     * Refreshes the last `days` days, today included. One missing permission leaves out that value and
     * nothing else. Returns false when not even steps could be read.
     */
    boolean refresh(StepLedger ledger, int days, ZoneId zone) throws JSONException {
        incomplete = false;
        LocalDate today = LocalDate.now(zone);
        Instant now = Instant.now();
        Map<LocalDate, JSONObject> rows = new TreeMap<>();
        for (int i = days - 1; i >= 0; i--) rows.put(today.minusDays(i), new JSONObject());
        Instant start = today.minusDays(days - 1).atStartOfDay(zone).toInstant();
        TimeRangeFilter range = new TimeInstantRangeFilter.Builder().setStartTime(start).setEndTime(now).build();
        // Without access nothing may be cleared: an empty answer is not the same as no answer.
        if (!may("READ_STEPS")) return false;
        try { steps(rows, range, zone); } catch (Exception error) { return false; }
        Set<String> unsure = new HashSet<>();
        attempt("READ_DISTANCE", List.of("distance_m"), unsure, () -> {
            for (var group : byDay(new AggregateRecordsRequest.Builder<Length>(local(rows)).addAggregationType(DistanceRecord.DISTANCE_TOTAL).build())) {
                Length value = group.get(DistanceRecord.DISTANCE_TOTAL);
                if (value != null) put(rows, group.getStartTime().toLocalDate(), "distance_m", Math.round(value.getInMeters()));
            }
        });
        attempt("READ_FLOORS_CLIMBED", List.of("floors"), unsure, () -> {
            for (var group : byDay(new AggregateRecordsRequest.Builder<Double>(local(rows)).addAggregationType(FloorsClimbedRecord.FLOORS_CLIMBED_TOTAL).build())) {
                Double value = group.get(FloorsClimbedRecord.FLOORS_CLIMBED_TOTAL);
                if (value != null) put(rows, group.getStartTime().toLocalDate(), "floors", Math.round(value));
            }
        });
        attempt("READ_SLEEP", List.of("sleep_minutes", "night"), unsure, () -> sleep(rows, start, now, zone));
        attempt("READ_RESTING_HEART_RATE", List.of("resting_hr"), unsure, () -> {
            Map<LocalDate, List<Double>> found = new HashMap<>();
            for (RestingHeartRateRecord r : read(RestingHeartRateRecord.class, range)) found.computeIfAbsent(dayOf(r.getTime(), zone), (d) -> new ArrayList<>()).add((double) r.getBeatsPerMinute());
            for (var e : found.entrySet()) put(rows, e.getKey(), "resting_hr", Math.round(mean(e.getValue())));
        });
        attempt("READ_HEART_RATE_VARIABILITY", List.of("hrv_ms"), unsure, () -> {
            Map<LocalDate, List<Double>> found = new HashMap<>();
            for (HeartRateVariabilityRmssdRecord r : read(HeartRateVariabilityRmssdRecord.class, range)) found.computeIfAbsent(dayOf(r.getTime(), zone), (d) -> new ArrayList<>()).add(r.getHeartRateVariabilityMillis());
            for (var e : found.entrySet()) put(rows, e.getKey(), "hrv_ms", Math.round(mean(e.getValue()) * 10) / 10.0);
        });
        // Derive movement before comparing with the saved day. Otherwise every refresh
        // removes and restores these fields, forcing a redundant upload.
        try {
            for (var e : paces(range, zone).entrySet()) {
                for (JSONObject walk : StepLedger.walks(e.getValue())) ledger.session(walk);
                long[] effort = StepLedger.effort(e.getValue());
                if (effort[0] > 0) {
                    put(rows, e.getKey(), "active_minutes", effort[0]);
                    put(rows, e.getKey(), "vigorous_minutes", effort[1]);
                }
            }
        } catch (Exception ignored) { incomplete = true; unsure.addAll(List.of("active_minutes", "vigorous_minutes")); }
        for (var e : rows.entrySet()) {
            // Values that could not be read this time stay as they were.
            JSONObject held = ledger.data.getJSONObject("days").optJSONObject(e.getKey().toString());
            JSONObject was = held == null ? null : held.optJSONObject("health");
            if (was != null) for (String key : unsure) if (was.has(key) && !e.getValue().has(key)) e.getValue().put(key, was.get(key));
            ledger.health(e.getKey(), e.getValue());
        }
        try { sessions(ledger, range); } catch (Exception ignored) { return false; }
        return !incomplete;
    }
    private interface Part { void run() throws Exception; }
    private boolean incomplete;
    private void attempt(String permission, List<String> fields, Set<String> unsure, Part part) {
        if (!may(permission)) { unsure.addAll(fields); return; }
        try { part.run(); } catch (Exception error) { incomplete = true; unsure.addAll(fields); }
    }
    private static void put(Map<LocalDate, JSONObject> rows, LocalDate day, String key, Object value) throws JSONException {
        JSONObject row = rows.get(day);
        if (row != null) row.put(key, value);
    }
    private static double mean(List<Double> values) { return values.stream().mapToDouble((v) -> v).average().orElse(0); }
    private static TimeRangeFilter local(Map<LocalDate, JSONObject> rows) {
        List<LocalDate> days = new ArrayList<>(rows.keySet());
        return new LocalTimeRangeFilter.Builder().setStartTime(days.get(0).atStartOfDay()).setEndTime(days.get(days.size() - 1).plusDays(1).atStartOfDay()).build();
    }
    private <T> List<AggregateRecordsGroupedByPeriodResponse<T>> byDay(AggregateRecordsRequest<T> request) throws Exception {
        Answer<List<AggregateRecordsGroupedByPeriodResponse<T>>> answer = new Answer<>();
        manager.aggregateGroupByPeriod(request, Period.ofDays(1), ANSWERS, answer);
        return answer.await();
    }

    /** Totals come from Android, which knows when two apps counted the same steps. Pace comes from the app that saw most. */
    private void steps(Map<LocalDate, JSONObject> rows, TimeRangeFilter range, ZoneId zone) throws Exception {
        Answer<List<AggregateRecordsGroupedByDurationResponse<Long>>> answer = new Answer<>();
        manager.aggregateGroupByDuration(new AggregateRecordsRequest.Builder<Long>(range).addAggregationType(StepsRecord.STEPS_COUNT_TOTAL).build(), Duration.ofHours(1), ANSWERS, answer);
        Map<LocalDate, long[]> hours = new HashMap<>();
        for (var group : answer.await()) {
            Long count = group.get(StepsRecord.STEPS_COUNT_TOTAL);
            if (count == null || count <= 0) continue;
            ZonedDateTime at = group.getStartTime().atZone(zone);
            hours.computeIfAbsent(at.toLocalDate(), (d) -> new long[24])[at.getHour()] += count;
        }
        for (var e : hours.entrySet()) {
            JSONArray list = new JSONArray();
            for (long n : e.getValue()) list.put(n);
            put(rows, e.getKey(), "hours", list);
        }
        for (var group : byDay(new AggregateRecordsRequest.Builder<Long>(local(rows)).addAggregationType(StepsRecord.STEPS_COUNT_TOTAL).build())) {
            Long count = group.get(StepsRecord.STEPS_COUNT_TOTAL);
            if (count != null) put(rows, group.getStartTime().toLocalDate(), "steps", count);
        }
    }
    private Map<LocalDate, List<StepLedger.Span>> paces(TimeRangeFilter range, ZoneId zone) throws Exception {
        Map<LocalDate, Map<String, List<StepLedger.Span>>> apps = new HashMap<>();
        each(StepsRecord.class, range, r ->
            apps.computeIfAbsent(dayOf(r.getStartTime(), zone), (d) -> new HashMap<>()).computeIfAbsent(String.valueOf(r.getMetadata().getDataOrigin().getPackageName()), (a) -> new ArrayList<>())
                .add(new StepLedger.Span(r.getStartTime().toEpochMilli(), r.getEndTime().toEpochMilli(), r.getCount())));
        Map<LocalDate, List<StepLedger.Span>> out = new HashMap<>();
        for (var e : apps.entrySet()) {
            // Rank sources after removing duplicate minutes, with a stable tie break.
            long best = 0;
            for (var list : new TreeMap<>(e.getValue()).values()) {
                List<StepLedger.Span> clean = StepLedger.distinct(list);
                long count = clean.stream().mapToLong((s) -> s.steps).sum();
                if (count > best) { best = count; out.put(e.getKey(), clean); }
            }
        }
        return out;
    }
    /** A night belongs to the day you wake up on. */
    private void sleep(Map<LocalDate, JSONObject> rows, Instant start, Instant now, ZoneId zone) throws Exception {
        TimeRangeFilter range = new TimeInstantRangeFilter.Builder().setStartTime(start.minus(Duration.ofHours(18))).setEndTime(now).build();
        Map<LocalDate, List<long[]>> nights = new HashMap<>();
        for (SleepSessionRecord r : read(SleepSessionRecord.class, range)) {
            List<long[]> asleep = nights.computeIfAbsent(dayOf(r.getEndTime(), zone), (d) -> new ArrayList<>());
            boolean staged = false;
            for (var stage : r.getStages()) {
                int type = stage.getType();
                if (type == SleepSessionRecord.StageType.STAGE_TYPE_UNKNOWN) continue;
                staged = true;
                if (type == SleepSessionRecord.StageType.STAGE_TYPE_AWAKE || type == SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_IN_BED || type == SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_OUT_OF_BED) continue;
                asleep.add(new long[]{stage.getStartTime().toEpochMilli(), stage.getEndTime().toEpochMilli()});
            }
            if (!staged) asleep.add(new long[]{r.getStartTime().toEpochMilli(), r.getEndTime().toEpochMilli()});
        }
        for (var e : nights.entrySet()) {
            JSONObject night = Nights.measured(e.getValue(), e.getKey(), zone);
            if (night == null) continue;
            put(rows, e.getKey(), "sleep_minutes", night.getLong("minutes"));
            put(rows, e.getKey(), "night", night);
        }
    }

    private static final Map<Integer, String> KINDS = new HashMap<>();
    static {
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_WALKING, "walking"); KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_RUNNING, "running");
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_RUNNING_TREADMILL, "running"); KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_HIKING, "hiking");
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_BIKING, "cycling"); KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_BIKING_STATIONARY, "cycling");
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_SWIMMING_POOL, "swimming"); KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_SWIMMING_OPEN_WATER, "swimming");
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_ROWING, "rowing"); KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_ROWING_MACHINE, "rowing");
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_ELLIPTICAL, "elliptical"); KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_STAIR_CLIMBING, "stairs");
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_STAIR_CLIMBING_MACHINE, "stairs"); KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_STRENGTH_TRAINING, "strength");
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING, "intervals"); KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_YOGA, "yoga");
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_ROCK_CLIMBING, "climbing"); KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_MARTIAL_ARTS, "martial_arts");
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_BOXING, "boxing"); KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_SOCCER, "football");
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_BASKETBALL, "basketball"); KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_TENNIS, "tennis");
        KINDS.put(ExerciseSessionType.EXERCISE_SESSION_TYPE_TABLE_TENNIS, "table_tennis");
    }
    /** Workouts other apps recorded, walks found in the steps, and brisk minutes for each day. */
    private void sessions(StepLedger ledger, TimeRangeFilter range) throws Exception {
        if (may("READ_EXERCISE")) for (ExerciseSessionRecord r : read(ExerciseSessionRecord.class, range)) {
            String app = String.valueOf(r.getMetadata().getDataOrigin().getPackageName());
            // Our own workouts are already in the account.
            if (app.equals(context.getPackageName()) || !r.getEndTime().isAfter(r.getStartTime())
                    || r.getEndTime().isAfter(r.getStartTime().plus(Duration.ofDays(2)))) continue;
            ledger.session(new JSONObject().put("id", "hc-" + r.getMetadata().getId()).put("kind", KINDS.getOrDefault(r.getExerciseType(), "other")).put("started_at", r.getStartTime().toString()).put("ended_at", r.getEndTime().toString()).put("source", appName(app)));
        }
    }
    private String appName(String app) {
        try {
            PackageManager all = context.getPackageManager();
            String name = all.getApplicationLabel(all.getApplicationInfo(app, 0)).toString();
            return name.length() > 60 ? name.substring(0, 60) : name;
        } catch (PackageManager.NameNotFoundException hidden) { return app.length() > 60 ? app.substring(0, 60) : app; }
    }

    /** Shares a finished workout with other health apps. The same id again replaces it. */
    void write(String id, String title, long from, long to, String notes) throws Exception {
        Metadata meta = new Metadata.Builder().setClientRecordId("lift-" + id).setClientRecordVersion(System.currentTimeMillis()).setRecordingMethod(Metadata.RECORDING_METHOD_ACTIVELY_RECORDED).build();
        ExerciseSessionRecord.Builder record = new ExerciseSessionRecord.Builder(meta, Instant.ofEpochMilli(from), Instant.ofEpochMilli(to), ExerciseSessionType.EXERCISE_SESSION_TYPE_STRENGTH_TRAINING).setTitle(title);
        if (notes != null && !notes.isEmpty()) record.setNotes(notes);
        Answer<InsertRecordsResponse> answer = new Answer<>();
        manager.insertRecords(List.of(record.build()), ANSWERS, answer);
        answer.await();
    }
    void remove(String id) throws Exception {
        Answer<Void> answer = new Answer<>();
        manager.deleteRecords(List.of(RecordIdFilter.fromClientRecordId(ExerciseSessionRecord.class, "lift-" + id)), ANSWERS, answer);
        answer.await();
    }
}
