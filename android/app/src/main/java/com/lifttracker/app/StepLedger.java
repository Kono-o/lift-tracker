package com.lifttracker.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Iterator;
import java.util.List;

/**
 * What the phone knows about each day. Two sources of steps, never added together: "phone" is the step sensor,
 * "health" is Health Connect. "usage" is when the phone was used, and the night that follows from it. Plain JSON and no Android types, so it can be tested on a computer.
 */
final class StepLedger {
    /** Waiting to be sent, or a guest without an account. What the account has is only kept for the last week's steps. */
    static final int KEEP_DAYS = 60, KEEP_SENT = 8;
    private static final long MINUTE = 60_000L, HOUR = 60 * MINUTE;
    /** Nobody keeps up more than this for long. A bigger jump is a sensor fault. */
    private static final double MOST_PER_SECOND = 4;
    final JSONObject data;

    StepLedger(JSONObject data) throws JSONException {
        this.data = data;
        if (!data.has("days")) data.put("days", new JSONObject());
        if (!data.has("sessions")) data.put("sessions", new JSONObject());
    }

    /**
     * One look at the step sensor. It counts from the last restart, so what matters is the difference to
     * the look before, even when the app was closed in between. The first look only sets the start.
     */
    void sample(long total, long at, long boot, long bootedAt, ZoneId zone) throws JSONException {
        JSONObject last = data.optJSONObject("counter");
        if (total < 0 || at < bootedAt || (last != null && at <= last.getLong("at"))) return;
        JSONObject reading = new JSONObject().put("total", total).put("at", at).put("boot", boot);
        if (last == null) { data.put("counter", reading); return; }
        boolean restarted = last.getLong("boot") != boot;
        long from = restarted ? Math.max(bootedAt, last.getLong("at")) : last.getLong("at");
        long steps = restarted ? total : total - last.getLong("total");
        long gap = at - from;
        if (gap > 7 * 24 * HOUR) { data.put("counter", reading); data.remove("suspect"); return; }
        // A single stale reading, reset or spike must not overwrite a trusted baseline.
        // Accept a changed baseline only once a second sample confirms its progression.
        if (steps < 0 || steps > gap / 1000.0 * MOST_PER_SECOND + 50) {
            JSONObject suspect = data.optJSONObject("suspect");
            if (suspect == null || suspect.getLong("boot") != boot || at <= suspect.getLong("at")
                    || total < suspect.getLong("total") || total - suspect.getLong("total") > (at - suspect.getLong("at")) / 1000.0 * MOST_PER_SECOND + 50) {
                if (suspect == null || at > suspect.getLong("at")) data.put("suspect", reading);
                return;
            }
            from = suspect.getLong("at");
            steps = total - suspect.getLong("total");
        }
        data.remove("suspect");
        data.put("counter", reading);
        if (steps <= 0 || at <= from) return;
        spread(from, at, steps, zone);
    }

    /** Puts steps into the hours they were most likely taken in. A long gap leans on the daytime. */
    private void spread(long from, long to, long steps, ZoneId zone) throws JSONException {
        List<ZonedDateTime> hours = new ArrayList<>();
        List<Double> weights = new ArrayList<>();
        double all = 0;
        for (ZonedDateTime at = Instant.ofEpochMilli(from).atZone(zone); at.toInstant().toEpochMilli() < to; ) {
            ZonedDateTime next = at.withMinute(0).withSecond(0).withNano(0).plusHours(1);
            double weight = Math.min(to, next.toInstant().toEpochMilli()) - at.toInstant().toEpochMilli();
            if (to - from > 2 * HOUR && (at.getHour() < 7 || at.getHour() >= 23)) weight *= 0.03;
            hours.add(at); weights.add(weight); all += weight;
            at = next;
        }
        double seen = 0;
        long given = 0;
        for (int i = 0; i < hours.size(); i++) {
            seen += weights.get(i);
            long upTo = i == hours.size() - 1 ? steps : Math.round(steps * seen / all);
            if (upTo > given) {
                JSONObject own = source(hours.get(i).toLocalDate(), "phone");
                JSONArray byHour = own.optJSONArray("hours");
                if (byHour == null) own.put("hours", byHour = zeros());
                int hour = hours.get(i).getHour();
                byHour.put(hour, byHour.getLong(hour) + upTo - given);
                own.put("steps", own.optLong("steps") + upTo - given);
            }
            given = upTo;
        }
        // A short stretch with this many steps was a walk without long stops.
        double minutes = (to - from) / (double) MINUTE;
        if (minutes <= 45 && steps >= 1000) {
            JSONObject own = source(Instant.ofEpochMilli(to).atZone(zone).toLocalDate(), "phone");
            own.put("active_minutes", own.optLong("active_minutes") + Math.round(Math.min(minutes, steps / 110.0)));
        }
    }

