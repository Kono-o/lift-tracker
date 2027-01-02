package com.lifttracker.app;

import android.app.AlarmManager;
import android.content.SharedPreferences;
import org.json.JSONObject;
import org.json.JSONArray;
import org.json.JSONException;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.BroadcastReceiver;
import android.net.Uri;
import android.os.Build;
import java.lang.ref.WeakReference;
import android.content.Intent;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WorkoutNotice")
public class WorkoutNoticePlugin extends Plugin {
    private static final int ID = 4101;
    private static final String CHANNEL = "lift-live";
    private static final String OPEN = "com.lifttracker.app.OPEN_SESSION";

    private static volatile WeakReference<WorkoutNoticePlugin> live = new WeakReference<>(null);
    private volatile String token = "";

    /** The screen stays on during a workout. Android drops the flag with the window. */
    @PluginMethod public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @Override protected void handleOnDestroy() {
        token = "";
        if (live.get() == this) live.clear();
    }

    private static PendingIntent openWorkout(Context context) {
        Intent intent = new Intent(context, MainActivity.class).setAction(OPEN)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, ID, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // An immutable, unique intent identifies exactly one rendered notification.
    private static PendingIntent intentFor(Context context, String token, String command) {
        Intent intent = new Intent(context, Controls.class)
            .setData(new Uri.Builder().scheme("lift").authority("session")
                .appendPath(token).appendPath(command).build());
        return PendingIntent.getBroadcast(context, ID, intent, PendingIntent.FLAG_IMMUTABLE);
    }

    private static Notification.Action control(Context context,String token,String command,String label) {
        PendingIntent action = intentFor(context,token,command);
        Notification.Action.Builder builder = new Notification.Action.Builder(
            (android.graphics.drawable.Icon) null, label, action);
        if (Build.VERSION.SDK_INT >= 31) builder.setAuthenticationRequired(true);
        return builder.build();
    }

    private static final Object LOCK = new Object();
    private static SharedPreferences storage(Context context) {
        return context.getSharedPreferences("workout-controls",Context.MODE_PRIVATE);
    }

    private static void cancelRest(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        Intent intent = new Intent().setClassName(context,"com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher");
        int flags = PendingIntent.FLAG_NO_CREATE | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        PendingIntent previous = PendingIntent.getBroadcast(context,4100,intent,flags);
        if (previous!=null) alarms.cancel(previous);
        context.getSystemService(NotificationManager.class).cancel(4100);
    }

    private static void cancelRefresh(Context context,JSONObject state) {
        String oldToken=state.optString("token");
        if (oldToken.isEmpty() || state.optLong("restUntil")<=0) return;
        context.getSystemService(AlarmManager.class).cancel(intentFor(context,oldToken,"restEnded"));
    }

    private static void restAlarm(Context context,JSONObject state) {
        long until=state.optLong("restUntil");
        if (until<=0 || until>=state.optLong("expires")) return;
        PendingIntent pi=intentFor(context,state.optString("token"),"restEnded");
        AlarmManager alarms=context.getSystemService(AlarmManager.class);
        try {
            if (Build.VERSION.SDK_INT<31 || alarms.canScheduleExactAlarms()) {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,until,pi);
                return;
            }
        } catch (SecurityException ignored) {
            // Access can be revoked after the permission check.
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,until,pi);
    }

    public static class Controls extends BroadcastReceiver {
        @Override public void onReceive(Context context, Intent intent) {
            Uri uri = intent.getData();
            if (uri == null || uri.getPathSegments().size()!=2) return;
            synchronized (LOCK) {
                try {
                    SharedPreferences prefs=storage(context);
                    String command=uri.getLastPathSegment();
                    String token=uri.getPathSegments().get(0);
                    JSONObject state=new JSONObject(prefs.getString("state","{}"));
                    long start=state.optLong("start");
                    if ("dismiss".equals(command)) {
                        if (Long.toString(start).equals(token)) {
                            cancelRefresh(context,state);
                            prefs.edit().putLong("hidden",start).commit();
                            context.getSystemService(NotificationManager.class).cancel(ID);
                        }
                        return;
                    }
                    if (!token.equals(state.optString("token")) || prefs.getLong("hidden",0)==start) return;
                    WorkoutNoticePlugin plugin = live.get();
                    if (plugin!=null && token.equals(plugin.token) && !"restEnded".equals(command)) {
                        JSObject event = new JSObject();
                        event.put("sentAt",System.currentTimeMillis());
                        event.put("token",token);
                        event.put("command",command);
                        plugin.notifyListeners("control",event);
                        return;
                    }
                    long now = System.currentTimeMillis();
                    if (state.optLong("expires")<=now) return;
                    boolean restAlert = "restEnded".equals(command) && state.optBoolean("coldRest")
                        && state.optBoolean("restAlerts");
                    boolean hadRest = state.optLong("restUntil") > 0;
                    if (!ClosedWorkout.apply(state,token,command,now)) return;
                    // A manifest receiver may be the only live component. Commit before returning.
                    if (!prefs.edit().putString("state",state.toString()).commit()) return;
                    if (hadRest) context.getSystemService(AlarmManager.class).cancel(intentFor(context,token,"restEnded"));
                    boolean ended = state.has("finish") || state.has("discard");
                    if (ended || "skip".equals(command)) cancelRest(context);
                    if (restAlert) postRestComplete(context);
                    if (ended) context.getSystemService(NotificationManager.class).cancel(ID);
                    else {
                        post(context,state);
                        restAlarm(context,state);
                    }
                } catch (JSONException | RuntimeException ignored) {
                    // A corrupt or obsolete action must never modify the app's workout draft.
                }
            }
        }
    }

