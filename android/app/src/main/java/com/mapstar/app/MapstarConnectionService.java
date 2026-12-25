package com.mapstar.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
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

    // The currently ringing/connected self-managed connection, so a remote
    // dismiss push (caller hung up before answer) can tear it down.
    private static volatile MapstarConnection activeConnection;

    public static boolean hasActiveConnection(String callId) {
        MapstarConnection conn = activeConnection;
        if (conn == null) return false;
        return callId == null || callId.isEmpty() || callId.equals(conn.callId);
    }

    public static void dismissActiveCall(String callId) {
        MapstarConnection conn = activeConnection;
        if (conn == null) return;
        if (callId != null && !callId.isEmpty() && conn.callId != null && !callId.equals(conn.callId)) return;
        activeConnection = null;
        conn.notifyControl("end");
        conn.setDisconnected(new DisconnectCause(DisconnectCause.REMOTE));
        conn.destroy();
    }

    public static PhoneAccountHandle getPhoneAccountHandle(Context context) {
        return new PhoneAccountHandle(
            new ComponentName(context, MapstarConnectionService.class),
            ACCOUNT_ID
        );
    }

    public static void registerPhoneAccount(Context context) {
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
            if (activeConnection == this) activeConnection = null;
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
        Bundle extras = request != null ? request.getExtras() : null;
        String callId = extras != null ? extras.getString("callId", "") : "";
        MapstarConnection connection = new MapstarConnection(callId);
        activeConnection = connection;
        configureConnection(connection, request);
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
        activeConnection = connection;
        configureConnection(connection, request);
        connection.setDialing();
        return connection;
    }

    @Override
    public void onCreateOutgoingConnectionFailed(PhoneAccountHandle connectionManagerPhoneAccount, ConnectionRequest request) {
        Log.w(TAG, "onCreateOutgoingConnectionFailed");
    }
}
