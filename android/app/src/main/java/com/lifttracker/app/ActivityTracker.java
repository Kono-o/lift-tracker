package com.lifttracker.app;

import android.Manifest;
import android.app.*;
import android.app.job.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.hardware.*;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.*;
import android.provider.Settings;
import android.util.AtomicFile;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.concurrent.*;

/**
 * Keeps the ledger current without the app being open. Android runs this about every half hour, also
 * after a restart. It takes a second or two and then stops, so there is no permanent notification.
 */
public class ActivityTracker extends JobService {
    private static final int JOB = 4300, NOTICE = 4301;
    private static final String CHANNEL = "lift-activity";
    private static final long EVERY = 30 * 60_000L;
    /** One at a time: the job and the open app share the same files. */
    static final ExecutorService WORK = Executors.newSingleThreadExecutor();
    private Future<?> running;

    @Override public boolean onStartJob(JobParameters params) {
        running = WORK.submit(() -> {
            try { refresh(getApplicationContext(), false); } catch (Throwable ignored) { /* The next run tries again. */ }
            jobFinished(params, false);
        });
        return true;
    }
    @Override public boolean onStopJob(JobParameters params) {
        if (running != null) running.cancel(true);
        return false;
    }

    static void schedule(Context context, boolean on) {
        JobScheduler jobs = context.getSystemService(JobScheduler.class);
        if (!on) { jobs.cancel(JOB); return; }
        if (jobs.getPendingJob(JOB) == null)
            jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(context, ActivityTracker.class)).setPeriodic(EVERY).setPersisted(true).build());
    }
    static boolean scheduled(Context context) { return context.getSystemService(JobScheduler.class).getPendingJob(JOB) != null; }

    /* ---- files. Kept out of cloud backups: a restored phone starts fresh. ---- */
    static JSONObject load(Context context, String name) {
        try { return new JSONObject(new String(new AtomicFile(new File(context.getNoBackupFilesDir(), name)).readFully(), StandardCharsets.UTF_8)); } catch (IOException | JSONException none) { return new JSONObject(); }
    }
    static void save(Context context, String name, JSONObject value) throws IOException {
        AtomicFile file = new AtomicFile(new File(context.getNoBackupFilesDir(), name));
        FileOutputStream out = file.startWrite();
        try { out.write(value.toString().getBytes(StandardCharsets.UTF_8)); file.finishWrite(out); } catch (IOException error) { file.failWrite(out); throw error; }
    }
    static JSONObject config(Context context) { return load(context, "activity-config.json"); }
    static void configure(Context context, JSONObject config) throws IOException { save(context, "activity-config.json", config); }

    /** Counts, reads, tells and sends. Runs on WORK only. */
    static StepLedger refresh(Context context, boolean open) throws JSONException, IOException {
        ZoneId zone = ZoneId.systemDefault();
        JSONObject config = config(context);
        StepLedger ledger = new StepLedger(load(context, "activity.json"));
        try { sampleSensor(context, ledger, zone); } catch (SecurityException ignored) { /* Permission changed during the read. */ }
        if (Build.VERSION.SDK_INT >= 34 && HealthData.available(context) && (open || HealthData.may(context, "READ_HEALTH_DATA_IN_BACKGROUND"))) {
            // Look back to the last success, so days without a run are filled in. Late data gets two extra days.
            LocalDate today = LocalDate.now(zone);
            String last = ledger.data.optString("healthRead");
            long missed = last.isEmpty() ? 29 : Duration.between(LocalDate.parse(last).atStartOfDay(), today.atStartOfDay()).toDays();
            if (new HealthData(context).refresh(ledger, (int) Math.max(3, Math.min(30, missed + 3)), zone)) ledger.data.put("healthRead", today.toString());
        }
        try { PhoneUse.refresh(context, ledger, config, zone); } catch (RuntimeException ignored) { /* Some phones refuse. Steps still count. */ }
        ledger.prune(LocalDate.now(zone));
        ledger.data.put("ranAt", System.currentTimeMillis());
        // Nobody needs a notification about what is on the screen.
        JSONObject say = open ? null : ledger.nudge(config, ZonedDateTime.now(zone));
        save(context, "activity.json", ledger.data);
        if (say != null) try { notify(context, say); } catch (SecurityException ignored) { /* Notification access changed. Still upload. */ }
        if (upload(context, config, ledger)) save(context, "activity.json", ledger.data);
        return ledger;
    }

    static boolean hasSensor(Context context) { return context.getSystemService(SensorManager.class).getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null; }
    static boolean mayCount(Context context) { return Build.VERSION.SDK_INT < 29 || context.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED; }
    private static void sampleSensor(Context context, StepLedger ledger, ZoneId zone) throws JSONException {
        SensorManager sensors = context.getSystemService(SensorManager.class);
        Sensor counter = sensors.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (counter == null || !mayCount(context)) return;
        HandlerThread thread = new HandlerThread("steps");
        thread.start();
        CompletableFuture<Long> total = new CompletableFuture<>();
        SensorEventListener listener = new SensorEventListener() {
            @Override public void onSensorChanged(SensorEvent event) { if (Float.isFinite(event.values[0]) && event.values[0] >= 0) total.complete((long) event.values[0]); }
            @Override public void onAccuracyChanged(Sensor sensor, int accuracy) { }
        };
        try {
            // The first answer is the count so far. No steps are needed to get it.
            if (!sensors.registerListener(listener, counter, SensorManager.SENSOR_DELAY_NORMAL, new Handler(thread.getLooper()))) return;
            long steps = total.get(6, TimeUnit.SECONDS), now = System.currentTimeMillis();
            ledger.sample(steps, now, Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, 0), now - SystemClock.elapsedRealtime(), zone);
        } catch (InterruptedException | ExecutionException | TimeoutException ignored) { /* The count keeps running. The next look gets it all. */
        } finally { sensors.unregisterListener(listener); thread.quitSafely(); }
    }

    private static void notify(Context context, JSONObject say) throws JSONException {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Steps and movement", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("Step goal, and a nudge after long sitting");
        manager.createNotificationChannel(channel);
        if (!manager.areNotificationsEnabled()) return;
        Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        manager.notify(NOTICE, new Notification.Builder(context, CHANNEL).setSmallIcon(R.drawable.ic_workout).setContentTitle(say.getString("title")).setContentText(say.getString("body")).setAutoCancel(true)
            .setTimeoutAfter(say.getString("kind").equals("move") ? 60 * 60_000L : 6 * 60 * 60_000L).setContentIntent(open == null ? null : PendingIntent.getActivity(context, NOTICE, open, PendingIntent.FLAG_IMMUTABLE)).build());
    }

    /** Sends changed days to the account, which is where everything lives. Anything that fails waits for the next run. */
    private static boolean upload(Context context, JSONObject config, StepLedger ledger) throws JSONException {
        String token = config.optString("token"), url = config.optString("url");
        if (token.isEmpty() || !url.startsWith("https://")) return false;
        ConnectivityManager network = context.getSystemService(ConnectivityManager.class);
        NetworkCapabilities can = network.getNetworkCapabilities(network.getActiveNetwork());
        if (can == null || !can.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) return false;
        JSONArray days = ledger.days("", true), sessions = ledger.sessions("", true, 500);
        if (days.length() == 0 && sessions.length() == 0) return false;
        HttpURLConnection http = null;
        try {
            http = (HttpURLConnection) new URL(url + "/rest/v1/rpc/push_activity").openConnection();
            http.setRequestMethod("POST"); http.setConnectTimeout(10_000); http.setReadTimeout(15_000); http.setDoOutput(true); http.setInstanceFollowRedirects(false);
            http.setRequestProperty("Content-Type", "application/json"); http.setRequestProperty("apikey", config.optString("key"));
            try (OutputStream out = http.getOutputStream()) { out.write(new JSONObject().put("p_token", token).put("p_days", days).put("p_sessions", sessions).toString().getBytes(StandardCharsets.UTF_8)); }
            int status = http.getResponseCode();
            if (status / 100 == 2) { ledger.sent(days, sessions); ledger.data.put("sentAt", System.currentTimeMillis()); ledger.data.remove("refused"); return true; }
            // Disconnected from another device: stop asking until the app connects again.
            if (status == 401 || status == 403) { config.remove("token"); configure(context, config); ledger.data.put("refused", true); return true; }
        } catch (IOException ignored) { /* Offline after all. */
        } finally { if (http != null) http.disconnect(); }
        return false;
    }
}
