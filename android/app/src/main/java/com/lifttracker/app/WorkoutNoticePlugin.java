package com.lifttracker.app;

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
    private Notification.Action control(String command, String label) {
        Intent intent = new Intent(getContext(), Controls.class)
            .setData(new Uri.Builder().scheme("lift").authority("session")
                .appendPath(token).appendPath(command).build());
        PendingIntent action = PendingIntent.getBroadcast(getContext(), ID, intent, PendingIntent.FLAG_IMMUTABLE);
        Notification.Action.Builder builder = new Notification.Action.Builder(
            (android.graphics.drawable.Icon) null, label, action);
        if (Build.VERSION.SDK_INT >= 31) builder.setAuthenticationRequired(true);
        return builder.build();
    }

    public static class Controls extends BroadcastReceiver {
        @Override public void onReceive(Context context, Intent intent) {
            Uri uri = intent.getData();
            if (uri == null || uri.getPathSegments().size() != 2) return;
            WorkoutNoticePlugin plugin = live.get();
            if (plugin == null) {
                // Process evicted. Never replay an old set against a newly restored session.
                NotificationManager manager = context.getSystemService(NotificationManager.class);
                for (android.service.notification.StatusBarNotification item : manager.getActiveNotifications()) {
                    if (item.getId() != ID || item.getTag() != null) continue;
                    manager.notify(ID, new Notification.Builder(context, CHANNEL)
                        .setSmallIcon(R.drawable.ic_workout).setContentTitle("Reopen your workout")
                        .setContentText("Tap to restore controls. Your action wasn’t applied.")
                        .setContentIntent(openWorkout(context)).setAutoCancel(true)
                        .setOnlyAlertOnce(true).setTimeoutAfter(3600000L).build());
                }
                return;
            }
            String token = uri.getPathSegments().get(0);
            if (!token.equals(plugin.token)) return;
            JSObject event = new JSObject();
            event.put("sentAt", System.currentTimeMillis());
            event.put("token", token);
            event.put("command", uri.getLastPathSegment());
            plugin.notifyListeners("control", event);
        }
    }

    @Override protected void handleOnNewIntent(Intent intent) {
        if (OPEN.equals(intent.getAction())) notifyListeners("openSession", new JSObject());
    }

    private RemoteViews layout(PluginCall call, boolean expanded, long base, int done, int total) {
        RemoteViews view = new RemoteViews(getContext().getPackageName(), R.layout.workout_notice);
        view.setChronometer(R.id.elapsed, base, null, true);
        view.setTextViewText(R.id.session_name, call.getString("name", "Workout"));
        view.setTextViewText(R.id.set_count, done + "/" + total + " sets");
        view.setProgressBar(R.id.set_progress, total, done, false);
        view.setViewVisibility(R.id.next_move, expanded ? View.VISIBLE : View.GONE);
        view.setViewVisibility(R.id.targets, expanded ? View.VISIBLE : View.GONE);
        view.setTextViewText(R.id.next_move, call.getString("move", ""));
        view.setTextViewText(R.id.targets, call.getString("detail", ""));
        return view;
    }

    @PluginMethod public void update(PluginCall call) {
        Context context = getContext();
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        long start = call.getData().optLong("start", 0);
        int total = call.getInt("total", 0);
        int done = Math.min(total, Math.max(0, call.getInt("done", 0)));
        try {
            if (start <= 0 || total <= 0 || !manager.areNotificationsEnabled()) {
                token = "";
                manager.cancel(ID);
                call.resolve();
                return;
            }
            NotificationChannel channel = new NotificationChannel(CHANNEL, "Live workout", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Silent session timer and set progress");
            channel.setShowBadge(false);
            channel.setSound(null, null);
            manager.createNotificationChannel(channel);
            live = new WeakReference<>(this);
            token = call.getString("token", "");
            PendingIntent open = openWorkout(context);
            // System UI ticks the chronometer even when the WebView is asleep.
            long base = SystemClock.elapsedRealtime() - Math.max(0, System.currentTimeMillis() - start);
            Notification.Builder notice = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_workout).setColor(0xff497de0)
                .setCategory(Notification.CATEGORY_PROGRESS).setVisibility(Notification.VISIBILITY_PRIVATE)
                .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
                .setShowWhen(false).setWhen(start).setTimeoutAfter(12L * 60 * 60 * 1000)
                .setContentTitle(call.getString("name", "Workout"))
                .setContentText(done + "/" + total + " sets · " + call.getString("move", ""))
                .setStyle(new Notification.DecoratedCustomViewStyle())
                .setCustomContentView(layout(call, false, base, done, total))
                .setCustomBigContentView(layout(call, true, base, done, total));
            com.getcapacitor.JSArray buttons = call.getArray("buttons");
            if (buttons != null) {
                for (int i = 0; i < Math.min(3, buttons.length()); i++) {
                    org.json.JSONObject button = buttons.optJSONObject(i);
                    if (button != null) notice.addAction(control(button.optString("command"), button.optString("label")));
                }
            }
            manager.notify(ID, notice.build());
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("Live notification unavailable", e);
        }
    }
}
