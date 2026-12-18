package com.lifttracker.app;

import android.app.Activity;
import android.os.Bundle;
import android.widget.ScrollView;
import android.widget.TextView;

/** Opened directly by Android's Health Connect permission screen. */
public class StepsPrivacyActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        ScrollView scroll = new ScrollView(this);
        scroll.setFitsSystemWindows(true);
        TextView text = new TextView(this);
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        text.setPadding(pad, pad * 2, pad, pad);
        text.setTextSize(18);
        text.setText("Lift Tracker · Steps\n\nHealth Connect collects steps independently of Lift Tracker. "
            + "With your permission, the Steps panel reads seven daily totals, including today. "
            + "These totals stay in memory on this phone. Lift Tracker does not upload them, share them, "
            + "or write to Health Connect.\n\nAndroid grants access to the app on this device. "
            + "Anyone using the app on this Android profile can choose to view those totals. "
            + "Remove access in Health Connect → App permissions → Lift Tracker.");
        scroll.addView(text);
        setContentView(scroll);
    }
}