    /** Replaces what Health Connect said about a day. Returns whether anything changed. */
    boolean health(LocalDate day, JSONObject values) throws JSONException {
        JSONObject held = data.getJSONObject("days").optJSONObject(day.toString());
        if (values.length() == 0 && (held == null || !held.has("health"))) return false;
        JSONObject row = day(day);
        if (row.has("health") && alike(row.getJSONObject("health"), values)) return false;
        row.put("health", values).put("dirty", true);
        return true;
    }

    /** Phone use of a day, and the night worked out from it. A night that was found once is not lost to an empty answer. */
    void usage(LocalDate day, JSONObject values) throws JSONException {
        JSONObject row = data.getJSONObject("days").optJSONObject(day.toString()), was = row == null ? null : row.optJSONObject("usage");
        if (was != null && was.has("night") && !values.has("night")) {
            values.put("night", was.get("night"));
            if (was.has("sleep_minutes")) values.put("sleep_minutes", was.get("sleep_minutes"));
        }
        if (was != null && alike(was, values)) return;
        day(day).put("usage", values).put("dirty", true);
    }

    void session(JSONObject session) throws JSONException {
        JSONObject all = data.getJSONObject("sessions"), held = all.optJSONObject(session.getString("id"));
        JSONObject same = held == null ? null : new JSONObject(held.toString());
        if (same != null) same.remove("dirty");
        if (same == null || !alike(same, session)) all.put(session.getString("id"), new JSONObject(session.toString()).put("dirty", true));
    }

    private JSONObject day(LocalDate day) throws JSONException {
        JSONObject days = data.getJSONObject("days");
        JSONObject row = days.optJSONObject(day.toString());
        if (row == null) days.put(day.toString(), row = new JSONObject());
        return row;
    }
    private JSONObject source(LocalDate day, String name) throws JSONException {
        JSONObject row = day(day).put("dirty", true), own = row.optJSONObject(name);
        if (own == null) row.put(name, own = new JSONObject());
        return own;
    }
    /* Android's JSON classes have fewer methods than the ones tests run on, so these stay with what both have. */
    private static List<String> keys(JSONObject from) {
        List<String> out = new ArrayList<>();
        for (Iterator<String> all = from.keys(); all.hasNext(); ) out.add(all.next());
        return out;
    }
    private static boolean alike(Object a, Object b) throws JSONException {
        if (a instanceof JSONObject && b instanceof JSONObject) {
            JSONObject x = (JSONObject) a, y = (JSONObject) b;
            if (x.length() != y.length()) return false;
            for (String key : keys(x)) if (!y.has(key) || !alike(x.get(key), y.get(key))) return false;
            return true;
        }
        if (a instanceof JSONArray && b instanceof JSONArray) {
            JSONArray x = (JSONArray) a, y = (JSONArray) b;
            if (x.length() != y.length()) return false;
            for (int i = 0; i < x.length(); i++) if (!alike(x.get(i), y.get(i))) return false;
            return true;
        }
        return a instanceof Number && b instanceof Number ? ((Number) a).doubleValue() == ((Number) b).doubleValue() : a.equals(b);
    }
    private static JSONArray zeros() { return new JSONArray(Collections.nCopies(24, 0L)); }

    /** One answer per day: the source that saw more steps, with whatever only the other one knows. */
    static JSONObject view(String date, JSONObject row) throws JSONException {
        JSONObject phone = row.optJSONObject("phone"), health = row.optJSONObject("health");
        JSONObject lead = health == null || (phone != null && phone.optLong("steps") > health.optLong("steps")) ? phone : health;
        JSONObject out = new JSONObject().put("day", date);
        for (JSONObject from : new JSONObject[]{lead == phone ? health : phone, lead}) {
            if (from == null) continue;
            for (String key : keys(from)) out.put(key, from.get(key));
        }
        if (phone != null && health != null) {
            long active = Math.max(phone.optLong("active_minutes"), health.optLong("active_minutes"));
            if (active > 0) out.put("active_minutes", active);
        }
        JSONObject usage = row.optJSONObject("usage"), night = usage == null ? null : usage.optJSONObject("night");
        if (usage != null && usage.has("phone")) out.put("phone", usage.get("phone"));
        // Something that measured the night knows better.
        if (night != null && !out.has("night") && !out.has("sleep_minutes")) out.put("night", night).put("sleep_minutes", usage.optInt("sleep_minutes", night.getInt("to") - night.getInt("from") - night.optInt("awake")));
        return out;
    }
    JSONObject view(LocalDate day) throws JSONException {
        JSONObject row = data.getJSONObject("days").optJSONObject(day.toString());
        return view(day.toString(), row == null ? new JSONObject() : row);
    }

