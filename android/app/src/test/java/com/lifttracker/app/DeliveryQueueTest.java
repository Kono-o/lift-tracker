package com.lifttracker.app;

import org.json.JSONObject;
import org.junit.Test;
import java.util.*;
import static org.junit.Assert.*;
import static com.lifttracker.app.DeliveryQueue.Result;

public class DeliveryQueueTest {
    static class Store implements DeliveryQueue.Store {
        JSONObject jobs = new JSONObject();
        public JSONObject read() throws Exception { return new JSONObject(jobs.toString()); }
        public void write(JSONObject value) { jobs = value; }
        void add(String key, int at) throws Exception {
            jobs.put(key, new JSONObject().put("url", "fixture").put("key", "fixture").put("body", key).put("created", at));
        }
    }
    @Test public void failureDoesNotStarveNextJob() throws Exception {
        Store store = new Store();
        store.add("later", 2);
        store.add("first", 1);
        List<String> sent = new ArrayList<>();
        assertTrue(DeliveryQueue.drain(store, job -> {
            String id = job.getString("body");
            sent.add(id);
            return id.equals("first") ? Result.RETRY : Result.REMOVE;
        }));
        assertEquals(Arrays.asList("first", "later"), sent);
        assertEquals(Collections.singletonList("first"), DeliveryQueue.keys(store.jobs));
    }
    @Test public void cancellationAndReplacementDuringDelivery() throws Exception {
        Store store = new Store();
        store.add("first", 1);
        store.add("later", 2);
        assertTrue(DeliveryQueue.drain(store, job -> {
            assertFalse(Thread.holdsLock(DeliveryQueue.class));
            assertEquals("first", job.getString("body"));
            store.jobs.remove("later");
            store.add("first", 3);
            return Result.REMOVE;
        }));
        assertEquals(3, store.jobs.getJSONObject("first").getInt("created"));
        assertFalse(DeliveryQueue.drain(store, job -> Result.REMOVE));
    }
    @Test public void rateLimitsAndInvalidResponses() throws Exception {
        assertEquals(Result.RETRY, DeliveryQueue.result(200, "true\nfalse"));
        assertEquals(Result.RETRY, DeliveryQueue.result(200, "false"));
        assertEquals(Result.REMOVE, DeliveryQueue.result(200, "true\n"));
        assertEquals(Result.REMOVE, DeliveryQueue.result(409, ""));
        assertEquals(Result.RETRY, DeliveryQueue.result(500, ""));
        Store store = new Store();
        store.add("first", 1);
        store.add("later", 2);
        assertTrue(DeliveryQueue.drain(store, job -> {
            assertEquals("first", job.getString("body"));
            return DeliveryQueue.result(429, "");
        }));
        assertEquals(2, store.jobs.length());
    }
}
