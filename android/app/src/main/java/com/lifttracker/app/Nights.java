package com.lifttracker.app;

import org.json.JSONException;
import org.json.JSONObject;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Nights, from what a health app recorded or from the phone lying still. Times are minutes from midnight of
 * the day someone woke up on, so 23:30 the evening before is -30. No Android types, so it can be tested on a computer.
 */
final class Nights {
    private static final long MINUTE = 60_000L;
    /** Shorter is a nap or a film, longer means the phone was somewhere else. */
    private static final long SHORTEST = 180, LONGEST = 14 * 60;

    /** What the system noted down: the screen, the lock and, on old phones, only the apps. */
    enum What { SCREEN_ON, SCREEN_OFF, UNLOCKED, LOCKED, APP_OPEN, APP_CLOSED, POWER_OFF, POWER_ON }
    static final class Event {
        final long at; final What what;
        Event(long at, What what) { this.at = at; this.what = what; }
    }

    static boolean powerGap(List<Event> events, long from, long to) {
        for (Event e : events) if (e.at >= from && e.at <= to && (e.what == What.POWER_OFF || e.what == What.POWER_ON)) return true;
        return false;
    }

    /** Stretches in which someone used the phone. A screen that only lit up for a message does not count. */
    static List<long[]> uses(List<Event> events, long now) {
        boolean locks = events.stream().anyMatch((e) -> e.what == What.UNLOCKED), screens = events.stream().anyMatch((e) -> e.what == What.SCREEN_ON);
        List<long[]> out = new ArrayList<>();
        boolean on = false, locked = false;
        long from = -1;
        for (Event e : events) {
            switch (e.what) {
                case SCREEN_ON: on = true; break;
                case SCREEN_OFF: on = false; break;
                case UNLOCKED: locked = false; if (screens) on = true; break;
                case LOCKED: locked = true; break;
                case POWER_OFF: case POWER_ON: on = false; locked = true; break;
                case APP_OPEN: if (!screens) on = true; break;
                case APP_CLOSED: if (!screens) on = false; break;
            }
            boolean used = on && !(locks && locked);
            if (used && from < 0) from = e.at;
            else if (!used && from >= 0) { add(out, from, e.at); from = -1; }
        }
        if (from >= 0) add(out, from, now);
        return out;
    }
    /** Two looks within two minutes are one. */
    private static void add(List<long[]> out, long from, long to) {
        long[] last = out.isEmpty() ? null : out.get(out.size() - 1);
        if (last != null && from - last[1] <= 2 * MINUTE) last[1] = Math.max(last[1], to);
        else if (to >= from) out.add(new long[]{from, to});
    }

    /**
     * The longest stretch without the phone inside the window, with short looks in between allowed. Null while
     * the night may still be going on, or when nothing in it looks like a night.
     */
    static JSONObject guess(List<long[]> uses, LocalDate day, int from, int until, int ignore, ZoneId zone, long now) throws JSONException {
        long start = at(from > until ? day.minusDays(1) : day, from, zone), end = at(day, until, zone), limit = Math.min(end, now);
        if (limit - start < SHORTEST * MINUTE) return null;
        // Everything inside the window, with the window's own edges around it.
        List<long[]> looks = new ArrayList<>();
        for (long[] use : uses) if (use[1] > start && use[0] < limit) looks.add(new long[]{Math.max(use[0], start), Math.min(use[1], limit)});
        looks.add(0, new long[]{start, start});
        looks.add(new long[]{limit, limit});
        int bestFrom = -1, bestTo = -1;
        long best = 0;
        // Extend a candidate only while that beats starting fresh after the last look.
        long score = 0;
        int first = 0;
        for (int j = 1; j < looks.size(); j++) {
            long[] previous = looks.get(j - 1);
            if (j > 1) score -= 90 * MINUTE;
            if (score <= 0 || previous[1] - previous[0] > ignore * MINUTE) { score = 0; first = j - 1; }
            score += looks.get(j)[0] - previous[1];
            if (score > best) { best = score; bestFrom = first; bestTo = j; }
        }
        // No evidence on either side means missing telemetry, even after the window closes.
        if (bestFrom <= 0 || bestTo == looks.size() - 1) return null;
        long slept = looks.get(bestFrom)[1], woke = looks.get(bestTo)[0], length = (woke - slept) / MINUTE, used = 0, awake = 0;
        for (int k = bestTo; k < looks.size(); k++) used += looks.get(k)[1] - looks.get(k)[0];
        // Looking at the clock at three is not getting up. Wait for real use, or for the window to close.
        if (now < end && used <= ignore * MINUTE) return null;
        if (length < SHORTEST || length > LONGEST) return null;
        int wakings = bestTo - bestFrom - 1;
        for (int k = bestFrom + 1; k < bestTo; k++) awake += looks.get(k)[1] - looks.get(k)[0];
        long daily = uses.stream().filter((use) -> use[0] >= woke - 24 * 60 * MINUTE && use[0] < woke).count();
        double sure = 0.8;
        // Someone who rarely touches the phone leaves long gaps in the day too.
        if (daily < 10) sure -= 0.3; else if (daily < 25) sure -= 0.1;
        if (length < 270 || length > 630) sure -= 0.1;
        return new JSONObject().put("minutes", length - Math.round(awake / (double) MINUTE)).put("from", minuteOf(slept, day, zone)).put("to", minuteOf(woke, day, zone)).put("awake", Math.round(awake / (double) MINUTE)).put("wakings", wakings)
            .put("sure", Math.round(Math.max(0.2, sure) * 100) / 100.0).put("kind", "guess");
    }