    JSONArray days(String from, boolean onlyChanged) throws JSONException {
        JSONObject days = data.getJSONObject("days");
        List<String> keys = keys(days);
        Collections.sort(keys);
        JSONArray out = new JSONArray();
        for (String key : keys) {
            JSONObject row = days.getJSONObject(key);
            if (key.compareTo(from) >= 0 && (!onlyChanged || row.optBoolean("dirty"))) out.put(view(key, row));
        }
        return out;
    }
    JSONArray sessions(String from, boolean onlyChanged) throws JSONException {
        return sessions(from, onlyChanged, Integer.MAX_VALUE);
    }
    JSONArray sessions(String from, boolean onlyChanged, int limit) throws JSONException {
        JSONObject all = data.getJSONObject("sessions");
        JSONArray out = new JSONArray();
        for (String key : keys(all)) {
            JSONObject row = all.getJSONObject(key);
            if (row.getString("started_at").compareTo(from) < 0 || (onlyChanged && !row.optBoolean("dirty"))) continue;
            JSONObject copy = new JSONObject(row.toString());
            copy.remove("dirty");
            out.put(copy);
            if (out.length() >= limit) break;
        }
        return out;
    }
    /** Marks what was sent as sent, unless it changed on the way. */
    void sent(JSONArray days, JSONArray sessions) throws JSONException {
        for (int i = 0; i < days.length(); i++) {
            String key = days.getJSONObject(i).getString("day");
            JSONObject row = data.getJSONObject("days").optJSONObject(key);
            if (row != null && alike(view(key, row), days.getJSONObject(i))) row.remove("dirty");
        }
        for (int i = 0; i < sessions.length(); i++) {
            JSONObject row = data.getJSONObject("sessions").optJSONObject(sessions.getJSONObject(i).getString("id"));
            if (row == null) continue;
            JSONObject copy = new JSONObject(row.toString());
            copy.remove("dirty");
            if (alike(copy, sessions.getJSONObject(i))) row.remove("dirty");
        }
    }
    /** Another account, or a new connection, gets everything once. */
    void allChanged() throws JSONException {
        for (String part : new String[]{"days", "sessions"}) {
            JSONObject all = data.getJSONObject(part);
            for (String key : keys(all)) all.getJSONObject(key).put("dirty", true);
        }
    }
    void prune(LocalDate today) throws JSONException {
        String oldest = today.minusDays(KEEP_DAYS).toString(), sent = today.minusDays(KEEP_SENT).toString();
        for (String part : new String[]{"days", "sessions"}) {
            JSONObject all = data.getJSONObject(part);
            for (String key : keys(all)) {
                String date = part.equals("days") ? key : all.getJSONObject(key).getString("started_at").substring(0, 10);
                if (date.compareTo(all.getJSONObject(key).optBoolean("dirty") ? oldest : sent) < 0) all.remove(key);
            }
        }
    }

    /* ---- reading single step records ---- */

    /** Steps between two moments, as one app wrote them down. */
    static final class Span {
        final long from, to, steps;
        Span(long from, long to, long steps) { this.from = from; this.to = to; this.steps = steps; }
        double pace() { return steps / Math.max(1 / 60.0, (to - from) / (double) MINUTE); }
    }
    /** A provider may return the same minute repeatedly or revise part of it. Count only new time. */
    static List<Span> distinct(List<Span> input) {
        List<Span> ordered = new ArrayList<>(), out = new ArrayList<>();
        for (Span s : input) if (s.to > s.from && s.steps > 0 && s.to - s.from <= 10 * MINUTE && s.pace() <= 260) ordered.add(s);
        ordered.sort(Comparator.comparingLong((Span s) -> s.from).thenComparingLong(s -> s.to).thenComparingLong(s -> -s.steps));
        long end = Long.MIN_VALUE;
        for (Span s : ordered) {
            if (s.to <= end) continue;
            out.add(s.from >= end ? s : new Span(end, s.to, Math.round(s.steps * ((double) (s.to - end) / (s.to - s.from)))));
            end = s.to;
        }
        return out;
    }
    /** Minutes at a brisk pace, and at one that takes your breath away. Long records hide the pace, so they are left out. */
    static long[] effort(List<Span> spans) {
        double brisk = 0, vigorous = 0;
        for (Span s : distinct(spans)) {
            double minutes = (s.to - s.from) / (double) MINUTE;
            if (minutes > 10 || s.pace() < 100 || s.pace() > 260) continue;
            if (s.pace() >= 130) vigorous += minutes; else brisk += minutes;
        }
        return new long[]{Math.round(brisk + vigorous), Math.round(vigorous)};
    }
    /** Walks of ten minutes and more, and runs, found in the step records of one app. Short stops belong to them. */
    static List<JSONObject> walks(List<Span> input) throws JSONException {
        List<Span> spans = distinct(input);
        List<JSONObject> out = new ArrayList<>();
        long from = 0, to = 0, steps = 0;
        for (int i = 0; i <= spans.size(); i++) {
            Span s = i < spans.size() ? spans.get(i) : null;
            if (s != null && (s.to - s.from > 10 * MINUTE || s.pace() < 60)) continue;
            if (s != null && steps > 0 && s.from - to <= 3 * MINUTE) {
                to = Math.max(to, s.to); steps += s.steps;
                continue;
            }
            double minutes = (to - from) / (double) MINUTE;
            if (steps > 0 && minutes >= 10 && steps / minutes >= 75) {
                // The start decides the id, so a walk still going on grows instead of appearing twice.
                out.add(new JSONObject().put("id", "auto-" + from / MINUTE).put("kind", steps / minutes >= 140 ? "running" : "walking")
                    .put("started_at", Instant.ofEpochMilli(from).toString()).put("ended_at", Instant.ofEpochMilli(to).toString()).put("steps", steps).put("source", "Steps"));
            }
            if (s != null) { from = s.from; to = s.to; steps = s.steps; }
        }
        return out;
    }
    /** Minutes covered by at least one interval, so two apps that saw the same night count once. */
    static long covered(List<long[]> input) {
        List<long[]> spans = new ArrayList<>(input);
        spans.sort(Comparator.comparingLong(s -> s[0]));
        long sum = 0, end = Long.MIN_VALUE;
        for (long[] s : spans) {
            if (s[1] <= s[0] || s[1] <= end) continue;
            sum += s[1] - Math.max(s[0], end);
            end = s[1];
        }
        return Math.round(sum / (double) MINUTE);
    }

