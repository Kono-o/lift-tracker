package com.lifttracker.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Native support for self-updating the sideloaded APK from GitHub releases.
 * Handles permission prompting for "Install unknown apps" and launching
 * the system Package Installer with a content:// URI via FileProvider.
 */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {
    private static final String UPDATE_PATH = "updates/lift-tracker-update.apk";
    private static final long MAX_APK_BYTES = 128L * 1024 * 1024;
    private final AtomicBoolean downloading = new AtomicBoolean();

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

    @PluginMethod
    public void installApk(PluginCall call) {
        String path = call.getString("path");
        if (!UPDATE_PATH.equals(path)) {
            call.reject("Invalid update APK path");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                // Android 8+ requires the "install unknown sources" permission at runtime.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (!getContext().getPackageManager().canRequestPackageInstalls()) {
                        // Signal to JS layer so it can guide the user.
                        // We also proactively open the settings screen.
                        openUnknownSourcesSettings();
                        call.reject("permission_required");
                        return;
                    }
                }

                File apkFile = resolveCacheFile(path);
                if (!apkFile.exists() || !apkFile.isFile()) {
                    call.reject("APK file not found at " + path);
                    return;
                }

                validateUpdate(apkFile);
                String authority = getContext().getPackageName() + ".fileprovider";
                Uri apkUri = FileProvider.getUriForFile(getContext(), authority, apkFile);

                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                getContext().startActivity(intent);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Unknown error launching installer");
            }
        });
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        openUnknownSourcesSettings();
        call.resolve();
    }

    /**
     * Check whether the app currently has permission to request installs from unknown sources.
     * On Android 8+ (API 26+) this is the runtime "Install unknown apps" toggle.
     * Returns { canInstall: boolean }.
     */
    @PluginMethod
    public void canInstallFromUnknownSources(PluginCall call) {
        boolean canInstall = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            canInstall = getContext().getPackageManager().canRequestPackageInstalls();
        }
        JSObject ret = new JSObject();
        ret.put("canInstall", canInstall);
        call.resolve(ret);
    }

    private void openUnknownSourcesSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            } catch (Exception ignored) {
                // If the specific intent fails, fall back to general settings (rare)
                try {
                    Intent fallback = new Intent(Settings.ACTION_SECURITY_SETTINGS);
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(fallback);
                } catch (Exception ignored2) {}
            }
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
