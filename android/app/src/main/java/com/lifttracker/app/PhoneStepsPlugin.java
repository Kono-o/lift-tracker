package com.lifttracker.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import android.health.connect.HealthConnectManager;
import android.os.Build;
import android.os.ext.SdkExtensions;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** Steps, sleep and the like for the app. The counting itself happens in ActivityTracker, open or not. */
@CapacitorPlugin(name = "PhoneSteps", permissions = {
    @Permission(alias = "steps", strings = {"android.permission.health.READ_STEPS"}),
    @Permission(alias = "more", strings = {"android.permission.health.READ_DISTANCE", "android.permission.health.READ_FLOORS_CLIMBED", "android.permission.health.READ_EXERCISE",
        "android.permission.health.READ_SLEEP", "android.permission.health.READ_RESTING_HEART_RATE", "android.permission.health.READ_HEART_RATE_VARIABILITY"}),
    @Permission(alias = "background", strings = {"android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND"}),
    @Permission(alias = "workouts", strings = {"android.permission.health.WRITE_EXERCISE"}),
    @Permission(alias = "motion", strings = {"android.permission.ACTIVITY_RECOGNITION"})
})
public class PhoneStepsPlugin extends Plugin {
    private boolean health() { return Build.VERSION.SDK_INT >= 34 && HealthData.available(getContext()); }
    private boolean granted(String alias) { return getPermissionState(alias) == PermissionState.GRANTED; }
    private boolean sensor() { return ActivityTracker.hasSensor(getContext()); }
    private boolean counting() { return (health() && granted("steps")) || (sensor() && ActivityTracker.mayCount(getContext())); }

    /** Sleep and phone use work without a step counter. */
    private boolean working() { return counting() || PhoneUse.allowed(getContext()); }

    private interface Task { JSObject run(Context context) throws Exception; }
    private void work(PluginCall call, Task task) {
        Context context = getContext().getApplicationContext();
        ActivityTracker.WORK.execute(() -> {
            try { call.resolve(task.run(context)); } catch (Exception error) { call.reject("Could not read activity."); }
        });
    }

    /** Seven daily totals for the Steps panel. Without Health Connect the step sensor answers. */
    @PluginMethod public void week(PluginCall call) {
        if (counting()) readWeek(call);
        else if (!health() && !sensor()) call.resolve(new JSObject().put("status", "unsupported"));
        else if (Boolean.TRUE.equals(call.getBoolean("ask"))) requestPermissionForAlias(health() ? "steps" : "motion", call, "weekAnswer");
        else call.resolve(new JSObject().put("status", "denied"));
    }
    @PermissionCallback private void weekAnswer(PluginCall call) {
        if (counting()) readWeek(call); else call.resolve(new JSObject().put("status", "denied"));
    }
    private void readWeek(PluginCall call) {
        ActivityTracker.schedule(getContext(), true);
        work(call, (context) -> {
            LocalDate today = LocalDate.now();
            JSONArray days = ActivityTracker.refresh(context, true).days(today.minusDays(6).toString(), false);
            JSObject totals = new JSObject();
            for (int i = 0; i < days.length(); i++) if (days.getJSONObject(i).has("steps")) totals.put(days.getJSONObject(i).getString("day"), days.getJSONObject(i).getLong("steps"));
            JSObject out = new JSObject();
            out.put("status", "ready");
            out.put("today", today.toString());
            out.put("builtIn", Build.VERSION.SDK_INT >= 34 && SdkExtensions.getExtensionVersion(34) >= 20);
            out.put("totals", totals);
            return out;
        });
    }

    @PluginMethod public void status(PluginCall call) {
        work(call, (context) -> {
            StepLedger ledger = new StepLedger(ActivityTracker.load(context, "activity.json"));
            JSObject out = new JSObject();
            out.put("health", health()); out.put("sensor", sensor()); out.put("counting", counting()); out.put("usage", PhoneUse.allowed(context));
            long alarm = PhoneUse.alarm(context);
            if (alarm > 0) out.put("alarm", alarm);
            for (String alias : new String[]{"steps", "more", "background", "workouts", "motion"}) out.put(alias, alias.equals("motion") ? ActivityTracker.mayCount(context) : granted(alias));
            out.put("scheduled", ActivityTracker.scheduled(context)); out.put("sending", !ActivityTracker.config(context).optString("token").isEmpty());
            out.put("refused", ledger.data.optBoolean("refused")); out.put("ranAt", ledger.data.optLong("ranAt")); out.put("sentAt", ledger.data.optLong("sentAt"));
            out.put("name", Build.MANUFACTURER + " " + Build.MODEL);
            return out;
        });
    }

