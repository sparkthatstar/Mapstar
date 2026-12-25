package com.mapstar.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * Persistent foreground service that watches for incoming calls while the
 * app is closed — the guarantee underneath FCM.
 *
 * FCM is Android's wake-up doorbell, but some OEMs (Transsion/XOS, Samsung
 * battery savers) delay or drop it for sideloaded apps. This service stays
 * alive as a foreground service (START_STICKY, specialUse type) and polls
 * the backend every ~8s for a ringing call addressed to the signed-in user,
 * using a per-device token minted by the web layer at login. When a call
 * appears it starts the exact same ringing surfaces as an FCM push
 * (Telecom → FGS → full-screen notification).
 *
 * Credentials (userId + device token) live in SharedPreferences
 * "mapstar_call_service", written by the JS bridge at login and cleared at
 * logout. Polling stops itself when no credential is present.
 */
public class PersistentCallService extends Service {

    // Hidden channel: IMPORTANCE_NONE + secret visibility, so the mandatory
    // foreground-service notification is totally suppressed — no shade
    // entry, no lock-screen entry, no badge. This is invisible backend
    // plumbing, not a user alert. (Channel settings are immutable once
    // created, hence a fresh id whenever the visibility policy changes.)
    private static final String CHANNEL_ID = "call_presence_hidden";
    private static final int NOTIFICATION_ID = 9701;
    private static final String PREFS = "mapstar_call_service";
    private static final String ENDPOINT = "https://mapstar1.vercel.app/api/native/incoming";
    private static final long POLL_MS = 2000L;
    private static final long MAX_BACKOFF_MS = 60000L;

    /** Start the watcher if a login credential is stored. Safe to call from
     *  anywhere (activity, FCM service, boot receiver); failures are
     *  swallowed — callers have other revival paths. */
    public static void start(Context context) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, MODE_PRIVATE);
            String token = prefs.getString("deviceToken", null);
            if (token == null || token.isEmpty()) return;
            Intent intent = new Intent(context, PersistentCallService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
        } catch (Exception ignored) {}
    }

    private HandlerThread thread;
    private Handler handler;
    private Runnable pollTask;
    private String lastRingingCallId;
    private int consecutiveErrors = 0;
    private int consecutiveNulls = 0;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        thread = new HandlerThread("mapstar-call-watch");
        thread.start();
        handler = new Handler(thread.getLooper());
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID, "Mapstar", NotificationManager.IMPORTANCE_NONE
        );
        channel.setDescription("Background call alerts for Mapstar");
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_SECRET);
        manager.createNotificationChannel(channel);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification notification = buildNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception ignored) {
            try {
                startForeground(NOTIFICATION_ID, notification);
            } catch (Exception ignored2) {}
        }
        if (handler != null && pollTask == null) {
            pollTask = this::pollOnce;
            handler.post(pollTask);
        }
        return START_STICKY;
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentPI = PendingIntent.getActivity(
            this, 300, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Mapstar")
            .setContentText("Running in the background")
            .setVisibility(NotificationCompat.VISIBILITY_SECRET)
            .setSilent(true)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setContentIntent(contentPI)
            .build();
    }

    private void pollOnce() {
        long delay = POLL_MS;
        try {
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            String userId = prefs.getString("userId", null);
            String token = prefs.getString("deviceToken", null);
            if (userId == null || userId.isEmpty() || token == null || token.isEmpty()) {
                stopSelf();
                return;
            }
            String urlStr = ENDPOINT
                + "?userId=" + URLEncoder.encode(userId, "UTF-8")
                + "&token=" + URLEncoder.encode(token, "UTF-8");
            HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setRequestMethod("GET");
            int code = conn.getResponseCode();
            InputStream in = (code >= 200 && code < 400) ? conn.getInputStream() : conn.getErrorStream();
            String body = in != null ? readFully(in) : "";
            conn.disconnect();

            if (code == 401) {
                // Token revoked/rotated (new login minted a fresh one, or
                // logged out elsewhere) — back off hard; the web layer will
                // store a new token on next app open.
                delay = MAX_BACKOFF_MS;
            } else if (code == 200) {
                consecutiveErrors = 0;
                JSONObject json = new JSONObject(body);
                JSONObject call = json.optJSONObject("incomingCall");
                if (call != null) {
                    consecutiveNulls = 0;
                    String callId = call.optString("callId", "");
                    if (!callId.isEmpty() && !callId.equals(lastRingingCallId)) {
                        if (lastRingingCallId == null) {
                            lastRingingCallId = callId;
                            MapstarFirebaseMessagingService.startRingingFromPush(
                                this,
                                callId,
                                call.optString("callerName", "Mapstar User"),
                                call.optString("channelId", ""),
                                call.optBoolean("video", false) ? "true" : "false"
                            );
                        }
                        // else: already ringing another call — the server
                        // busy-rejects second callers; keep the first ring.
                    }
                } else {
                    // Call disappeared server-side (caller hung up or ring
                    // timed out): stop the ringing surfaces promptly instead
                    // of letting them ring on. Two consecutive null checks
                    // (~4s at 2s polling) tolerates a transient hiccup.
                    consecutiveNulls++;
                    if (lastRingingCallId != null && consecutiveNulls >= 2) {
                        MapstarFirebaseMessagingService.stopRingingFromPush(this, lastRingingCallId);
                        lastRingingCallId = null;
                        consecutiveNulls = 0;
                    }
                }
            } else {
                consecutiveErrors++;
                delay = Math.min(MAX_BACKOFF_MS, POLL_MS << Math.min(consecutiveErrors, 3));
            }
        } catch (Exception e) {
            consecutiveErrors++;
            delay = Math.min(MAX_BACKOFF_MS, POLL_MS << Math.min(consecutiveErrors, 3));
        }
        if (handler != null && pollTask != null) {
            handler.postDelayed(pollTask, delay);
        }
    }

    private static String readFully(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = in.read(buf)) != -1) {
            out.write(buf, 0, n);
        }
        in.close();
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    @Override
    public void onDestroy() {
        if (handler != null && pollTask != null) {
            handler.removeCallbacks(pollTask);
        }
        if (thread != null) {
            thread.quit();
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
