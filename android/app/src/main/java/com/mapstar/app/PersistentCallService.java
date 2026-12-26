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
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * Persistent foreground service that watches for incoming calls while the
 * app is closed — the guarantee underneath FCM, modelled on how modern
 * messengers stay reachable without burning battery:
 *
 *  - Primary: ONE long-lived Supabase Realtime WebSocket (Phoenix protocol)
 *    subscribed to this user's call topic. The server broadcasts
 *    'incoming-call' / 'call-ended' events the instant they happen; the
 *    socket costs a tiny 30s heartbeat and zero polling while connected.
 *  - Backstop: HTTP poll of /api/native/incoming — every 10s while the
 *    socket is down (reconnecting), every 120s while it is up (reconcile +
 *    disappearance detection). FCM high-priority pushes remain a third,
 *    instant wake path when Google's delivery works.
 *
 * Credentials (userId + device token + Supabase URL/anon key) live in
 * SharedPreferences "mapstar_call_service", written by the JS bridge at
 * login and cleared at logout. The foreground notification is totally
 * suppressed (IMPORTANCE_NONE + secret visibility) — invisible plumbing.
 * START_STICKY + boot/resume/FCM/WorkManager revival paths (see
 * MainActivity/BootReceiver/WatcherRevivalWorker) re-establish it.
 */
public class PersistentCallService extends Service {

    // Hidden channel: IMPORTANCE_NONE + secret visibility, so the mandatory
    // foreground-service notification is totally suppressed — no shade
    // entry, no lock-screen entry, no badge. (Channel settings are immutable
    // once created, hence a fresh id whenever the policy changes.)
    private static final String CHANNEL_ID = "call_presence_hidden";
    private static final int NOTIFICATION_ID = 9701;
    private static final String PREFS = "mapstar_call_service";
    private static final String ENDPOINT = "https://mapstar1.vercel.app/api/native/incoming";
    private static final long POLL_MS = 10_000L;
    private static final long POLL_CONNECTED_MS = 120_000L;
    private static final long MAX_BACKOFF_MS = 60_000L;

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
    private Runnable heartbeatTask;
    private String lastRingingCallId;
    private int consecutiveErrors = 0;
    private int consecutiveNulls = 0;

