package com.mapstar.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;

/**
 * Fallback incoming-call surface when the self-managed ConnectionService path
 * is unavailable: a phoneCall-type foreground service whose notification uses
 * a full-screen intent so the app (and its ringing UI) launches over the
 * lock screen, mirroring a phone call.
 */
public class IncomingCallService extends Service {

    // v2: channel sound/vibration settings are immutable after creation —
    // the v1 channel (created by older builds) kept the default ding, so the
    // new id lets RingingAlert's looped ringtone be the only sound.
    private static final String CHANNEL_ID = "incoming_calls_v2";
    private static final int NOTIFICATION_ID = 9271;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID, "Incoming calls", NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Incoming Mapstar voice and video calls");
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        // RingingAlert plays the looping ringtone + vibration pattern itself;
        // keep the notification itself silent so there's no double ding.
        channel.setSound(null, null);
        channel.enableVibration(false);
        manager.createNotificationChannel(channel);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String callId = intent != null ? intent.getStringExtra("callId") : "";
        String callerName = intent != null ? intent.getStringExtra("callerName") : null;
        String channelId = intent != null ? intent.getStringExtra("channelId") : null;
        boolean video = intent != null && Boolean.parseBoolean(intent.getStringExtra("video"));
        RingingAlert.start(this);

        Intent launch = new Intent(this, MainActivity.class);
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        launch.putExtra("callId", callId);
        launch.putExtra("callerName", callerName);
        launch.putExtra("channelId", channelId);
        launch.putExtra("video", video ? "true" : "false");
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentIntent = MapstarFirebaseMessagingService.callPendingIntent(this, 100, launch);

        Intent answerIntent = new Intent(this, MainActivity.class);
        answerIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        answerIntent.putExtra("callId", callId);
        answerIntent.putExtra("callerName", callerName);
        answerIntent.putExtra("channelId", channelId);
        answerIntent.putExtra("video", video ? "true" : "false");
        answerIntent.putExtra("autoAnswer", true);
        PendingIntent answerPI = MapstarFirebaseMessagingService.callPendingIntent(this, 101, answerIntent);

        Intent declineIntent = new Intent(this, MainActivity.class);
        declineIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        declineIntent.putExtra("callId", callId);
        declineIntent.putExtra("callControl", "reject");
        PendingIntent declinePI = MapstarFirebaseMessagingService.callPendingIntent(this, 102, declineIntent);

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(callerName != null && !callerName.isEmpty() ? callerName : "Mapstar call")
            .setContentText(video ? "Incoming video call" : "Incoming voice call")
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(contentIntent)
            .setFullScreenIntent(contentIntent, true)
            .addAction(0, "Answer", answerPI)
            .addAction(0, "Decline", declinePI)
            .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
        // Best-effort immediate UI: when full-screen intent permission is
        // granted the system launches from the notification itself; this
        // direct launch additionally covers OEMs that permit FGS activity
        // starts. Harmless when blocked by background-activity rules.
        try {
            startActivity(launch);
        } catch (Exception ignored) {}
        // PendingIntent.send() is another sanctioned launch path on some
        // OEMs where direct startActivity is BAL-blocked from background.
        try {
            contentIntent.send();
        } catch (Exception ignored) {}
        return START_NOT_STICKY;
    }

    public void onTimeout() {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        RingingAlert.stop();
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager != null) manager.cancel(NOTIFICATION_ID);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
