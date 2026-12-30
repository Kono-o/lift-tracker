package com.lifttracker.app;

import android.app.AlarmManager;
import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Process;
import org.json.JSONException;
import org.json.JSONObject;
import java.time.*;
import java.util.ArrayList;
import java.util.List;

/** When the screen was on and unlocked. Which apps were open is never looked at, kept or sent. */
final class PhoneUse {
    /** Android keeps single events for about a week. */
    private static final int REACH = 7;

    static boolean allowed(Context context) {
        AppOpsManager ops = context.getSystemService(AppOpsManager.class);
        int uid = Process.myUid(), mode = Build.VERSION.SDK_INT >= 29 ? ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, context.getPackageName()) : ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, context.getPackageName());
        return mode == AppOpsManager.MODE_ALLOWED || (mode == AppOpsManager.MODE_DEFAULT && context.checkSelfPermission(android.Manifest.permission.PACKAGE_USAGE_STATS) == PackageManager.PERMISSION_GRANTED);
    }

    /** Fills in the nights since the last look. */
    static void refresh(Context context, StepLedger ledger, JSONObject config, ZoneId zone) throws JSONException {
        JSONObject sleep = config.optJSONObject("sleep");
        if (sleep == null) sleep = new JSONObject();
        if (!sleep.optBoolean("on", true) || !allowed(context)) return;
        LocalDate today = LocalDate.now(zone);
        String last = ledger.data.optString("usageRead");
        long missed = last.isEmpty() ? REACH : Math.max(0, Duration.between(LocalDate.parse(last).atStartOfDay(), today.atStartOfDay()).toDays()), now = System.currentTimeMillis();
        int days = (int) Math.min(REACH, missed + 2);
        List<Nights.Event> events = read(context, today.minusDays(days + 1).atStartOfDay(zone).toInstant().toEpochMilli(), now);
        if (events.isEmpty()) return;
        List<long[]> uses = Nights.uses(events, now);
        long first = events.get(0).at;
        for (int i = days - 1; i >= 0; i--) {
            LocalDate day = today.minusDays(i);
            // A day that Android has half forgotten would look like a long night.
            if (first > day.minusDays(1).atTime(12, 0).atZone(zone).toInstant().toEpochMilli()) continue;
            JSONObject night = Nights.guess(uses, day, sleep.optInt("from", 20 * 60), sleep.optInt("until", 13 * 60), sleep.optInt("gap", 5), zone, now);
            JSONObject out = new JSONObject().put("phone", Nights.habits(uses, day, night, zone, now));
            if (night != null) {
                long from = day.atStartOfDay().plusMinutes(night.getInt("from")).atZone(zone).toInstant().toEpochMilli();
                long to = day.atStartOfDay().plusMinutes(night.getInt("to")).atZone(zone).toInstant().toEpochMilli();
                if (!Nights.powerGap(events, from, to)) out.put("night", night).put("sleep_minutes", night.getInt("minutes"));
            }
            ledger.usage(day, out);
        }
        ledger.data.put("usageRead", today.toString());
    }

    private static List<Nights.Event> read(Context context, long from, long to) {
        List<Nights.Event> out = new ArrayList<>();
        UsageEvents all = context.getSystemService(UsageStatsManager.class).queryEvents(from, to);
        UsageEvents.Event e = new UsageEvents.Event();
        while (all != null && all.getNextEvent(e)) {
            Nights.What what = what(e.getEventType());
            if (what != null) out.add(new Nights.Event(e.getTimeStamp(), what));
        }
        return out;
    }
    private static Nights.What what(int type) {
        switch (type) {
            case UsageEvents.Event.SCREEN_INTERACTIVE: return Nights.What.SCREEN_ON;
            case UsageEvents.Event.SCREEN_NON_INTERACTIVE: return Nights.What.SCREEN_OFF;
            case UsageEvents.Event.KEYGUARD_HIDDEN: return Nights.What.UNLOCKED;
            case UsageEvents.Event.KEYGUARD_SHOWN: return Nights.What.LOCKED;
            case UsageEvents.Event.ACTIVITY_RESUMED: return Nights.What.APP_OPEN;
            case UsageEvents.Event.ACTIVITY_PAUSED: return Nights.What.APP_CLOSED;
            case UsageEvents.Event.DEVICE_SHUTDOWN: return Nights.What.POWER_OFF;
            case UsageEvents.Event.DEVICE_STARTUP: return Nights.What.POWER_ON;
            default: return null;
        }
    }

    /** The next alarm in the clock app, in milliseconds, or zero. */
    static long alarm(Context context) {
        AlarmManager.AlarmClockInfo next = context.getSystemService(AlarmManager.class).getNextAlarmClock();
        return next == null ? 0 : next.getTriggerTime();
    }
}
