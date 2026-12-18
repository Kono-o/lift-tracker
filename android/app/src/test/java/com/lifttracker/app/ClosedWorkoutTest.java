package com.lifttracker.app;

import org.json.*;
import org.junit.Test;
import static org.junit.Assert.*;

public class ClosedWorkoutTest {
    private JSONObject session() throws JSONException {
        return new JSONObject("""
            {"token":"first","expires":5400000,"rest":null,"done":0,
            "buttons":[{"command":"log"},{"command":"stop"}],
            "queue":[{"id":"a","name":"Press","index":0,"sets":1,"kg":20,"reps":8,"target":0,"rest":90},
                     {"id":"b","name":"Plank","index":0,"sets":1,"reps":0,"target":30,"rest":0}]}
            """);
    }

    private JSONObject tap(JSONObject before,String command,long when) throws JSONException {
        JSONObject state = new JSONObject(before.toString());
        assertTrue(ClosedWorkout.apply(state,before.getString("token"),command,when));
        return state;
    }

    @Test public void coldStartAndFinish() throws JSONException {
        JSONObject state=tap(session(),"log",1000);
        assertFalse(ClosedWorkout.apply(state,"first","log",1001));
        assertEquals(91000,state.getLong("restUntil"));
        state=tap(state,"skip",2000);
        state=tap(state,"startTime",3000);
        state=tap(state,"toggle",13000);
        state=tap(state,"toggle",33000);
        state=tap(state,"saveTime",53000);
        assertEquals(30,state.getJSONArray("logged").getJSONObject(1).getInt("seconds"));
        assertEquals(2,state.getInt("done"));
        state=tap(tap(state,"stop",54000),"finish",55000);
        assertEquals(55000,state.getLong("finish"));
        assertFalse(ClosedWorkout.apply(state,state.getString("token"),"finish",56000));
    }

    @Test public void expiryAndCancellation() throws JSONException {
        assertFalse(ClosedWorkout.apply(session(),"first","log",5400001));
        JSONObject empty=tap(session(),"stop",1000);
        assertFalse(tap(empty,"discard",22000).has("discard"));
        assertTrue(tap(empty,"discard",2000).has("discard"));
        JSONObject rest=tap(session(),"log",1000);
        assertFalse(ClosedWorkout.apply(rest,rest.getString("token"),"restEnded",4000));
        assertFalse(tap(rest,"restEnded",91000).has("rest"));
    }
}
