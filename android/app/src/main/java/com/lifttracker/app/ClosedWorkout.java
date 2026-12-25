package com.lifttracker.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.UUID;

/** Local-only transitions when Android has destroyed the workout WebView. */
final class ClosedWorkout {
    static final long TTL = 90 * 60_000L;

    static boolean apply(JSONObject state, String token, String command, long now) throws JSONException {
        if (!state.optString("token").equals(token) || state.optLong("expires") <= now ||
                state.has("finish") || state.has("discard")) return false;
        JSONArray buttons = state.getJSONArray("buttons");
        boolean allowed = false;
        for (int i=0; i<buttons.length(); i++)
            allowed |= command.equals(buttons.getJSONObject(i).getString("command"));
        if (!allowed && !command.equals("restEnded")) return false;
        JSONObject timer = state.optJSONObject("timer");
        JSONObject rest = state.optJSONObject("rest");
        JSONArray queue = state.getJSONArray("queue");
        JSONObject next = queue.optJSONObject(0);
        if (rest == null || state.optLong("restUntil") <= now) state.remove("rest");
        switch (command) {
            case "restEnded":
                if (rest == null || state.has("rest")) return false;
                break;
            case "skip":
                state.remove("rest");
                break;
            case "stop":
                state.put("confirmUntil",now+20000);
                break;
            case "keep":
                state.remove("confirmUntil");
                break;
            case "discard":
            case "finish":
                if (state.optLong("confirmUntil") > now) {
                    if (command.equals("discard")) {
                        if (state.getInt("done") != 0 || timer != null) return false;
                        state.put("discard",true);
                    } else {
                        if (timer != null && elapsed(timer,now)>0) log(state,queue,elapsed(timer,now),now);
                        if (state.getInt("done") > 0) state.put("finish",now);
                    }
                }
                state.remove("confirmUntil");
                break;
            case "startTime":
                if (next == null || next.optInt("target") <= 0) return false;
                state.put("timer",new JSONObject().put("exerciseId",next.getString("id"))
                    .put("setIndex",next.getInt("index")).put("targetSeconds",next.getInt("target"))
                    .put("countdownSeconds",0).put("countdownRunning",true).put("timerStartTimestamp",now));
                break;
            case "toggle":
                if (timer == null) return false;
                long seconds = elapsed(timer,now);
                boolean running = !timer.getBoolean("countdownRunning");
                timer.put("countdownSeconds",seconds).put("countdownRunning",running)
                    .put("timerStartTimestamp",running ? now-seconds*1000 : JSONObject.NULL);
                break;
            case "saveTime":
                if (timer == null || elapsed(timer,now)<1) return false;
                log(state,queue,elapsed(timer,now),now);
                break;
            case "log":
                if (next == null || next.isNull("kg") || next.optInt("reps")<=0) return false;
                log(state,queue,0,now);
                break;
            default: return false;
        }
        if (!state.has("rest")) {
            state.remove("restUntil");
            state.remove("coldRest");
        }
        state.put("pending",true).put("token",UUID.randomUUID().toString());
        if (!command.equals("restEnded")) state.put("expires",now+TTL);
        render(state,now);
        return true;
    }

    private static long elapsed(JSONObject timer,long now) throws JSONException {
        return timer.getBoolean("countdownRunning") ? Math.max(0,(now-timer.getLong("timerStartTimestamp"))/1000)
            : timer.getLong("countdownSeconds");
    }

    private static void log(JSONObject state, JSONArray queue,long seconds,long now) throws JSONException {
        JSONObject row = (JSONObject)queue.remove(0);
        row.put("seconds",seconds);
        if (!state.has("logged")) state.put("logged",new JSONArray());
        state.getJSONArray("logged").put(row);
        state.put("done",state.getInt("done")+1);
        state.remove("timer");
        JSONObject next = queue.optJSONObject(0);
        int rest = row.getInt("rest");
        if (rest>0 && next!=null && !(row.optBoolean("linked") &&
                (next.getInt("index")==row.getInt("index") || row.getInt("index")+1==row.getInt("sets")))) {
            state.put("restUntil",now+rest*1000L).put("coldRest",true);
            state.put("rest",new JSONObject().put("exerciseId",row.getString("id")).put("setIndex",row.getInt("index"))
                .put("remainingSeconds",rest).put("targetSeconds",rest).put("startTimestamp",now));
        }
    }

    private static void button(JSONArray buttons,String command,String label) throws JSONException {
        buttons.put(new JSONObject().put("command",command).put("label",label));
    }

    private static void render(JSONObject state,long now) throws JSONException {
        JSONArray buttons = new JSONArray();
        state.put("buttons",buttons);
        JSONObject timer = state.optJSONObject("timer");
        if (state.optLong("confirmUntil")>now) {
            boolean empty = state.getInt("done")==0 && timer==null;
            state.put("move","Stop workout?").put("detail","Saved on this phone · Syncs on reopening");
            button(buttons,"keep","Keep going");
            button(buttons,empty?"discard":"finish",empty?"End empty session":"Finish & save");
            return;
        }
        JSONObject row = state.getJSONArray("queue").optJSONObject(0);
        if (row==null) {
            state.put("move","All sets logged").put("detail","Finish to save on this phone");
        } else {
            boolean timed = row.getInt("target")>0;
            int reps = row.getInt("reps");
            String target = timed ? row.getInt("target")+" s hold" :
                (row.isNull("kg")?"Enter weight in app":row.optString("load",row.getDouble("kg")+" kg")+" × "+reps+" reps");
            String prefix = "Next";
            if (state.has("rest")) {
                prefix = "Rest";
                button(buttons,"skip","Skip rest");
            } else if (timer!=null) {
                boolean running=timer.getBoolean("countdownRunning");
                prefix=running?"Timing":"Paused";
                button(buttons,"saveTime","Log time");
                button(buttons,"toggle",running?"Pause":"Resume");
            } else if (timed) button(buttons,"startTime","Start timer");
            else if (!row.isNull("kg")) button(buttons,"log","Log "+reps+" reps");
            state.put("move",prefix+" · "+row.getString("name"))
                .put("detail","Set "+(row.getInt("index")+1)+"/"+row.getInt("sets")+" · "+target);
        }
        button(buttons,"stop","Stop workout");
    }
}
