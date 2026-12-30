package com.lifttracker.app;

import org.json.*;
import org.junit.Test;
import java.time.*;
import java.util.*;
import static org.junit.Assert.*;

public class StepLedgerTest {
    private static final ZoneId ZONE = ZoneId.of("Europe/Berlin");
    private static long at(String time) { return LocalDateTime.parse(time).atZone(ZONE).toInstant().toEpochMilli(); }
    private static StepLedger fresh() throws JSONException { return new StepLedger(new JSONObject()); }
    private static long steps(StepLedger ledger, String day) throws JSONException { return ledger.view(LocalDate.parse(day)).optLong("steps"); }
    private static void look(StepLedger ledger, long total, String time) throws JSONException { ledger.sample(total, at(time), 1, at("2027-01-01T00:00"), ZONE); }

    @Test public void countsBetweenLooksAndNeverBeforeTheFirst() throws JSONException {
        StepLedger ledger = fresh();
        look(ledger, 50_000, "2027-01-04T09:00");
        assertEquals(0, steps(ledger, "2027-01-04"));
        look(ledger, 52_000, "2027-01-04T09:30");
        look(ledger, 52_000, "2027-01-04T10:00");
        look(ledger, 52_400, "2027-01-04T10:30");
        JSONObject day = ledger.view(LocalDate.parse("2027-01-04"));
        assertEquals(2400, day.getLong("steps"));
        assertEquals(2000, day.getJSONArray("hours").getLong(9));
        assertEquals(18, day.getLong("active_minutes"));
    }
    @Test public void aNightWithoutLooksGoesMostlyToTheDay() throws JSONException {
        StepLedger ledger = fresh();
        look(ledger, 0, "2027-01-04T18:00");
        look(ledger, 6000, "2027-01-05T12:00");
        long before = steps(ledger, "2027-01-04"), after = steps(ledger, "2027-01-05");
        assertEquals(6000, before + after);
        JSONArray hours = ledger.view(LocalDate.parse("2027-01-05")).getJSONArray("hours");
        assertTrue(hours.getLong(3) < 50 && hours.getLong(9) > 300);
    }
    @Test public void survivesARestart() throws JSONException {
        StepLedger ledger = fresh();
        look(ledger, 9000, "2027-01-04T09:00");
        ledger.sample(300, at("2027-01-04T10:00"), 2, at("2027-01-04T09:40"), ZONE);
        assertEquals(300, steps(ledger, "2027-01-04"));
        assertEquals(300, ledger.view(LocalDate.parse("2027-01-04")).getJSONArray("hours").getLong(9));
    }
    @Test public void ignoresImpossibleJumps() throws JSONException {
        StepLedger ledger = fresh();
        look(ledger, 0, "2027-01-04T09:00");
        look(ledger, 90_000, "2027-01-04T09:30");
        look(ledger, 90_100, "2027-01-04T10:00");
        assertEquals(100, steps(ledger, "2027-01-04"));
    }
    @Test public void sourcesAreComparedNotAdded() throws JSONException {
        StepLedger ledger = fresh();
        look(ledger, 0, "2027-01-04T09:00");
        look(ledger, 1500, "2027-01-04T09:30");
        LocalDate day = LocalDate.parse("2027-01-04");
        assertTrue(ledger.health(day, new JSONObject().put("steps", 1400).put("sleep_minutes", 430)));
        assertEquals(1500, steps(ledger, "2027-01-04"));
        assertEquals(430, ledger.view(day).getLong("sleep_minutes"));
        assertFalse(ledger.health(day, new JSONObject().put("steps", 1400).put("sleep_minutes", 430)));
        ledger.health(day, new JSONObject().put("steps", 5000));
        assertEquals(5000, steps(ledger, "2027-01-04"));
    }
    @Test public void sendsOnlyWhatChanged() throws JSONException {
        StepLedger ledger = fresh();
        look(ledger, 0, "2027-01-04T09:00");
        look(ledger, 500, "2027-01-04T09:30");
        JSONArray days = ledger.days("", true);
        assertEquals(1, days.length());
        look(ledger, 800, "2027-01-04T10:00");
        ledger.sent(days, new JSONArray());
        assertEquals("changed on the way", 1, ledger.days("", true).length());
        ledger.sent(ledger.days("", true), new JSONArray());
        assertEquals(0, ledger.days("", true).length());
        ledger.allChanged();
        assertEquals(1, ledger.days("", true).length());
        ledger.prune(LocalDate.parse("2027-04-01"));
        assertEquals(0, ledger.days("", false).length());
    }
    private static List<StepLedger.Span> minutes(String start, int count, int pace) {
        List<StepLedger.Span> out = new ArrayList<>();
        for (int i = 0; i < count; i++) out.add(new StepLedger.Span(at(start) + i * 60_000L, at(start) + (i + 1) * 60_000L, pace));
        return out;
    }
    @Test public void findsWalksAndRuns() throws JSONException {
        List<StepLedger.Span> spans = minutes("2027-01-04T09:00", 12, 105);
        spans.addAll(minutes("2027-01-04T09:14", 10, 110));
        spans.addAll(minutes("2027-01-04T12:00", 5, 110));
        spans.addAll(minutes("2027-01-04T18:00", 25, 165));
        List<JSONObject> found = StepLedger.walks(spans);
        assertEquals(2, found.size());
        assertEquals("walking", found.get(0).getString("kind"));
        assertEquals(2360, found.get(0).getLong("steps"));
        assertEquals("running", found.get(1).getString("kind"));
        assertArrayEquals(new long[]{52, 25}, StepLedger.effort(spans));
        // The walk goes on: same id, later end.
        assertEquals(found.get(0).getString("id"), StepLedger.walks(minutes("2027-01-04T09:00", 40, 105)).get(0).getString("id"));
    }
    @Test public void oneNightSeenTwiceIsOneNight() {
        assertEquals(480, StepLedger.covered(List.of(new long[]{at("2027-01-03T23:00"), at("2027-01-04T07:00")}, new long[]{at("2027-01-03T23:30"), at("2027-01-04T06:30")})));
    }
    private static JSONObject config() throws JSONException { return new JSONObject().put("goal", 1000).put("from", "08:00").put("to", "21:30").put("kinds", new JSONObject().put("steps", true).put("move", true)); }
    private static ZonedDateTime when(String time) { return LocalDateTime.parse(time).atZone(ZONE); }
    @Test public void tellsTheGoalOnce() throws JSONException {
        StepLedger ledger = fresh();
        look(ledger, 0, "2027-01-04T17:00"); look(ledger, 700, "2027-01-04T18:10");
        assertEquals("300 steps to go", ledger.nudge(config(), when("2027-01-04T18:10")).getString("title"));
        assertNull(ledger.nudge(config(), when("2027-01-04T18:40")));
        look(ledger, 1200, "2027-01-04T19:00");
        assertEquals("Step goal reached", ledger.nudge(config(), when("2027-01-04T19:00")).getString("title"));
        assertNull(ledger.nudge(config(), when("2027-01-04T19:30")));
        assertNull(ledger.nudge(config().put("notify", false), when("2027-01-05T19:30")));
    }
    @Test public void staysQuietAtNightAndDuringWorkouts() throws JSONException {
        StepLedger ledger = fresh();
        look(ledger, 0, "2027-01-04T08:00"); look(ledger, 600, "2027-01-04T08:30"); look(ledger, 600, "2027-01-04T12:30");
        assertNull(ledger.nudge(config().put("quiet_until", at("2027-01-04T14:00")), when("2027-01-04T12:30")));
        assertEquals("move", ledger.nudge(config(), when("2027-01-04T12:30")).getString("kind"));
        assertNull(ledger.nudge(config(), when("2027-01-04T13:30")));
        look(ledger, 2000, "2027-01-04T22:30");
        assertNull(ledger.nudge(config(), when("2027-01-04T22:30")));
    }