    /* ---- notifications ---- */

    /** What to say right now, or null. Remembers what was said, so nothing repeats. */
    JSONObject nudge(JSONObject config, ZonedDateTime now) throws JSONException {
        JSONObject kinds = config.optJSONObject("kinds");
        JSONObject told = data.optJSONObject("told");
        if (told == null) data.put("told", told = new JSONObject());
        if (kinds == null || !config.optBoolean("notify", true)) return null;
        String today = now.toLocalDate().toString(), time = now.toLocalTime().toString().substring(0, 5);
        String from = config.optString("from", "08:00"), to = config.optString("to", "21:30");
        boolean quiet = from.compareTo(to) < 0 ? time.compareTo(from) < 0 || time.compareTo(to) > 0 : time.compareTo(from) < 0 && time.compareTo(to) > 0;
        JSONObject day = view(now.toLocalDate());
        long steps = day.optLong("steps"), goal = Math.max(500, config.optLong("goal", 8000));
        if (kinds.optBoolean("steps")) {
            if (steps >= goal && !today.equals(told.optString("goal"))) {
                told.put("goal", today);
                return quiet ? null : say("steps", "Step goal reached", String.format(java.util.Locale.ENGLISH, "%,d steps today.", steps));
            }
            if (steps < goal && steps >= goal * 0.6 && now.getHour() >= 18 && !quiet && !today.equals(told.optString("evening"))) {
                told.put("evening", today);
                long left = goal - steps;
                return say("steps", String.format(java.util.Locale.ENGLISH, "%,d steps to go", left), "About " + Math.max(1, Math.round(left / 110.0)) + " minutes of walking.");
            }
        }
        long ms = now.toInstant().toEpochMilli();
        JSONArray hours = day.optJSONArray("hours");
        int hour = now.getHour();
        if (kinds.optBoolean("move") && !quiet && hours != null && hour >= 9 && hour < 20 && steps >= 200 && config.optLong("quiet_until") < ms) {
            // Steps are known by the hour, so sitting is counted in whole hours plus the running one.
            int sat = hours.optLong(hour) < 60 ? now.getMinute() : -1, limit = Math.max(30, config.optInt("move_after", 90));
            for (int i = hour - 1; sat >= 0 && i >= 7 && hours.optLong(i) < 60; i--) sat += 60;
            int count = today.equals(told.optString("moveDay")) ? told.optInt("moveCount") : 0;
            if (sat >= limit && count < 3 && ms - told.optLong("moveAt") >= Math.max(limit * MINUTE, HOUR)) {
                told.put("moveDay", today).put("moveCount", count + 1).put("moveAt", ms);
                return say("move", "Time to stretch your legs", (sat < 120 ? "Over " + sat / 30 * 30 + " minutes" : "Over " + sat / 60 + " hours") + " without a walk. A few minutes is enough.");
            }
        }
        return null;
    }
    private static JSONObject say(String kind, String title, String body) throws JSONException {
        return new JSONObject().put("kind", kind).put("title", title).put("body", body);
    }
}
