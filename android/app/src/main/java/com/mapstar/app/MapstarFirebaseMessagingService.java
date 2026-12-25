package com.mapstar.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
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

    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> data = message.getData();
        String callId = data.get("callId");
        String title = message.getNotification() != null ? message.getNotification().getTitle() : data.get("title");
        String body = message.getNotification() != null ? message.getNotification().getBody() : data.get("body");

        // Call-dismiss pushes carry the same callId field — they must END the
        // ringing UI, never start a new incoming call.
        String pushType = data.get("type");
        if ("DISMISS_CALL".equals(pushType) || "CALL_ENDED".equals(pushType)) {
            try {
                stopService(new Intent(this, IncomingCallService.class));
            } catch (Exception ignored) {}
            MapstarConnectionService.dismissActiveCall(callId);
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

        // Background/killed: preferred path is the Telecom self-managed
        // connection (system incoming-call UI, lock screen, Bluetooth).
        // Always attempt it — a missing permission/account now throws and we
        // fall through to the foreground-service path below, instead of
        // skipping Telecom entirely on a permission check that may never be
        // grantable via runtime request on some Android versions.
        MapstarConnectionService.registerPhoneAccount(this);
        try {
            TelecomManager telecomManager = (TelecomManager) getSystemService(TELECOM_SERVICE);
            if (telecomManager != null) {
                PhoneAccountHandle accountHandle = MapstarConnectionService.getPhoneAccountHandle(this);
                Bundle extras = new Bundle();
                extras.putString("callId", callId);
                extras.putString("callerName", callerName);
                extras.putString("channelId", channelId);
                extras.putString("video", video);
                try {
                    extras.putParcelable(
                        TelecomManager.EXTRA_INCOMING_CALL_ADDRESS,
                        Uri.fromParts("tel", callerName, null));
                } catch (Exception ignored) {}
                extras.putInt(
                    TelecomManager.EXTRA_INCOMING_VIDEO_STATE,
                    "true".equalsIgnoreCase(video) ? VideoProfile.STATE_BIDIRECTIONAL : VideoProfile.STATE_AUDIO_ONLY);
                telecomManager.addNewIncomingCall(accountHandle, extras);
                return;
            }
        } catch (Exception ignored) {
            // Fall through to the foreground-service full-screen path.
        }

        Intent service = new Intent(this, IncomingCallService.class);
        service.putExtra("callId", callId);
        service.putExtra("callerName", callerName);
        service.putExtra("channelId", channelId);
        service.putExtra("video", video);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(service);
        } else {
            startService(service);
        }
    }

    private void showMessageNotification(Map<String, String> data, String title, String body) {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            MESSAGES_CHANNEL, "Messages", NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Mapstar messages and calls");
        manager.createNotificationChannel(channel);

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
