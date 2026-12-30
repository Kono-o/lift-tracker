package com.lifttracker.app;

import org.json.*;
import org.junit.Test;
import java.time.*;
import java.util.*;
import static org.junit.Assert.*;

public class NightsTest {
    private static final ZoneId ZONE = ZoneId.of("Europe/Berlin");
    private static final LocalDate DAY = LocalDate.parse("2027-01-05");
    private static long at(String time) { return LocalDateTime.parse("2027-01-" + time).atZone(ZONE).toInstant().toEpochMilli(); }
    /** A day with a look every half hour, then whatever the test is about. */
    private static List<long[]> uses(String... pairs) {
        List<long[]> out = new ArrayList<>();
        for (long t = at("04T09:00"); t < at("04T21:00"); t += 30 * 60_000L) out.add(new long[]{t, t + 4 * 60_000L});
        for (int i = 0; i < pairs.length; i += 2) out.add(new long[]{at(pairs[i]), at(pairs[i + 1])});
        return out;
    }
    private static JSONObject guess(List<long[]> uses, String now) throws JSONException { return Nights.guess(uses, DAY, 1200, 780, 5, ZONE, at(now)); }
    private static void night(JSONObject found, int from, int to, int wakings) throws JSONException {
        assertNotNull(found);
        assertEquals(from, found.getInt("from")); assertEquals(to, found.getInt("to")); assertEquals(wakings, found.getInt("wakings"));
    }

