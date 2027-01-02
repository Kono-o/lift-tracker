package com.lifttracker.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The short, sharp ticks the phone maker tuned for its own motor. They follow the touch feedback setting of the phone. */
@CapacitorPlugin(name = "Feel")
public class FeelPlugin extends Plugin {
    @PluginMethod public void tick(PluginCall call) {
        try {
            Vibrator motor = Build.VERSION.SDK_INT >= 31
                ? ((VibratorManager) getContext().getSystemService(Context.VIBRATOR_MANAGER_SERVICE)).getDefaultVibrator()
                : (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
            if (motor != null && motor.hasVibrator()) {
                VibrationEffect effect = effect(call.getString("kind", "tick"));
                if (Build.VERSION.SDK_INT >= 33) motor.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH));
                else motor.vibrate(effect, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).build());
            }
        } catch (RuntimeException ignored) { /* A missing tick never breaks a tap. */ }
        call.resolve();
    }

    private static VibrationEffect effect(String kind) {
        if (Build.VERSION.SDK_INT >= 29) {
            switch (kind) {
                case "click": return VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK);
                case "heavy": return VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK);
                case "double": return VibrationEffect.createPredefined(VibrationEffect.EFFECT_DOUBLE_CLICK);
                default: return VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK);
            }
        }
        return VibrationEffect.createOneShot("heavy".equals(kind) ? 18 : "click".equals(kind) ? 12 : 8, VibrationEffect.DEFAULT_AMPLITUDE);
    }
}
