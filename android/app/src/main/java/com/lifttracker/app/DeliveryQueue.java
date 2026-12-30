package com.lifttracker.app;

import org.json.JSONObject;
import java.util.*;

/** Only the small local file operations share a lock. Never hold it over HTTP. */
final class DeliveryQueue {
    enum Result { REMOVE, RETRY, BACKOFF }
    interface Store {
        JSONObject read() throws Exception;
        void write(JSONObject jobs) throws Exception;
    }
    interface Sender { Result send(JSONObject job) throws Exception; }

    static Result result(int status, String response) {
        switch (status) {
            case 400: case 401: case 403: case 404: case 409: case 422:
                // The foreground queue owns conflict recovery.
                return Result.REMOVE;
            case 429: case 503:
                return Result.BACKOFF;
            case 200:
                if ("true".equals(response.trim())) return Result.REMOVE;
        }
        return Result.RETRY;
    }

    static List<String> keys(JSONObject jobs) {
        List<String> keys = new ArrayList<>();
        jobs.keys().forEachRemaining(keys::add);
        keys.sort(Comparator.comparingLong(k -> {
            JSONObject job = jobs.optJSONObject(k);
            return job == null ? 0L : job.optLong("created");
        }));
        return keys;
    }

    /** True if the scheduler needs to run again. Recheck each job after a slow
     * request, including removals on sign-out and edits under the same key. */
    static boolean drain(Store store, Sender sender) throws Exception {
        List<String> pending;
        synchronized (DeliveryQueue.class) { pending = keys(store.read()); }
        for (String key : pending) {
            JSONObject job;
            synchronized (DeliveryQueue.class) { job = store.read().optJSONObject(key); }
            if (Thread.currentThread().isInterrupted()) return true;
            if (job != null && job.has("url") && job.has("key") && job.has("body")) {
                Result result = sender.send(job);
                if (result == Result.BACKOFF) return true;
                if (result == Result.RETRY) continue;
            }
            synchronized (DeliveryQueue.class) {
                JSONObject jobs = store.read();
                JSONObject current = jobs.optJSONObject(key);
                if (!jobs.has(key) || !Objects.equals(Objects.toString(current), Objects.toString(job))) continue;
                jobs.remove(key);
                store.write(jobs);
            }
        }
        synchronized (DeliveryQueue.class) { return store.read().length() > 0; }
    }
}