    /** Asks for what was named: steps, more, background, workouts, motion, usage. Android shows what is missing. */
    @PluginMethod public void connect(PluginCall call) throws JSONException {
        List<String> ask = new ArrayList<>();
        JSArray wanted = call.getArray("ask", new JSArray(new String[]{"steps", "more", "background", "motion"}));
        for (Object item : wanted.toList()) {
            String alias = String.valueOf(item);
            if (alias.equals("motion") ? sensor() && Build.VERSION.SDK_INT >= 29 : health() && List.of("steps", "more", "background", "workouts").contains(alias)) if (!granted(alias)) ask.add(alias);
        }
        if (ask.isEmpty()) connected(call); else requestPermissionForAliases(ask.toArray(new String[0]), call, "connected");
    }
    @PermissionCallback private void connected(PluginCall call) throws JSONException {
        // Usage access has no question to answer, only a switch in the system settings.
        if (call.getArray("ask", new JSArray()).toList().contains("usage") && !PhoneUse.allowed(getContext())) {
            Intent open = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS), own = new Intent(open).setData(Uri.parse("package:" + getContext().getPackageName()));
            try { startActivityForResult(call, own, "usageAnswer"); return; } catch (RuntimeException noOwnPage) { /* The list of all apps then. */ }
            try { startActivityForResult(call, open, "usageAnswer"); return; } catch (RuntimeException none) { /* A phone without that screen. */ }
        }
        done(call);
    }
    @ActivityCallback private void usageAnswer(PluginCall call, ActivityResult result) { if (call != null) done(call); }
    private void done(PluginCall call) {
        if (working()) ActivityTracker.schedule(getContext(), true);
        status(call);
    }

    /** Goal, notification choices, and with a token the account to send to. Only what is given changes. */
    @PluginMethod public void configure(PluginCall call) {
        if (working()) ActivityTracker.schedule(getContext(), true);
        work(call, (context) -> {
            JSONObject config = ActivityTracker.config(context), next = call.getData();
            String owner = config.optString("owner");
            // Registration can finish after sign-out or a switch to a different account.
            if (!next.isNull("token") && !owner.equals(next.optString("owner"))) return new JSObject();
            for (String key : new String[]{"goal", "kinds", "notify", "from", "to", "quiet_until", "move_after", "sleep", "owner", "url", "key", "token"}) if (next.has(key)) { if (next.isNull(key)) config.remove(key); else config.put(key, next.get(key)); }
            boolean changed = !owner.equals(config.optString("owner"));
            // A token belongs to the account it was made for.
            if (changed && !next.has("token")) config.remove("token");
            ActivityTracker.configure(context, config);
            if (changed || next.has("token")) {
                StepLedger ledger = new StepLedger(ActivityTracker.load(context, "activity.json"));
                ledger.allChanged();
                ledger.data.remove("refused");
                ActivityTracker.save(context, "activity.json", ledger.data);
            }
            return new JSObject();
        });
    }

    /** Everything known since a day, after a fresh look. */
    @PluginMethod public void read(PluginCall call) {
        if (!working()) { call.resolve(new JSObject().put("status", "denied")); return; }
        String from = call.getString("from", LocalDate.now().minusDays(StepLedger.KEEP_DAYS).toString());
        work(call, (context) -> {
            StepLedger ledger = ActivityTracker.refresh(context, true);
            JSObject out = new JSObject();
            out.put("status", "ready"); out.put("days", ledger.days(from, false)); out.put("sessions", ledger.sessions(from, false));
            return out;
        });
    }

    /** Stops counting and sending, and forgets what this phone collected. The account keeps what it has. */
    @PluginMethod public void disconnect(PluginCall call) {
        ActivityTracker.schedule(getContext(), false);
        work(call, (context) -> {
            ActivityTracker.configure(context, new JSONObject());
            ActivityTracker.save(context, "activity.json", new JSONObject());
            return new JSObject();
        });
    }

    @PluginMethod public void saveWorkout(PluginCall call) {
        Long from = call.getLong("from"), to = call.getLong("to");
        String id = call.getString("id");
        if (Build.VERSION.SDK_INT < 34 || !health() || !granted("workouts") || id == null || from == null || to == null || to <= from) { call.resolve(new JSObject().put("saved", false)); return; }
        work(call, (context) -> { if (Build.VERSION.SDK_INT >= 34) new HealthData(context).write(id, call.getString("title", "Workout"), from, to, call.getString("notes")); return new JSObject().put("saved", true); });
    }
    @PluginMethod public void removeWorkout(PluginCall call) {
        String id = call.getString("id");
        if (Build.VERSION.SDK_INT < 34 || !health() || !granted("workouts") || id == null) { call.resolve(); return; }
        work(call, (context) -> { if (Build.VERSION.SDK_INT >= 34) new HealthData(context).remove(id); return new JSObject(); });
    }

    @PluginMethod public void settings(PluginCall call) {
        try {
            Intent intent = new Intent(HealthConnectManager.ACTION_MANAGE_HEALTH_PERMISSIONS)
                .putExtra(Intent.EXTRA_PACKAGE_NAME, getContext().getPackageName());
            getActivity().startActivity(intent);
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("Open Health Connect in Android Settings.");
        }
    }
}