    private OkHttpClient wsClient;
    private WebSocket ws;
    private volatile boolean wsConnected = false;
    private String wsConfigKey;
    private int wsReconnectAttempts = 0;
    private int heartbeatRef = 100;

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
        ensureWebSocket();
        if (handler != null && heartbeatTask == null) {
            heartbeatTask = () -> {
                try {
                    if (ws != null && wsConnected) {
                        JSONObject hb = new JSONObject();
                        hb.put("topic", "phoenix");
                        hb.put("event", "heartbeat");
                        hb.put("payload", new JSONObject());
                        hb.put("ref", String.valueOf(heartbeatRef++));
                        ws.send(hb.toString());
                    }
                } catch (Exception ignored) {}
                if (handler != null && heartbeatTask != null) {
                    handler.postDelayed(heartbeatTask, 30_000L);
                }
            };
            handler.postDelayed(heartbeatTask, 30_000L);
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

    // ------------------------------------------------------------------
    // Supabase Realtime WebSocket (primary wake path)
    // ------------------------------------------------------------------

    private void ensureWebSocket() {
        try {
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            String userId = prefs.getString("userId", null);
            String supaUrl = prefs.getString("supabaseUrl", null);
            String supaKey = prefs.getString("supabaseAnonKey", null);
            if (userId == null || userId.isEmpty() || supaUrl == null || supaKey == null
                || supaUrl.isEmpty() || supaKey.isEmpty()) {
                return;
            }
            String configKey = supaUrl + "|" + supaKey + "|" + userId;
            if (wsConnected && configKey.equals(wsConfigKey)) return;

            closeWebSocket();
            wsConfigKey = configKey;

            String wsBase = supaUrl.trim()
                .replaceFirst("^https://", "wss://")
                .replaceFirst("^http://", "ws://");
            if (wsBase.endsWith("/")) wsBase = wsBase.substring(0, wsBase.length() - 1);
            String wsUrl = wsBase + "/realtime/v1/websocket?apikey="
                + URLEncoder.encode(supaKey, "UTF-8") + "&vsn=2.0.0";

            OkHttpClient client = new OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(0, TimeUnit.MILLISECONDS)
                .pingInterval(30, TimeUnit.SECONDS)
                .build();
            wsClient = client;
            final String topic = "mapstar-user-calls-" + userId;
            Request request = new Request.Builder().url(wsUrl).build();
            ws = client.newWebSocket(request, new WebSocketListener() {
                @Override
                public void onOpen(WebSocket webSocket, Response response) {
                    wsConnected = true;
                    wsReconnectAttempts = 0;
                    try {
                        JSONObject join = new JSONObject();
                        join.put("topic", topic);
                        join.put("event", "phx_join");
                        join.put("payload", new JSONObject().put("config", new JSONObject()
                            .put("broadcast", new JSONObject().put("ack", false).put("self", false))
                            .put("presence", new JSONObject().put("key", userId))));
                        join.put("ref", "1");
                        join.put("join_ref", "1");
                        webSocket.send(join.toString());
                    } catch (Exception ignored) {}
                }

                @Override
                public void onMessage(WebSocket webSocket, String text) {
                    handleRealtimeMessage(text);
                }

                @Override
                public void onFailure(WebSocket webSocket, Throwable t, Response response) {
                    wsConnected = false;
                    scheduleReconnect();
                }

                @Override
                public void onClosed(WebSocket webSocket, int code, String reason) {
                    wsConnected = false;
                    scheduleReconnect();
                }
            });
        } catch (Exception ignored) {}
    }

    private void scheduleReconnect() {
        if (handler == null) return;
        int attempt = Math.min(wsReconnectAttempts++, 5);
        long delay = Math.min(MAX_BACKOFF_MS, 2000L << attempt);
        handler.postDelayed(this::ensureWebSocket, delay);
    }

    private void closeWebSocket() {
        try {
            if (ws != null) ws.cancel();
        } catch (Exception ignored) {}
        ws = null;
        wsConnected = false;
        try {
            if (wsClient != null) {
                wsClient.dispatcher().executorService().shutdown();
            }
        } catch (Exception ignored) {}
        wsClient = null;
    }

    private void handleRealtimeMessage(String text) {
        try {
            JSONObject msg = new JSONObject(text);
            String event = msg.optString("event", "");
            JSONObject payload = msg.optJSONObject("payload");
            if (payload != null && payload.has("payload")) {
                JSONObject inner = payload.optJSONObject("payload");
                if (inner != null) payload = inner;
            }
            if (payload == null) return;

            if ("incoming-call".equals(event)) {
                String callId = payload.optString("callId", "");
                if (!callId.isEmpty() && !callId.equals(lastRingingCallId) && lastRingingCallId == null) {
                    lastRingingCallId = callId;
                    MapstarFirebaseMessagingService.startRingingFromPush(
                        this,
                        callId,
                        payload.optString("callerName", "Mapstar User"),
                        payload.optString("channelId", ""),
                        payload.optBoolean("video", false) ? "true" : "false"
                    );
                }
            } else if ("call-ended".equals(event)) {
                String callId = payload.optString("callId", "");
                if (lastRingingCallId != null
                    && (callId.isEmpty() || callId.equals(lastRingingCallId))) {
                    MapstarFirebaseMessagingService.stopRingingFromPush(this, lastRingingCallId);
                    lastRingingCallId = null;
                }
            }
        } catch (Exception ignored) {}
    }

    // ------------------------------------------------------------------
    // HTTP poll backstop (sparse while the socket is healthy)
    // ------------------------------------------------------------------

    private void pollOnce() {
        long delay = POLL_MS;
        try {
            ensureWebSocket();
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
                    // tolerates a transient query hiccup. (With the socket
                    // up, 'call-ended' broadcasts normally stop it first.)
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
            // Socket healthy: poll is only a sparse reconciliation backstop.
            long scheduled = wsConnected ? POLL_CONNECTED_MS : delay;
            handler.postDelayed(pollTask, scheduled);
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
        closeWebSocket();
        if (handler != null && pollTask != null) {
            handler.removeCallbacks(pollTask);
        }
        if (handler != null && heartbeatTask != null) {
            handler.removeCallbacks(heartbeatTask);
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
