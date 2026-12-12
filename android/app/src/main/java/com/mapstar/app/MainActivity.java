package com.mapstar.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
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
        handleCallIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleCallIntent(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        sResumed = true;
    }

    @Override
    protected void onPause() {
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

    private void handleCallIntent(Intent intent) {
        if (intent == null || intent.getExtras() == null) return;
        try {
            String callControl = intent.getStringExtra("callControl");
            String callId = intent.getStringExtra("callId");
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
                String target = url.startsWith("http") ? url : "https://mapstar-one.vercel.app" + url;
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