    /** The main sleep of a day from recorded stretches. A nap is not part of it. */
    static JSONObject measured(List<long[]> asleep, LocalDate day, ZoneId zone) throws JSONException {
        List<long[]> spans = new ArrayList<>(), best = null, block = new ArrayList<>();
        for (long[] span : asleep) if (span[1] > span[0]) spans.add(span);
        spans.sort(Comparator.comparingLong((s) -> s[0]));
        long end = 0;
        for (long[] s : spans) {
            if (!block.isEmpty() && s[0] - end > 90 * MINUTE) { if (best == null || StepLedger.covered(block) > StepLedger.covered(best)) best = block; block = new ArrayList<>(); }
            end = block.isEmpty() ? s[1] : Math.max(end, s[1]);
            block.add(s);
        }
        if (!block.isEmpty() && (best == null || StepLedger.covered(block) > StepLedger.covered(best))) best = block;
        if (best == null) return null;
        long from = best.get(0)[0], to = from;
        int wakings = 0;
        for (long[] s : best) { if (s[0] - to >= 5 * MINUTE) wakings++; to = Math.max(to, s[1]); }
        long length = Math.round((to - from) / (double) MINUTE);
        if (length < 60 || length > 1200) return null;
        return new JSONObject().put("minutes", StepLedger.covered(best)).put("from", minuteOf(from, day, zone)).put("to", minuteOf(to, day, zone)).put("awake", Math.max(0, length - StepLedger.covered(best))).put("wakings", wakings).put("kind", "measured");
    }

    /** Screen minutes and pickups of a day, and minutes on the phone in the hour before falling asleep. */
    static JSONObject habits(List<long[]> uses, LocalDate day, JSONObject night, ZoneId zone, long now) throws JSONException {
        long from = at(day, 0, zone), to = Math.min(now, at(day.plusDays(1), 0, zone));
        JSONObject out = new JSONObject().put("screen", within(uses, from, to)).put("pickups", uses.stream().filter((use) -> use[0] >= from && use[0] < to).count());
        if (night != null) { long slept = at(day, night.getInt("from"), zone); out.put("late", within(uses, slept - 60 * MINUTE, slept)); }
        return out;
    }
    private static long within(List<long[]> uses, long from, long to) {
        long sum = 0;
        for (long[] use : uses) sum += Math.max(0, Math.min(use[1], to) - Math.max(use[0], from));
        return Math.round(sum / (double) MINUTE);
    }
    /** What the clock on the wall shows, also on the two days a year it is changed. */
    private static int minuteOf(long at, LocalDate day, ZoneId zone) { return (int) ChronoUnit.MINUTES.between(day.atStartOfDay(), Instant.ofEpochMilli(at).atZone(zone).toLocalDateTime()); }
    private static long at(LocalDate day, int minute, ZoneId zone) { return day.atStartOfDay().plusMinutes(minute).atZone(zone).toInstant().toEpochMilli(); }
}
