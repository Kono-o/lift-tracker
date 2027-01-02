package com.lifttracker.app;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Puts a newer version of this app over itself, from a release on GitHub. The file must carry the same
 * signature and a higher version code. Android 12 and later let an app do that without asking each time,
 * so there it can also wait until nobody is looking. The decisions are made in src/lib/updates.svelte.ts.
 */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {
    private static final String UPDATE_PATH = "updates/lift-tracker-update.apk";
    private static final long MAX_APK_BYTES = 128L * 1024 * 1024;
    /** Long enough that a glance at another app is not taken for leaving. */
    private static final long AWAY_MS = 60_000;
    private final AtomicBoolean downloading = new AtomicBoolean();
    private final Handler clock = new Handler(Looper.getMainLooper());
    private String action;
    private PluginCall waiting;
    private volatile boolean visible = true;
    private volatile boolean whenAway;
    private long leftAt;

    private final Runnable onAway = () -> {
        // A frozen app runs this the moment it is opened again, which is the wrong moment.
        boolean late = SystemClock.elapsedRealtime() - leftAt > AWAY_MS * 2;
        if (visible || late || !whenAway || !canInstall()) return;
        new Thread(() -> {
            try { commit(); } catch (Exception ignored) { /* It is offered again at the next start. */ }
        }, "lift-tracker-install").start();
    };

    private final BroadcastReceiver results = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent ask = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class) : intent.getParcelableExtra(Intent.EXTRA_INTENT);
                // Never over whatever else someone is doing.
                if (ask != null && visible) getActivity().startActivity(ask);
                else context.getPackageManager().getPackageInstaller().abandonSession(intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, 0));
                return;
            }
            PluginCall call = waiting;
            waiting = null;
            if (call == null) return;
            // Success is rarely heard of here: by then this process has been replaced.
            if (status == PackageInstaller.STATUS_SUCCESS) call.resolve();
            else call.reject(intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE), reason(status));
        }
    };

    @Override
    public void load() {
        action = getContext().getPackageName() + ".UPDATE_RESULT";
        ContextCompat.registerReceiver(getContext(), results, new IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    protected void handleOnDestroy() {
        clock.removeCallbacks(onAway);
        getContext().unregisterReceiver(results);
    }

    @Override
    protected void handleOnStart() {
        visible = true;
        whenAway = false;
        clock.removeCallbacks(onAway);
    }

    @Override
    protected void handleOnStop() {
        visible = false;
        startClock();
    }

    private void startClock() {
        clock.removeCallbacks(onAway);
        leftAt = SystemClock.elapsedRealtime();
        if (whenAway) clock.postDelayed(onAway, AWAY_MS);
    }

    @SuppressWarnings("deprecation")
    private void validateUpdate(File apk) throws Exception {
        PackageManager packages = getContext().getPackageManager();
        PackageInfo current = packages.getPackageInfo(getContext().getPackageName(), PackageManager.GET_SIGNATURES);
        PackageInfo next = packages.getPackageArchiveInfo(apk.getAbsolutePath(), PackageManager.GET_SIGNATURES);
        if (next == null || !current.packageName.equals(next.packageName) ||
                current.signatures == null || next.signatures == null ||
                !Arrays.equals(current.signatures, next.signatures)) {
            throw new IllegalArgumentException("The APK does not match Lift Tracker’s release signature.");
        }
        long nextCode = Build.VERSION.SDK_INT >= 28 ? next.getLongVersionCode() : next.versionCode;
        long currentCode = Build.VERSION.SDK_INT >= 28 ? current.getLongVersionCode() : current.versionCode;
        if (nextCode <= currentCode) throw new IllegalArgumentException("This APK is not a newer Android build.");
    }

    /** May it install, may it do so unasked, does this connection cost money, and which newer version is already here. */
    @PluginMethod
    public void state(PluginCall call) {
        ConnectivityManager network = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        JSObject ret = new JSObject();
        ret.put("canInstall", canInstall());
        ret.put("silent", Build.VERSION.SDK_INT >= Build.VERSION_CODES.S);
        ret.put("metered", network == null || network.isActiveNetworkMetered());
        ret.put("ready", readyVersion());
        call.resolve(ret);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) { call.resolve(); return; }
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())));
            call.resolve();
        } catch (Exception e) {
            call.reject("Android settings could not be opened.");
        }
    }

    @PluginMethod
    public void install(PluginCall call) {
        if (!resolveCacheFile(UPDATE_PATH).isFile()) { call.reject("The download is gone.", "missing"); return; }
        if (!canInstall()) { call.reject("Not allowed to install.", "permission"); return; }
        if (waiting != null) { call.reject("Already installing.", "failed"); return; }
        waiting = call;
        new Thread(() -> {
            try { commit(); }
            catch (IllegalArgumentException e) { fail(e, "corrupt"); }
            catch (Exception e) { fail(e, "failed"); }
        }, "lift-tracker-install").start();
    }

    /** Installs the downloaded file once the app has been left alone for a minute, or forgets about it. */
    @PluginMethod
    public void installWhenAway(PluginCall call) {
        whenAway = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && Boolean.TRUE.equals(call.getBoolean("on", false)) && resolveCacheFile(UPDATE_PATH).isFile();
        // Asked for on the way out, this can arrive after the door has closed.
        if (!visible) startClock();
        call.resolve();
    }

    private void fail(Exception e, String code) {
        PluginCall call = waiting;
        waiting = null;
        if (call != null) call.reject(e.getMessage(), code);
    }

    private boolean canInstall() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls();
    }

    /** What was downloaded earlier and is still worth installing. Anything else is thrown away. */
    private String readyVersion() {
        File apk = resolveCacheFile(UPDATE_PATH);
        if (!apk.isFile()) return "";
        try {
            validateUpdate(apk);
            PackageInfo next = getContext().getPackageManager().getPackageArchiveInfo(apk.getAbsolutePath(), 0);
            return next == null || next.versionName == null ? "" : next.versionName;
        } catch (Exception e) {
            if (!downloading.get()) apk.delete();
            return "";
        }
    }

    private void commit() throws Exception {
        File apk = resolveCacheFile(UPDATE_PATH);
        validateUpdate(apk);
        PackageInstaller installer = getContext().getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo old : installer.getMySessions()) installer.abandonSession(old.getSessionId());
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(getContext().getPackageName());
        params.setSize(apk.length());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (InputStream from = new FileInputStream(apk); OutputStream to = session.openWrite("app", 0, apk.length())) {
                byte[] buffer = new byte[65536];
                for (int n; (n = from.read(buffer)) > 0; ) to.write(buffer, 0, n);
                session.fsync(to);
            }
            // Android writes the outcome into this intent, so it has to stay open to change.
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
            session.commit(PendingIntent.getBroadcast(getContext(), id, new Intent(action).setPackage(getContext().getPackageName()), flags).getIntentSender());
        }
    }

    private static String reason(int status) {
        switch (status) {
            case PackageInstaller.STATUS_FAILURE_ABORTED: return "cancelled";
            case PackageInstaller.STATUS_FAILURE_CONFLICT:
            case PackageInstaller.STATUS_FAILURE_INCOMPATIBLE: return "conflict";
            case PackageInstaller.STATUS_FAILURE_STORAGE: return "storage";
            case PackageInstaller.STATUS_FAILURE_BLOCKED: return "blocked";
            default: return "failed";
        }
    }

    /**
     * Resolve a relative path (e.g. "updates/lift-tracker-update.apk") against the app's cache directory.
     * Matches what @capacitor/filesystem writes when using Directory.Cache.
     */
    private File resolveCacheFile(String relativePath) {
        File cacheRoot = getContext().getCacheDir();
        // Normalize any leading slashes the caller might have sent
        String clean = relativePath.startsWith("/") ? relativePath.substring(1) : relativePath;
        return new File(cacheRoot, clean);
    }

    /**
     * Download the APK from the given URL (GitHub release asset) directly in native code.
     * This is more reliable than JS fetch for large binaries in the WebView.
     * Reports progress via notifyListeners("downloadProgress", { progress: 0-100 }).
     * On success resolves with { path: "updates/lift-tracker-update.apk" }.
     */
    @PluginMethod
    public void downloadUpdate(PluginCall call) {
        String urlString = call.getString("url", "");
        if (!urlString.matches("https://github\\.com/Kono-o/lift-tracker/releases/download/(v[0-9]+\\.[0-9]+\\.[0-9]+)/lift-tracker-\\1\\.apk")) {
            call.reject("Invalid GitHub release URL");
            return;
        }
        long expectedSize = call.getData().optLong("expectedSize", 0);
        if (expectedSize <= 0 || expectedSize > MAX_APK_BYTES) {
            call.reject("Invalid update APK size");
            return;
        }
        if (!downloading.compareAndSet(false, true)) {
            call.reject("An update is already downloading");
            return;
        }
        new Thread(() -> {
            HttpURLConnection connection = null;
            File partial = null;
            try {
                File target = resolveCacheFile(UPDATE_PATH);
                File directory = target.getParentFile();
                if (directory == null || (!directory.isDirectory() && !directory.mkdirs())) {
                    throw new IllegalStateException("Could not create the update cache");
                }
                partial = File.createTempFile("update-", ".apk", directory);
                connection = (HttpURLConnection) new URL(urlString).openConnection();
                connection.setRequestProperty("User-Agent", "LiftTracker-Android-Updater");
                connection.setRequestProperty("Accept", "application/octet-stream");
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(30000);
                int status = connection.getResponseCode();
                if (status != HttpURLConnection.HTTP_OK || !"https".equals(connection.getURL().getProtocol())) {
                    throw new IllegalStateException("Could not download release (HTTP " + status + ")");
                }
                long reportedSize = connection.getContentLengthLong();
                if (reportedSize > 0 && reportedSize != expectedSize) {
                    throw new IllegalStateException("Update APK size mismatch");
                }
                long total = 0;
                int previousPercent = -1;
                try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(partial)) {
                    byte[] buffer = new byte[32768];
                    for (int read; (read = input.read(buffer)) != -1;) {
                        total += read;
                        if (total > expectedSize) throw new IllegalStateException("Update APK size mismatch");
                        output.write(buffer, 0, read);
                        int percent = (int) (100 * total / expectedSize);
                        if (percent != previousPercent) {
                            previousPercent = percent;
                            notifyListeners("downloadProgress", new JSObject().put("progress", percent));
                        }
                    }
                }
                if (total != expectedSize) throw new IllegalStateException("Update APK size mismatch");
                validateUpdate(partial);
                java.nio.file.Files.move(partial.toPath(), target.toPath(),
                    java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
                call.resolve(new JSObject().put("path", UPDATE_PATH));
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Update download failed" : e.getMessage());
            } finally {
                if (partial != null) partial.delete();
                if (connection != null) connection.disconnect();
                downloading.set(false);
            }
        }, "lift-tracker-update").start();
    }
}