    @Override protected void handleOnNewIntent(Intent intent) {
        if (OPEN.equals(intent.getAction())) notifyListeners("openSession", new JSObject());
    }

    private static RemoteViews layout(Context context, JSONObject call, boolean expanded, long base, int done, int total) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.workout_notice);
        view.setChronometer(R.id.elapsed, base, null, true);
        view.setTextViewText(R.id.session_name, call.optString("name", "Workout"));
        view.setTextViewText(R.id.set_count, done + "/" + total + " sets");
        view.setProgressBar(R.id.set_progress, total, done, false);
        view.setViewVisibility(R.id.next_move, expanded ? View.VISIBLE : View.GONE);
        view.setViewVisibility(R.id.targets, expanded ? View.VISIBLE : View.GONE);
        view.setTextViewText(R.id.next_move, call.optString("move", ""));
        view.setTextViewText(R.id.targets, call.optString("detail", ""));
        return view;
    }

    @PluginMethod public void update(PluginCall call) {
        synchronized (LOCK) {
            try {
                Context context=getContext();
                SharedPreferences prefs=storage(context);
                NotificationManager manager=context.getSystemService(NotificationManager.class);
                JSONObject value=call.getData();
                long start=value.optLong("start");
                JSONObject old=new JSONObject(prefs.getString("state","{}"));
                boolean same=start>0 && start==old.optLong("start")
                    && old.optString("owner").equals(value.optString("owner"))
                    && old.optString("template").equals(value.optString("template"));
                if (same && old.optBoolean("pending") && !old.optString("token").equals(value.optString("ack"))) {
                    call.resolve(new JSObject(old.toString()));
                    return;
                }
                token="";
                cancelRefresh(context,old);
                if (value.optBoolean("finishing") && old.has("finish")) {
                    manager.cancel(ID);
                    call.resolve();
                    return;
                }
                if (prefs.getLong("hidden",0)!=start) prefs.edit().remove("hidden").apply();
                if (start<=0 || value.optInt("total")<=0 || !manager.areNotificationsEnabled()
                    || prefs.getLong("hidden",0)==start || (same && old.optLong("expires")<=System.currentTimeMillis())) {
                    manager.cancel(ID);
                    SharedPreferences.Editor editor=prefs.edit().remove("state");
                    if (same && start>0) editor.putLong("hidden",start);
                    editor.apply();
                    call.resolve();
                    return;
                }
                live=new WeakReference<>(this);
                token=value.optString("token");
                value.put("expires",System.currentTimeMillis()+ClosedWorkout.TTL);
                if (!prefs.edit().putString("state",value.toString()).commit()) {
                    throw new IllegalStateException("Workout controls could not be saved");
                }
                post(context,value);
                restAlarm(context,value);
                call.resolve();
            } catch (JSONException | RuntimeException e) {
                call.reject("Live notification unavailable", e);
            }
        }
    }

    private static void postRestComplete(Context context) {
        NotificationManager manager=context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("lift-rest","Rest timer",NotificationManager.IMPORTANCE_HIGH));
        manager.notify(4100,new Notification.Builder(context,"lift-rest")
            .setSmallIcon(R.drawable.ic_workout).setContentTitle("Rest complete")
            .setContentText("Time for your next set.").setVisibility(Notification.VISIBILITY_PRIVATE)
            .setAutoCancel(true).setContentIntent(openWorkout(context)).build());
    }

    private static void post(Context context,JSONObject call) {
            NotificationManager manager=context.getSystemService(NotificationManager.class);
            long start=call.optLong("start");
            int total=call.optInt("total"),done=call.optInt("done");
            String token=call.optString("token");
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Live workout", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Silent session timer and set progress");
        channel.setShowBadge(false);
        channel.setSound(null, null);
        manager.createNotificationChannel(channel);
        PendingIntent open = openWorkout(context);
        // System UI ticks the chronometer even when the WebView is asleep.
        long base = SystemClock.elapsedRealtime() - Math.max(0, System.currentTimeMillis() - start);
        Notification.Builder notice = new Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_workout).setColor(0xff497de0)
            .setCategory(Notification.CATEGORY_PROGRESS).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setContentIntent(open).setOngoing(false).setDeleteIntent(intentFor(context,Long.toString(start),"dismiss")).setOnlyAlertOnce(true)
            .setShowWhen(false).setWhen(start).setTimeoutAfter(Math.max(1,call.optLong("expires")-System.currentTimeMillis()))
            .setContentTitle(call.optString("name", "Workout"))
            .setContentText(done + "/" + total + " sets · " + call.optString("move", ""))
            .setStyle(new Notification.DecoratedCustomViewStyle())
            .setCustomContentView(layout(context,call, false, base, done, total))
            .setCustomBigContentView(layout(context,call, true, base, done, total));
        JSONArray buttons = call.optJSONArray("buttons");
        if (buttons != null) {
            for (int i = 0; i < Math.min(3, buttons.length()); i++) {
                org.json.JSONObject button = buttons.optJSONObject(i);
                if (button != null) notice.addAction(control(context,token,button.optString("command"), button.optString("label")));
            }
        }
        manager.notify(ID, notice.build());
    }
}
