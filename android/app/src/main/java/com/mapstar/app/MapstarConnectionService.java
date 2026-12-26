package com.mapstar.app;

import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.telecom.Connection;
import android.telecom.ConnectionRequest;
import android.telecom.ConnectionService;
import android.telecom.DisconnectCause;
import android.telecom.PhoneAccount;
import android.telecom.PhoneAccountHandle;
import android.telecom.TelecomManager;
import android.telecom.VideoProfile;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Self-managed Telecom ConnectionService for Mapstar calls.
 * Incoming calls reach here via TelecomManager.addNewIncomingCall from the
 * FCM service; system answer/reject (lock screen, headset, Bluetooth) is
 * forwarded into the app by launching MainActivity with call extras, which
 * MainActivity turns into 'mapstar-incoming-call' / 'mapstar-call-control'
 * window events consumed by src/lib/native-calls.ts + call-overlay.
 */
public class MapstarConnectionService extends ConnectionService {

    private static final String TAG = "MapstarConnectionService";
    private static final String ACCOUNT_ID = "mapstar";

    // Application context captured from service entry points, for use by the
    // static nested MapstarConnection class (which has no outer instance).
    private static volatile Context appContext;

    // Live self-managed connections by callId (usually zero or one; a map so
    // a second incoming call can never silently displace the first, and a
    // remote dismiss can tear down exactly the right connection).
    private static final Map<String, MapstarConnection> activeConnections = new ConcurrentHashMap<>();

    public static boolean hasActiveConnection(String callId) {
        if (callId == null || callId.isEmpty()) return !activeConnections.isEmpty();
        return activeConnections.containsKey(callId);
    }

    public static void dismissActiveCall(String callId) {
        if (callId != null && !callId.isEmpty()) {
            MapstarConnection conn = activeConnections.remove(callId);
            if (conn != null) {
                conn.notifyControl("end");
                conn.setDisconnected(new DisconnectCause(DisconnectCause.REMOTE));
                conn.destroy();
            }
            return;
        }
        for (MapstarConnection conn : activeConnections.values()) {
            conn.notifyControl("end");
            conn.setDisconnected(new DisconnectCause(DisconnectCause.REMOTE));
            conn.destroy();
        }
        activeConnections.clear();
    }

    public static PhoneAccountHandle getPhoneAccountHandle(Context context) {
        return new PhoneAccountHandle(
            new ComponentName(context, MapstarConnectionService.class),
            ACCOUNT_ID
        );
    }

    public static void registerPhoneAccount(Context context) {
        if (context != null) appContext = context.getApplicationContext();
        try {
            TelecomManager telecomManager = (TelecomManager) context.getSystemService(Context.TELECOM_SERVICE);
            if (telecomManager == null) return;
            PhoneAccount account = new PhoneAccount.Builder(getPhoneAccountHandle(context), "Mapstar")
                .setCapabilities(PhoneAccount.CAPABILITY_SELF_MANAGED)
                .setShortDescription("Mapstar Calls")
                .setIcon(Icon.createWithResource(context, R.mipmap.ic_launcher))
                .build();
            telecomManager.registerPhoneAccount(account);
        } catch (Exception e) {
            Log.w(TAG, "registerPhoneAccount failed (full-screen incoming UI will use the foreground-service path): " + e.getMessage());
        }
    }

    private static class MapstarConnection extends Connection {
        private final String callId;
        private boolean ended = false;

        MapstarConnection(String callId) {
            this.callId = callId;
        }

        private void launchApp(boolean autoAnswer, String controlAction) {
            try {
                Intent intent = new Intent(MainActivity.getInstance(), MainActivity.class);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                if (callId != null) intent.putExtra("callId", callId);
                if (autoAnswer) intent.putExtra("autoAnswer", true);
                if (controlAction != null) intent.putExtra("callControl", controlAction);
                MainActivity.getInstance().startActivity(intent);
            } catch (Exception ignored) {}
        }

        // NOTE: android.telecom.Connection has no onDestroy() lifecycle.
        // The active-connection slot is cleared in notifyControl(), which
        // every teardown path (reject/disconnect/abort/remote dismiss) hits.
        private void notifyControl(String action) {
            if (ended) return;
            ended = true;
            RingingAlert.stop();
            try {
                NotificationManager nm = appContext != null
                    ? (NotificationManager) appContext.getSystemService(NOTIFICATION_SERVICE) : null;
                if (nm != null) nm.cancel(9272);
            } catch (Exception ignored) {}
            if (callId != null) activeConnections.remove(callId, this);
            try {
                JSONObject detail = new JSONObject();
                detail.put("action", action);
                detail.put("callId", callId == null ? "" : callId);
                MainActivity.dispatchCallEvent("mapstar-call-control", detail);
            } catch (JSONException ignored) {}
        }

