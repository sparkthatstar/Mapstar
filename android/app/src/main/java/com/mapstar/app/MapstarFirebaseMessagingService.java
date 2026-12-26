package com.mapstar.app;

import android.Manifest;
import android.app.ActivityOptions;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.net.Uri;
import android.telecom.PhoneAccountHandle;
import android.telecom.TelecomManager;
import android.telecom.VideoProfile;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Map;

/**
 * FCM entry point (replaces the Capacitor plugin's MessagingService via
 * manifest merger — see AndroidManifest tools:node="remove").
 *
 * - Call pushes: foreground app → JS event; background/killed → Telecom
 *   addNewIncomingCall (system call UI), falling back to a phoneCall
 *   foreground service with a full-screen intent.
 * - Message pushes: foreground → JS events; background → system notification
 *   that deep-links into the conversation.
 * Server payloads already carry { callId, callerName, channelId, video } for
 * calls (see src/lib/push-service.ts + /api/call initiate).
 */
public class MapstarFirebaseMessagingService extends FirebaseMessagingService {

    private static final String MESSAGES_CHANNEL = "mapstar_messages";
    private static final String CALLS_CHANNEL = "incoming_calls_v2";
    private static final int CALL_NOTIF_ID = 9272;

    @Override
    public void onMessageReceived(RemoteMessage message) {
        // Any push arrival is also a chance to revive the persistent
        // watcher if the OEM killed it (start() is a no-op without a
        // stored credential and idempotent when already running).
        PersistentCallService.start(this);
        Map<String, String> data = message.getData();
        String callId = data.get("callId");
        String title = message.getNotification() != null ? message.getNotification().getTitle() : data.get("title");
        String body = message.getNotification() != null ? message.getNotification().getBody() : data.get("body");

        // Call-dismiss pushes carry the same callId field — they must END the
        // ringing UI, never start a new incoming call.
        String pushType = data.get("type");
        if ("DISMISS_CALL".equals(pushType) || "CALL_ENDED".equals(pushType)) {
            stopRingingFromPush(this, callId);
            if (MainActivity.isResumed()) {
                try {
                    JSONObject detail = new JSONObject();
                    detail.put("action", "end");
                    detail.put("callId", callId == null ? "" : callId);
                    MainActivity.dispatchCallEvent("mapstar-call-control", detail);
                } catch (JSONException ignored) {}
            }
            return;
        }

        if (callId != null && !callId.isEmpty()) {
            handleCallPush(data, title, body);
            return;
        }

        // Regular message push.
        if (MainActivity.isResumed()) {
            try {
                JSONObject detail = new JSONObject();
                detail.put("title", title == null ? "" : title);
                detail.put("body", body == null ? "" : body);
                JSONObject dataJson = new JSONObject();
                for (Map.Entry<String, String> e : data.entrySet()) {
                    dataJson.put(e.getKey(), e.getValue());
                }
                detail.put("data", dataJson);
                MainActivity.dispatchCallEvent("mapstar-push", detail);
            } catch (JSONException ignored) {}
            return;
        }
        showMessageNotification(data, title, body);
    }

    private void handleCallPush(Map<String, String> data, String title, String body) {
        String callId = data.get("callId");
        String callerName = firstNonEmpty(data.get("callerName"), title);
        if (callerName == null || callerName.isEmpty()) callerName = "Mapstar User";
        String channelId = firstNonEmpty(data.get("channelId"), "");
        String video = firstNonEmpty(data.get("video"), "false");

        // App already in foreground: ring inside the existing call overlay.
        if (MainActivity.isResumed()) {
            try {
                JSONObject detail = new JSONObject();
                detail.put("callId", callId);
                detail.put("callerName", callerName);
                detail.put("channelId", channelId);
                detail.put("video", "true".equalsIgnoreCase(video));
                MainActivity.dispatchCallEvent("mapstar-incoming-call", detail);
            } catch (JSONException ignored) {}
            return;
        }

        // Background/killed: native ringing surfaces (shared entry point
        // with the persistent watcher service).
        startRingingFromPush(this, callId, callerName, channelId, video);
    }

