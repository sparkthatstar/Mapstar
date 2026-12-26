package com.mapstar.app;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.webkit.CookieManager;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import android.telecom.PhoneAccount;
import android.telecom.PhoneAccountHandle;
import android.telecom.TelecomManager;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

/**
 * Capacitor bridge activity + native-call intent hub.
 * Call intents (from the ConnectionService, FCM service, or full-screen
 * notification) are forwarded into the WebView as window CustomEvents that
 * src/lib/native-calls.ts and the call overlay consume. Dispatch retries
 * until the JS side acknowledges (window.__mapstarCallAck), which covers
 * cold starts where the page is still loading.
 */
public class MainActivity extends BridgeActivity {

    private static volatile MainActivity instance;
    private static volatile WebView sWebView;
    private static volatile boolean sResumed = false;

    public static MainActivity getInstance() {
        return instance;
    }

    /** JS -> native bridge (window.MapstarNative). */
    private class NativeBridge {
        /** Installed APK build number — web compares it with
         *  /downloads/version.json to offer an update. 0 when unavailable. */
        @JavascriptInterface
        public int getVersionCode() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
            } catch (Exception e) {
                return 0;
            }
        }

        @JavascriptInterface
        public String getVersionName() {
            try {
                String v = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
                return v != null ? v : "";
            } catch (Exception e) {
                return "";
            }
        }

        /** System battery-optimization exemption dialog for this app, so
         *  closed/locked-phone call pushes are not deferred by Doze/OEM
         *  battery savers. Falls back to App Settings. */
        @JavascriptInterface
        public void openBatteryOptimizationSettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception e) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        fallback.setData(Uri.parse("package:" + getPackageName()));
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(fallback);
                    } catch (Exception ignored) {}
                }
            });
        }

        /** Diagnostic: exercise the exact closed-app ringing surface
         *  (foreground service + full-screen intent + RingingAlert) without
         *  needing a second phone/server push. Auto-stops after 20s. */
        /** Persist the per-device watcher credential and start the
         *  persistent call-watch foreground service (closed-app ringing
         *  fallback when FCM is blocked by the OEM). */
        @JavascriptInterface
        public void storeDeviceToken(String userId, String token) {
            if (userId == null || token == null || token.isEmpty()) return;
            getSharedPreferences("mapstar_call_service", MODE_PRIVATE).edit()
                .putString("userId", userId)
                .putString("deviceToken", token)
                .apply();
            startCallWatchService();
        }

        @JavascriptInterface
        public void clearDeviceToken() {
            getSharedPreferences("mapstar_call_service", MODE_PRIVATE).edit().clear().apply();
            try {
                stopService(new Intent(MainActivity.this, PersistentCallService.class));
            } catch (Exception ignored) {}
        }

        /** System page where the user grants full-screen intent access —
         *  required on Android 14+ for incoming calls to take over the
         *  lock screen instead of arriving as a quiet notification. */
        @JavascriptInterface
        public void openFullScreenIntentSettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                        intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
                    } else {
                        intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    }
                    intent.setData(Uri.parse("package:" + getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception ignored) {}
            });
        }

        /** One-shot pending native call hand-off (see savePendingCall). */
        @JavascriptInterface
        public String getPendingCall() {
            try {
                SharedPreferences prefs = getSharedPreferences("mapstar_call_handoff", MODE_PRIVATE);
                String callId = prefs.getString("callId", null);
                if (callId == null || callId.isEmpty()) return "";
                JSONObject detail = new JSONObject();
                detail.put("callId", callId);
                detail.put("callerName", prefs.getString("callerName", "Mapstar User"));
                detail.put("channelId", prefs.getString("channelId", ""));
                detail.put("video", "true".equals(prefs.getString("video", "false")));
                detail.put("autoAnswer", prefs.getBoolean("autoAnswer", false));
                detail.put("controlAction", prefs.getString("controlAction", ""));
                prefs.edit().clear().apply();
                return detail.toString();
            } catch (Exception e) {
                return "";
            }
        }

        /** Stop ringing sound/vibration + FGS surfaces (answer/decline in
         *  the web overlay). Does not touch an active Telecom connection. */
        @JavascriptInterface
        public void stopRinging() {
            stopNativeRingingSurfaces();
        }

        /** Snapshot of everything closed-app ringing depends on, for the
         *  in-app setup checklist. Booleans only — no private values. */
        @JavascriptInterface
        public String getCallStatus() {
            try {
                JSONObject status = new JSONObject();
                boolean notifications = true;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    notifications = checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
                }
                status.put("notifications", notifications);
                status.put("manageOwnCalls",
                    checkSelfPermission(Manifest.permission.MANAGE_OWN_CALLS) == PackageManager.PERMISSION_GRANTED);
                boolean registered = false;
                boolean enabled = false;
                try {
                    TelecomManager tm = (TelecomManager) getSystemService(TELECOM_SERVICE);
                    PhoneAccountHandle handle = MapstarConnectionService.getPhoneAccountHandle(MainActivity.this);
                    if (tm != null) {
                        PhoneAccount account = tm.getPhoneAccount(handle);
                        registered = account != null;
                        enabled = account != null && account.isEnabled();
                    }
                } catch (Exception ignored) {}
                status.put("telecomRegistered", registered);
                status.put("telecomEnabled", enabled);
                boolean fsi = true;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                    fsi = nm != null && nm.canUseFullScreenIntent();
                }
                status.put("fullScreenIntent", fsi);
                boolean batteryExempt = true;
                try {
                    PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                    batteryExempt = pm == null || pm.isIgnoringBatteryOptimizations(getPackageName());
                } catch (Exception ignored) {}
                status.put("batteryExempt", batteryExempt);
                return status.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        /** System notification settings page for this app. */
        @JavascriptInterface
        public void openNotificationSettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                        intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                    } else {
                        intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        intent.setData(Uri.parse("package:" + getPackageName()));
                    }
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception e) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        fallback.setData(Uri.parse("package:" + getPackageName()));
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(fallback);
                    } catch (Exception ignored) {}
                }
            });
        }

        /** Store Supabase Realtime config for the persistent watcher socket. */
        @JavascriptInterface
        public void storeRealtimeConfig(String url, String anonKey) {
            try {
                if (url == null || anonKey == null || url.isEmpty() || anonKey.isEmpty()) return;
                getSharedPreferences("mapstar_call_service", MODE_PRIVATE).edit()
                    .putString("supabaseUrl", url)
                    .putString("supabaseAnonKey", anonKey)
                    .apply();
                PersistentCallService.start(MainActivity.this);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void testIncomingRing() {
            runOnUiThread(() -> {
                try {
                    Intent service = new Intent(MainActivity.this, IncomingCallService.class);
                    service.putExtra("callId", "test-ring");
                    service.putExtra("callerName", "Mapstar test call");
                    service.putExtra("channelId", "");
                    service.putExtra("video", "false");
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        startForegroundService(service);
                    } else {
                        startService(service);
                    }
                    new Handler(Looper.getMainLooper()).postDelayed(() -> {
                        try {
                            stopService(new Intent(MainActivity.this, IncomingCallService.class));
                        } catch (Exception ignored) {}
                    }, 20000);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void openPermissionSettings(String kind) {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception e) {
                    try {
                        startActivity(new Intent(Settings.ACTION_SETTINGS));
                    } catch (Exception ignored) {}
                }
            });
        }
    }

    public static boolean isResumed() {
        return sResumed;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        instance = this;
        try {
            sWebView = bridge.getWebView();
            if (sWebView != null) {
                sWebView.addJavascriptInterface(new NativeBridge(), "MapstarNative");
            }
        } catch (Exception ignored) {}
        MapstarConnectionService.registerPhoneAccount(this);
        requestCallRuntimePermissions();
        requestCallReliabilityPrompts();
        startCallWatchService();
        handleCallIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleCallIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        sResumed = true;
        // Revive the call watcher on every foreground return (idempotent).
        startCallWatchService();
    }

    @Override
    public void onPause() {
        sResumed = false;
        super.onPause();
    }

    private void requestCallRuntimePermissions() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        List<String> needed = new ArrayList<>();
        String[] wanted = {
            Manifest.permission.MANAGE_OWN_CALLS,
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.CAMERA,
        };
        for (String p : wanted) {
            if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) needed.add(p);
        }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!needed.isEmpty()) {
            requestPermissions(needed.toArray(new String[0]), 4210);
        }
    }

    /**
     * One-time prompts so closed/locked-phone ringing actually surfaces:
     * 1) Battery-optimization exemption — without it, Doze/OEM killers can
     *    delay or drop the FCM wake-up for an incoming call.
     * 2) Full-screen intent access (Android 14+) — sideloaded call apps no
     *    longer get USE_FULL_SCREEN_INTENT automatically; without the grant
     *    the incoming-call UI cannot open over the lock screen.
     * Each is asked once (flag persisted before launching); battery first.
     */
    private void requestCallReliabilityPrompts() {
        try {
            SharedPreferences prefs = getSharedPreferences("mapstar_call_setup", MODE_PRIVATE);
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                if (!prefs.getBoolean("batteryAsked", false)) {
                    prefs.edit().putBoolean("batteryAsked", true).apply();
                    Intent battery = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    battery.setData(Uri.parse("package:" + getPackageName()));
                    startActivity(battery);
                    return;
                }
                // Asked before and still restricted: respect that, fall through.
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                // Re-ask at most weekly: a single declined prompt long ago
                // shouldn't leave lock-screen full-screen ringing disabled
                // forever, but launches shouldn't nag either.
                long now = System.currentTimeMillis();
                long lastAsked = prefs.getLong("fsiAskedAt", 0L);
                if (nm != null && !nm.canUseFullScreenIntent() && now - lastAsked > 7L * 24 * 60 * 60 * 1000) {
                    prefs.edit().putLong("fsiAskedAt", now).apply();
                    Intent fsi = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
                    fsi.setData(Uri.parse("package:" + getPackageName()));
                    startActivity(fsi);
                }
            }
        } catch (Exception ignored) {}
    }

    /** Start the persistent incoming-call watcher if a device token from a
     *  previous login is stored. Safe to call repeatedly. */
    private void startCallWatchService() {
        PersistentCallService.start(this);
        // Long-idle revival: periodic WorkManager ensures the watcher is
        // re-established even if the OEM killed the sticky FGS days ago.
        try {
            PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(
                WatcherRevivalWorker.class, 15, TimeUnit.MINUTES
            ).build();
            WorkManager.getInstance(this).enqueueUniquePeriodicWork(
                "mapstar-call-watch-revival",
                ExistingPeriodicWorkPolicy.KEEP,
                request
            );
        } catch (Exception ignored) {}
    }

    /** Persist a native incoming-call hand-off so the web layer can consume
     *  it on load even if the JS event dispatch fired before the page (and
     *  its listeners) existed — cold-start calls must still show the UI. */
    private void savePendingCall(Intent intent) {
        try {
            String callId = intent.getStringExtra("callId");
            if (callId == null || callId.isEmpty()) return;
            String video = intent.getStringExtra("video");
            if (video == null) {
                video = intent.getBooleanExtra("video", false) ? "true" : "false";
            }
            String callerName = intent.getStringExtra("callerName");
            String channelId = intent.getStringExtra("channelId");
            getSharedPreferences("mapstar_call_handoff", MODE_PRIVATE).edit()
                .putString("callId", callId)
                .putString("callerName", callerName != null ? callerName : "Mapstar User")
                .putString("channelId", channelId != null ? channelId : "")
                .putString("video", video)
                .putBoolean("autoAnswer", intent.getBooleanExtra("autoAnswer", false))
                .putString("controlAction", intent.getStringExtra("callControl") != null ? intent.getStringExtra("callControl") : "")
                .apply();
        } catch (Exception ignored) {}
    }

    /** Stop native ringing surfaces (sound/vibration + FGS + fallback
     *  notification) without touching an active Telecom connection. */
    private void stopNativeRingingSurfaces() {
        RingingAlert.stop();
        try {
            stopService(new Intent(this, IncomingCallService.class));
        } catch (Exception ignored) {}
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(9272);
        } catch (Exception ignored) {}
    }

    /** POST accept/reject directly from native code with the WebView session
     *  cookie, so answering/declining from the system UI or notification
     *  takes effect on the server immediately even if the web layer is
     *  still loading or never reaches the ringing state. */
    private void nativeCallAction(String action, String callId) {
        if (callId == null || callId.isEmpty()) return;
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL("https://mapstar1.vercel.app/api/call").openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);
                conn.setDoOutput(true);
                String cookie = CookieManager.getInstance().getCookie("https://mapstar1.vercel.app");
                if (cookie != null && !cookie.isEmpty()) {
                    conn.setRequestProperty("Cookie", cookie);
                }
                conn.setRequestProperty("Content-Type", "application/json");
                JSONObject body = new JSONObject();
                body.put("action", action);
                body.put("callId", callId);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
                conn.getResponseCode();
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private void handleCallIntent(Intent intent) {
        if (intent == null || intent.getExtras() == null) return;
        try {
            String callControl = intent.getStringExtra("callControl");
            String callId = intent.getStringExtra("callId");
            if (callId != null && !callId.isEmpty()) {
                savePendingCall(intent);
                // Answer/decline from outside the app: silence native ringing
                // immediately AND tell the server directly from native code
                // (with the WebView session cookie), so the action takes
                // effect even if the web layer is still loading and would
                // otherwise miss the control event.
                if (intent.getBooleanExtra("autoAnswer", false)) {
                    stopNativeRingingSurfaces();
                    nativeCallAction("accept", callId);
                } else if ("reject".equals(callControl)) {
                    stopNativeRingingSurfaces();
                    nativeCallAction("reject", callId);
                }
            }
            if (callControl != null && callId != null && !callId.isEmpty()) {
                JSONObject detail = new JSONObject();
                detail.put("action", callControl);
                detail.put("callId", callId);
                dispatchCallEvent("mapstar-call-control", detail);
                return;
            }
            if (callId != null && !callId.isEmpty()) {
                JSONObject detail = new JSONObject();
                detail.put("callId", callId);
                String callerName = intent.getStringExtra("callerName");
                detail.put("callerName", callerName != null ? callerName : "Mapstar User");
                String channelId = intent.getStringExtra("channelId");
                detail.put("channelId", channelId != null ? channelId : "");
                detail.put("video", "true".equalsIgnoreCase(intent.getStringExtra("video")));
                detail.put("autoAnswer", intent.getBooleanExtra("autoAnswer", false));
                dispatchCallEvent("mapstar-incoming-call", detail);
                return;
            }
            String url = intent.getStringExtra("url");
            if (url != null && !url.isEmpty() && sWebView != null) {
                String target = url.startsWith("http") ? url : "https://mapstar1.vercel.app" + url;
                sWebView.post(() -> sWebView.loadUrl(target));
            }
        } catch (Exception ignored) {}
    }

    public static void dispatchCallEvent(String eventName, JSONObject detail) {
        WebView webView = sWebView;
        if (webView == null) return;
        String detailJson = detail.toString();
        webView.post(() -> {
            webView.evaluateJavascript("window.__mapstarCallAck = false", null);
            dispatchAttempt(webView, eventName, detailJson, 0);
        });
    }

    private static void dispatchAttempt(WebView webView, String eventName, String detailJson, int attempt) {
        String script = "window.dispatchEvent(new CustomEvent('" + eventName + "', { detail: " + detailJson + " })); true";
        webView.evaluateJavascript(script, result -> {
            webView.postDelayed(() -> {
                webView.evaluateJavascript("window.__mapstarCallAck === true ? '1' : '0'", ack -> {
                    if (!"\"1\"".equals(ack) && attempt < 12) {
                        dispatchAttempt(webView, eventName, detailJson, attempt + 1);
                    }
                });
            }, 700);
        });
    }
}
