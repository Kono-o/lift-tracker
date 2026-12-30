package com.lifttracker.app;

import android.app.Activity;
import android.os.Bundle;
import android.widget.ScrollView;
import android.widget.TextView;

/** Opened directly by Android's Health Connect permission screen. Must say everything the app does with the data. */
public class StepsPrivacyActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        ScrollView scroll = new ScrollView(this);
        scroll.setFitsSystemWindows(true);
        TextView text = new TextView(this);
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        text.setPadding(pad, pad * 2, pad, pad);
        text.setTextSize(18);
        text.setText("Lift Tracker · Activity\n\nWith your permission, Lift Tracker reads steps, distance, floors, sleep, "
            + "resting pulse, heart rate variability and workouts from Health Connect, and the step counter of this phone. "
            + "It looks about every half hour, also when the app is closed, "
            + "and uses them for your goals, readiness, sleep and reminders.\n\n"
            + "If you allow usage access, it also reads when the screen was on and unlocked, to work out when you slept. "
            + "It does not look at which apps you use.\n\n"
            + "When you are signed in, daily totals, nights, walks and workouts are sent to your Lift Tracker account, where only you can see them. "
            + "This phone keeps about a week, and up to 60 days of what could not be sent yet. They are never sold, shared or used for advertising.\n\n"
            + "If you allow it, finished workouts are written to Health Connect so your other health apps can show them.\n\n"
            + "Each kind of data is a separate choice. Remove access in Health Connect → App permissions → Lift Tracker, and usage access in Android Settings → Apps → Special app access. "
            + "Anyone using the app on this Android profile can see what it reads.");
        scroll.addView(text);
        setContentView(scroll);
    }
}
