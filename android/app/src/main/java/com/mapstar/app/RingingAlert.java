package com.mapstar.app;

import android.content.Context;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;

/**
 * Audible + haptic ringing for incoming calls while the app is closed.
 *
 * Neither ringing surface produces sound on its own: a self-managed Telecom
 * connection only shows the system call UI, and the fallback foreground
 * service notification is a one-shot ding. So the native side plays the
 * device's default ringtone (looping) plus a repeating vibration pattern
 * from the moment ringing starts until answer/reject/dismiss. Honours the
 * ringer mode: silent = nothing, vibrate = vibration only, normal = both.
 */
public final class RingingAlert {

    private static Ringtone ringtone;
    private static Vibrator vibrator;
    private static PowerManager.WakeLock wakeLock;
    private static boolean started = false;

    private RingingAlert() {}

    public static synchronized void start(Context context) {
        if (started || context == null) return;
        started = true;
        try {
            // Keep the CPU awake while the ringing surface is being set up
            // (screen-off pushes arrive in Doze; without this the process can
            // be frozen again before Telecom/FGS finish starting).
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "mapstar:call-ringing");
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire(120_000L);
            }
        } catch (Exception ignored) {}
        try {
            AudioManager audio = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            int ringerMode = audio != null ? audio.getRingerMode() : AudioManager.RINGER_MODE_NORMAL;
            if (ringerMode == AudioManager.RINGER_MODE_SILENT) return;

            vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null && vibrator.hasVibrator()) {
                long[] pattern = {0, 450, 250, 450, 250, 450, 1200};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                } else {
                    vibrator.vibrate(pattern, 0);
                }
            }

            if (ringerMode == AudioManager.RINGER_MODE_NORMAL) {
                Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
                if (uri == null) uri = Settings.System.DEFAULT_RINGTONE_URI;
                if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                ringtone = uri != null ? RingtoneManager.getRingtone(context, uri) : null;
                if (ringtone != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        ringtone.setLooping(true);
                    }
                    ringtone.play();
                }
            }
        } catch (Exception ignored) {
            // Ringing alert is best-effort; the visual call UI still appears.
        }
    }

    public static synchronized void stop() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {}
        wakeLock = null;
        try {
            if (ringtone != null && ringtone.isPlaying()) ringtone.stop();
        } catch (Exception ignored) {}
        try {
            if (vibrator != null) vibrator.cancel();
        } catch (Exception ignored) {}
        ringtone = null;
        vibrator = null;
        started = false;
    }
}