    /** Stop every ringing surface for a call (caller hung up / rejected
     *  elsewhere): sound/vibration, foreground service, Telecom connection,
     *  and the fallback notification. Shared by FCM dismiss pushes and the
     *  persistent watcher's disappearance detection. */
    static void stopRingingFromPush(Context context, String callId) {
        RingingAlert.stop();
        try {
            context.stopService(new Intent(context, IncomingCallService.class));
        } catch (Exception ignored) {}
        MapstarConnectionService.dismissActiveCall(callId);
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(CALL_NOTIF_ID);
        } catch (Exception ignored) {}
    }

    /**
     * PendingIntent for call actions with the Android 14+ background-activity
     * -launch opt-out, so the full-screen intent / notification taps can
     * launch the call UI over the lock screen even from background.
     */
    static PendingIntent callPendingIntent(Context context, int requestCode, Intent intent) {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            try {
                ActivityOptions opts = ActivityOptions.makeBasic();
                opts.setPendingIntentCreatorBackgroundActivityStartMode(
                    ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED);
                return PendingIntent.getActivity(context, requestCode, intent, flags, opts.toBundle());
            } catch (Exception ignored) {}
        }
        return PendingIntent.getActivity(context, requestCode, intent, flags);
    }

    /**
     * Start ringing on a closed/backgrounded app: Telecom self-managed
     * connection first (system incoming-call UI, lock screen, Bluetooth),
     * confirmed after 1.5s, otherwise the foreground-service full-screen
     * path, otherwise a full-screen notification. RingingAlert (looped
     * ringtone + vibration) runs from the first moment regardless of which
     * surface wins, and every teardown path stops it.
     */
    static void startRingingFromPush(Context context, String callId, String callerName, String channelId, String video) {
        RingingAlert.start(context);
        MapstarConnectionService.registerPhoneAccount(context);
        try {
            TelecomManager telecomManager = (TelecomManager) context.getSystemService(TELECOM_SERVICE);
            if (telecomManager != null) {
                PhoneAccountHandle accountHandle = MapstarConnectionService.getPhoneAccountHandle(context);
                Bundle extras = new Bundle();
                extras.putString("callId", callId);
                extras.putString("callerName", callerName);
                extras.putString("channelId", channelId);
                extras.putString("video", video);
                try {
                    // Valid tel: URI (some OEM Telecom stacks reject the
                    // connection when the address is a display name). The
                    // caller's identity travels as the display name instead.
                    extras.putParcelable(
                        TelecomManager.EXTRA_INCOMING_CALL_ADDRESS,
                        Uri.fromParts("tel", "+1000", null));
                } catch (Exception ignored) {}
                extras.putInt(
                    TelecomManager.EXTRA_INCOMING_VIDEO_STATE,
                    "true".equalsIgnoreCase(video) ? VideoProfile.STATE_BIDIRECTIONAL : VideoProfile.STATE_AUDIO_ONLY);
                telecomManager.addNewIncomingCall(accountHandle, extras);
                // addNewIncomingCall can fail *silently* on some OEMs (e.g.
                // the self-managed calling account disabled in Phone app
                // settings) — never creating a connection. If none
                // materialised within 1.5s, ring via the FGS path instead.
                final String fbCallId = callId;
                final String fbCaller = callerName;
                final String fbChannel = channelId;
                final String fbVideo = video;
                new Handler(Looper.getMainLooper()).postDelayed(() -> {
                    if (!MapstarConnectionService.hasActiveConnection(fbCallId)) {
                        startIncomingCallServiceOrFallback(context, fbCallId, fbCaller, fbChannel, fbVideo);
                    } else {
                        // Connection exists but some OEMs never render the
                        // system call screen for self-managed accounts —
                        // still post the visible full-screen notification so
                        // the user always has an answer/decline surface.
                        showCallFallbackNotification(context, fbCallId, fbCaller, fbChannel, fbVideo);
                    }
                }, 1500);
                return;
            }
        } catch (Exception ignored) {
            // Fall through to the foreground-service full-screen path.
        }
        startIncomingCallServiceOrFallback(context, callId, callerName, channelId, video);
    }

    static void startIncomingCallServiceOrFallback(Context context, String callId, String callerName, String channelId, String video) {
        Intent service = new Intent(context, IncomingCallService.class);
        service.putExtra("callId", callId);
        service.putExtra("callerName", callerName);
        service.putExtra("channelId", channelId);
        service.putExtra("video", video);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(service);
            } else {
                context.startService(service);
            }
        } catch (Exception e) {
            // Background FGS starts can be denied (Android 12+ restrictions /
            // aggressive OEM battery savers). A high-importance full-screen
            // notification still rings and opens the call UI on tap.
            showCallFallbackNotification(context, callId, callerName, channelId, video);
        }
    }

    static void showCallFallbackNotification(Context context, String callId, String callerName, String channelId, String video) {
        try {
            NotificationManager manager = (NotificationManager) context.getSystemService(NOTIFICATION_SERVICE);
            if (manager == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    CALLS_CHANNEL, "Incoming calls", NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Incoming Mapstar voice and video calls");
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                channel.setSound(null, null);
                channel.enableVibration(false);
                manager.createNotificationChannel(channel);
            }

            boolean isVideo = "true".equalsIgnoreCase(video);
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

            Intent launch = new Intent(context, MainActivity.class);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            launch.putExtra("callId", callId);
            launch.putExtra("callerName", callerName);
            launch.putExtra("channelId", channelId);
            launch.putExtra("video", video);
            PendingIntent contentPI = callPendingIntent(context, 200, launch);

            Intent answerIntent = new Intent(context, MainActivity.class);
            answerIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            answerIntent.putExtra("callId", callId);
            answerIntent.putExtra("callerName", callerName);
            answerIntent.putExtra("channelId", channelId);
            answerIntent.putExtra("video", video);
            answerIntent.putExtra("autoAnswer", true);
            PendingIntent answerPI = callPendingIntent(context, 201, answerIntent);

            Intent declineIntent = new Intent(context, MainActivity.class);
            declineIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            declineIntent.putExtra("callId", callId);
            declineIntent.putExtra("callControl", "reject");
            PendingIntent declinePI = callPendingIntent(context, 202, declineIntent);

            Notification notification = new NotificationCompat.Builder(context, CALLS_CHANNEL)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(callerName != null && !callerName.isEmpty() ? callerName : "Mapstar call")
                .setContentText(isVideo ? "Incoming video call" : "Incoming voice call")
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(contentPI)
                .setFullScreenIntent(contentPI, true)
                .addAction(0, "Answer", answerPI)
                .addAction(0, "Decline", declinePI)
                .build();
            manager.notify(CALL_NOTIF_ID, notification);
        } catch (Exception ignored) {}
    }

    private void showMessageNotification(Map<String, String> data, String title, String body) {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                MESSAGES_CHANNEL, "Messages", NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Mapstar messages and calls");
            manager.createNotificationChannel(channel);
        }

        String url = data.get("url");
        if (url == null || url.isEmpty()) {
            String channelId = data.get("channelId");
            url = (channelId != null && !channelId.isEmpty())
                ? "/?tab=chat&channelId=" + channelId
                : "/?tab=chat";
        }

        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra("url", url);
        PendingIntent pending = PendingIntent.getActivity(
            this, (int) System.currentTimeMillis(), open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notification = new NotificationCompat.Builder(this, MESSAGES_CHANNEL)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title != null && !title.isEmpty() ? title : "Mapstar")
            .setContentText(body != null ? body : "You have a new update on Mapstar")
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body != null ? body : ""))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build();
        manager.notify((int) System.currentTimeMillis(), notification);
    }

    private static String firstNonEmpty(String a, String b) {
        if (a != null && !a.isEmpty()) return a;
        return b != null ? b : "";
    }

    @Override
    public void onNewToken(String token) {
        getSharedPreferences("mapstar_push", MODE_PRIVATE).edit().putString("fcmToken", token).apply();
        // The JS bridge re-registers the token with the backend on next launch
        // (PushNotifications.register() listener in src/lib/native-calls.ts).
    }
}
