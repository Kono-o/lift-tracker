package com.lifttracker.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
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
                manager.cancel(ID);
                call.resolve();
                return;
            }
            NotificationChannel channel = new NotificationChannel(CHANNEL, "Live workout", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Silent session timer and set progress");
            channel.setShowBadge(false);
            channel.setSound(null, null);
            manager.createNotificationChannel(channel);
            Intent intent = new Intent(context, MainActivity.class).setAction(OPEN)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent open = PendingIntent.getActivity(context, ID, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            // System UI ticks the chronometer even when the WebView is asleep.
            long base = SystemClock.elapsedRealtime() - Math.max(0, System.currentTimeMillis() - start);
            Notification notice = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_workout).setColor(0xff497de0)
                .setCategory(Notification.CATEGORY_PROGRESS).setVisibility(Notification.VISIBILITY_PRIVATE)
                .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
                .setShowWhen(false).setWhen(start).setTimeoutAfter(12L * 60 * 60 * 1000)
                .setContentTitle(call.getString("name", "Workout"))
                .setContentText(done + "/" + total + " sets · " + call.getString("move", ""))
                .setStyle(new Notification.DecoratedCustomViewStyle())
                .setCustomContentView(layout(call, false, base, done, total))
                .setCustomBigContentView(layout(call, true, base, done, total)).build();
            manager.notify(ID, notice);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("Live notification unavailable", e);
        }
    }
}