        @Override
        public void onAnswer(int videoState) {
            RingingAlert.stop();
            try {
                NotificationManager nm = appContext != null
                    ? (NotificationManager) appContext.getSystemService(NOTIFICATION_SERVICE) : null;
                if (nm != null) nm.cancel(9272);
            } catch (Exception ignored) {}
            launchApp(true, null);
            if (getState() != STATE_ACTIVE) {
                setActive();
            }
        }

        @Override
        public void onReject() {
            notifyControl("reject");
            setDisconnected(new DisconnectCause(DisconnectCause.REJECTED));
            destroy();
            // Dismiss any fallback foreground-service notification.
            try {
                Intent stop = new Intent(MainActivity.getInstance(), IncomingCallService.class);
                MainActivity.getInstance().stopService(stop);
            } catch (Exception ignored) {}
        }

        @Override
        public void onDisconnect() {
            notifyControl("end");
            setDisconnected(new DisconnectCause(DisconnectCause.OTHER));
            destroy();
            try {
                Intent stop = new Intent(MainActivity.getInstance(), IncomingCallService.class);
                MainActivity.getInstance().stopService(stop);
            } catch (Exception ignored) {}
        }

        @Override
        public void onAbort() {
            notifyControl("end");
            setDisconnected(new DisconnectCause(DisconnectCause.OTHER));
            destroy();
        }
    }

    private Connection configureConnection(Connection connection, ConnectionRequest request) {
        Bundle extras = request != null ? request.getExtras() : null;
        String video = extras != null ? extras.getString("video", "false") : "false";
        boolean hasVideo = "true".equalsIgnoreCase(video);
        connection.setConnectionCapabilities(
            Connection.CAPABILITY_HOLD | Connection.CAPABILITY_MUTE
        );
        connection.setAudioModeIsVoip(true);
        connection.setVideoState(hasVideo ? VideoProfile.STATE_BIDIRECTIONAL : VideoProfile.STATE_AUDIO_ONLY);
        return connection;
    }

    @Override
    public Connection onCreateIncomingConnection(PhoneAccountHandle connectionManagerPhoneAccount, ConnectionRequest request) {
        appContext = getApplicationContext();
        Bundle extras = request != null ? request.getExtras() : null;
        String callId = extras != null ? extras.getString("callId", "") : "";
        MapstarConnection connection = new MapstarConnection(callId);
        activeConnections.put(callId != null ? callId : "", connection);
        configureConnection(connection, request);
        // Caller identity for the system incoming-call UI (name + address),
        // so the lock-screen screen shows who is calling and wakes properly.
        String callerName = extras != null ? extras.getString("callerName", "") : "";
        if (callerName != null && !callerName.isEmpty()) {
            connection.setCallerDisplayName(callerName, TelecomManager.PRESENTATION_ALLOWED);
        }
        try {
            Uri address = null;
            if (request != null && request.getExtras() != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    address = request.getExtras().getParcelable(TelecomManager.EXTRA_INCOMING_CALL_ADDRESS, Uri.class);
                } else {
                    address = request.getExtras().getParcelable(TelecomManager.EXTRA_INCOMING_CALL_ADDRESS);
                }
            }
            if (address != null) {
                connection.setAddress(address, TelecomManager.PRESENTATION_ALLOWED);
            }
        } catch (Exception ignored) {}
        connection.setRinging();
        // Self-managed Telecom shows the system call UI but plays no sound —
        // ring audibly/haptically from the native side until answered/ended.
        RingingAlert.start(this);
        return connection;
    }

    @Override
    public void onCreateIncomingConnectionFailed(PhoneAccountHandle connectionManagerPhoneAccount, ConnectionRequest request) {
        Log.w(TAG, "onCreateIncomingConnectionFailed");
    }

    @Override
    public Connection onCreateOutgoingConnection(PhoneAccountHandle connectionManagerPhoneAccount, ConnectionRequest request) {
        Bundle extras = request != null ? request.getExtras() : null;
        String callId = extras != null ? extras.getString("callId", "") : "";
        MapstarConnection connection = new MapstarConnection(callId);
        activeConnections.put(callId != null ? callId : "", connection);
        configureConnection(connection, request);
        connection.setDialing();
        return connection;
    }

    @Override
    public void onCreateOutgoingConnectionFailed(PhoneAccountHandle connectionManagerPhoneAccount, ConnectionRequest request) {
        Log.w(TAG, "onCreateOutgoingConnectionFailed");
    }
}