    @Test public void findsTheNight() throws JSONException {
        JSONObject found = guess(uses("04T22:00", "04T23:15", "05T06:50", "05T07:10"), "05T08:00");
        night(found, -45, 410, 0);
        assertEquals("guess", found.getString("kind"));
        assertTrue(found.getDouble("sure") >= 0.7);
    }
    @Test public void aLookAtTheClockDoesNotEndIt() throws JSONException {
        JSONObject found = guess(uses("04T22:00", "04T23:00", "05T03:00", "05T03:02", "05T07:00", "05T07:20"), "05T08:00");
        night(found, -60, 420, 1);
        assertEquals(2, found.getInt("awake"));
    }
    @Test public void aLookAfterLyingDownWasStillAwake() throws JSONException {
        night(guess(uses("04T22:00", "04T23:00", "04T23:40", "04T23:42", "05T07:00", "05T07:20"), "05T08:00"), -18, 420, 0);
    }
    /** Many short looks through the morning are a morning, not a night with many wakings. */
    @Test public void aBusyMorningIsNotSleep() throws JSONException {
        List<long[]> uses = uses("04T22:00", "04T23:00");
        for (String t : new String[]{"07:00", "07:20", "07:50", "08:40", "09:50", "11:00", "12:10"}) uses.add(new long[]{at("05T" + t), at("05T" + t) + 3 * 60_000L});
        night(guess(uses, "05T14:00"), -60, 420, 0);
    }
    @Test public void waitsUntilTheNightIsOver() throws JSONException {
        List<long[]> early = uses("04T22:00", "04T23:00", "05T03:00", "05T03:02");
        assertNull(guess(early, "05T03:10"));
        assertNull(guess(early, "05T06:00"));
        assertNull(guess(uses("04T22:00", "04T23:00"), "05T06:00"));
    }
    @Test public void aPhoneLeftSomewhereIsNotAnEndlessNight() throws JSONException {
        assertNull(guess(uses(), "05T20:00"));
    }
    @Test public void rareUseIsLessCertain() throws JSONException {
        List<long[]> few = new ArrayList<>(List.of(new long[]{at("04T12:00"), at("04T12:05")}, new long[]{at("04T22:00"), at("04T22:10")}, new long[]{at("05T07:00"), at("05T07:30")}));
        assertTrue(guess(few, "05T09:00").getDouble("sure") <= 0.5);
    }
    @Test public void shiftWorkersSleepByDay() throws JSONException {
        List<long[]> uses = uses("05T00:30", "05T00:50", "05T03:00", "05T03:20", "05T06:00", "05T07:30", "05T15:00", "05T15:30", "05T17:00", "05T17:20");
        night(Nights.guess(uses, DAY, 0, 1439, 5, ZONE, at("05T18:00")), 450, 900, 0);
    }
    @Test public void readsTheScreenAndTheLock() {
        List<Nights.Event> events = List.of(new Nights.Event(at("04T10:00"), Nights.What.SCREEN_ON), new Nights.Event(at("04T10:00") + 2000, Nights.What.UNLOCKED), new Nights.Event(at("04T10:05"), Nights.What.SCREEN_OFF),
            new Nights.Event(at("04T10:06"), Nights.What.LOCKED),
            // A message lights up the locked screen.
            new Nights.Event(at("04T12:00"), Nights.What.SCREEN_ON), new Nights.Event(at("04T12:01"), Nights.What.SCREEN_OFF), new Nights.Event(at("04T13:00"), Nights.What.SCREEN_ON), new Nights.Event(at("04T13:00") + 1000, Nights.What.UNLOCKED));
        List<long[]> uses = Nights.uses(events, at("04T13:10"));
        assertEquals(2, uses.size());
        assertEquals(at("04T10:05"), uses.get(0)[1]);
        assertEquals(at("04T13:10"), uses.get(1)[1]);
    }
    @Test public void oldPhonesOnlyKnowApps() {
        List<long[]> uses = Nights.uses(List.of(new Nights.Event(at("04T10:00"), Nights.What.APP_OPEN), new Nights.Event(at("04T10:05"), Nights.What.APP_CLOSED), new Nights.Event(at("04T10:05") + 100, Nights.What.APP_OPEN), new Nights.Event(at("04T10:20"), Nights.What.APP_CLOSED)), at("04T11:00"));
        assertEquals(1, uses.size());
        assertEquals(20 * 60_000L, uses.get(0)[1] - uses.get(0)[0]);
    }
    @Test public void aNapIsNotPartOfTheNight() throws JSONException {
        JSONObject found = Nights.measured(List.of(new long[]{at("04T23:30"), at("05T03:00")}, new long[]{at("05T03:10"), at("05T07:00")}, new long[]{at("05T14:00"), at("05T14:40")}), DAY, ZONE);
        night(found, -30, 420, 1);
        assertEquals(10, found.getInt("awake"));
    }
    @Test public void countsScreenTimeAndTheLastHour() throws JSONException {
        List<long[]> uses = uses("04T22:00", "04T23:15", "05T06:50", "05T07:10");
        JSONObject night = guess(uses, "05T08:00"), day = Nights.habits(uses, DAY, night, ZONE, at("05T08:00"));
        assertEquals(20, day.getInt("screen")); assertEquals(1, day.getInt("pickups")); assertEquals(60, day.getInt("late"));
    }
    @Test public void aMeasuredNightBeatsAGuess() throws JSONException {
        StepLedger ledger = new StepLedger(new JSONObject());
        JSONObject guess = new JSONObject().put("from", -60).put("to", 420).put("awake", 0).put("kind", "guess");
        ledger.usage(DAY, new JSONObject().put("night", guess).put("phone", new JSONObject().put("screen", 90)));
        assertEquals(480, ledger.view(DAY).getInt("sleep_minutes"));
        ledger.health(DAY, new JSONObject().put("steps", 10).put("sleep_minutes", 430).put("night", new JSONObject().put("from", -30).put("to", 410).put("kind", "measured")));
        JSONObject seen = ledger.view(DAY);
        assertEquals(430, seen.getInt("sleep_minutes")); assertEquals("measured", seen.getJSONObject("night").getString("kind")); assertEquals(90, seen.getJSONObject("phone").getInt("screen"));
        // Sent days leave the phone after a week, unsent ones wait.
        ledger.sent(ledger.days("", true), new JSONArray());
        ledger.usage(DAY.plusDays(1), new JSONObject().put("phone", new JSONObject().put("screen", 5)));
        ledger.prune(DAY.plusDays(20));
        assertEquals(1, ledger.days("", false).length());
    }

    @Test public void missingTelemetryIsNotANight() throws JSONException {
        assertNull(Nights.guess(List.of(), DAY, 1320, 480, 5, ZONE, at("05T12:00")));
        assertNull(guess(uses("05T06:30", "05T07:00").subList(24, 25), "05T14:00"));
        assertTrue(Nights.powerGap(List.of(new Nights.Event(at("05T02:00"), Nights.What.POWER_ON)), at("04T23:00"), at("05T07:00")));
    }

    @Test public void daylightSavingChangesElapsedTimeButNotWakeTime() throws JSONException {
        for (String date : List.of("2027-03-28", "2027-10-31")) {
            LocalDate day = LocalDate.parse(date);
            long start = day.minusDays(1).atTime(23, 0).atZone(ZONE).toInstant().toEpochMilli();
            long end = day.atTime(7, 0).atZone(ZONE).toInstant().toEpochMilli();
            JSONObject night = Nights.measured(List.of(new long[]{start, end}, new long[]{end, start}), day, ZONE);
            night(night, -60, 420, 0);
            assertEquals(date.contains("-03-") ? 420 : 540, night.getInt("minutes"));
        }
    }
}
