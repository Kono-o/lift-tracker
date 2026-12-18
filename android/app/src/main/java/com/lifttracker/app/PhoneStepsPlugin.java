package com.lifttracker.app;

import android.content.Intent;
import android.health.connect.*;
import android.health.connect.datatypes.StepsRecord;
import android.os.Build;
import android.os.OutcomeReceiver;
import android.os.ext.SdkExtensions;
import androidx.annotation.RequiresApi;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.time.LocalDate;
import java.time.Period;
import java.util.List;

@CapacitorPlugin(name = "PhoneSteps", permissions = {
    @Permission(alias = "steps", strings = {"android.permission.health.READ_STEPS"})
})
public class PhoneStepsPlugin extends Plugin {
    @PluginMethod public void week(PluginCall call) {
        if (Build.VERSION.SDK_INT < 34 || !Health.available(getContext())) {
            call.resolve(new JSObject().put("status", "unsupported"));
        } else if (getPermissionState("steps") == PermissionState.GRANTED) {
            Health.read(getContext(), call);
        } else if (Boolean.TRUE.equals(call.getBoolean("ask"))) {
            requestPermissionForAlias("steps", call, "permissionResult");
        } else {
            call.resolve(new JSObject().put("status", "denied"));
        }
    }

    @PermissionCallback private void permissionResult(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 34 && getPermissionState("steps") == PermissionState.GRANTED) {
            Health.read(getContext(), call);
        } else {
            call.resolve(new JSObject().put("status", "denied"));
        }
    }

    @PluginMethod public void settings(PluginCall call) {
        try {
            Intent intent = new Intent(HealthConnectManager.ACTION_MANAGE_HEALTH_PERMISSIONS)
                .putExtra(Intent.EXTRA_PACKAGE_NAME, getContext().getPackageName());
            getActivity().startActivity(intent);
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("Open Health Connect in Android Settings.");
        }
    }

    // Keep framework health types out of the plugin signatures on older Android.
    @RequiresApi(34)
    private static class Health {
        static boolean available(android.content.Context context) {
            return context.getSystemService(HealthConnectManager.class) != null;
        }

        static void read(android.content.Context context, PluginCall call) {
            LocalDate today = LocalDate.now();
            LocalTimeRangeFilter range = new LocalTimeRangeFilter.Builder()
                .setStartTime(today.minusDays(6).atStartOfDay())
                .setEndTime(today.plusDays(1).atStartOfDay()).build();
            // Use Health Connect's source priority and deduplication across phone and wearables.
            AggregateRecordsRequest<Long> request = new AggregateRecordsRequest.Builder<Long>(range)
                .addAggregationType(StepsRecord.STEPS_COUNT_TOTAL).build();
            try {
                context.getSystemService(HealthConnectManager.class).aggregateGroupByPeriod(
                    request, Period.ofDays(1), context.getMainExecutor(), new OutcomeReceiver<>() {
                        @Override public void onResult(List<AggregateRecordsGroupedByPeriodResponse<Long>> days) {
                            JSObject totals = new JSObject();
                            for (var day : days) {
                                Long steps = day.get(StepsRecord.STEPS_COUNT_TOTAL);
                                if (steps != null) totals.put(day.getStartTime().toLocalDate().toString(), steps);
                            }
                            JSObject result = new JSObject();
                            result.put("status", "ready");
                            result.put("today", today.toString());
                            result.put("builtIn", SdkExtensions.getExtensionVersion(34) >= 20);
                            result.put("totals", totals);
                            call.resolve(result);
                        }
                        @Override public void onError(HealthConnectException error) {
                            call.reject("Health Connect unavailable.");
                        }
                    });
            } catch (RuntimeException error) {
                call.reject("Could not read steps.");
            }
        }
    }
}
