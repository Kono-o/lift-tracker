package com.lifttracker.app;

import android.app.job.*;
import android.content.*;
import android.util.AtomicFile;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import static com.lifttracker.app.DeliveryQueue.Result;
import java.util.concurrent.*;

/** A separate queue from step tracking. No sensor permissions, login or open WebView required. */
@CapacitorPlugin(name = "WorkoutDelivery")
public class WorkoutDelivery extends Plugin {
    private static final int JOB = 4310;
    private static final String FILE = "workout-delivery.json";
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();

    private static final ExecutorService NETWORK = Executors.newSingleThreadExecutor();

    private static JSONObject readQueue(Context context) throws Exception {
        AtomicFile file = new AtomicFile(new File(context.getNoBackupFilesDir(), FILE));
        try {
            return new JSONObject(new String(file.readFully(), StandardCharsets.UTF_8));
        } catch (FileNotFoundException missing) {
            if (file.getBaseFile().exists()) throw missing;
            return new JSONObject();
        }
    }

    private void change(PluginCall call, boolean add) {
        Context context = getContext().getApplicationContext();
        IO.execute(() -> {
            try {
                synchronized (DeliveryQueue.class) {
                    JSONObject jobs = readQueue(context);
                    String id = call.getString("id");
                    if (add) jobs.put(id, call.getData());
                    else for (String key : DeliveryQueue.keys(jobs)) if (id.equals(key) || (id.endsWith("/") && key.startsWith(id))) jobs.remove(key);
                    ActivityTracker.save(context, FILE, jobs);
                    JobScheduler scheduler = context.getSystemService(JobScheduler.class);
                    if (jobs.length() == 0) scheduler.cancel(JOB);
                    else if (add) scheduler.schedule(new JobInfo.Builder(JOB, new ComponentName(context, DeliveryJob.class))
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true)
                        .setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).build());
                }
                call.resolve();
            } catch (Exception error) { call.reject("Background delivery unavailable"); }
        });
    }
    @PluginMethod public void enqueue(PluginCall call) { change(call, true); }
    @PluginMethod public void remove(PluginCall call) { change(call, false); }

    private static Result send(JSONObject job) throws Exception {
        URL url = new URL(job.getString("url"));
        if (!"https".equals(url.getProtocol()) || !"/rest/v1/rpc/deliver_offline".equals(url.getPath())) return Result.REMOVE;
        HttpURLConnection http = (HttpURLConnection) url.openConnection();
        try {
            http.setConnectTimeout(10000); http.setReadTimeout(15000);
            http.setInstanceFollowRedirects(false); http.setRequestMethod("POST"); http.setDoOutput(true);
            http.setRequestProperty("Content-Type", "application/json");
            http.setRequestProperty("apikey", job.getString("key"));
            try (OutputStream out = http.getOutputStream()) { out.write(job.getString("body").getBytes(StandardCharsets.UTF_8)); }
            int status = http.getResponseCode();
            if (status != 200) return DeliveryQueue.result(status, "");
            // The RPC returns a single boolean. Never accept a truncated or
            // multi-line acknowledgement or buffer an unbounded error page.
            try (Reader in = new InputStreamReader(http.getInputStream(), StandardCharsets.UTF_8)) {
                StringBuilder body = new StringBuilder();
                for (int ch; (ch = in.read()) >= 0; ) {
                    if (body.length() >= 64) return Result.RETRY;
                    body.append((char) ch);
                }
                return DeliveryQueue.result(status, body.toString());
            }
        } finally { http.disconnect(); }
    }
    public static class DeliveryJob extends JobService {
        private Future<?> running;
        private JobParameters active;
        @Override public boolean onStartJob(JobParameters params) {
            active = params;
            running = NETWORK.submit(() -> {
                boolean retry = true;
                try {
                    retry = DeliveryQueue.drain(new DeliveryQueue.Store() {
                        public JSONObject read() throws Exception { return readQueue(DeliveryJob.this); }
                        public void write(JSONObject jobs) throws IOException { ActivityTracker.save(DeliveryJob.this, FILE, jobs); }
                    }, WorkoutDelivery::send);
                } catch (Exception ignored) { /* JobScheduler retries with backoff. */ }
                boolean reschedule = retry;
                new android.os.Handler(getMainLooper()).post(() -> {
                    if (active == params) {
                        active = null;
                        jobFinished(params, reschedule);
                    }
                });
            });
            return true;
        }
        @Override public boolean onStopJob(JobParameters params) {
            active = null;
            if (running != null) running.cancel(true);
            return true;
        }
    }
}