    @Test public void staleAndBrokenSamplesDoNotRewriteTheBaseline() throws JSONException {
        StepLedger ledger = fresh();
        look(ledger, 6000, "2027-01-04T09:00");
        look(ledger, -1, "2027-01-04T09:01");
        look(ledger, 100, "2027-01-04T08:59");
        look(ledger, 90000, "2027-01-04T09:02");
        look(ledger, 6200, "2027-01-04T09:03");
        look(ledger, 10, "2027-01-04T09:04");
        look(ledger, 6300, "2027-01-04T09:05");
        assertEquals(300, steps(ledger, "2027-01-04"));
        look(ledger, 20, "2027-01-04T09:06");
        look(ledger, 80, "2027-01-04T09:07");
        assertEquals(360, steps(ledger, "2027-01-04"));
    }

    @Test public void duplicatePaceRecordsDoNotTurnAWalkIntoARun() throws JSONException {
        List<StepLedger.Span> spans = minutes("2027-01-04T09:00", 12, 110);
        spans.addAll(new ArrayList<>(spans));
        long start = at("2027-01-04T09:00");
        spans.add(new StepLedger.Span(start, start + 60000, 700));
        spans.add(new StepLedger.Span(start + 11 * 60000, start + 13 * 60000, 220));
        Collections.reverse(spans);
        assertArrayEquals(new long[]{13, 0}, StepLedger.effort(spans));
        JSONObject walk = StepLedger.walks(spans).get(0);
        assertEquals("walking", walk.getString("kind"));
        assertEquals(1430, walk.getLong("steps"));
    }

    @Test public void anOfflineBacklogDrainsInBoundedBatches() throws JSONException {
        StepLedger ledger = fresh();
        for (int i = 0; i < 503; i++) ledger.session(new JSONObject().put("id", "hc-" + i).put("started_at", "2027-01-04T08:00:00Z"));
        JSONArray first = ledger.sessions("", true, 500);
        assertEquals(500, first.length());
        ledger.sent(new JSONArray(), first);
        assertEquals(3, ledger.sessions("", true, 500).length());
    }
}
